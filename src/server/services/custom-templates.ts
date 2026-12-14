import { z } from "zod";
import { GOALS, INDUSTRIES, placeholders, TEMPLATE_FORMATS, Template, totalSeconds, type TemplateField, type TemplateSlot } from "@/lib/templates/schema";
import { asUser, iso, type Ctx } from "../context";
import { requireRole, requireScope } from "../auth/principal";
import type { Sql } from "../db/types";
import { AppError, forbidden, invalid, notFound, parseInput } from "../errors";
import type { Soundtrack } from "./audio";
import { loadProject, type Scene } from "./projects";
import { customId, customUuid, orgPlan } from "./templates";

/*
  Custom templates (docs/templates-plan.md, phase T3): a workspace's own recipes, usually
  saved from one of its storyboards. They use the same format and engine as Reeldeal's
  templates, show in the workspace's gallery as "Yours", and are applied the same way
  (filled from the library, no AI, not charged).

  - Plan allowance: config/pricing.json `customTemplates` counts ACTIVE templates (0 = none,
    null = no limit). Archiving frees a place. Checked under a per-workspace lock.
  - Brand lock (`brandLockedTemplates`, Business and up): the template always makes videos
    for one brand profile.
  - Editors and up create, edit, archive and restore; everyone in the workspace can see and
    (with editor rights) use them. RLS enforces the same in the database.
  - Saving a template from a storyboard copies the scenes' structure: footage wanted (from
    the clip's analysis), timing, text and transitions. The business name in the text
    becomes a field, so the template works for the next video too. Nothing is invented.
*/

type Row = {
  id: string; name: string; status: "active" | "archived"; current_version: number; brand_id: string | null; brand_name: string | null;
  source_project_id: string | null; updated_at: string; created_at: string; definition: Record<string, unknown>; versions: number;
};

const SELECT = `select t.id, t.name, t.status, t.current_version, t.brand_id, b.name as brand_name, t.source_project_id, t.updated_at, t.created_at, v.definition,
                       (select count(*)::int from public.org_template_versions x where x.template_id = t.id) as versions
                  from public.org_templates t
                  join public.org_template_versions v on v.template_id = t.id and v.version = t.current_version
                  left join public.brand_profiles b on b.id = t.brand_id and b.org_id = t.org_id`;

function present(r: Row) {
  const parsed = Template.safeParse({ ...r.definition, id: customId(r.id), version: r.current_version, kind: "custom", tier: "basic" });
  return {
    id: customId(r.id),
    name: r.name,
    status: r.status,
    version: r.current_version,
    versions: r.versions,
    brand: r.brand_id ? { id: r.brand_id, name: r.brand_name } : null,
    source_project_id: r.source_project_id,
    created_at: iso(r.created_at),
    updated_at: iso(r.updated_at),
    definition: r.definition,
    valid: parsed.success,
    duration_seconds: parsed.success ? totalSeconds(parsed.data) : null,
    scenes: parsed.success ? parsed.data.slots.length : null,
  };
}

async function loadOne(sql: Sql, orgId: string, id: string) {
  const uuid = customUuid(id) ?? (/^[0-9a-f-]{36}$/.test(id) ? id : null);
  if (!uuid) throw notFound("Template");
  const [r] = await sql.query<Row>(`${SELECT} where t.org_id = $1 and t.id = $2`, [orgId, uuid]);
  if (!r) throw notFound("Template");
  return r;
}

const activeCount = async (sql: Sql, orgId: string) =>
  (await sql.query<{ n: number }>("select count(*)::int as n from public.org_templates where org_id = $1 and status = 'active'", [orgId]))[0].n;

/** Take the per-workspace lock, then refuse if another active template would pass the plan's allowance. */
async function checkAllowance(sql: Sql, orgId: string) {
  await sql.query("select pg_advisory_xact_lock(hashtext($1))", [`org_templates:${orgId}`]);
  const plan = await orgPlan(sql, orgId);
  if (plan.customLimit === 0) throw forbidden(`Custom templates are on the Creator plan and up. Your ${plan.planName} plan includes Reeldeal's templates.`);
  if (plan.customLimit !== null && (await activeCount(sql, orgId)) >= plan.customLimit) {
    throw new AppError("conflict", `Your ${plan.planName} plan includes ${plan.customLimit} custom template${plan.customLimit === 1 ? "" : "s"}. Archive one you no longer use, or upgrade for more.`);
  }
  return plan;
}

async function checkBrand(sql: Sql, orgId: string, brandId: string | null) {
  if (!brandId) return;
  const plan = await orgPlan(sql, orgId);
  if (!plan.brandLock) throw forbidden(`Brand-locked templates are on the Business plan and up. Your ${plan.planName} plan can save templates for any brand.`);
  const [b] = await sql.query("select 1 from public.brand_profiles where org_id = $1 and id = $2", [orgId, brandId]);
  if (!b) throw notFound("Brand profile");
}

/** Validate a definition for a custom template: the id, version, kind and tier are the row's. */
function checkDefinition(raw: Record<string, unknown>, uuid: string, version: number) {
  const r = Template.safeParse({ ...raw, id: customId(uuid), version, kind: "custom", tier: "basic" });
  if (!r.success) throw invalid("The template has problems.", { issues: r.error.issues.map((x) => `${x.path.join(".") || "template"}: ${x.message}`) });
  return r.data;
}

/* ---- list ------------------------------------------------------------------ */

export const ListCustomInput = z.object({ include_archived: z.boolean().default(false) });

export async function listCustomTemplates(ctx: Ctx, raw: z.input<typeof ListCustomInput> = {}) {
  const i = parseInput(ListCustomInput, raw);
  return asUser(ctx, async (sql) => {
    const plan = await orgPlan(sql, ctx.principal.orgId);
    const rows = await sql.query<Row>(`${SELECT} where t.org_id = $1 ${i.include_archived ? "" : "and t.status = 'active'"} order by t.status, t.updated_at desc`, [ctx.principal.orgId]);
    return {
      allowance: { used: rows.filter((r) => r.status === "active").length, limit: plan.customLimit, brand_lock: plan.brandLock, plan: plan.planName },
      templates: rows.map(present),
    };
  });
}

export async function getCustomTemplate(ctx: Ctx, id: string) {
  return asUser(ctx, async (sql) => present(await loadOne(sql, ctx.principal.orgId, id)));
}

/* ---- draft from a storyboard (saves nothing) ---------------------------------------- */

export const DraftFromStoryboardInput = z.object({
  project_id: z.uuid(),
  /** Leave out for the latest version. */
  storyboard_id: z.uuid().optional(),
});

const STOP = new Set("a an and are at be by for from in into is it its of on or our the their them they this to with your you we near over under very just some".split(" "));
const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

type Clip = { id: string; title: string; tags: string[]; ai_tags: string[]; segments: { start: number; end: number; description?: string }[] | null; summary: string | null };

function keywordsFor(c: Clip | undefined, want: string | null): string[] {
  const words = [...(c?.tags ?? []), ...(c?.ai_tags ?? [])].map((w) => w.toLowerCase().trim());
  for (const w of `${want ?? ""} ${c?.title ?? ""}`.toLowerCase().split(/[^a-z0-9-]+/)) if (w.length >= 4 && !STOP.has(w)) words.push(w);
  return [...new Set(words.filter((w) => w.length >= 2 && w.length <= 30))].slice(0, 12);
}

/**
 * A template definition built from a storyboard, for the person to check and edit before
 * saving. Footage scenes describe what the clip shows (its analysis at that point), so the
 * template finds similar shots next time; the brand name in the text becomes a field.
 */
export async function draftFromStoryboard(ctx: Ctx, raw: z.input<typeof DraftFromStoryboardInput>) {
  const i = parseInput(DraftFromStoryboardInput, raw);
  return asUser(ctx, async (sql) => {
    const project = await loadProject(sql, ctx.principal.orgId, i.project_id);
    const [sb] = await sql.query<{ id: string; version: number; title: string; format: string; scenes: Scene[]; soundtrack: Soundtrack | null; captions: { style: string; position: string } | null }>(
      `select id, version, title, format, scenes, soundtrack, captions from public.storyboards
        where org_id = $1 and project_id = $2 ${i.storyboard_id ? "and id = $3" : ""} order by version desc limit 1`,
      i.storyboard_id ? [ctx.principal.orgId, project.id, i.storyboard_id] : [ctx.principal.orgId, project.id],
    );
    if (!sb) throw notFound("Storyboard");
    if (sb.scenes.length < 2) throw invalid("A template needs at least 2 scenes. Add another scene in Studio first.");
    if (sb.scenes.length > 12) throw invalid(`Templates can have up to 12 scenes; this storyboard has ${sb.scenes.length}. Combine some scenes, or save a shorter version.`);

    const ids = [...new Set(sb.scenes.map((s) => s.asset_id).filter((x): x is string => Boolean(x)))];
    const clips = ids.length
      ? await sql.query<Clip>(
          `select m.id, m.title, m.tags, m.ai_tags, a.scenes as segments, a.summary
             from public.media_assets m
             left join lateral (select ma.scenes, ma.ai ->> 'summary' as summary from public.media_analysis ma where ma.media_id = m.id order by ma.created_at desc limit 1) a on true
            where m.org_id = $1 and m.id = any($2::uuid[])`,
          [ctx.principal.orgId, ids],
        )
      : [];
    const brandName = (project.brand_name as string | null) ?? (await sql.query<{ name: string }>("select name from public.organisations where id = $1", [ctx.principal.orgId]))[0]?.name ?? null;

    // The business name becomes a {business} field, if it fits every scene's text at its full length.
    const nameRe = brandName && brandName.length >= 2 ? new RegExp(escapeRe(brandName), "gi") : null;
    const texts = sb.scenes.map((s) => s.on_screen_text?.trim() || null);
    const swapped = texts.map((t) => (t && nameRe ? t.replace(nameRe, "{business}") : t));
    const used = swapped.some((t) => t?.includes("{business}"));
    const room = Math.min(40, ...swapped.map((t) => (t && t.includes("{business}") ? Math.floor((80 - t.replace(/\{business\}/g, "").length) / placeholders(t).length) : 40)));
    const asField = used && brandName !== null && room >= Math.max(4, brandName.length);
    const fields: TemplateField[] = asField
      ? [{ key: "business", label: "Business name", example: clip(brandName!, 60), required: true, max: room, prefill: "brand.name" }]
      : [];

    const notes: string[] = [];
    const slots: TemplateSlot[] = sb.scenes.map((s, k) => {
      const c = s.asset_id ? clips.find((x) => x.id === s.asset_id) : undefined;
      const text = asField ? swapped[k] : texts[k];
      const visual = (s.visual_description ?? "").replace(/^Needs footage:\s*/i, "").trim();
      const card = !s.asset_id && text && !/^Needs footage:/i.test(s.visual_description ?? "");
      let want: string | null = null;
      if (!card) {
        const at = s.source_in_seconds ?? 0;
        const seg = c?.segments?.find((g) => g.description && at >= g.start - 0.25 && at < g.end);
        want = clip(seg?.description ?? (visual || c?.summary || c?.title || "A shot that fits this moment"), 140);
      }
      let keywords = want === null ? [] : keywordsFor(c, want);
      if (want !== null && !keywords.length) {
        keywords = ["footage"];
        notes.push(`Scene ${k + 1}: add a few keywords so the template can find the right shot.`);
      }
      return {
        role: clip(s.purpose?.trim() || (want === null ? "Text card" : `Scene ${k + 1}`), 40),
        seconds: Math.min(15, Math.max(1, Math.round(s.duration_seconds * 2) / 2)),
        want,
        keywords,
        text: text ? clip(text, 80) : null,
        transition: s.transition ?? "cut",
      };
    });
    if (used && !asField) notes.push(`"${brandName}" is too long to become a field in every scene, so it stays as typed.`);
    if (asField) notes.push(`"${brandName}" became the Business name field, filled in for whichever brand uses the template.`);

    const bpm = sb.soundtrack?.bpm ? Math.round(sb.soundtrack.bpm) : null;
    const definition = {
      name: clip(sb.title || project.name, 60),
      summary: clip(`Saved from "${project.name}".`, 120),
      description: clip(`${slots.length} scenes, about ${Math.round(slots.reduce((a, x) => a + x.seconds, 0))} seconds, saved from version ${sb.version} of "${project.name}".`, 500),
      industries: [...INDUSTRIES],
      goals: ["awareness"] as (typeof GOALS)[number][],
      formats: [sb.format as (typeof TEMPLATE_FORMATS)[number]],
      cut_grid: 2 as const,
      music: bpm
        ? { mood: clip(`Like "${sb.soundtrack!.title}"`, 60), bpm: [Math.max(50, Math.min(bpm - 8, 192)), Math.min(200, Math.max(bpm + 8, 58))] as [number, number] }
        : { mood: "Your choice", bpm: [80, 130] as [number, number] },
      captions: {
        style: (["bold", "boxed", "minimal"].includes(sb.captions?.style ?? "") ? sb.captions!.style : "bold") as "bold" | "boxed" | "minimal",
        position: (sb.captions?.position === "middle" ? "middle" : "bottom") as "bottom" | "middle",
      },
      fields,
      slots,
    };
    const check = Template.safeParse({ ...definition, id: "draft", version: 1, kind: "custom", tier: "basic" });
    return {
      definition,
      source: { project_id: project.id, project_name: project.name, storyboard_id: sb.id, version: sb.version, brand_id: project.brand_id as string | null, brand_name: brandName },
      valid: check.success,
      issues: check.success ? [] : check.error.issues.map((x) => `${x.path.join(".") || "template"}: ${x.message}`),
      notes,
    };
  });
}

/* ---- save, archive, restore ---------------------------------------------------- */

export const SaveCustomInput = z.object({
  /** Leave out to create a template; give it to save a new version of one. */
  template_id: z.string().max(60).optional(),
  /** The definition (see src/lib/templates/schema.ts); id, version, kind and tier are set by Reeldeal. */
  definition: z.record(z.string(), z.unknown()),
  /** Lock to one brand profile (Business plan and up); null removes the lock; leave out to keep it. */
  brand_id: z.uuid().nullable().optional(),
  /** The project it was saved from, if any. */
  source_project_id: z.uuid().optional(),
});

export async function saveCustomTemplate(ctx: Ctx, raw: z.input<typeof SaveCustomInput>) {
  requireScope(ctx.principal, "mcp:write");
  requireRole(ctx.principal, "editor");
  const i = parseInput(SaveCustomInput, raw);
  return asUser(ctx, async (sql) => {
    const org = ctx.principal.orgId;
    if (i.brand_id) await checkBrand(sql, org, i.brand_id);
    if (!i.template_id) {
      await checkAllowance(sql, org);
      checkDefinition(i.definition, "00000000-0000-0000-0000-000000000000", 1);
      if (i.source_project_id) await loadProject(sql, org, i.source_project_id);
      const [{ id }] = await sql.query<{ id: string }>(
        "insert into public.org_templates (org_id, name, brand_id, source_project_id, created_by, updated_by) values ($1, $2, $3, $4, $5, $5) returning id",
        [org, String(i.definition.name), i.brand_id ?? null, i.source_project_id ?? null, ctx.principal.userId],
      );
      const def = checkDefinition(i.definition, id, 1);
      await sql.query("insert into public.org_template_versions (template_id, org_id, version, definition, created_by) values ($1, $2, 1, $3::text::jsonb, $4)", [id, org, JSON.stringify(strip(def)), ctx.principal.userId]);
      return { ...present(await loadOne(sql, org, id)), note: "Saved. It's in your Templates gallery under Yours." };
    }
    const r = await loadOne(sql, org, i.template_id);
    const version = r.current_version + 1;
    const def = checkDefinition(i.definition, r.id, version);
    await sql.query("insert into public.org_template_versions (template_id, org_id, version, definition, created_by) values ($1, $2, $3, $4::text::jsonb, $5)", [r.id, org, version, JSON.stringify(strip(def)), ctx.principal.userId]);
    await sql.query(
      `update public.org_templates set current_version = $3, name = $4, brand_id = ${i.brand_id === undefined ? "brand_id" : "$6"}, updated_by = $5 where org_id = $1 and id = $2`,
      i.brand_id === undefined ? [org, r.id, version, def.name, ctx.principal.userId] : [org, r.id, version, def.name, ctx.principal.userId, i.brand_id],
    );
    return { ...present(await loadOne(sql, org, r.id)), note: `Saved as version ${version}. Videos already made from it keep their storyboards.` };
  });
}

/** Stored definitions leave out what the row decides (id, version, kind, tier). */
function strip(t: Template) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id, version, kind, tier, ...rest } = t;
  return rest;
}

/** Archive: out of the gallery, frees a place in the allowance. Restorable. */
export async function archiveCustomTemplate(ctx: Ctx, id: string) {
  requireScope(ctx.principal, "mcp:write");
  requireRole(ctx.principal, "editor");
  return asUser(ctx, async (sql) => {
    const r = await loadOne(sql, ctx.principal.orgId, id);
    await sql.query("update public.org_templates set status = 'archived', updated_by = $3 where org_id = $1 and id = $2", [ctx.principal.orgId, r.id, ctx.principal.userId]);
    return present(await loadOne(sql, ctx.principal.orgId, r.id));
  });
}

export async function restoreCustomTemplate(ctx: Ctx, id: string) {
  requireScope(ctx.principal, "mcp:write");
  requireRole(ctx.principal, "editor");
  return asUser(ctx, async (sql) => {
    const r = await loadOne(sql, ctx.principal.orgId, id);
    if (r.status === "active") return present(r);
    await checkAllowance(sql, ctx.principal.orgId);
    await sql.query("update public.org_templates set status = 'active', updated_by = $3 where org_id = $1 and id = $2", [ctx.principal.orgId, r.id, ctx.principal.userId]);
    return present(await loadOne(sql, ctx.principal.orgId, r.id));
  });
}

/* ---- one step, for MCP ------------------------------------------------------------ */

export const SaveAsTemplateInput = z.object({
  project_id: z.uuid(),
  storyboard_id: z.uuid().optional(),
  name: z.string().trim().min(1).max(60).optional(),
  summary: z.string().trim().min(1).max(120).optional(),
  /** Lock the template to the project's brand (Business plan and up). */
  lock_to_brand: z.boolean().default(false),
});

/** Draft from a storyboard and save it straight away (the assistant can show the result and edit later in the app). */
export async function saveStoryboardAsTemplate(ctx: Ctx, raw: z.input<typeof SaveAsTemplateInput>) {
  requireScope(ctx.principal, "mcp:write");
  requireRole(ctx.principal, "editor");
  const i = parseInput(SaveAsTemplateInput, raw);
  const d = await draftFromStoryboard(ctx, { project_id: i.project_id, storyboard_id: i.storyboard_id });
  if (i.lock_to_brand && !d.source.brand_id) throw invalid("This project has no brand profile to lock the template to.");
  const saved = await saveCustomTemplate(ctx, {
    definition: { ...d.definition, ...(i.name ? { name: i.name } : {}), ...(i.summary ? { summary: i.summary } : {}) },
    brand_id: i.lock_to_brand ? d.source.brand_id : undefined,
    source_project_id: i.project_id,
  });
  return { ...saved, notes: d.notes, next_step: "Use it with apply_template (template_id above). Fine-tune scenes, keywords and fields in the app: Templates → Yours." };
}

