import { z } from "zod";
import { asUser, iso, num, type Ctx } from "../context";
import { requireRole, requireScope } from "../auth/principal";
import type { Sql } from "../db/types";
import { AppError, invalid, notFound, parseInput, unavailable } from "../errors";
import { mediaToolsAvailable } from "../workers/ffmpeg";
import { getPlan } from "@/lib/pricing";
import { autoGrid, beatSync, type BeatGrid } from "@/lib/audio/beat-sync";
import { buildCues, CAPTION_LIMITS, type Captions, type Cue } from "@/lib/audio/captions";
import { presentJob, submitJob, type JobRow } from "./jobs";
import { currentPeriod } from "./usage";

/*
  Music beds, beat sync and captions (docs/audio-captions.md).

  Music: an audio file from the workspace's own library. No stock music library yet (the
  licensing partner is an open decision), so the person confirms they have the rights to
  use the track; who confirmed and when is stored with the storyboard version.
  Captions: speech-to-text of the clips (AI provider, only with the workspace's separate
  transcription consent), grouped into short cues per clip; see src/lib/audio/captions.ts.
*/

export const CLIP_AUDIO = ["keep", "duck", "mute"] as const;

export const SoundtrackInput = z.object({
  asset_id: z.uuid(),
  start_seconds: z.number().min(0).max(3600).default(0),
  volume: z.number().min(0).max(1).default(0.8),
  /** keep: clip sound and music together; duck: music dips under speech; mute: music only. */
  clip_audio: z.enum(CLIP_AUDIO).default("duck"),
  rights_confirmed: z.literal(true, { error: "Confirm that you have the rights to use this music in your videos" }),
});
export type SoundtrackInput = z.input<typeof SoundtrackInput>;

export type Soundtrack = {
  asset_id: string;
  title: string;
  duration_seconds: number;
  bpm: number | null;
  start_seconds: number;
  volume: number;
  clip_audio: (typeof CLIP_AUDIO)[number];
  rights_confirmed_by: string;
  rights_confirmed_at: string;
};

const CueInput = z.object({ start: z.number().min(0), end: z.number().min(0), text: z.string().trim().max(CAPTION_LIMITS.cueText) });
export const CaptionsInput = z.object({
  enabled: z.boolean(),
  style: z.enum(["bold", "boxed", "minimal"]).default("bold"),
  position: z.enum(["bottom", "middle"]).default("bottom"),
  tracks: z.record(z.uuid(), z.array(CueInput).max(2000)).default({}),
});
export type CaptionsInput = z.input<typeof CaptionsInput>;

type Rhythm = { bpm: number; beats: number[]; confidence: number };

async function audioAsset(sql: Sql, orgId: string, id: string) {
  const [a] = await sql.query<{ id: string; title: string; kind: string; status: string; duration_seconds: string | null; technical: { rhythm?: Rhythm; waveform?: number[] } | null }>(
    `select m.id, m.title, m.kind, m.status, m.duration_seconds,
            (select ma.technical from public.media_analysis ma where ma.media_id = m.id order by ma.created_at desc limit 1) as technical
       from public.media_assets m where m.org_id = $1 and m.id = $2`,
    [orgId, id],
  );
  if (!a) throw notFound("Music track");
  if (a.kind !== "audio") throw invalid(`"${a.title}" is not an audio file`);
  if (a.status !== "ready") throw invalid(`"${a.title}" isn't ready yet (status: ${a.status}). Wait for its analysis to finish.`);
  return { ...a, duration: num(a.duration_seconds) ?? 0, rhythm: a.technical?.rhythm ?? null };
}

export async function validateSoundtrack(sql: Sql, orgId: string, userId: string, raw: SoundtrackInput): Promise<Soundtrack> {
  const i = parseInput(SoundtrackInput, raw);
  const a = await audioAsset(sql, orgId, i.asset_id);
  if (i.start_seconds >= a.duration - 1) throw invalid(`The music starts at ${i.start_seconds}s, but "${a.title}" is only ${Math.round(a.duration)}s long`);
  return {
    asset_id: a.id,
    title: a.title,
    duration_seconds: a.duration,
    bpm: a.rhythm && a.rhythm.confidence >= 0.25 ? a.rhythm.bpm : null,
    start_seconds: Math.round(i.start_seconds * 100) / 100,
    volume: Math.round(i.volume * 100) / 100,
    clip_audio: i.clip_audio,
    rights_confirmed_by: userId,
    rights_confirmed_at: new Date().toISOString(),
  };
}

export async function validateCaptions(sql: Sql, orgId: string, raw: CaptionsInput): Promise<Captions> {
  const i = parseInput(CaptionsInput, raw);
  const ids = Object.keys(i.tracks);
  if (ids.length > 30) throw invalid("Captions can cover at most 30 clips");
  if (ids.length) {
    const found = await sql.query<{ id: string }>("select id from public.media_assets where org_id = $1 and id = any($2::uuid[])", [orgId, ids]);
    const missing = ids.filter((id) => !found.some((f) => f.id === id));
    if (missing.length) throw invalid("Captions refer to footage that isn't in this workspace");
  }
  const tracks: Record<string, Cue[]> = {};
  for (const [id, cues] of Object.entries(i.tracks)) {
    tracks[id] = cues
      .filter((c) => c.text && c.end > c.start)
      .map((c) => ({ start: Math.round(c.start * 1000) / 1000, end: Math.round(c.end * 1000) / 1000, text: c.text }))
      .sort((a, b) => a.start - b.start);
  }
  return { enabled: i.enabled, style: i.style, position: i.position, tracks };
}

/** The music and captions of the latest version, for edits that don't mention them. */
export async function latestAudioSettings(sql: Sql, orgId: string, projectId: string) {
  const [row] = await sql.query<{ soundtrack: Soundtrack | null; captions: Captions | null }>(
    "select soundtrack, captions from public.storyboards where org_id = $1 and project_id = $2 order by version desc limit 1",
    [orgId, projectId],
  );
  return { soundtrack: row?.soundtrack ?? null, captions: row?.captions ?? null };
}

/* ---- beat sync ---------------------------------------------------------- */

export const BeatSyncInput = z.object({
  scenes: z.array(z.object({ duration_seconds: z.number().min(0.5).max(60), on_screen_text: z.string().max(80).nullable().optional(), asset_id: z.uuid().nullable().optional(), source_in_seconds: z.number().min(0).nullable().optional() })).min(1).max(30),
  music_asset_id: z.uuid(),
  start_seconds: z.number().min(0).default(0),
  grid: z.union([z.literal("auto"), z.literal(1), z.literal(2), z.literal(4)]).default("auto"),
});

/**
 * New scene lengths with each cut on a beat of the music. Nothing is saved: Studio applies
 * the result to its draft, so the person can look before saving a version.
 */
export async function beatSyncScenes(ctx: Ctx, raw: z.input<typeof BeatSyncInput>) {
  const i = parseInput(BeatSyncInput, raw);
  return asUser(ctx, async (sql) => {
    const music = await audioAsset(sql, ctx.principal.orgId, i.music_asset_id);
    const rhythm = music.rhythm;
    if (!rhythm?.beats.length || rhythm.confidence < 0.25) {
      throw new AppError("conflict", `"${music.title}" has no steady beat we can find, so the cuts were left as they are. Try a track with a clearer pulse.`);
    }
    const ids = [...new Set(i.scenes.map((s) => s.asset_id).filter((x): x is string => Boolean(x)))];
    const clips = ids.length ? await sql.query<{ id: string; duration_seconds: string | null }>("select id, duration_seconds from public.media_assets where org_id = $1 and id = any($2::uuid[])", [ctx.principal.orgId, ids]) : [];
    const period = 60 / rhythm.bpm;
    const grid: BeatGrid = i.grid === "auto" ? autoGrid(i.scenes, period) : i.grid;
    const scenes = i.scenes.map((s) => ({ duration_seconds: s.duration_seconds, on_screen_text: s.on_screen_text ?? null, asset_id: s.asset_id ?? null, source_in_seconds: s.source_in_seconds ?? null }));
    const r = beatSync(scenes, rhythm.beats.map((b) => Math.round((b - i.start_seconds) * 1000) / 1000), {
      grid,
      clipSeconds: (id) => num(clips.find((c) => c.id === id)?.duration_seconds),
    });
    return { bpm: rhythm.bpm, grid, beats_per_cut: grid, durations: r.durations, total_duration_seconds: Math.round(r.durations.reduce((a, b) => a + b, 0) * 100) / 100, moved: r.moved, notes: r.notes };
  });
}

/** Beats and waveform of a music track, for the Studio timeline. */
export async function musicDetails(ctx: Ctx, assetId: string) {
  return asUser(ctx, async (sql) => {
    const a = await audioAsset(sql, ctx.principal.orgId, assetId);
    return { asset_id: a.id, title: a.title, duration_seconds: a.duration, rhythm: a.rhythm, waveform: a.technical?.waveform ?? [] };
  });
}

/* ---- transcription and captions ---------------------------------------- */

export const CaptionsRequest = z.object({ project_id: z.uuid(), storyboard_id: z.uuid() });

/** Clips in a storyboard and whether each already has a transcript. */
async function storyboardClips(sql: Sql, orgId: string, projectId: string, storyboardId: string) {
  const [sb] = await sql.query<{ scenes: { asset_id: string | null }[] }>("select scenes from public.storyboards where org_id = $1 and project_id = $2 and id = $3", [orgId, projectId, storyboardId]);
  if (!sb) throw notFound("Storyboard");
  const ids = [...new Set(sb.scenes.map((s) => s.asset_id).filter((x): x is string => Boolean(x)))];
  if (!ids.length) return [];
  return sql.query<{ id: string; title: string; duration_seconds: string | null; transcribed: boolean }>(
    `select m.id, m.title, m.duration_seconds, exists (select 1 from public.media_transcripts t where t.media_id = m.id) as transcribed
       from public.media_assets m where m.org_id = $1 and m.id = any($2::uuid[]) and m.kind = 'video'`,
    [orgId, ids],
  );
}

/**
 * Transcribe the storyboard's clips that have no transcript yet (one background job).
 * Needs AI, FFmpeg and the workspace's transcription consent. Charged to the analysis
 * allowance by the second, like footage analysis.
 */
export async function requestTranscription(ctx: Ctx, raw: z.input<typeof CaptionsRequest>) {
  requireScope(ctx.principal, "mcp:write");
  requireRole(ctx.principal, "editor");
  const i = parseInput(CaptionsRequest, raw);
  if (!ctx.ai?.transcribe) throw unavailable("Captions need speech-to-text, which isn't configured on this server.");
  if (!(await mediaToolsAvailable(ctx.media))) throw unavailable("Captions need FFmpeg, which isn't installed on this server.");
  const clips = await asUser(ctx, (sql) => storyboardClips(sql, ctx.principal.orgId, i.project_id, i.storyboard_id));
  const todo = clips.filter((c) => !c.transcribed);
  if (!todo.length) return { status: "ready" as const, job: null, clips: clips.length };
  return ctx.db.system(async (sys) => {
    const [org] = await sys.query<{ plan_id: string; consent: boolean }>("select plan_id, ai_transcription_consent as consent from public.organisations where id = $1", [ctx.principal.orgId]);
    if (!org?.consent) throw new AppError("forbidden", "Captions send your clips' sound to our AI provider for transcription. A workspace admin needs to allow this in Settings → Workspace first.");
    const allowance = (getPlan(org.plan_id)?.analysisMinutes ?? 0) * 60;
    const [used] = await sys.query<{ s: number }>("select coalesce(-sum(amount), 0)::int as s from public.credit_transactions where org_id = $1 and wallet = 'analysis' and kind = 'charge' and period = $2", [ctx.principal.orgId, currentPeriod()]);
    const needed = todo.reduce((a, c) => a + Math.ceil(num(c.duration_seconds) ?? 0), 0);
    if (allowance && used.s + needed > allowance) throw new AppError("insufficient_credits", "Your plan's media analysis allowance for this month doesn't cover transcribing these clips.", { needed_minutes: Math.ceil(needed / 60) });
    const ids = todo.map((c) => c.id).sort();
    const { job, duplicate } = await submitJob(sys, {
      orgId: ctx.principal.orgId,
      kind: "transcription",
      idempotencyKey: `transcription:${ids.join(",")}`,
      input: { project_id: i.project_id, storyboard_id: i.storyboard_id, media_ids: ids },
      projectId: i.project_id,
      createdBy: ctx.principal.userId,
    });
    // A finished job for the same clips whose transcripts were since removed: start a fresh one.
    if (duplicate && (job.status === "succeeded" || job.status === "failed")) {
      const again = await submitJob(sys, { orgId: ctx.principal.orgId, kind: "transcription", idempotencyKey: `transcription:${ids.join(",")}:${Date.now()}`, input: job.input, projectId: i.project_id, createdBy: ctx.principal.userId });
      return { status: "transcribing" as const, job: presentJob(again.job), clips: clips.length };
    }
    return { status: "transcribing" as const, job: presentJob(job), clips: clips.length };
  });
}

/** Where captions stand for a storyboard: which clips are transcribed, and any running job. */
export async function captionsStatus(ctx: Ctx, raw: z.input<typeof CaptionsRequest>) {
  const i = parseInput(CaptionsRequest, raw);
  return asUser(ctx, async (sql) => {
    const clips = await storyboardClips(sql, ctx.principal.orgId, i.project_id, i.storyboard_id);
    const [job] = await sql.query<JobRow>("select * from public.jobs where org_id = $1 and project_id = $2 and kind = 'transcription' order by created_at desc limit 1", [ctx.principal.orgId, i.project_id]);
    const [org] = await sql.query<{ consent: boolean }>("select ai_transcription_consent as consent from public.organisations where id = $1", [ctx.principal.orgId]);
    return {
      consent: Boolean(org?.consent),
      available: Boolean(ctx.ai?.transcribe),
      clips: clips.map((c) => ({ id: c.id, title: c.title, transcribed: c.transcribed })),
      job: job ? presentJob(job) : null,
    };
  });
}

/** Caption cues for each clip, from its latest transcript. Clips without speech get none. */
export async function captionTracks(ctx: Ctx, mediaIds: string[]): Promise<Record<string, Cue[]>> {
  const ids = [...new Set(mediaIds)].slice(0, 30);
  if (!ids.length) return {};
  const rows = await asUser(ctx, (sql) =>
    sql.query<{ media_id: string; words: { start: number; end: number; text: string }[] }>(
      `select distinct on (media_id) media_id, words from public.media_transcripts where org_id = $1 and media_id = any($2::uuid[]) order by media_id, created_at desc`,
      [ctx.principal.orgId, ids],
    ),
  );
  return Object.fromEntries(rows.map((r) => [r.media_id, buildCues(r.words)]));
}

/** The transcript of one clip (for MCP and support). */
export async function getTranscript(ctx: Ctx, mediaId: string) {
  const [row] = await asUser(ctx, (sql) =>
    sql.query<{ language: string | null; text: string; words: unknown[]; provider: string; model: string; created_at: string }>(
      "select language, text, words, provider, model, created_at from public.media_transcripts where org_id = $1 and media_id = $2 order by created_at desc limit 1",
      [ctx.principal.orgId, mediaId],
    ),
  );
  if (!row) throw notFound("Transcript");
  return { media_id: mediaId, language: row.language, text: row.text, word_count: row.words.length, generated_by: { provider: row.provider, model: row.model }, created_at: iso(row.created_at) };
}

export const AddCaptionsInput = CaptionsRequest.extend({
  style: z.enum(["bold", "boxed", "minimal"]).optional(),
  position: z.enum(["bottom", "middle"]).optional(),
});

/**
 * Save a new version with captions on, built from the clips' transcripts. Cues already in the
 * storyboard (possibly edited by hand) are kept; clips captioned for the first time get theirs.
 */
export async function addCaptions(ctx: Ctx, raw: z.input<typeof AddCaptionsInput>) {
  requireScope(ctx.principal, "mcp:write");
  requireRole(ctx.principal, "editor");
  const i = parseInput(AddCaptionsInput, raw);
  const { getStoryboard, saveStoryboard } = await import("./projects");
  const sb = await getStoryboard(ctx, i.project_id, i.storyboard_id);
  const ids = [...new Set(sb.scenes.map((s) => s.asset_id).filter((x): x is string => Boolean(x)))];
  const fresh = await captionTracks(ctx, ids);
  const missing = ids.filter((id) => !(id in fresh) && !sb.captions?.tracks?.[id]);
  const tracks = { ...fresh, ...(sb.captions?.tracks ?? {}) };
  const captions: Captions = { enabled: true, style: i.style ?? sb.captions?.style ?? "bold", position: i.position ?? sb.captions?.position ?? "bottom", tracks };
  const saved = await saveStoryboard(ctx, {
    projectId: i.project_id, title: sb.title, format: sb.format as "9:16", scenes: sb.scenes, total: sb.total_duration_seconds ?? 0, source: "client",
    renderable: sb.scenes.every((s) => s.asset_id || s.on_screen_text), soundtrack: sb.soundtrack, captions,
  });
  return {
    ...saved,
    cue_count: Object.values(tracks).reduce((a, t) => a + t.length, 0),
    warnings: missing.length ? [`${missing.length} clip(s) have no transcript yet: call request_captions first`] : [],
  };
}
