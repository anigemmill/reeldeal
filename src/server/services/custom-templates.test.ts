import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type { Ctx } from "../context";
import type { AppError } from "../errors";
import { createTestPlatform } from "../testing";
import {
  archiveCustomTemplate,
  draftFromStoryboard,
  getCustomTemplate,
  listCustomTemplates,
  restoreCustomTemplate,
  saveCustomTemplate,
  saveStoryboardAsTemplate,
} from "./custom-templates";
import { applyTemplate, listTemplates, templateDetails } from "./templates";

/*
  Custom templates against the demo workspaces (real migrations and RLS):
  Lakeside Lodge is on Creator (5 custom templates, no brand lock), Harbour Café on Starter
  (none). Aroha owns Lakeside, Ben edits, Cleo views; Dev owns Harbour Café.
*/
let t: Awaited<ReturnType<typeof createTestPlatform>>;
let aroha: Ctx, ben: Ctx, cleo: Ctx, dev: Ctx;
let storyboardId: string;
const err = async (p: Promise<unknown>) => (await p.catch((e) => e)) as AppError;
const setPlan = (plan: string) => t.p.db.system((sql) => sql.query("update public.organisations set plan_id = $2 where id = $1", [t.demo.ids.orgA, plan]));
const clipsA = () => t.demo.media.filter((m) => m.org === "a");

beforeAll(async () => {
  t = await createTestPlatform({ clips: 4 });
  aroha = await t.ctxFor(t.demo.tokens.aroha_owner_full);
  ben = await t.ctxFor(t.demo.tokens.ben_editor_no_render);
  cleo = await t.ctxFor(t.demo.tokens.cleo_viewer_read);
  dev = await t.ctxFor(t.demo.tokens.dev_harbour_full);
  const kayak = clipsA().find((m) => m.title.startsWith("Kayaker"))!;
  const valley = clipsA().find((m) => m.title.startsWith("Geothermal"))!;
  await t.p.db.system(async (sql) => {
    // Footage as if analysed: ready, with a length and a described scene.
    await sql.query("update public.media_assets set status = 'ready', duration_seconds = 8 where org_id = $1", [t.demo.ids.orgA]);
    await sql.query(
      "insert into public.media_analysis (media_id, org_id, technical, scenes) values ($1, $2, '{}', $3::text::jsonb)",
      [valley.id, t.demo.ids.orgA, JSON.stringify([{ start: 0, end: 8, description: "Steam drifting over the hot pools at dawn" }])],
    );
    const scenes = [
      { scene_number: 1, duration_seconds: 2.7, purpose: "Hook", on_screen_text: "Mornings at Lakeside Lodge", voiceover: null, visual_description: "Steam", asset_id: valley.id, source_in_seconds: 1, transition: "cut", audio_notes: null },
      { scene_number: 2, duration_seconds: 3, purpose: "Activity", on_screen_text: null, voiceover: null, visual_description: "Kayak on the lake", asset_id: kayak.id, source_in_seconds: 0, transition: "dissolve", audio_notes: null },
      { scene_number: 3, duration_seconds: 2, purpose: null, on_screen_text: null, voiceover: null, visual_description: "Needs footage: A guest relaxing in a hot pool", asset_id: null, source_in_seconds: null, transition: "cut", audio_notes: null },
      { scene_number: 4, duration_seconds: 2.5, purpose: "Call to action", on_screen_text: "Book direct · Lakeside Lodge", voiceover: null, visual_description: null, asset_id: null, source_in_seconds: null, transition: "fade", audio_notes: null },
    ];
    storyboardId = randomUUID();
    await sql.query(
      `insert into public.storyboards (id, org_id, project_id, version, title, format, total_duration_seconds, scenes, source, captions)
       values ($1, $2, $3, 1, 'Lakeside mornings', '9:16', 10.2, $4::text::jsonb, 'client', $5::text::jsonb)`,
      [storyboardId, t.demo.ids.orgA, t.demo.ids.projectA, JSON.stringify(scenes), JSON.stringify({ enabled: true, style: "boxed", position: "middle", tracks: {} })],
    );
  });
}, 120_000);

describe("custom templates", () => {
  let id: string;

  it("drafts a template from a storyboard without saving anything", async () => {
    const d = await draftFromStoryboard(aroha, { project_id: t.demo.ids.projectA });
    expect(d.valid).toBe(true);
    expect(d.source).toMatchObject({ storyboard_id: storyboardId, version: 1, brand_name: "Lakeside Lodge" });
    expect(d.definition.fields).toEqual([expect.objectContaining({ key: "business", prefill: "brand.name", required: true })]);
    const [hook, activity, missing, cta] = d.definition.slots;
    expect(hook).toMatchObject({ role: "Hook", seconds: 2.5, want: "Steam drifting over the hot pools at dawn", text: "Mornings at {business}", transition: "cut" });
    expect(hook.keywords).toEqual(expect.arrayContaining(["geothermal", "steam"]));
    expect(activity).toMatchObject({ want: "Kayak on the lake", text: null, transition: "dissolve" });
    expect(activity.keywords).toContain("kayak");
    expect(missing).toMatchObject({ role: "Scene 3", want: "A guest relaxing in a hot pool" });
    expect(cta).toMatchObject({ want: null, keywords: [], text: "Book direct · {business}" });
    expect(d.definition).toMatchObject({ name: "Lakeside mornings", formats: ["9:16"], captions: { style: "boxed", position: "middle" } });
    expect((await listCustomTemplates(aroha)).templates).toEqual([]);
  });

  it("is for editors on plans that include custom templates", async () => {
    const d = await draftFromStoryboard(aroha, { project_id: t.demo.ids.projectA });
    expect((await err(saveCustomTemplate(cleo, { definition: d.definition }))).code).toBe("forbidden");
    expect((await err(saveStoryboardAsTemplate(dev, { project_id: t.demo.ids.projectB }))).code).toBe("not_found"); // no storyboard yet
    const harbour = await err(saveCustomTemplate(dev, { definition: d.definition }));
    expect(harbour).toMatchObject({ code: "forbidden" });
    expect(harbour.message).toMatch(/Creator plan/);
    // Another workspace's project can't be the source.
    expect((await err(draftFromStoryboard(dev, { project_id: t.demo.ids.projectA }))).code).toBe("not_found");
  });

  it("saves, shows it first in this workspace's gallery only, and applies it", async () => {
    const d = await draftFromStoryboard(ben, { project_id: t.demo.ids.projectA });
    const saved = await saveCustomTemplate(ben, { definition: { ...d.definition, id: "sneaky", kind: "trend", tier: "standard" }, source_project_id: t.demo.ids.projectA });
    id = saved.id;
    expect(id).toMatch(/^custom-[0-9a-f-]{36}$/);
    expect(saved).toMatchObject({ name: "Lakeside mornings", status: "active", version: 1, valid: true, brand: null, source_project_id: t.demo.ids.projectA });
    expect(saved.definition).not.toHaveProperty("id");

    const gallery = await listTemplates(cleo);
    expect(gallery.plan).toMatchObject({ custom_templates: 5, brand_locked_templates: false });
    expect(gallery.templates[0]).toMatchObject({ id, kind: "custom", available: true, custom: { brand_id: null } });
    expect((await listTemplates(dev)).templates.map((x) => x.id)).not.toContain(id);
    expect((await err(templateDetails(dev, { template_id: id }))).code).toBe("not_found");
    expect((await err(getCustomTemplate(dev, id))).code).toBe("not_found");

    const details = await templateDetails(aroha, { template_id: id });
    expect(details.prefill).toEqual({ business: "Lakeside Lodge" });
    const r = await applyTemplate(aroha, { template_id: id, project_name: "Mornings again", brand_id: t.demo.ids.brandA });
    expect(r.template).toMatchObject({ id, kind: "custom", version: 1 });
    expect(r.scenes[0].on_screen_text).toBe("Mornings at Lakeside Lodge");
    expect(r.scenes[3].on_screen_text).toBe("Book direct · Lakeside Lodge");
    expect(r.scenes[0].asset_id).toBe(clipsA().find((m) => m.title.startsWith("Geothermal"))!.id);
  });

  it("keeps versions when edited", async () => {
    const before = await getCustomTemplate(aroha, id);
    const edited = await saveCustomTemplate(aroha, { template_id: id, definition: { ...before.definition, name: "Lakeside mornings v2" } });
    expect(edited).toMatchObject({ name: "Lakeside mornings v2", version: 2, versions: 2 });
    const bad = await err(saveCustomTemplate(aroha, { template_id: id, definition: { ...before.definition, slots: [] } }));
    expect(bad.code).toBe("invalid_input");
    expect((await getCustomTemplate(aroha, id)).version).toBe(2);
    const rows = await t.p.db.asUser(t.demo.ids.aroha, (sql) => sql.query<{ version: number }>("select version from public.org_template_versions order by version"));
    expect(rows.map((x) => x.version)).toEqual([1, 2]);
  });

  it("holds to the plan's allowance; archiving frees a place", async () => {
    const d = (await draftFromStoryboard(aroha, { project_id: t.demo.ids.projectA })).definition;
    for (let k = 2; k <= 5; k++) await saveCustomTemplate(aroha, { definition: { ...d, name: `Copy ${k}` } });
    const full = await err(saveCustomTemplate(aroha, { definition: { ...d, name: "One too many" } }));
    expect(full.code).toBe("conflict");
    expect(full.message).toMatch(/5 custom templates/);
    await archiveCustomTemplate(ben, id);
    expect((await listTemplates(aroha)).templates.map((x) => x.id)).not.toContain(id);
    const sixth = await saveCustomTemplate(aroha, { definition: { ...d, name: "Sixth" } });
    expect((await err(restoreCustomTemplate(aroha, id))).code).toBe("conflict");
    await archiveCustomTemplate(aroha, sixth.id);
    expect(await restoreCustomTemplate(aroha, id)).toMatchObject({ status: "active" });
    const all = await listCustomTemplates(aroha, { include_archived: true });
    expect(all.allowance).toMatchObject({ used: 5, limit: 5, brand_lock: false });
    expect(all.templates).toHaveLength(6);
    expect((await err(archiveCustomTemplate(cleo, id))).code).toBe("forbidden");
  });

  it("locks a template to a brand on Business and up", async () => {
    const brandC = randomUUID();
    await t.p.db.system((sql) => sql.query("insert into public.brand_profiles (id, org_id, name) values ($1, $2, 'Lakeside Spa')", [brandC, t.demo.ids.orgA]));
    const before = await getCustomTemplate(aroha, id);
    expect((await err(saveCustomTemplate(aroha, { template_id: id, definition: before.definition, brand_id: brandC }))).message).toMatch(/Business plan/);
    await setPlan("business");
    try {
      const locked = await saveCustomTemplate(aroha, { template_id: id, definition: before.definition, brand_id: brandC });
      expect(locked.brand).toEqual({ id: brandC, name: "Lakeside Spa" });
      expect((await listTemplates(aroha)).templates.find((x) => x.id === id)?.custom).toMatchObject({ brand_id: brandC, brand_name: "Lakeside Spa" });
      // Lakeside Lodge's project is another brand.
      expect((await err(applyTemplate(aroha, { template_id: id, project_id: t.demo.ids.projectA }))).message).toMatch(/locked to Lakeside Spa/);
      expect((await err(applyTemplate(aroha, { template_id: id, project_name: "x", brand_id: t.demo.ids.brandA }))).message).toMatch(/locked to Lakeside Spa/);
      expect((await templateDetails(aroha, { template_id: id })).prefill).toEqual({ business: "Lakeside Spa" });
      const r = await applyTemplate(aroha, { template_id: id, project_name: "Spa mornings" });
      expect(r.scenes[0].on_screen_text).toBe("Mornings at Lakeside Spa");
      expect((await t.p.db.system((sql) => sql.query<{ brand_id: string }>("select brand_id from public.projects where id = $1", [r.project_id])))[0].brand_id).toBe(brandC);
      // No limit on Business.
      expect((await listCustomTemplates(aroha)).allowance.limit).toBeNull();
      // MCP: one step, locked to the project's brand.
      const quick = await saveStoryboardAsTemplate(aroha, { project_id: t.demo.ids.projectA, name: "Quick one", lock_to_brand: true });
      expect(quick).toMatchObject({ name: "Quick one", brand: { id: t.demo.ids.brandA } });
    } finally {
      await setPlan("creator");
    }
  });

  it("keeps templates saved but unusable after a downgrade", async () => {
    await setPlan("starter");
    try {
      const entry = (await listTemplates(aroha)).templates.find((x) => x.id === id);
      expect(entry?.available).toBe(false);
      expect((await err(applyTemplate(aroha, { template_id: id, project_name: "Nope" }))).message).toMatch(/Creator plan/);
      expect((await listCustomTemplates(aroha)).templates.length).toBeGreaterThan(0);
    } finally {
      await setPlan("creator");
    }
  });

  it("can't be written around the app, or deleted", async () => {
    const asCleo = await err(t.p.db.asUser(t.demo.ids.cleo, (sql) => sql.query("insert into public.org_templates (org_id, name) values ($1, 'x')", [t.demo.ids.orgA])));
    expect(String(asCleo.message ?? asCleo)).toMatch(/row-level security/);
    const intoOther = await err(t.p.db.asUser(t.demo.ids.dev, (sql) => sql.query("insert into public.org_templates (org_id, name) values ($1, 'x')", [t.demo.ids.orgA])));
    expect(String(intoOther.message ?? intoOther)).toMatch(/row-level security/);
    const del = await err(t.p.db.asUser(t.demo.ids.aroha, (sql) => sql.query("delete from public.org_templates")));
    expect(String(del.message ?? del)).toMatch(/permission denied/);
    const change = await err(t.p.db.asUser(t.demo.ids.aroha, (sql) => sql.query("update public.org_template_versions set definition = '{}'")));
    expect(String(change.message ?? change)).toMatch(/permission denied/);
    const seen = await t.p.db.asUser(t.demo.ids.dev, (sql) => sql.query("select * from public.org_templates"));
    expect(seen).toEqual([]);
  });
});
