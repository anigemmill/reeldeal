import { writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { Captions, Cue } from "@/lib/audio/captions";
import type { Soundtrack } from "../services/audio";
import { defaultFont, run, type MediaTools } from "./ffmpeg";

/*
  Final render pass: music bed and burnt-in captions over the joined scenes.

  Music: the track from its start point (looped if the video is longer), a short fade in,
  a 1.5 s fade out at the end, at the chosen volume. Clip sound is kept as is ("keep"),
  dipped under the music only while the clip has sound of its own ("duck": sidechain
  compression, so music lifts again in quiet moments), or replaced ("mute"). A limiter
  stops the mix clipping.
  Captions: an ASS subtitle file (libass), sized for the frame, in the brand font, kept
  clear of the platforms' UI on vertical video.
*/
export type CaptionLayout = { size: number; marginV: number; marginH: number };

export function captionLayout(w: number, h: number, position: Captions["position"]): CaptionLayout {
  const vertical = h > w;
  const size = Math.round(h * (vertical ? 0.04 : w > h ? 0.058 : 0.05));
  // Reels/TikTok put buttons and the caption over the bottom fifth of a vertical video.
  const marginV = position === "middle" ? 0 : Math.round(h * (vertical ? 0.2 : 0.08));
  return { size, marginV, marginH: Math.round(w * 0.08) };
}

const assTime = (t: number) => {
  const cs = Math.max(0, Math.round(t * 100));
  return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, "0")}:${String(Math.floor(cs / 100) % 60).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
};
/** ASS colours are &HAABBGGRR (alpha 00 = opaque). */
const assColour = (hex: string, alpha = 0) => `&H${alpha.toString(16).padStart(2, "0").toUpperCase()}${hex.slice(4, 6)}${hex.slice(2, 4)}${hex.slice(0, 2)}`.toUpperCase();
/** Caption text can't open override blocks or escape sequences. */
const assText = (s: string) => s.replace(/[{}]/g, "").replace(/\\/g, "/").replace(/\r?\n/g, "\\N");

export function toAss(cues: Cue[], o: { w: number; h: number; style: Captions["style"]; position: Captions["position"]; font: string; brandHex: string; textHex: string }) {
  const L = captionLayout(o.w, o.h, o.position);
  const align = o.position === "middle" ? 5 : 2;
  // BorderStyle 1 = outline + shadow, 3 = opaque box (BackColour).
  const style = {
    bold: { bold: -1, size: L.size, primary: assColour("FFFFFF"), outlineColour: assColour("000000"), back: assColour("000000", 0x80), border: 1, outline: Math.max(2, Math.round(L.size * 0.08)), shadow: 0 },
    boxed: { bold: -1, size: L.size, primary: assColour(o.textHex), outlineColour: assColour(o.brandHex, 0x18), back: assColour(o.brandHex, 0x18), border: 3, outline: Math.round(L.size * 0.25), shadow: 0 },
    minimal: { bold: 0, size: Math.round(L.size * 0.85), primary: assColour("FFFFFF"), outlineColour: assColour("000000", 0x60), back: assColour("000000", 0x90), border: 1, outline: 1, shadow: Math.max(1, Math.round(L.size * 0.04)) },
  }[o.style];
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${o.w}`,
    `PlayResY: ${o.h}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Caption,${o.font},${style.size},${style.primary},${style.primary},${style.outlineColour},${style.back},${style.bold},0,0,0,100,100,0,0,${style.border},${style.outline},${style.shadow},${align},${L.marginH},${L.marginH},${L.marginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...cues.map((c) => `Dialogue: 0,${assTime(c.start)},${assTime(c.end)},Caption,,0,0,0,,${assText(c.text)}`),
    "",
  ].join("\n");
}

/** Escape a path for use inside a filtergraph option value. */
const filterPath = (p: string) => `'${p.replace(/\\/g, "\\\\").replace(/'/g, "'\\''").replace(/:/g, "\\:")}'`;

export async function finishPass(
  tools: MediaTools,
  o: {
    input: string;
    out: string;
    duration: number;
    workDir: string;
    tag: string;
    preset: string;
    music: { path: string; soundtrack: Soundtrack } | null;
    captions: { cues: Cue[]; style: Captions["style"]; position: Captions["position"]; w: number; h: number; brandHex: string; textHex: string } | null;
    videoEncode: string[];
    audioEncode: string[];
  },
) {
  const D = o.duration.toFixed(3);
  const inputs = ["-i", o.input];
  const filters: string[] = [];
  let vMap = "0:v";
  let aMap = "0:a";

  if (o.captions?.cues.length) {
    const fontFile = defaultFont();
    const font = fontFile?.includes("Inter") ? "Inter" : "DejaVu Sans";
    const assFile = join(o.workDir, `${o.tag}-captions.ass`);
    await writeFile(assFile, toAss(o.captions.cues, { ...o.captions, font }));
    filters.push(`[0:v]ass=filename=${filterPath(assFile)}${fontFile ? `:fontsdir=${filterPath(dirname(fontFile))}` : ""}[v]`);
    vMap = "[v]";
  }

  if (o.music) {
    const m = o.music.soundtrack;
    inputs.push("-stream_loop", "-1", "-ss", String(m.start_seconds), "-i", o.music.path);
    const fadeOut = Math.min(1.5, o.duration / 4);
    filters.push(
      `[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=duration=${D},asetpts=PTS-STARTPTS,afade=t=in:d=0.15,afade=t=out:st=${(o.duration - fadeOut).toFixed(3)}:d=${fadeOut.toFixed(3)},volume=${m.volume}[music]`,
    );
    if (m.clip_audio === "mute") filters.push("[music]alimiter=limit=0.95[a]");
    else if (m.clip_audio === "keep") filters.push("[0:a][music]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[a]");
    else filters.push("[0:a]asplit=2[clip][key];[music][key]sidechaincompress=threshold=0.02:ratio=6:attack=30:release=500:makeup=1[ducked];[clip][ducked]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[a]");
    aMap = "[a]";
  }

  const args = ["-hide_banner", "-loglevel", "error", ...inputs];
  if (filters.length) args.push("-filter_complex", filters.join(";"));
  args.push("-map", vMap, "-map", aMap, "-t", D);
  args.push(...(vMap === "0:v" ? ["-c:v", "copy"] : ["-preset", o.preset, ...o.videoEncode]));
  args.push(...(aMap === "0:a" ? ["-c:a", "copy"] : o.audioEncode));
  args.push("-movflags", "+faststart", "-y", o.out);
  await run(tools.ffmpeg, args, { timeoutMs: 20 * 60_000 });
  return basename(o.out);
}
