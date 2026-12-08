import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Platform } from "../context";
import type { Sql } from "../db/types";
import { MediaDescriptionOutput } from "../ai/schemas";
import { assertStillOwned, completeJob, reportProgress, type JobRow } from "../services/jobs";
import { currentPeriod } from "../services/usage";
import { ownedKey } from "../storage/types";
import { analyseRhythm, BEAT_SAMPLE_RATE } from "../audio/beats";
import { decodeMono, detectSceneCuts, extractFrame, measureQuality, probe, waveform } from "./ffmpeg";

/*
  Media analysis worker. Real measurements with FFmpeg:
    - technical metadata (duration, dimensions, frame rate, codecs, audio)
    - scene changes and a keyframe per scene (stored privately)
    - technical quality indicators
  AI descriptions (subjects, environment, uses, tags) run only when the workspace
  has consented to sending keyframes to the AI provider AND AI is configured.
*/
const MIN_SCENE = 0.6;

export async function runMediaAnalysis(p: Platform, job: JobRow, workDir: string) {
  const sys = <T>(fn: (sql: Sql) => Promise<T>) => p.db.system(fn);
  const [asset] = await sys((sql) =>
    sql.query<{ id: string; org_id: string; storage_key: string; title: string; description: string | null; consent: boolean; kind: string }>(
      `select m.id, m.org_id, m.storage_key, m.title, m.description, m.kind, o.ai_media_analysis_consent as consent
         from public.media_assets m join public.organisations o on o.id = m.org_id where m.id = $1 and m.org_id = $2`,
      [job.media_id, job.org_id],
    ),
  );
  if (!asset) throw Object.assign(new Error("Media asset no longer exists"), { retryable: false });

  const local = join(workDir, "source");
  await sys((sql) => reportProgress(sql, job.id, "downloading", 5));
  await p.storage.downloadToFile(ownedKey(asset.storage_key, asset.org_id), local);

  if (asset.kind === "image") return analyseImage(p, job, asset, local, workDir);
  if (asset.kind === "audio") return analyseAudio(p, job, asset, local, workDir);

  await sys((sql) => reportProgress(sql, job.id, "reading metadata", 15));
  let meta;
  try {
    meta = await probe(p.media, local);
  } catch {
    await sys((sql) => sql.query("update public.media_assets set status = 'failed' where id = $1", [asset.id]));
    throw Object.assign(new Error("This file could not be read as video"), { retryable: false });
  }
  if (!meta.width || !meta.duration_seconds) {
    await sys((sql) => sql.query("update public.media_assets set status = 'failed' where id = $1", [asset.id]));
    throw Object.assign(new Error("No video stream found in this file"), { retryable: false });
  }

  await sys((sql) => reportProgress(sql, job.id, "detecting scenes", 35));
  const cuts = (await detectSceneCuts(p.media, local)).filter((t) => t > MIN_SCENE && t < meta.duration_seconds - MIN_SCENE);
  const bounds = [0, ...cuts, meta.duration_seconds].filter((t, i, a) => i === 0 || t - a[i - 1] >= MIN_SCENE);
  const scenes: { index: number; start: number; end: number; thumbnail_key: string; description?: string }[] = [];
  for (let i = 0; i < bounds.length - 1 && i < 40; i++) {
    const start = Math.round(bounds[i] * 100) / 100;
    const end = Math.round(bounds[i + 1] * 100) / 100;
    const frame = join(workDir, `scene-${i}.jpg`);
    await extractFrame(p.media, local, start + (end - start) / 2, frame);
    const key = `org/${asset.org_id}/media/${asset.id}/analysis/${job.id}/scene-${i}.jpg`;
    await p.storage.putFile(key, frame, "image/jpeg");
    scenes.push({ index: i, start, end, thumbnail_key: key });
  }

  await sys((sql) => reportProgress(sql, job.id, "measuring quality", 60));
  const quality = await measureQuality(p.media, local, meta);

  let ai: Record<string, unknown> | null = null;
  let aiTags: string[] = [];
  if (asset.consent && p.ai) {
    await sys((sql) => reportProgress(sql, job.id, "describing with AI", 80));
    const picks = scenes.slice(0, 4);
    const images = await Promise.all(picks.map(async (_, i) => `data:image/jpeg;base64,${(await readFile(join(workDir, `scene-${i}.jpg`))).toString("base64")}`));
    const { data, model } = await p.ai.generate({
      task: "media_description",
      schema: MediaDescriptionOutput,
      temperature: 0.2,
      system: "You describe video footage for a media library used to make tourism and hospitality marketing videos. Describe only what is visible. Tags: short lowercase nouns or phrases.",
      user: `Clip title (customer data): ${asset.title}\nKeyframes are in order, at ${picks.map((s) => `${s.start}s`).join(", ")}.`,
      images,
    });
    ai = { ...data, provider: p.ai.name, model, frames_sent: picks.length };
    aiTags = data.tags.map((t) => t.toLowerCase().slice(0, 60)).slice(0, 20);
    data.scene_descriptions.forEach((d) => {
      const s = scenes.find((x) => d.timestamp_seconds >= x.start && d.timestamp_seconds < x.end) ?? scenes[0];
      if (s && !s.description) s.description = d.description;
    });
  }

  await sys(async (sql) => {
    await assertStillOwned(sql, job);
    await sql.query(
      `insert into public.media_analysis (org_id, media_id, job_id, technical, scenes, quality, ai) values ($1, $2, $3, $4::text::jsonb, $5::text::jsonb, $6::text::jsonb, $7::text::jsonb)`,
      [asset.org_id, asset.id, job.id, JSON.stringify(meta), JSON.stringify(scenes), JSON.stringify(quality), ai ? JSON.stringify(ai) : null],
    );
    await sql.query("update public.media_assets set status = 'ready', duration_seconds = $2, width = $3, height = $4, ai_tags = $5 where id = $1", [
      asset.id,
      meta.duration_seconds,
      meta.width,
      meta.height,
      aiTags,
    ]);
    await sql.query("insert into public.credit_transactions (org_id, wallet, kind, amount, period, job_id, note) values ($1, 'analysis', 'charge', $2, $3, $4, $5)", [
      asset.org_id,
      -Math.max(1, Math.ceil(meta.duration_seconds)),
      currentPeriod(),
      job.id,
      `Analysis of ${asset.title} (seconds)`,
    ]);
    await completeJob(sql, job.id, { media_id: asset.id, duration_seconds: meta.duration_seconds, scene_count: scenes.length, quality_score: quality.score, ai_description: Boolean(ai) });
  });
}

/**
 * Images: dimensions and a 480px JPEG thumbnail (so the library never downloads a large
 * original just to show a tile). Not scored and not charged to the analysis allowance.
 */
async function analyseImage(p: Platform, job: JobRow, asset: { id: string; org_id: string }, local: string, workDir: string) {
  const sys = <T>(fn: (sql: Sql) => Promise<T>) => p.db.system(fn);
  await sys((sql) => reportProgress(sql, job.id, "reading image", 30));
  const meta = await probe(p.media, local).catch(() => null);
  if (!meta?.width || !meta.height) {
    await sys((sql) => sql.query("update public.media_assets set status = 'failed' where id = $1", [asset.id]));
    throw Object.assign(new Error("This file could not be read as an image"), { retryable: false });
  }
  await sys((sql) => reportProgress(sql, job.id, "making thumbnail", 60));
  const thumb = join(workDir, "thumb.jpg");
  await extractFrame(p.media, local, 0, thumb);
  const key = `org/${asset.org_id}/media/${asset.id}/analysis/${job.id}/thumb.jpg`;
  await p.storage.putFile(key, thumb, "image/jpeg");
  const technical = { width: meta.width, height: meta.height, format: meta.video_codec };
  await sys(async (sql) => {
    await assertStillOwned(sql, job);
    await sql.query(
      `insert into public.media_analysis (org_id, media_id, job_id, technical, scenes, quality, ai) values ($1, $2, $3, $4::text::jsonb, $5::text::jsonb, $6::text::jsonb, null)`,
      [asset.org_id, asset.id, job.id, JSON.stringify(technical), JSON.stringify([{ index: 0, start: 0, end: 0, thumbnail_key: key }]), JSON.stringify({ score: null, method: "images are not scored" })],
    );
    await sql.query("update public.media_assets set status = 'ready', width = $2, height = $3 where id = $1", [asset.id, meta.width, meta.height]);
    await completeJob(sql, job.id, { media_id: asset.id, width: meta.width, height: meta.height, thumbnail: true });
  });
}

/**
 * Audio (music beds): duration, tempo and beat times for beat sync, and a waveform for the
 * timeline. Measured locally with FFmpeg; nothing is sent to an AI provider. Not charged to
 * the analysis allowance (that covers footage).
 */
async function analyseAudio(p: Platform, job: JobRow, asset: { id: string; org_id: string; title: string }, local: string, workDir: string) {
  const sys = <T>(fn: (sql: Sql) => Promise<T>) => p.db.system(fn);
  await sys((sql) => reportProgress(sql, job.id, "reading audio", 20));
  const meta = await probe(p.media, local).catch(() => null);
  if (!meta?.has_audio || !meta.duration_seconds) {
    await sys((sql) => sql.query("update public.media_assets set status = 'failed' where id = $1", [asset.id]));
    throw Object.assign(new Error("This file could not be read as audio"), { retryable: false });
  }
  await sys((sql) => reportProgress(sql, job.id, "finding the beat", 50));
  const samples = await decodeMono(p.media, local, join(workDir, "mono.f32"), BEAT_SAMPLE_RATE);
  const rhythm = analyseRhythm(samples);
  const technical = { ...meta, rhythm, waveform: waveform(samples) };
  await sys(async (sql) => {
    await assertStillOwned(sql, job);
    await sql.query(
      `insert into public.media_analysis (org_id, media_id, job_id, technical, scenes, quality, ai) values ($1, $2, $3, $4::text::jsonb, '[]'::jsonb, $5::text::jsonb, null)`,
      [asset.org_id, asset.id, job.id, JSON.stringify(technical), JSON.stringify({ score: null, method: "audio is not scored" })],
    );
    await sql.query("update public.media_assets set status = 'ready', duration_seconds = $2 where id = $1", [asset.id, meta.duration_seconds]);
    await completeJob(sql, job.id, { media_id: asset.id, duration_seconds: meta.duration_seconds, bpm: rhythm.bpm, beats: rhythm.beats.length, beat_confidence: rhythm.confidence });
  });
}
