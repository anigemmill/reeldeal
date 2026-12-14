import { beforeAll, describe, expect, it } from "vitest";
import { createMockProvider, type GenerateRequest } from "../ai/provider";
import type { Ctx } from "../context";
import type { AppError } from "../errors";
import { createTestPlatform } from "../testing";
import { createWorker } from "../workers/runner";
import { generateStoryboard } from "./creative";
import { requestAnalysis } from "./media";
import { getProject } from "./projects";
import { applyTemplate, listTemplates, templateDetails } from "./templates";

/*
  Templates against the demo workspaces (real migrations, RLS and analysed footage):
  Lakeside Lodge (Creator) has seven clips, Harbour Café (Starter) three.
*/
let t: Awaited<ReturnType<typeof createTestPlatform>>;
let aroha: Ctx, cleo: Ctx, dev: Ctx;
const err = async (p: Promise<unknown>) => (await p.catch((e) => e)) as AppError;
const prompts: GenerateRequest<unknown>[] = [];

beforeAll(async () => {
  t = await createTestPlatform({
    ai: createMockProvider((req) => {
      prompts.push(req);
      return { title: "From the template", format: "9:16", scenes: [{ scene_number: 1, duration_seconds: 3, purpose: "hook", on_screen_text: "Hi", voiceover: null, visual_description: "x", asset_id: null, source_in_seconds: null, transition: "cut", audio_notes: null }] };
    }),
  });
  aroha = await t.ctxFor(t.demo.tokens.aroha_owner_full);
  cleo = await t.ctxFor(t.demo.tokens.cleo_viewer_read);
  dev = await t.ctxFor(t.demo.tokens.dev_harbour_full);
  // Analyse the footage without AI descriptions (consent is off): tags, titles and scenes only.
  for (const m of t.demo.media) await requestAnalysis(m.org === "a" ? aroha : dev, m.id);
  while (await createWorker({ ...t.p, ai: null }).runOnce()) {}
}, 240_000);

describe("templates", () => {
  it("lists the catalogue with what the plan includes", async () => {
    const r = await listTemplates(aroha);
    expect(r.plan.template_tier).toBe("standard");
    expect(r.templates.length).toBeGreaterThanOrEqual(18);
    expect(r.templates.every((x) => x.available)).toBe(true);
    expect((await listTemplates(aroha, { industry: "food" })).templates.map((x) => x.id)).toContain("menu-reveal");
    expect((await listTemplates(aroha, { query: "monday" })).templates.map((x) => x.id)).toEqual(["weekday-weekend"]);
  });

  it("previews how the library covers a template, with prefilled values", async () => {
    const d = await templateDetails(aroha, { template_id: "pov-arrival", project_id: t.demo.ids.projectA });
    expect(d.prefill).toMatchObject({ business: "Lakeside Lodge", cta: "Book now" });
    expect(d.format).toBe("9:16");
    expect(d.library.clips).toBe(7);
    expect(d.library.footage_shots).toBe(4);
    expect(d.library.missing).toBe(0);
    expect(d.library.good).toBeGreaterThanOrEqual(3);
    expect(d.library.slots[4]).toMatchObject({ role: "Call to action", match: "card", clip: null });
  });

  it("asks for required values before applying", async () => {
    const e = await err(applyTemplate(aroha, { template_id: "three-things", values: { place: "Rotorua" } }));
    expect(e.code).toBe("invalid_input");
    expect(e.details?.missing_fields).toEqual(["thing1", "thing2", "thing3"]);
  });

  it("builds a storyboard in a new project from the library", async () => {
    const r = await applyTemplate(aroha, { template_id: "pov-arrival", project_name: "Arrival reel", brand_id: t.demo.ids.brandA, values: { place: "Rotorua" } });
    expect(r.version).toBe(1);
    expect(r.renderable).toBe(true);
    expect(r.scenes[0].on_screen_text).toBe("POV: you just arrived in Rotorua");
    expect(r.scenes.at(-1)).toMatchObject({ on_screen_text: "Book now · Lakeside Lodge", asset_id: null });
    expect(r.scenes.slice(0, 4).every((s) => s.asset_id)).toBe(true);
    // No two scenes use the same seconds of the same clip.
    const spans = r.scenes.filter((s) => s.asset_id).map((s) => [s.asset_id, s.source_in_seconds!, s.source_in_seconds! + s.duration_seconds] as const);
    for (const [i, a] of spans.entries()) for (const b of spans.slice(i + 1)) if (a[0] === b[0]) expect(a[2] <= b[1] || b[2] <= a[1]).toBe(true);
    const p = await getProject(aroha, r.project_id);
    expect(p).toMatchObject({ name: "Arrival reel", status: "ready_to_render", formats: ["9:16"], brand: { id: t.demo.ids.brandA } });
    expect(p.storyboard?.title).toBe("POV: you just arrived");
  });

  it("adds a version to an existing project and marks the shots it can't fill", async () => {
    const one = t.demo.media.find((m) => m.title.startsWith("Kayaker"))!.id;
    const r = await applyTemplate(aroha, { template_id: "slow-down", project_id: t.demo.ids.projectA, values: { place: "Rotorua" }, media_ids: [one] });
    expect(r.version).toBeGreaterThan(0);
    expect(r.library.missing).toBeGreaterThan(0);
    expect(r.scenes.some((s) => s.visual_description?.startsWith("Needs footage:"))).toBe(true);
    expect(r.renderable).toBe(false);
    expect(r.notes.join(" ")).toMatch(/need footage you don't have yet/);
    expect(new Set(r.scenes.map((s) => s.asset_id).filter(Boolean))).toEqual(new Set([one]));
  });

  it("only uses the workspace's own footage", async () => {
    const r = await applyTemplate(dev, { template_id: "quick-highlights", values: {} });
    const mine = new Set(t.demo.media.filter((m) => m.org === "b").map((m) => m.id));
    expect(r.scenes.filter((s) => s.asset_id).every((s) => mine.has(s.asset_id!))).toBe(true);
    expect(r.values.business).toBe("Harbour Café");
  });

  it("keeps paid templates for paid plans, and viewers can't apply", async () => {
    await t.p.db.system((sql) => sql.query("update public.organisations set plan_id = 'free' where id = $1", [t.demo.ids.orgB]));
    try {
      const list = await listTemplates(dev);
      expect(list.templates.find((x) => x.id === "menu-reveal")?.available).toBe(false);
      expect(list.templates.find((x) => x.id === "pov-arrival")?.available).toBe(true);
      expect((await err(applyTemplate(dev, { template_id: "menu-reveal", values: {} }))).code).toBe("forbidden");
    } finally {
      await t.p.db.system((sql) => sql.query("update public.organisations set plan_id = 'starter' where id = $1", [t.demo.ids.orgB]));
    }
    expect((await err(applyTemplate(cleo, { template_id: "pov-arrival", values: { place: "Rotorua" } }))).code).toBe("forbidden");
    expect((await err(applyTemplate(aroha, { template_id: "nope" }))).code).toBe("not_found");
    expect((await err(applyTemplate(aroha, { template_id: "room-reveal", format: "16:9", values: { room: "x" } }))).code).toBe("invalid_input");
  });

  it("gives the AI storyboard writer the recipe", async () => {
    await generateStoryboard(aroha, { project_id: t.demo.ids.projectA, template_id: "three-things", template_values: { place: "Rotorua" } });
    const sys = prompts.at(-1)!.system;
    expect(sys).toContain('Follow the "3 things to do" template');
    expect(sys).toContain('On-screen text: "3 things to do in Rotorua"');
    expect(sys).toContain('On-screen text: "1. {thing1}"');
    expect(sys).toMatch(/14-second 9:16/);
  });
});
