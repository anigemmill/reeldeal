/*
  Beat sync: move each cut onto a beat of the music.

  Scenes keep their order, footage and in-points; only their lengths change. Each cut goes
  to the beat nearest to where it already is, among the beats of the chosen grid (every
  beat, every 2nd, or every 4th, i.e. once a bar in 4/4), and only where:
    - the scene stays long enough to read its on-screen text (and at least 0.5 s), and
    - the clip has enough footage after its in-point (text cards can stretch freely).
  A cut with no beat that fits stays where it is, and is reported.
*/
export type SyncScene = { duration_seconds: number; on_screen_text: string | null; asset_id: string | null; source_in_seconds: number | null };
export type BeatGrid = 1 | 2 | 4;

/** Seconds needed to read on-screen text (about 3 words a second, at least 1.5 s). */
export function readSeconds(text: string | null | undefined) {
  if (!text?.trim()) return 0;
  return Math.max(1.5, Math.ceil((text.trim().split(/\s+/).length / 3 + 0.5) * 2) / 2);
}

/** The grid whose spacing is closest (in ratio) to the typical scene length. */
export function autoGrid(scenes: { duration_seconds: number }[], beatPeriod: number): BeatGrid {
  const sorted = scenes.map((s) => s.duration_seconds).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 2;
  const options: BeatGrid[] = [1, 2, 4];
  return options.reduce((best, g) => (Math.abs(Math.log((g * beatPeriod) / median)) < Math.abs(Math.log((best * beatPeriod) / median)) ? g : best), 1 as BeatGrid);
}

export function beatSync(
  scenes: SyncScene[],
  /**
   * ALL beats of the track, shifted onto the finished video's timeline (track beat minus the
   * music's start point; earlier beats are negative). The grid counts from the track's first
   * beat, so "every 4th" stays on the same beats of the song wherever the music starts.
   */
  beats: number[],
  opts: { grid: BeatGrid; clipSeconds: (assetId: string) => number | null },
): { durations: number[]; moved: number; unchanged: number[]; notes: string[] } {
  const grid = beats.filter((t, k) => k % opts.grid === 0 && t > 0.05);
  const durations: number[] = [];
  const unchanged: number[] = [];
  const notes: string[] = [];
  let t = 0;
  let moved = 0;
  scenes.forEach((s, i) => {
    const min = Math.max(0.5, readSeconds(s.on_screen_text));
    const clip = s.asset_id ? opts.clipSeconds(s.asset_id) : null;
    const max = s.asset_id ? Math.min(60, clip === null ? s.duration_seconds : clip - (s.source_in_seconds ?? 0)) : 60;
    const target = t + s.duration_seconds;
    let best: number | null = null;
    for (const b of grid) {
      if (b - t < min - 1e-6 || b - t > max + 1e-6) continue;
      if (best === null || Math.abs(b - target) < Math.abs(best - target)) best = b;
    }
    if (best === null) {
      unchanged.push(i + 1);
      const clipTooShort = Boolean(s.asset_id) && grid.some((b) => b - t >= min - 1e-6);
      notes.push(`Scene ${i + 1}: no beat fits${clipTooShort ? " (the clip is too short to reach the next beat)" : ""}, so its cut stays where it is`);
      durations.push(s.duration_seconds);
    } else {
      // Storyboards store lengths to the hundredth of a second.
      const d = Math.round((best - t) * 100) / 100;
      if (Math.abs(d - s.duration_seconds) > 0.001) moved++;
      durations.push(d);
    }
    t += durations[i]!;
  });
  return { durations, moved, unchanged, notes };
}
