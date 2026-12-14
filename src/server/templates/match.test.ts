import { describe, expect, it } from "vitest";
import type { TemplateSlot } from "@/lib/templates/schema";
import { keywordEvidence, matchFootage, type Footage } from "./match";

const slot = (keywords: string[], seconds = 2, want: string | null = "x"): TemplateSlot => ({ role: "r", seconds, want, keywords, text: want ? null : "Card", transition: "cut" });
const clip = (id: string, o: Partial<Footage> = {}): Footage => ({
  id, title: id, description: null, summary: null, tags: [], duration: 6, orientation: "landscape", quality: 60, in_project: false, segments: [{ start: 0, end: 6 }], ...o,
});

describe("keywordEvidence", () => {
  it("weighs tags over scene descriptions over titles, on whole words", () => {
    const f = clip("a", { tags: ["Kayak"], title: "Morning on the lake", segments: [{ start: 0, end: 6, description: "Steam over hot pools" }] });
    const ev = keywordEvidence(["kayak", "steam", "lake", "ake"], f, f.segments[0]);
    expect(ev.matched).toEqual(["kayak", "steam", "lake"]);
    expect(ev.score).toBe(3 + 2.5 + 1.5);
  });

  it("matches plurals and multi-word tags", () => {
    const f = clip("a", { tags: ["golden hour", "guests"] });
    expect(keywordEvidence(["golden hour", "guest"], f, f.segments[0]).matched).toEqual(["golden hour", "guest"]);
  });
});

describe("matchFootage", () => {
  it("puts the best-matching clip in each slot, cards stay cards", () => {
    const lib = [clip("food", { tags: ["food", "plate"] }), clip("lake", { tags: ["lake", "landscape"] }), clip("kayak", { tags: ["kayak", "activity"] })];
    const m = matchFootage([slot(["landscape", "lake"]), slot(["activity", "kayak"]), slot(["food"]), slot([], 2, null)], lib, { format: "16:9" });
    expect(m.map((x) => ("asset_id" in x ? x.asset_id : x.match))).toEqual(["lake", "kayak", "food", "card"]);
    expect(m.slice(0, 3).every((x) => x.match === "good")).toBe(true);
  });

  it("never reuses the same seconds of a clip; a long clip can serve two slots", () => {
    const m = matchFootage([slot(["lake"], 3), slot(["lake"], 3), slot(["lake"], 3)], [clip("lake", { tags: ["lake"], duration: 7, segments: [{ start: 0, end: 7 }] })], { format: "9:16" });
    expect(m[0]).toMatchObject({ asset_id: "lake", source_in_seconds: 0 });
    expect(m[1]).toMatchObject({ asset_id: "lake", source_in_seconds: 3 });
    expect(m[2].match).toBe("missing");
  });

  it("uses a stand-in when nothing matches, and says so", () => {
    const m = matchFootage([slot(["food"])], [clip("lake", { tags: ["lake"] })], { format: "9:16" });
    expect(m[0]).toMatchObject({ match: "loose", asset_id: "lake", matched: [] });
  });

  it("prefers project clips, the right orientation and scenes that fit without crossing a cut", () => {
    const lib = [
      clip("wide", { tags: ["view"], orientation: "landscape" }),
      clip("tall", { tags: ["view"], orientation: "portrait" }),
      clip("cut", { tags: ["view"], orientation: "portrait", in_project: true, segments: [{ start: 0, end: 1 }, { start: 1, end: 6, description: "view of the bay" }] }),
    ];
    const [m] = matchFootage([slot(["view"], 2)], lib, { format: "9:16" });
    expect(m).toMatchObject({ asset_id: "cut", source_in_seconds: 1 });
  });

  it("uses all of a clip that is shorter than the slot", () => {
    const [m] = matchFootage([slot(["lake"], 4)], [clip("short", { tags: ["lake"], duration: 2.5, segments: [{ start: 0, end: 2.5 }] })], { format: "9:16" });
    expect(m).toMatchObject({ asset_id: "short", seconds: 2.5, shortened: true });
  });

  it("leaves slots empty when the library is empty", () => {
    expect(matchFootage([slot(["lake"])], [], { format: "9:16" })[0].match).toBe("missing");
  });
});
