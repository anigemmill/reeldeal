/*
  Captions (shared by the server, the renderer and the Studio preview).

  Caption text is kept per CLIP, in that clip's own time ("tracks", keyed by media id),
  built from the clip's transcript. A scene shows the part of its clip's track that falls
  inside its window (source_in .. source_in + duration). So trimming, re-ordering, beat sync
  and AI revisions never put captions out of step, and an edited word stays edited.
*/
export type Word = { start: number; end: number; text: string };
export type Cue = { start: number; end: number; text: string };
export type CaptionStyle = "bold" | "boxed" | "minimal";
export type CaptionPosition = "bottom" | "middle";
export type Captions = { enabled: boolean; style: CaptionStyle; position: CaptionPosition; tracks: Record<string, Cue[]> };
export type CaptionScene = { duration_seconds: number; asset_id: string | null; source_in_seconds: number | null };

export const CAPTION_LIMITS = { maxChars: 32, maxSeconds: 3, pause: 0.6, cueText: 120 } as const;

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Group transcript words into short, readable cues (one line on a phone, at most ~3 s). */
export function buildCues(words: Word[], opts: { maxChars?: number; maxSeconds?: number; pause?: number } = {}): Cue[] {
  const maxChars = opts.maxChars ?? CAPTION_LIMITS.maxChars;
  const maxSeconds = opts.maxSeconds ?? CAPTION_LIMITS.maxSeconds;
  const pause = opts.pause ?? CAPTION_LIMITS.pause;
  const cues: Cue[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (cur.length) cues.push({ start: r3(cur[0]!.start), end: r3(cur[cur.length - 1]!.end), text: cur.map((w) => w.text).join(" ") });
    cur = [];
  };
  for (const raw of words) {
    const w = { ...raw, text: raw.text.trim() };
    if (!w.text || !(w.end >= w.start)) continue;
    const prev = cur[cur.length - 1];
    if (prev) {
      const text = cur.map((x) => x.text).join(" ");
      const tooLong = text.length + 1 + w.text.length > maxChars;
      const tooSlow = w.end - cur[0]!.start > maxSeconds;
      const gap = w.start - prev.end > pause;
      const sentence = /[.?!…]$/.test(prev.text) || (/[,;:]$/.test(prev.text) && text.length > maxChars / 2);
      if (tooLong || tooSlow || gap || sentence) flush();
    }
    cur.push(w);
  }
  flush();
  return cues;
}

/** Start time of each scene on the finished video (scenes keep their storyboard length). */
export function sceneStarts(scenes: { duration_seconds: number }[]) {
  const out: number[] = [];
  let t = 0;
  for (const s of scenes) {
    out.push(r3(t));
    t += s.duration_seconds;
  }
  return out;
}

/** Captions on the finished video's timeline. Cues shorter than 0.25 s after cutting are dropped. */
export function timelineCues(scenes: CaptionScene[], tracks: Record<string, Cue[]>): Cue[] {
  const starts = sceneStarts(scenes);
  const out: Cue[] = [];
  scenes.forEach((s, i) => {
    if (!s.asset_id) return;
    const inT = s.source_in_seconds ?? 0;
    const outT = inT + s.duration_seconds;
    for (const c of tracks[s.asset_id] ?? []) {
      const a = Math.max(c.start, inT);
      const b = Math.min(c.end, outT);
      if (b - a < 0.25 || !c.text.trim()) continue;
      out.push({ start: r3(starts[i]! + a - inT), end: r3(starts[i]! + b - inT), text: c.text.trim() });
    }
  });
  return out.sort((x, y) => x.start - y.start);
}

/** The cue showing at time t (timeline seconds), if any. */
export const cueAt = (cues: Cue[], t: number) => cues.find((c) => t >= c.start && t < c.end) ?? null;

const srtTime = (t: number) => {
  const ms = Math.max(0, Math.round(t * 1000));
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3_600_000))}:${p(Math.floor(ms / 60_000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};

/** SubRip text (for platforms that take a caption file instead of burnt-in captions). */
export function toSrt(cues: Cue[]) {
  return cues.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`).join("\n");
}
