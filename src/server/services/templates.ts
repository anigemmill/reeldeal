import { z } from "zod";
import { readSeconds } from "@/lib/audio/beat-sync";
import { getPlan } from "@/lib/pricing";
import { CATALOGUE } from "@/lib/templates/catalogue";
import { cleanValues, footageSlots, missingFields, slotText, Template, totalSeconds, type FieldValues } from "@/lib/templates/schema";
import { asUser, num, type Ctx } from "../context";
import { requireRole, requireScope } from "../auth/principal";
import type { Sql } from "../db/types";
import { AppError, forbidden, invalid, notFound, parseInput } from "../errors";
import { matchFootage, type Footage, type SlotMatch } from "../templates/match";
import { beatSyncScenes, latestAudioSettings } from "./audio";
import { createProject, FORMATS, loadProject, saveStoryboard, validateScenes, type Scene } from "./projects";

/*
  Templates (docs/templates-plan.md): recipes applied to a project as a new storyboard
  version, filled from the organisation's own analysed footage. No AI call and no charge;
  the storyboard is then edited in Studio like any other.
  - Evergreen templates: in code (src/lib/templates/catalogue.ts).
  - Trend templates: in the database, published by Reeldeal staff (services/trends.ts) and
    shown until their retire date. RLS hides drafts and expired ones from everyone else.
*/

type Tier = "basic" | "standard";
type OrgPlan = Awaited<ReturnType<typeof orgPlan>>;

export async function orgPlan(sql: Sql, orgId: string) {
  const [org] = await sql.query<{ plan_id: string; name: string }>("select plan_id, name from public.organisations where id = $1", [orgId]);
  const plan = getPlan(org?.plan_id ?? "free");
  return {
    tier: (plan?.templateTier ?? "basic") as Tier,
    planName: plan?.name ?? org?.plan_id ?? "Free",
    orgName: org?.name ?? null,
    /** Active custom templates allowed: 0 = none, null = no limit (config/pricing.json). */
    customLimit: plan?.customTemplates === undefined ? 0 : plan.customTemplates,
    brandLock: plan?.brandLockedTemplates ?? false,
  };
}

/** Whether the plan lets the workspace use this template. Custom ones follow the custom-template allowance, the rest the tier. */
function allowed(plan: OrgPlan, t: Template) {
  if (t.kind === "custom") return plan.customLimit !== 0;
  return plan.tier === "standard" || t.tier === "basic";
}
function refuse(plan: OrgPlan, t: Template) {
  return t.kind === "custom"
    ? forbidden(`Custom templates are on the Creator plan and up. Your ${plan.planName} plan keeps "${t.name}" saved, ready for when you upgrade.`)
    : forbidden(`"${t.name}" is on paid plans. Your ${plan.planName} plan includes the basic templates.`);
}

export type TrendInfo = { added_at: string; retires_at: string; example_links: string[] };
export type CustomInfo = { brand_id: string | null; brand_name: string | null; updated_at: string };
export type RegistryTemplate = Template & { trend?: TrendInfo; custom?: CustomInfo };

/** Custom template ids in the registry: "custom-<uuid>", so they can never clash with Reeldeal's slugs. */
export const CUSTOM_PREFIX = "custom-";
export const customId = (uuid: string) => `${CUSTOM_PREFIX}${uuid}`;
export const customUuid = (id: string) => (id.startsWith(CUSTOM_PREFIX) && /^[0-9a-f-]{36}$/.test(id.slice(CUSTOM_PREFIX.length)) ? id.slice(CUSTOM_PREFIX.length) : null);

/** A workspace's active custom templates (current versions), newest edit first. */
export async function loadCustomTemplates(sql: Sql, orgId: string): Promise<RegistryTemplate[]> {
  const rows = await sql.query<{ id: string; current_version: number; brand_id: string | null; brand_name: string | null; updated_at: string; definition: unknown }>(
    `select t.id, t.current_version, t.brand_id, b.name as brand_name, t.updated_at, v.definition
       from public.org_templates t
       join public.org_template_versions v on v.template_id = t.id and v.version = t.current_version
       left join public.brand_profiles b on b.id = t.brand_id and b.org_id = t.org_id
      where t.org_id = $1 and t.status = 'active'
      order by t.updated_at desc`,
    [orgId],
  );
  const out: RegistryTemplate[] = [];
  for (const r of rows) {
    const parsed = Template.safeParse({ ...(r.definition as object), id: customId(r.id), version: r.current_version, kind: "custom", tier: "basic" });
    if (parsed.success) out.push({ ...parsed.data, custom: { brand_id: r.brand_id, brand_name: r.brand_name, updated_at: new Date(r.updated_at).toISOString() } });
  }
  return out;
}

/** Templates this workspace can see right now: its own, live trend templates (newest first), then the evergreen catalogue. */
export async function loadRegistry(sql: Sql, orgId: string): Promise<RegistryTemplate[]> {
  const rows = await sql.query<{ id: string; current_version: number; example_links: string[]; trend_added_at: string; retire_after: string; definition: unknown }>(
    `select t.id, t.current_version, t.example_links, t.trend_added_at, t.retire_after, v.definition
       from public.templates t join public.template_versions v on v.template_id = t.id and v.version = t.current_version
      where t.status = 'published' and t.retire_after > now()
      order by t.trend_added_at desc`,
  );
  const trends: RegistryTemplate[] = [];
  for (const r of rows) {
    // Saved definitions were validated by trends.ts; skip anything that no longer parses rather than break the gallery.
    const parsed = Template.safeParse({ ...(r.definition as object), id: r.id, version: r.current_version, kind: "trend" });
    if (parsed.success) trends.push({ ...parsed.data, trend: { added_at: new Date(r.trend_added_at).toISOString(), retires_at: new Date(r.retire_after).toISOString(), example_links: r.example_links } });
  }
  return [...(await loadCustomTemplates(sql, orgId)), ...trends, ...CATALOGUE];
}

async function findTemplate(sql: Sql, orgId: string, id: string) {
  const t = (await loadRegistry(sql, orgId)).find((x) => x.id === id);
  if (!t) throw notFound("Template");
  return t;
}

function summary(t: RegistryTemplate, plan: OrgPlan) {
  return {
    id: t.id,
    version: t.version,
    name: t.name,
    summary: t.summary,
    kind: t.kind,
    tier: t.tier,
    available: allowed(plan, t),
    industries: t.industries,
    goals: t.goals,
    formats: t.formats,
    duration_seconds: totalSeconds(t),
    scenes: t.slots.length,
    footage_shots: footageSlots(t),
    trend: t.trend ?? null,
    custom: t.custom ?? null,
    structure: t.slots.map((s) => ({ seconds: s.seconds, footage: s.want !== null })),
  };
}

const planInfo = (p: OrgPlan) => ({ name: p.planName, template_tier: p.tier, custom_templates: p.customLimit, brand_locked_templates: p.brandLock });

export const ListTemplatesInput = z.object({
  industry: z.string().max(40).optional(),
  goal: z.string().max(40).optional(),
  format: z.enum(FORMATS).optional(),
  query: z.string().trim().max(100).optional(),
});

export async function listTemplates(ctx: Ctx, raw: z.input<typeof ListTemplatesInput> = {}) {
  const i = parseInput(ListTemplatesInput, raw);
  const { plan, registry } = await asUser(ctx, async (sql) => ({ plan: await orgPlan(sql, ctx.principal.orgId), registry: await loadRegistry(sql, ctx.principal.orgId) }));
  const q = i.query?.toLowerCase();
  const list = registry.filter(
    (t) =>
      (!i.industry || t.industries.includes(i.industry as never)) &&
      (!i.goal || t.goals.includes(i.goal as never)) &&
      (!i.format || t.formats.includes(i.format)) &&
      (!q || `${t.name} ${t.summary} ${t.description}`.toLowerCase().includes(q)),
  );
  return { plan: planInfo(plan), templates: list.map((t) => summary(t, plan)) };
}

/* ---- footage --------------------------------------------------------------- */

async function loadFootage(sql: Sql, orgId: string, projectId: string | null, mediaIds?: string[]): Promise<Footage[]> {
  const params: unknown[] = [orgId, projectId];
  const only = mediaIds?.length ? ` and m.id = any($${params.push(mediaIds)}::uuid[])` : "";
  const rows = await sql.query<{
    id: string; title: string; description: string | null; tags: string[]; ai_tags: string[]; duration_seconds: string; orientation: string | null;
    in_project: boolean; quality_score: string | null; scenes: { start: number; end: number; description?: string }[] | null; summary: string | null;
  }>(
    `select m.id, m.title, m.description, m.tags, m.ai_tags, m.duration_seconds, m.orientation,
            exists (select 1 from public.project_media pm where pm.project_id = $2::uuid and pm.media_id = m.id) as in_project,
            a.quality_score, a.scenes, a.summary
       from public.media_assets m
       left join lateral (select (ma.quality ->> 'score')::numeric as quality_score, ma.scenes, ma.ai ->> 'summary' as summary
                            from public.media_analysis ma where ma.media_id = m.id order by ma.created_at desc limit 1) a on true
      where m.org_id = $1 and m.kind = 'video' and m.status = 'ready' and m.duration_seconds > 0${only}
      order by in_project desc, a.quality_score desc nulls last, m.created_at desc
      limit 120`,
    params,
  );
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    summary: r.summary,
    tags: [...r.tags, ...r.ai_tags],
    duration: Number(r.duration_seconds),
    orientation: r.orientation,
    quality: num(r.quality_score),
    in_project: r.in_project,
    segments: (r.scenes ?? []).map((s) => ({ start: s.start, end: s.end, description: s.description ?? null })),
  }));
}

function slotReport(t: Template, matches: SlotMatch[]) {
  return t.slots.map((s, i) => {
    const m = matches[i];
    return {
      role: s.role,
      want: s.want,
      seconds: s.seconds,
      match: m.match,
      clip: m.match === "good" || m.match === "loose" ? { id: m.asset_id, title: m.title, source_in_seconds: m.source_in_seconds, matched: m.matched, shortened: m.shortened } : null,
    };
  });
}

const counts = (matches: SlotMatch[]) => ({
  footage_shots: matches.filter((m) => m.match !== "card").length,
  good: matches.filter((m) => m.match === "good").length,
  loose: matches.filter((m) => m.match === "loose").length,
  missing: matches.filter((m) => m.match === "missing").length,
});

/* ---- details and preview ----------------------------------------------------- */

export const TemplateDetailsInput = z.object({
  template_id: z.string().max(60),
  project_id: z.uuid().optional(),
  format: z.enum(FORMATS).optional(),
});

/** A template in full, the values we can prefill, and how well the library covers its shots (nothing is saved). */
export async function templateDetails(ctx: Ctx, raw: z.input<typeof TemplateDetailsInput>) {
  const i = parseInput(TemplateDetailsInput, raw);
  return asUser(ctx, async (sql) => {
    const t = await findTemplate(sql, ctx.principal.orgId, i.template_id);
    const plan = await orgPlan(sql, ctx.principal.orgId);
    const project = i.project_id ? await loadProject(sql, ctx.principal.orgId, i.project_id) : null;
    const format = i.format ?? (project && t.formats.includes(project.formats[0] as never) ? (project.formats[0] as Template["formats"][number]) : t.formats[0]);
    const footage = await loadFootage(sql, ctx.principal.orgId, project?.id ?? null);
    const matches = matchFootage(t.slots, footage, { format });
    return {
      template: { ...summary(t, plan), description: t.description, note: t.note ?? null, music: t.music, captions: t.captions, cut_grid: t.cut_grid, fields: t.fields, slots: t.slots },
      plan: planInfo(plan),
      format,
      prefill: await prefill(sql, ctx.principal.orgId, t, t.custom?.brand_id ?? project?.brand_id ?? null, plan.orgName),
      library: { clips: footage.length, ...counts(matches), slots: slotReport(t, matches) },
    };
  });
}

async function prefill(sql: Sql, orgId: string, t: Template, brandId: string | null, orgName: string | null): Promise<FieldValues> {
  const out: FieldValues = {};
  let brandName: string | null = null;
  if (t.fields.some((f) => f.prefill === "brand.name")) {
    const [b] = await sql.query<{ name: string }>(
      brandId ? "select name from public.brand_profiles where org_id = $1 and id = $2" : "select name from public.brand_profiles where org_id = $1 order by created_at limit 1",
      brandId ? [orgId, brandId] : [orgId],
    );
    brandName = b?.name ?? orgName;
  }
  for (const f of t.fields) {
    const v = f.prefill === "brand.name" ? brandName : (f.default ?? null);
    if (v && v.length <= f.max) out[f.key] = v;
  }
  return out;
}

/* ---- apply ------------------------------------------------------------------- */

export const ApplyTemplateInput = z.object({
  template_id: z.string().max(60),
  /** Add the storyboard to this project as a new version. Leave out to create a project. */
  project_id: z.uuid().optional(),
  /** Name of the new project (when project_id is left out). Defaults to the template's name. */
  project_name: z.string().trim().min(1).max(160).optional(),
  brand_id: z.uuid().optional(),
  format: z.enum(FORMATS).optional(),
  /** Text for the template's fields (see get_template). Workspace defaults fill what's left out. */
  values: z.record(z.string().max(40), z.string().max(200)).default({}),
  /** Only use these clips (default: the whole library, project clips first). */
  media_ids: z.array(z.uuid()).min(1).max(100).optional(),
});

export async function applyTemplate(ctx: Ctx, raw: z.input<typeof ApplyTemplateInput>) {
  requireScope(ctx.principal, "mcp:write");
  requireRole(ctx.principal, "editor");
  const i = parseInput(ApplyTemplateInput, raw);
  const t = await asUser(ctx, (sql) => findTemplate(sql, ctx.principal.orgId, i.template_id));
  if (i.project_id && (i.project_name || i.brand_id)) throw invalid("Give either project_id (an existing project) or project_name and brand_id (a new one), not both.");
  // A brand-locked template always makes videos for its brand.
  const lock = t.custom?.brand_id ?? null;
  if (lock && i.brand_id && i.brand_id !== lock) throw invalid(`"${t.name}" is locked to ${t.custom?.brand_name ?? "another brand"}.`);
  const brandId = lock ?? i.brand_id;
  const format = i.format ?? t.formats[0];
  if (!t.formats.includes(format)) throw invalid(`"${t.name}" is made for ${t.formats.join(", ")}.`);

  const pre = await asUser(ctx, async (sql) => {
    const plan = await orgPlan(sql, ctx.principal.orgId);
    if (!allowed(plan, t)) throw refuse(plan, t);
    const project = i.project_id ? await loadProject(sql, ctx.principal.orgId, i.project_id) : null;
    if (project && lock && project.brand_id !== lock) throw invalid(`"${t.name}" is locked to ${t.custom?.brand_name ?? "another brand"}, and this project is for ${project.brand_id ? "a different brand" : "no brand"}. Use it in a new project, or in one of that brand's projects.`);
    const defaults = await prefill(sql, ctx.principal.orgId, t, project?.brand_id ?? brandId ?? null, plan.orgName);
    return { project, defaults };
  });
  // The customer's values win; an explicit empty string clears a default.
  const values = cleanValues(t, { ...pre.defaults, ...i.values });
  const missing = missingFields(t, values);
  if (missing.length) throw invalid(`Fill in: ${missing.map((f) => f.label).join(", ")}.`, { missing_fields: missing.map((f) => f.key) });

  const projectId =
    pre.project?.id ??
    (
      await createProject(ctx, {
        name: i.project_name ?? t.name,
        brand_id: brandId,
        formats: [format],
        duration_seconds: Math.max(5, Math.round(totalSeconds(t))),
        description: `Made from the "${t.name}" template.`,
        media_ids: i.media_ids,
      })
    ).id;

  const built = await asUser(ctx, async (sql) => {
    const footage = await loadFootage(sql, ctx.principal.orgId, projectId, i.media_ids);
    const matches = matchFootage(t.slots, footage, { format });
    const scenes = t.slots.map((s, k) => {
      const m = matches[k];
      const text = slotText(s, values);
      const filled = m.match === "good" || m.match === "loose";
      const want = s.want ?? "Text card";
      return {
        duration_seconds: filled ? m.seconds : Math.max(s.seconds, readSeconds(text)),
        purpose: s.role,
        on_screen_text: text,
        voiceover: null,
        visual_description: m.match === "missing" ? `Needs footage: ${want}` : want,
        asset_id: filled ? m.asset_id : null,
        source_in_seconds: filled ? m.source_in_seconds : null,
        transition: s.transition,
        audio_notes: k === 0 ? `Music: ${t.music.mood.toLowerCase()}, about ${t.music.bpm[0]}–${t.music.bpm[1]} BPM` : null,
      };
    });
    const v = await validateScenes(sql, ctx.principal.orgId, scenes, "lenient");
    const audio = await latestAudioSettings(sql, ctx.principal.orgId, projectId);
    return { matches, v, audio };
  });

  const notes: string[] = [...built.v.warnings];
  const c = counts(built.matches);
  if (c.loose) notes.push(`${c.loose} shot${c.loose === 1 ? "" : "s"} had no close match, so your best unused footage stands in. Check ${c.loose === 1 ? "it" : "them"} in Studio.`);
  if (c.missing) notes.push(`${c.missing} shot${c.missing === 1 ? " needs" : "s need"} footage you don't have yet (marked "Needs footage").`);
  built.matches.forEach((m) => m.match !== "card" && m.match !== "missing" && m.shortened && notes.push(`"${m.title}" is shorter than its slot, so that scene is shorter.`));

  let scenes: Scene[] = built.v.scenes;
  let total = built.v.total;
  // With music already on the project, cut on the template's beat grid.
  if (built.audio.soundtrack) {
    try {
      const r = await beatSyncScenes(ctx, { scenes: scenes.map((s) => ({ duration_seconds: s.duration_seconds, on_screen_text: s.on_screen_text, asset_id: s.asset_id, source_in_seconds: s.source_in_seconds })), music_asset_id: built.audio.soundtrack.asset_id, start_seconds: built.audio.soundtrack.start_seconds, grid: t.cut_grid });
      scenes = scenes.map((s, k) => ({ ...s, duration_seconds: r.durations[k] ?? s.duration_seconds }));
      total = r.total_duration_seconds;
      notes.push(`Cuts synced to "${built.audio.soundtrack.title}" (${Math.round(r.bpm)} BPM).`, ...r.notes);
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      notes.push(e.message);
    }
  }
  const captions = built.audio.captions ? { ...built.audio.captions, style: t.captions.style, position: t.captions.position } : undefined;
  const title = t.name;
  const renderable = scenes.every((s) => s.asset_id || s.on_screen_text);
  const saved = await saveStoryboard(ctx, { projectId, title, format, scenes, total, source: "client", renderable, captions });
  return {
    ...saved,
    project_id: projectId,
    template: { id: t.id, version: t.version, name: t.name, kind: t.kind },
    title,
    format,
    total_duration_seconds: total,
    renderable,
    values,
    library: { ...c, slots: slotReport(t, built.matches) },
    scenes,
    notes,
    next_step: c.missing ? "Add the missing shots in Studio (or upload footage that fits), then render." : "Review it in Studio, then call create_video to get a credit quote.",
  };
}

/** The recipe in words, for the AI storyboard writer (creative.ts). */
export async function templateRecipe(ctx: Ctx, templateId: string, rawValues: Record<string, string> = {}) {
  const { t, plan } = await asUser(ctx, async (sql) => ({ t: await findTemplate(sql, ctx.principal.orgId, templateId), plan: await orgPlan(sql, ctx.principal.orgId) }));
  if (!allowed(plan, t)) throw refuse(plan, t);
  const values = cleanValues(t, rawValues);
  const lines = t.slots.map((s, k) => {
    const text = placeholdersFilled(s.text, values) ? slotText(s, values) : s.text;
    return `${k + 1}. ${s.role}, about ${s.seconds}s. ${s.want ? `Footage: ${s.want}.` : "Text card, no footage."} ${text ? `On-screen text: "${text}"` : "No on-screen text."}`;
  });
  return {
    template: t,
    text: `Follow the "${t.name}" template: ${t.description}\nScenes, in this order:\n${lines.join("\n")}\nWhere on-screen text still has {placeholders}, write it from the facts you have in the brand's voice, or leave the text out; never invent facts. Music mood: ${t.music.mood}.`,
  };
}

const placeholdersFilled = (text: string | null, values: FieldValues) => !text || [...text.matchAll(/\{([a-z0-9_]+)\}/g)].every((m) => values[m[1]]);
