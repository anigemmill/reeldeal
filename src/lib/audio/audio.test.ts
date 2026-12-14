import { describe, expect, it } from "vitest";
import { autoGrid, beatSync, readSeconds } from "./beat-sync";
import { buildCues, timelineCues, toSrt } from "./captions";

const beatsAt = (bpm: number, seconds: number, offset = 0) => Array.from({ length: Math.floor(((seconds - offset) * bpm) / 60) + 1 }, (_, k) => Math.round((offset + (k * 60) / bpm) * 1000) / 1000);

describe("beat sync", () => {
  const clip = () => 20;
  it("moves every cut onto the nearest bar line", () => {
    const beats = beatsAt(120, 30); // a beat every 0.5 s, a bar every 2 s
    const scenes = [2.3, 1.7, 3.1, 2.2].map((d) => ({ duration_seconds: d, on_screen_text: null, asset_id: "a", source_in_seconds: 0 }));
    const r = beatSync(scenes, beats, { grid: 4, clipSeconds: clip });
    const ends = r.durations.reduce<number[]>((acc, d) => [...acc, (acc.at(-1) ?? 0) + d], []);
    for (const e of ends) expect(e % 2).toBeCloseTo(0, 5);
    expect(r.unchanged).toEqual([]);
  });

  it("never cuts on-screen text short or runs past the end of a clip", () => {
    const beats = beatsAt(120, 30);
    const r = beatSync(
      [
        { duration_seconds: 1.6, on_screen_text: "Stay three nights and save twenty percent", asset_id: null, source_in_seconds: null },
        { duration_seconds: 1.9, on_screen_text: null, asset_id: "short", source_in_seconds: 0.5 },
      ],
      beats,
      { grid: 2, clipSeconds: (id) => (id === "short" ? 2.2 : 20) },
    );
    expect(r.durations[0]).toBeGreaterThanOrEqual(readSeconds("Stay three nights and save twenty percent"));
    expect(r.durations[1]).toBeLessThanOrEqual(1.7);
  });

  it("leaves a cut alone when no beat fits, and says so", () => {
    const r = beatSync([{ duration_seconds: 1, on_screen_text: null, asset_id: "tiny", source_in_seconds: 0 }], [3, 6], { grid: 1, clipSeconds: () => 1.2 });
    expect(r.durations).toEqual([1]);
    expect(r.notes[0]).toMatch(/too short/);
  });

  it("picks a grid close to the typical scene length", () => {
    expect(autoGrid([{ duration_seconds: 2 }, { duration_seconds: 2.2 }], 0.5)).toBe(4);
    expect(autoGrid([{ duration_seconds: 0.6 }], 0.5)).toBe(1);
  });
});

describe("captions", () => {
  const words = "Welcome to the lake. We open at nine every morning, and the water is calm"
    .split(" ")
    .map((text, i) => ({ start: i * 0.4, end: i * 0.4 + 0.35, text }));

  it("splits speech into short cues at sentence ends", () => {
    const cues = buildCues(words);
    expect(cues[0]!.text).toBe("Welcome to the lake.");
    for (const c of cues) {
      expect(c.text.length).toBeLessThanOrEqual(32);
      expect(c.end - c.start).toBeLessThanOrEqual(3.01);
    }
    expect(cues.map((c) => c.text).join(" ")).toBe(words.map((w) => w.text).join(" "));
  });

  it("places a clip's captions where its scene sits on the finished video", () => {
    const tracks = { a: [{ start: 4, end: 5.5, text: "From the clip" }], b: [{ start: 0, end: 1, text: "Other clip" }] };
    const cues = timelineCues(
      [
        { duration_seconds: 2, asset_id: null, source_in_seconds: null },
        { duration_seconds: 2, asset_id: "a", source_in_seconds: 3.5 }, // shows clip a 3.5–5.5 from t=2
        { duration_seconds: 1, asset_id: "b", source_in_seconds: 0.9 }, // only 0.1 s of b's cue: dropped
      ],
      tracks,
    );
    expect(cues).toEqual([{ start: 2.5, end: 4, text: "From the clip" }]);
  });

  it("writes SubRip", () => {
    expect(toSrt([{ start: 61.5, end: 63, text: "Hi" }])).toBe("1\n00:01:01,500 --> 00:01:03,000\nHi\n");
  });
});
