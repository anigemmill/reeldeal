import { describe, expect, it } from "vitest";
import { readSeconds } from "@/lib/audio/beat-sync";
import { getPlans } from "@/lib/pricing";
import { CATALOGUE, getTemplate } from "./catalogue";
import { cleanValues, missingFields, slotText, Template, totalSeconds } from "./schema";

describe("template catalogue", () => {
  it("every template is valid", () => {
    for (const t of CATALOGUE) {
      const r = Template.safeParse(t);
      expect(r.success, `${t.id}: ${r.error?.issues.map((i) => i.message).join("; ")}`).toBe(true);
    }
  });

  it("has about 20 evergreen templates with unique ids, basic ones for Free", () => {
    expect(CATALOGUE.length).toBeGreaterThanOrEqual(18);
    expect(new Set(CATALOGUE.map((t) => t.id)).size).toBe(CATALOGUE.length);
    expect(CATALOGUE.filter((t) => t.tier === "basic").length).toBeGreaterThanOrEqual(5);
    expect(CATALOGUE.every((t) => t.kind === "evergreen")).toBe(true);
  });

  it("keeps lengths short-video friendly", () => {
    for (const t of CATALOGUE) {
      expect(totalSeconds(t), t.id).toBeGreaterThanOrEqual(8);
      expect(totalSeconds(t), t.id).toBeLessThanOrEqual(30);
    }
  });

  it("gives every text enough time to read, even with the longest examples filled in", () => {
    for (const t of CATALOGUE) {
      const values = cleanValues(t, Object.fromEntries(t.fields.map((f) => [f.key, f.default ?? f.example])));
      expect(missingFields(t, values), t.id).toEqual([]);
      for (const s of t.slots) {
        const text = slotText(s, values);
        expect(s.seconds, `${t.id} ${s.role}: "${text}"`).toBeGreaterThanOrEqual(Math.min(readSeconds(text), 4));
      }
    }
  });

  it("every plan has a template tier", () => {
    for (const p of getPlans()) expect(p.templateTier, p.id).toBeDefined();
  });
});

describe("filling text", () => {
  const t = getTemplate("seasonal-promo")!;

  it("uses the fallback when an optional value is empty, and never leaves a placeholder", () => {
    const values = cleanValues(t, { season: "  Winter ", business: "Lakeside Lodge", offer: "", cta: "Book now", stray: "x" });
    expect(values).toEqual({ season: "Winter", business: "Lakeside Lodge", cta: "Book now" });
    const texts = t.slots.map((s) => slotText(s, values));
    expect(texts[0]).toBe("Winter at Lakeside Lodge");
    expect(texts[3]).toBeNull();
    expect(texts.join(" ")).not.toMatch(/[{}]/);
  });

  it("lists required fields that are missing and trims values to their maximum", () => {
    expect(missingFields(t, cleanValues(t, { business: "X" })).map((f) => f.key)).toEqual(["season", "cta"]);
    expect(cleanValues(t, { season: "A very long season name indeed" }).season.length).toBeLessThanOrEqual(16);
  });
});
