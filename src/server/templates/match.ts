import type { TemplateSlot } from "@/lib/templates/schema";

/*
  Footage matching for templates. Pure: given the template's slots and the organisation's
  analysed clips, pick a clip and an in-point for each footage slot.

  Evidence used (all from the customer's own data): their tags and the AI tags, titles,
  descriptions, the AI summary and per-scene descriptions from analysis, orientation,
  the quality score, and whether the clip is attached to the project.

  - "good": the clip matches the slot's keywords.
  - "loose": nothing matched, so the best unused clip stands in; the customer is told.
  - "missing": no usable footage left; the scene is left empty for them to fill.
  Two slots never share the same seconds of the same clip.
*/

export type FootageSegment = { start: number; end: number; description?: string | null };
export type Footage = {
  id: string;
  title: string;
  description: string | null;
  summary: string | null;
  tags: string[];
  duration: number;
  orientation: string | null;
  quality: number | null;
  in_project: boolean;
  segments: FootageSegment[];
};

export type SlotMatch =
  | { slot: number; match: "card" }
  | { slot: number; match: "missing" }
  | { slot: number; match: "good" | "loose"; asset_id: string; title: string; source_in_seconds: number; seconds: number; matched: string[]; shortened: boolean };

const wordRe = (w: string) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?([^a-z0-9]|$)`);

/** Keywords the clip (and this scene of it) shows evidence of, with a score. */
export function keywordEvidence(keywords: string[], f: Footage, seg: FootageSegment) {
  const tags = f.tags.map((t) => t.toLowerCase());
  const assetText = [f.title, f.description, f.summary].filter(Boolean).join(" ").toLowerCase();
  const sceneText = (seg.description ?? "").toLowerCase();
  const matched: string[] = [];
  let score = 0;
  for (const raw of keywords) {
    const k = raw.toLowerCase();
    const re = wordRe(k);
    const inTag = tags.some((t) => t === k || re.test(t) || (t.length >= 4 && wordRe(t).test(k)));
    const hit = inTag ? 3 : re.test(sceneText) ? 2.5 : re.test(assetText) ? 1.5 : 0;
    if (hit) {
      matched.push(k);
      score += hit;
    }
  }
  return { score: Math.min(score, 9), matched };
}

function orientationFit(format: string, orientation: string | null) {
  if (!orientation) return 0;
  if (format === "9:16" || format === "4:5") return orientation === "portrait" ? 1 : orientation === "square" ? 0.5 : 0;
  if (format === "16:9") return orientation === "landscape" ? 1 : 0;
  return 0.5;
}

type Interval = [number, number];
const overlaps = (a: Interval, used: Interval[]) => used.some(([s, e]) => a[0] < e - 1e-6 && a[1] > s + 1e-6);

/** Earliest free window of `seconds` starting in this scene, or a shorter whole-clip use. */
function placeIn(f: Footage, seg: FootageSegment, seconds: number, used: Interval[]) {
  const starts = [seg.start, ...used.map(([, e]) => e).filter((e) => e >= seg.start && e < seg.end)].sort((a, b) => a - b);
  for (const t of starts) {
    const w: Interval = [t, t + seconds];
    if (w[1] <= f.duration + 1e-6 && !overlaps(w, used)) return { start: round(t), seconds, crossesCut: w[1] > seg.end + 0.05, shortened: false };
  }
  // The clip is shorter than the slot: use all of it (at least a second), if it's free.
  if (f.duration < seconds && f.duration >= 1 && !used.length) return { start: 0, seconds: Math.floor(f.duration * 10) / 10, crossesCut: false, shortened: true };
  return null;
}

const round = (n: number) => Math.round(n * 100) / 100;

export function matchFootage(slots: TemplateSlot[], footage: Footage[], opts: { format: string }): SlotMatch[] {
  const used = new Map<string, Interval[]>();
  const result: SlotMatch[] = slots.map((s, i) => (s.want === null ? { slot: i, match: "card" } : { slot: i, match: "missing" }));
  const open = new Set(slots.map((s, i) => (s.want === null ? -1 : i)).filter((i) => i >= 0));
  const evidence = new Map<string, ReturnType<typeof keywordEvidence>>();

  while (open.size) {
    let best: { slot: number; f: Footage; start: number; seconds: number; score: number; kw: number; matched: string[]; shortened: boolean } | null = null;
    for (const i of open) {
      const slot = slots[i];
      for (const f of footage) {
        const u = used.get(f.id) ?? [];
        const segs = f.segments.length ? f.segments : [{ start: 0, end: f.duration }];
        for (const [k, seg] of segs.entries()) {
          const place = placeIn(f, seg, slot.seconds, u);
          if (!place) continue;
          const key = `${i}:${f.id}:${k}`;
          const ev = evidence.get(key) ?? keywordEvidence(slot.keywords, f, seg);
          evidence.set(key, ev);
          const score =
            ev.score +
            orientationFit(opts.format, f.orientation) +
            (f.quality ?? 50) / 100 +
            (f.in_project ? 1.5 : 0) -
            u.length * 3 -
            (place.crossesCut ? 1 : 0) -
            (place.shortened ? 2 : 0) -
            i * 0.001; // ties go to earlier slots
          if (!best || score > best.score) best = { slot: i, f, start: place.start, seconds: place.seconds, score, kw: ev.score, matched: ev.matched, shortened: place.shortened };
        }
      }
    }
    if (!best) break; // no free footage left: the rest stay missing
    open.delete(best.slot);
    used.set(best.f.id, [...(used.get(best.f.id) ?? []), [best.start, best.start + best.seconds]]);
    result[best.slot] = {
      slot: best.slot,
      match: best.kw >= 2.5 ? "good" : "loose",
      asset_id: best.f.id,
      title: best.f.title,
      source_in_seconds: best.start,
      seconds: best.seconds,
      matched: best.matched,
      shortened: best.shortened,
    };
  }
  return result;
}
