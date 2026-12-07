import { describe, expect, it } from "vitest";
import { analyseRhythm, BEAT_SAMPLE_RATE } from "./beats";

/** Seeded uniform noise in [-1, 1] (mulberry32). */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}

/** A drum-like click track: decaying noise bursts on every beat, accented on the bar, plus quiet noise. */
function clickTrack(bpm: number, seconds: number, offset = 0.25, seed = 7) {
  const rand = random(seed);
  const out = new Float32Array(Math.round(seconds * BEAT_SAMPLE_RATE));
  for (let i = 0; i < out.length; i++) out[i] = 0.02 * rand();
  const beats: number[] = [];
  for (let k = 0, t = offset; t < seconds - 0.1; k++, t = offset + (k * 60) / bpm) {
    beats.push(t);
    const start = Math.round(t * BEAT_SAMPLE_RATE);
    const amp = k % 4 === 0 ? 0.9 : 0.6;
    for (let i = 0; i < 1500 && start + i < out.length; i++) out[start + i]! += amp * Math.exp(-i / 250) * rand();
  }
  return { samples: out, beats };
}

const nearest = (xs: number[], t: number) => xs.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a), Infinity);

describe("beat tracking", () => {
  for (const bpm of [92, 120, 128, 150]) {
    it(`finds the tempo and beats of a ${bpm} BPM click track`, () => {
      const { samples, beats } = clickTrack(bpm, 20);
      const r = analyseRhythm(samples);
      expect(Math.abs(r.bpm - bpm)).toBeLessThan(2);
      expect(r.confidence).toBeGreaterThan(0.25);
      // Every detected beat (after the first second) sits within 25 ms of a real one.
      const inner = r.beats.filter((t) => t > 1 && t < 19);
      expect(inner.length).toBeGreaterThan(((bpm / 60) * 18) * 0.9);
      for (const t of inner) expect(Math.abs(nearest(beats, t) - t)).toBeLessThan(0.025);
    });
  }

  it("reports low confidence for steady noise with no pulse", () => {
    const rand = random(3);
    const noise = new Float32Array(BEAT_SAMPLE_RATE * 15).map(() => rand() * 0.2);
    expect(analyseRhythm(noise).confidence).toBeLessThan(0.25);
  });

  it("returns no beats for a clip too short to judge", () => {
    expect(analyseRhythm(new Float32Array(BEAT_SAMPLE_RATE)).beats).toEqual([]);
  });
});
