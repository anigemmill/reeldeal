/*
  Beat tracking for music beds (pure TypeScript, no native dependencies).

  1. Onset strength: log-magnitude spectral flux (1024-point FFT, hop 256 at 22.05 kHz,
     about 11.6 ms per frame), with the local mean removed.
  2. Tempo: autocorrelation of the onset envelope between 60 and 200 BPM, weighted by a
     log-normal prior centred on 120 BPM (the usual octave-error guard).
  3. Beats: dynamic-programming beat tracker (Ellis 2007): each beat is placed where the
     onset strength is high AND the gap to the previous beat is close to the tempo.

  Good on music with a clear pulse (pop, dance, acoustic strum). Free-time music (ambient
  pads, solo piano rubato) gives low confidence; callers should say so rather than snap
  cuts to a beat that isn't there.
*/
export const BEAT_SAMPLE_RATE = 22050;
const N = 1024;
const HOP = 256;

export type Rhythm = {
  bpm: number;
  /** Beat times in seconds from the start of the track. */
  beats: number[];
  /** 0–1: how clearly periodic the onsets are. Below ~0.25 the beat is unreliable. */
  confidence: number;
  method: string;
};

function fftMagnitudes(frame: Float64Array, re: Float64Array, im: Float64Array, out: Float64Array) {
  const n = frame.length;
  re.set(frame);
  im.fill(0);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const t = re[i]!;
      re[i] = re[j]!;
      re[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b]! * cr - im[b]! * ci;
        const ti = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - tr;
        im[b] = im[a]! - ti;
        re[a] = re[a]! + tr;
        im[a] = im[a]! + ti;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
  for (let k = 0; k < out.length; k++) out[k] = Math.hypot(re[k]!, im[k]!);
}

/** Onset strength per frame; frame t is centred at t * HOP samples. */
export function onsetEnvelope(samples: Float32Array): Float64Array {
  const frames = Math.max(0, Math.floor(samples.length / HOP));
  const env = new Float64Array(frames);
  const win = new Float64Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const frame = new Float64Array(N);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  let prev = new Float64Array(N / 2);
  let cur = new Float64Array(N / 2);
  for (let t = 0; t < frames; t++) {
    const start = t * HOP - N / 2;
    for (let i = 0; i < N; i++) {
      const s = start + i;
      frame[i] = s >= 0 && s < samples.length ? samples[s]! * win[i]! : 0;
    }
    fftMagnitudes(frame, re, im, cur);
    let flux = 0;
    for (let k = 0; k < cur.length; k++) {
      cur[k] = Math.log1p(100 * cur[k]!);
      if (t > 0) flux += Math.max(0, cur[k]! - prev[k]!);
    }
    env[t] = flux;
    [prev, cur] = [cur, prev];
  }
  // Remove the local mean (about 0.37 s) so loud passages don't dominate, then normalise.
  const w = 16;
  const out = new Float64Array(frames);
  let sum = 0;
  for (let t = 0; t < frames + w; t++) {
    if (t < frames) sum += env[t]!;
    if (t - 2 * w - 1 >= 0) sum -= env[t - 2 * w - 1]!;
    const c = t - w;
    if (c >= 0 && c < frames) {
      const lo = Math.max(0, c - w);
      const hi = Math.min(frames - 1, c + w);
      out[c] = Math.max(0, env[c]! - sum / (hi - lo + 1));
    }
  }
  let sd = 0;
  for (const v of out) sd += v * v;
  sd = Math.sqrt(sd / Math.max(1, frames)) || 1;
  for (let t = 0; t < frames; t++) out[t] = out[t]! / sd;
  return out;
}

const fps = BEAT_SAMPLE_RATE / HOP;

export function estimateTempo(env: Float64Array): { period: number; bpm: number; confidence: number } {
  const minLag = Math.floor((60 / 200) * fps);
  const maxLag = Math.ceil((60 / 60) * fps);
  const ac = new Float64Array(maxLag + 2);
  for (let lag = 0; lag <= maxLag + 1; lag++) {
    let s = 0;
    for (let t = lag; t < env.length; t++) s += env[t]! * env[t - lag]!;
    ac[lag] = s / Math.max(1, env.length - lag);
  }
  let best = minLag;
  let bestScore = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = (60 * fps) / lag;
    const prior = Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2);
    // Reward lags whose double also lines up (a real pulse repeats).
    const score = (ac[lag]! + 0.5 * (ac[Math.min(maxLag + 1, lag * 2)] ?? 0)) * prior;
    if (score > bestScore) {
      bestScore = score;
      best = lag;
    }
  }
  // Parabolic refinement around the peak.
  const [a, b, c] = [ac[best - 1] ?? ac[best]!, ac[best]!, ac[best + 1] ?? ac[best]!];
  const denom = a - 2 * b + c;
  const period = denom < 0 ? best + (0.5 * (a - c)) / denom : best;
  // Confidence: Pearson correlation of the envelope with itself one beat later.
  let mean = 0;
  for (const v of env) mean += v;
  mean /= env.length;
  const lag = Math.round(period);
  let num = 0;
  let den = 0;
  for (let t = 0; t < env.length; t++) {
    const d = env[t]! - mean;
    den += d * d;
    if (t >= lag) num += d * (env[t - lag]! - mean);
  }
  const confidence = den > 0 ? Math.max(0, Math.min(1, num / den)) : 0;
  return { period, bpm: Math.round(((60 * fps) / period) * 10) / 10, confidence: Math.round(confidence * 100) / 100 };
}

export function trackBeats(env: Float64Array, period: number, tightness = 100): number[] {
  const n = env.length;
  if (!n || !(period > 0)) return [];
  const score = new Float64Array(n);
  const back = new Int32Array(n).fill(-1);
  const lo = Math.round(period / 2);
  const hi = Math.round(period * 2);
  for (let t = 0; t < n; t++) {
    let bestPrev = -1;
    let bestVal = 0;
    for (let prev = t - hi; prev <= t - lo; prev++) {
      if (prev < 0) continue;
      const v = score[prev]! - tightness * Math.log((t - prev) / period) ** 2;
      if (bestPrev < 0 || v > bestVal) {
        bestVal = v;
        bestPrev = prev;
      }
    }
    score[t] = env[t]! + (bestPrev >= 0 ? Math.max(0, bestVal) : 0);
    back[t] = bestPrev >= 0 && bestVal > 0 ? bestPrev : -1;
  }
  // Start from the best-scoring frame in the last period, then follow the chain back.
  let t = n - 1;
  for (let k = Math.max(0, n - Math.round(period)); k < n; k++) if (score[k]! > score[t]!) t = k;
  const beats: number[] = [];
  while (t >= 0) {
    beats.push(t);
    t = back[t]!;
  }
  return beats.reverse();
}

/** Tempo and beat times of a mono track sampled at BEAT_SAMPLE_RATE. */
export function analyseRhythm(samples: Float32Array): Rhythm {
  const env = onsetEnvelope(samples);
  const method = "spectral-flux onsets, autocorrelation tempo, dynamic-programming beat tracking";
  if (env.length < fps * 4) return { bpm: 0, beats: [], confidence: 0, method };
  const { period, bpm, confidence } = estimateTempo(env);
  const beats = trackBeats(env, period).map((f) => Math.round(((f * HOP) / BEAT_SAMPLE_RATE) * 1000) / 1000);
  return { bpm, beats, confidence, method };
}
