import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMockProvider } from "../ai/provider";
import type { Ctx } from "../context";
import { addCaptions, beatSyncScenes, captionsStatus, requestTranscription } from "../services/audio";
import { getMediaAnalysis, requestAnalysis } from "../services/media";
import { getStoryboard, restoreStoryboard, submitStoryboard } from "../services/projects";
import { createVideo, listExports } from "../services/render";
import { mediaKey } from "../storage/types";
import { createTestPlatform } from "../testing";
import { probe } from "./ffmpeg";
import { createWorker } from "./runner";

/*
  Music, beat sync and captions end to end with real FFmpeg: a 120 BPM click track is
  analysed, cuts are synced to its bars, the render carries the music (ducked under the
  clip's tone) and burns in captions from a (mock) transcript.
*/
let t: Awaited<ReturnType<typeof createTestPlatform>>;
let aroha: Ctx;
const dir = mkdtempSync(join(tmpdir(), "rd-mc-"));
const ff = (args: string[]) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const ffErr = (args: string[]) => spawnSync("ffmpeg", ["-hide_banner", ...args], { encoding: "utf8" }).stderr;
let clip = "";
let track = "";
const transcribed: string[] = [];

async function upload(kind: "video" | "audio", file: string, mime: string, ext: string, title: string) {
  const id = randomUUID();
  const key = mediaKey(t.demo.ids.orgA, id, ext);
  await t.p.storage.putFile(key, file, mime);
  await t.p.db.system((sql) => sql.query("insert into public.media_assets (id, org_id, title, kind, mime_type, storage_key, status) values ($1, $2, $3, $4, $5, $6, 'uploaded')", [id, t.demo.ids.orgA, title, kind, mime, key]));
  await requestAnalysis(aroha, id);
  while (await createWorker(t.p).runOnce()) {}
  return id;
}

async function render(storyboardId: string, withoutMusic = false) {
  const q = await createVideo(aroha, { project_id: t.demo.ids.projectA, storyboard_id: storyboardId, without_music: withoutMusic });
  if (q.status !== "confirmation_required") throw new Error("quote expected");
  if (withoutMusic) {
    expect(q.quote.music).toBe("left out");
    // The quote covers exactly this choice.
    await expect(createVideo(aroha, { project_id: t.demo.ids.projectA, storyboard_id: storyboardId, confirm: true, quote_token: q.quote.quote_token, without_music: false })).rejects.toThrow(/different video/);
  }
  await createVideo(aroha, { project_id: t.demo.ids.projectA, storyboard_id: storyboardId, confirm: true, quote_token: q.quote.quote_token, without_music: withoutMusic });
  const job = await createWorker(t.p).runOnce();
  expect(job?.status, JSON.stringify(job?.error)).toBe("succeeded");
  const exportId = (job!.result as { exports: { export_id: string }[] }).exports[0]!.export_id;
  const [row] = await t.p.db.system((sql) => sql.query<{ storage_key: string }>("select storage_key from public.exports where id = $1", [exportId]));
  const out = join(dir, `${exportId}.mp4`);
  await t.p.storage.downloadToFile(row!.storage_key, out);
  return out;
}

const vol = (file: string, from: number, to: number) => Number(/mean_volume: (-?[\d.]+|-inf)/.exec(ffErr(["-ss", String(from), "-to", String(to), "-i", file, "-af", "volumedetect", "-f", "null", "-"]))?.[1] ?? -999);
/** Brightest luma in a region of one frame (captions are white). */
const maxLuma = (file: string, at: number, crop: string) => Number(/YMAX=(\d+)/.exec(ffErr(["-ss", String(at), "-i", file, "-frames:v", "1", "-vf", `crop=${crop},signalstats,metadata=print:key=lavfi.signalstats.YMAX`, "-f", "null", "-"]).replace(/lavfi\.signalstats\./g, ""))?.[1] ?? -1);

beforeAll(async () => {
  const ai = createMockProvider(
    () => {
      throw new Error("not used");
    },
    async (req) => {
      transcribed.push(req.filename);
      const words = "Welcome to the lake house".split(" ").map((text, i) => ({ start: 0.3 + i * 0.4, end: 0.65 + i * 0.4, text }));
      return { text: "Welcome to the lake house", language: "en", words, model: "mock-stt" };
    },
  );
  t = await createTestPlatform({ clips: 1, ai });
  aroha = await t.ctxFor(t.demo.tokens.aroha_owner_full);
  // An 8 s dark-blue clip with a quiet 440 Hz tone (the "speech"), and a 20 s, 120 BPM click track.
  const v = join(dir, "clip.mp4");
  ff(["-f", "lavfi", "-i", "color=c=0x203040:size=640x360:rate=30:duration=8", "-f", "lavfi", "-i", "sine=frequency=440:duration=8", "-af", "volume=0.3", "-c:v", "libx264", "-preset", "veryfast", "-c:a", "aac", "-shortest", v]);
  const a = join(dir, "clicks.wav");
  ff(["-f", "lavfi", "-i", "aevalsrc='0.6*sin(2*PI*900*t)*exp(-40*mod(t-0.25+10,0.5))*gte(t,0.25)':s=22050:d=20", a]);
  clip = await upload("video", v, "video/mp4", "mp4", "Lake clip");
  track = await upload("audio", a, "audio/wav", "wav", "Clicks 120");
}, 240_000);
afterAll(async () => t?.p.db.close());

describe("music beds", () => {
  it("analyses a music track: tempo, beats and a waveform, without charging the analysis allowance", async () => {
    const a = (await getMediaAnalysis(aroha, track)) as unknown as { analysis: { technical: { rhythm: { bpm: number; beats: number[]; confidence: number }; waveform: number[] } } };
    expect(Math.abs(a.analysis.technical.rhythm.bpm - 120)).toBeLessThan(2);
    expect(a.analysis.technical.rhythm.confidence).toBeGreaterThan(0.25);
    expect(a.analysis.technical.waveform.length).toBeGreaterThan(100);
    const [charge] = await t.p.db.system((sql) => sql.query("select 1 from public.credit_transactions where note like 'Analysis of Clicks%'"));
    expect(charge).toBeUndefined();
  });

  it("syncs cuts to the bars of the music", async () => {
    const r = await beatSyncScenes(aroha, {
      music_asset_id: track,
      scenes: [
        { duration_seconds: 2.4, asset_id: clip, source_in_seconds: 0 },
        { duration_seconds: 1.6, asset_id: clip, source_in_seconds: 3 },
        { duration_seconds: 2.1, on_screen_text: "Book direct" },
      ],
    });
    expect(r.grid).toBe(4);
    // Beats at 0.25 + k·0.5; bars every 2 s from the first beat: 2.25, 4.25, 6.25.
    const ends = r.durations.reduce<number[]>((acc, d) => [...acc, Math.round(((acc.at(-1) ?? 0) + d) * 100) / 100], []);
    for (const e of ends) {
      const m = (((e - 0.25) % 2) + 2) % 2;
      expect(Math.min(m, 2 - m)).toBeLessThan(0.05);
    }
  });

  it("refuses music without a rights confirmation, and keeps music across later edits", async () => {
    await expect(
      submitStoryboard(aroha, { project_id: t.demo.ids.projectA, title: "No rights", format: "9:16", scenes: [{ duration_seconds: 2, on_screen_text: "Hi" }], soundtrack: { asset_id: track } as never }),
    ).rejects.toThrow(/rights/);
    const first = await submitStoryboard(aroha, { project_id: t.demo.ids.projectA, title: "With music", format: "9:16", scenes: [{ duration_seconds: 2, on_screen_text: "Hi" }], soundtrack: { asset_id: track, rights_confirmed: true } });
    expect(first.soundtrack).toMatchObject({ asset_id: track, clip_audio: "duck", bpm: expect.closeTo(120, 0) });
    const second = await submitStoryboard(aroha, { project_id: t.demo.ids.projectA, title: "Edited", format: "9:16", scenes: [{ duration_seconds: 3, on_screen_text: "Hello" }] });
    expect(second.soundtrack?.asset_id).toBe(track);
    const third = await submitStoryboard(aroha, { project_id: t.demo.ids.projectA, title: "No music", format: "9:16", scenes: [{ duration_seconds: 3, on_screen_text: "Hello" }], soundtrack: null });
    expect(third.soundtrack).toBeNull();
    const restored = await restoreStoryboard(aroha, t.demo.ids.projectA, first.storyboard_id);
    expect(restored.soundtrack?.asset_id).toBe(track);
  });

  it("renders the music under the clip's own sound and over silent text cards", async () => {
    const sb = await submitStoryboard(aroha, {
      project_id: t.demo.ids.projectA,
      title: "Music render",
      format: "9:16",
      scenes: [
        { duration_seconds: 3, asset_id: clip, source_in_seconds: 0 },
        { duration_seconds: 3, on_screen_text: "Book direct" },
      ],
      soundtrack: { asset_id: track, volume: 0.8, clip_audio: "duck", rights_confirmed: true },
    });
    const out = await render(sb.storyboard_id);
    const meta = await probe(t.p.media, out);
    expect(meta.duration_seconds).toBeGreaterThan(5.9);
    expect(meta.duration_seconds).toBeLessThan(6.15);
    // The text card used to be silent; now the music plays there (before the fade-out).
    expect(vol(out, 3.2, 4.4)).toBeGreaterThan(-40);

    // Same storyboard, music left out (to add a platform sound when posting): the card is silent again.
    const bare = await render(sb.storyboard_id, true);
    expect(vol(bare, 3.2, 4.4)).toBeLessThan(-60);
    const exports = await listExports(aroha, { project_id: t.demo.ids.projectA });
    expect(exports.exports.map((e) => e.without_music)).toEqual([true, false]);
  }, 240_000);
});

describe("captions", () => {
  it("needs the workspace's transcription consent", async () => {
    const sb = await submitStoryboard(aroha, { project_id: t.demo.ids.projectA, title: "Captions", format: "9:16", scenes: [{ duration_seconds: 3, asset_id: clip, source_in_seconds: 0 }], soundtrack: null });
    await expect(requestTranscription(aroha, { project_id: t.demo.ids.projectA, storyboard_id: sb.storyboard_id })).rejects.toThrow(/allow this/);
    expect(transcribed).toEqual([]);
  });

  it("transcribes the clips once, builds cues and burns them into the render", async () => {
    await t.p.db.system((sql) => sql.query("update public.organisations set ai_transcription_consent = true where id = $1", [t.demo.ids.orgA]));
    const sb = await submitStoryboard(aroha, {
      project_id: t.demo.ids.projectA,
      title: "Captions",
      format: "9:16",
      scenes: [
        { duration_seconds: 3, asset_id: clip, source_in_seconds: 0 },
        { duration_seconds: 2, on_screen_text: "Book direct" },
      ],
      soundtrack: null,
    });
    const req = await requestTranscription(aroha, { project_id: t.demo.ids.projectA, storyboard_id: sb.storyboard_id });
    expect(req.status).toBe("transcribing");
    expect((await createWorker(t.p).runOnce())?.status).toBe("succeeded");
    expect(transcribed).toHaveLength(1);
    const status = await captionsStatus(aroha, { project_id: t.demo.ids.projectA, storyboard_id: sb.storyboard_id });
    expect(status.clips).toEqual([expect.objectContaining({ id: clip, transcribed: true })]);
    // Already transcribed: nothing new is sent.
    expect((await requestTranscription(aroha, { project_id: t.demo.ids.projectA, storyboard_id: sb.storyboard_id })).status).toBe("ready");

    const withCaptions = await addCaptions(aroha, { project_id: t.demo.ids.projectA, storyboard_id: sb.storyboard_id, style: "bold" });
    expect(withCaptions.captions).toMatchObject({ enabled: true, style: "bold", position: "bottom" });
    expect(withCaptions.captions!.tracks[clip]![0]!.text).toBe("Welcome to the lake house");
    const saved = await getStoryboard(aroha, t.demo.ids.projectA, withCaptions.storyboard_id);
    expect(saved.captions?.enabled).toBe(true);

    const out = await render(withCaptions.storyboard_id);
    // The cue (0.3–2.25 s) sits in the lower part of the 1080x1920 frame, above the bottom fifth.
    const band = "1080:400:0:1100";
    expect(maxLuma(out, 1.2, band)).toBeGreaterThan(200);
    expect(maxLuma(out, 2.7, band)).toBeLessThan(120); // after the cue: dark-blue clip only
  }, 240_000);
});
