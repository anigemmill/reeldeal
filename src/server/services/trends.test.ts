import { beforeAll, describe, expect, it } from "vitest";
import { getTemplate } from "@/lib/templates/catalogue";
import { createMockProvider } from "../ai/provider";
import type { Ctx } from "../context";
import type { AppError } from "../errors";
import { createTestPlatform } from "../testing";
import { applyTemplate, listTemplates, templateDetails } from "./templates";
import { draftTrendTemplate, isStaff, listTrendTemplates, publishTrendTemplate, retireTrendTemplate, saveTrendTemplate } from "./trends";

/*
  Trend drops: staff draft, publish, renew and retire trend templates; everyone else sees
  only live ones. Aroha (Lakeside Lodge) is made staff here; Dev (Harbour Café) is not.
*/
let t: Awaited<ReturnType<typeof createTestPlatform>>;
let staff: Ctx, dev: Ctx;
const err = async (p: Promise<unknown>) => (await p.catch((e) => e)) as AppError;

const DRAFT = {
  id: "Slow Reveal Pan!",
  name: "Slow reveal",
  summary: "Hide the view, then pan to reveal it.",
  description: "Starts close on a detail, pans slowly to the full view, then a text card.",
  industries: ["accommodation", "attractions"],
  goals: ["awareness"],
  formats: ["9:16"],
  cut_grid: "4",
  music_mood: "Slow build",
  bpm_min: 70,
  bpm_max: 95,
  caption_style: "minimal",
  caption_position: "bottom",
  note: null,
  fields: [
    { key: "place", label: "Place", example: "Rotorua", help: null, required: true, max: 24, default: null, is_business_name: false },
    { key: "business", label: "Business name", example: "Lakeside Lodge", help: null, required: true, max: 30, default: null, is_business_name: true },
    { key: "cta", label: "Call to action", example: "Book now", help: null, required: true, max: 24, default: "Book now", is_business_name: false },
  ],
  slots: [
    { role: "Tease", seconds: 3, want: "A close detail", keywords: ["detail", "close-up", "hands"], text: "Wait for it…", fallback: null, transition: "cut" },
    { role: "Reveal", seconds: 4, want: "The full view", keywords: ["view", "landscape", "wide"], text: "{place}", fallback: null, transition: "dissolve" },
    { role: "Call to action", seconds: 2.5, want: null, keywords: [], text: "{cta} · {business}", fallback: null, transition: "fade" },
  ],
};

beforeAll(async () => {
  t = await createTestPlatform({ clips: 0, ai: createMockProvider(() => DRAFT) });
  staff = await t.ctxFor(t.demo.tokens.aroha_owner_full);
  dev = await t.ctxFor(t.demo.tokens.dev_harbour_full);
  await t.p.db.system((sql) => sql.query("insert into public.platform_staff (user_id, note) values ($1, 'test')", [t.demo.ids.aroha]));
}, 120_000);

const definition = () => ({ ...getTemplate("pov-arrival")!, id: "pov-first-time", name: "POV: first time here" });
const ids = async (ctx: Ctx) => (await listTemplates(ctx)).templates.map((x) => x.id);

describe("trend drops", () => {
  it("is staff-only", async () => {
    expect(await isStaff(staff)).toBe(true);
    expect(await isStaff(dev)).toBe(false);
    expect((await err(listTrendTemplates(dev))).code).toBe("forbidden");
    expect((await err(saveTrendTemplate(dev, { definition: definition() }))).code).toBe("forbidden");
    expect((await err(draftTrendTemplate(dev, { notes: "A trend where people reveal a view slowly." }))).code).toBe("forbidden");
  });

  it("saves drafts that nobody else sees, and rejects bad definitions", async () => {
    const d = await saveTrendTemplate(staff, { definition: definition(), example_links: ["https://www.instagram.com/reel/example/"] });
    expect(d).toMatchObject({ id: "pov-first-time", state: "draft", version: 1, valid: true });
    expect((await ids(dev))).not.toContain("pov-first-time");
    expect((await ids(staff))).not.toContain("pov-first-time"); // the gallery shows live templates only, even to staff
    expect((await err(templateDetails(dev, { template_id: "pov-first-time" }))).code).toBe("not_found");
    const rows = await t.p.db.asUser(t.demo.ids.dev, (sql) => sql.query("select * from public.template_versions where template_id = 'pov-first-time'"));
    expect(rows).toEqual([]);

    const bad = await err(saveTrendTemplate(staff, { definition: { ...definition(), slots: [] } }));
    expect(bad.code).toBe("invalid_input");
    expect((bad.details?.issues as string[]).join(" ")).toMatch(/slots/);
    expect((await err(saveTrendTemplate(staff, { definition: { ...definition(), id: "pov-arrival" } }))).message).toMatch(/built-in/);
    expect((await err(saveTrendTemplate(staff, { definition: definition(), example_links: ["http://insecure.example"] }))).code).toBe("invalid_input");
  });

  it("publishes for six weeks, labelled, first in the gallery, usable by everyone", async () => {
    const p = await publishTrendTemplate(staff, { id: "pov-first-time" });
    expect(p.state).toBe("live");
    const weeks = (new Date(p.retire_after!).getTime() - Date.now()) / (7 * 86400_000);
    expect(weeks).toBeGreaterThan(5.9);
    expect(weeks).toBeLessThan(6.1);
    const list = await listTemplates(dev);
    expect(list.templates[0]).toMatchObject({ id: "pov-first-time", trend: { example_links: ["https://www.instagram.com/reel/example/"] } });
    const applied = await applyTemplate(dev, { template_id: "pov-first-time", values: { place: "Tauranga" } });
    expect(applied.template).toMatchObject({ id: "pov-first-time", kind: "trend" });
    expect(applied.scenes[0].on_screen_text).toBe("POV: you just arrived in Tauranga");
  });

  it("puts a new version live straight away", async () => {
    const v2 = await saveTrendTemplate(staff, { definition: { ...definition(), name: "POV: first visit" } });
    expect(v2).toMatchObject({ version: 2, versions: 2, state: "live" });
    expect(v2.note).toMatch(/live/);
    expect((await listTemplates(dev)).templates[0].name).toBe("POV: first visit");
  });

  it("drops out of the gallery after its date, and renewing brings it back with its first date", async () => {
    const first = (await listTrendTemplates(staff)).templates[0].trend_added_at;
    await t.p.db.system((sql) => sql.query("update public.templates set retire_after = now() - interval '1 day' where id = 'pov-first-time'"));
    expect(await ids(dev)).not.toContain("pov-first-time");
    expect((await err(applyTemplate(dev, { template_id: "pov-first-time", values: { place: "x" } }))).code).toBe("not_found");
    expect((await listTrendTemplates(staff)).templates[0].state).toBe("expired");
    const renewed = await publishTrendTemplate(staff, { id: "pov-first-time", weeks: 2 });
    expect(renewed).toMatchObject({ state: "live", trend_added_at: first });
    expect(await ids(dev)).toContain("pov-first-time");
  });

  it("retires", async () => {
    expect((await retireTrendTemplate(staff, "pov-first-time")).state).toBe("retired");
    expect(await ids(dev)).not.toContain("pov-first-time");
    expect((await err(retireTrendTemplate(staff, "nope"))).code).toBe("not_found");
  });

  it("drafts a definition from the curator's notes with AI, without saving it", async () => {
    const r = await draftTrendTemplate(staff, { notes: "Creators film a close detail, wait, then pan slowly to a huge view; text says 'wait for it'." });
    expect(r.valid, r.issues.join("; ")).toBe(true);
    expect(r.definition).toMatchObject({ id: "slow-reveal-pan", kind: "trend", tier: "standard", cut_grid: 4, music: { bpm: [70, 95] } });
    expect(r.definition.fields[1]).toMatchObject({ key: "business", prefill: "brand.name" });
    expect((await listTrendTemplates(staff)).templates.map((x) => x.id)).not.toContain("slow-reveal-pan");
    const saved = await saveTrendTemplate(staff, { definition: r.definition });
    expect(saved).toMatchObject({ id: "slow-reveal-pan", state: "draft", valid: true });
  });
});
