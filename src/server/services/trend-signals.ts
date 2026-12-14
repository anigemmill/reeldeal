import { createHash } from "node:crypto";
import { z } from "zod";
import { asUser, iso, type Ctx } from "../context";
import { requireScope } from "../auth/principal";
import type { Sql } from "../db/types";
import { invalid, notFound, parseInput, unavailable } from "../errors";
import { configuredSources, PLATFORMS, SignalInput, signalsFromCsv, TREND_REGIONS, type TrendSource } from "../trends/sources";
import { draftTrendTemplate, staffOnly } from "./trends";

/*
  Trend signals inbox (docs/templates-plan.md, phase T4), for Reeldeal staff only.
  Signals arrive from a source (CSV or manual today; a vendor once one is chosen), staff
  review them, dismiss the noise, and turn a good one into a trend template with the AI
  drafting helper. Nothing here reaches customers until a template is saved and published
  through the trend drops tools. RLS allows staff only; every function checks too.
*/

type Row = {
  id: string; source: string; external_id: string; platform: string; kind: string; title: string; description: string | null; region: string;
  url: string | null; metrics: Record<string, number>; observed_at: string; status: "new" | "used" | "dismissed"; template_id: string | null; updated_at: string;
};

const present = (r: Row) => ({ ...r, observed_at: iso(r.observed_at), updated_at: iso(r.updated_at) });

async function loadOne(sql: Sql, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw notFound("Trend signal");
  const [r] = await sql.query<Row>("select * from public.trend_signals where id = $1", [id]);
  if (!r) throw notFound("Trend signal");
  return r;
}

/* ---- list ---------------------------------------------------------------------- */

export const ListSignalsInput = z.object({
  status: z.enum(["new", "used", "dismissed"]).default("new"),
  region: z.string().max(10).optional(),
  platform: z.enum(PLATFORMS).optional(),
  limit: z.number().int().min(1).max(200).default(100),
});

export async function listTrendSignals(ctx: Ctx, raw: z.input<typeof ListSignalsInput> = {}, sources: TrendSource[] = configuredSources()) {
  const i = parseInput(ListSignalsInput, raw);
  return asUser(ctx, async (sql) => {
    await staffOnly(sql);
    const params: unknown[] = [i.status];
    let where = "status = $1";
    if (i.region) where += ` and region = $${params.push(i.region.toUpperCase())}`;
    if (i.platform) where += ` and platform = $${params.push(i.platform)}`;
    const rows = await sql.query<Row>(`select * from public.trend_signals where ${where} order by observed_at desc, created_at desc limit ${i.limit}`, params);
    const counts = await sql.query<{ status: string; n: number }>("select status, count(*)::int as n from public.trend_signals group by status");
    return {
      signals: rows.map(present),
      counts: Object.fromEntries(["new", "used", "dismissed"].map((s) => [s, counts.find((c) => c.status === s)?.n ?? 0])),
      regions: TREND_REGIONS,
      sources: sources.map((s) => ({ id: s.id, label: s.label })),
    };
  });
}

/* ---- import ---------------------------------------------------------------------- */

/** Same signal, same id: platform, kind, region and title, lowercased. */
const contentId = (s: z.infer<typeof SignalInput>) => createHash("sha256").update([s.platform, s.kind, s.region, s.title.toLowerCase().replace(/\s+/g, " ")].join("|")).digest("hex").slice(0, 32);

type Skipped = { line: number; reason: string };

async function upsert(sql: Sql, userId: string, source: string, rows: { line: number; input: unknown }[], allRegions: boolean) {
  let added = 0;
  let updated = 0;
  const skipped: Skipped[] = [];
  for (const { line, input } of rows) {
    const p = SignalInput.safeParse(input);
    if (!p.success) {
      skipped.push({ line, reason: p.error.issues.map((x) => `${x.path.join(".") || "row"}: ${x.message}`).join("; ") });
      continue;
    }
    const s = p.data;
    if (!allRegions && !(TREND_REGIONS as readonly string[]).includes(s.region)) {
      skipped.push({ line, reason: `region ${s.region} is outside ${TREND_REGIONS.join(", ")}` });
      continue;
    }
    // A re-import refreshes the words and numbers; what staff decided (status, template) stays.
    const [r] = await sql.query<{ inserted: boolean }>(
      `insert into public.trend_signals (source, external_id, platform, kind, title, description, region, url, metrics, observed_at, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9::text::jsonb, $10, $11)
       on conflict (source, external_id) do update set title = excluded.title, description = excluded.description, url = excluded.url,
              metrics = excluded.metrics, observed_at = excluded.observed_at
       returning (xmax = 0) as inserted`,
      [source, s.external_id ?? contentId(s), s.platform, s.kind, s.title, s.description ?? null, s.region, s.url ?? null, JSON.stringify(s.metrics), s.observed_at ?? new Date(), userId],
    );
    if (r.inserted) added++;
    else updated++;
  }
  return { added, updated, skipped };
}

export const ImportCsvInput = z.object({
  csv: z.string().min(1).max(500_000),
  /** Keep signals from outside NZ, AU and GLOBAL. */
  all_regions: z.boolean().default(false),
});

/** Import a CSV (header row; see signalsFromCsv for the columns). Up to 1,000 rows. */
export async function importTrendCsv(ctx: Ctx, raw: z.input<typeof ImportCsvInput>) {
  requireScope(ctx.principal, "mcp:write");
  const i = parseInput(ImportCsvInput, raw);
  const rows = signalsFromCsv(i.csv);
  if (!rows.length) throw invalid("The CSV needs a header row and at least one signal. Columns: platform, kind, title, region, and optionally id, description, url, observed_at and number columns.");
  if (rows.length > 1000) throw invalid(`That's ${rows.length} rows; import up to 1,000 at a time.`);
  return asUser(ctx, async (sql) => {
    await staffOnly(sql);
    return upsert(sql, ctx.principal.userId, "csv", rows, i.all_regions);
  });
}

/** One signal typed in by staff (e.g. spotted on a platform's own trends page). */
export async function addTrendSignal(ctx: Ctx, raw: SignalInput) {
  requireScope(ctx.principal, "mcp:write");
  return asUser(ctx, async (sql) => {
    await staffOnly(sql);
    const r = await upsert(sql, ctx.principal.userId, "manual", [{ line: 1, input: raw }], true);
    if (r.skipped.length) throw invalid(r.skipped[0].reason);
    return r;
  });
}

/** Pull the latest signals from a connected vendor. None is connected until the owner chooses one. */
export async function syncTrendSource(ctx: Ctx, sourceId: string, sources: TrendSource[] = configuredSources()) {
  requireScope(ctx.principal, "mcp:write");
  await asUser(ctx, (sql) => staffOnly(sql));
  const source = sources.find((s) => s.id === sourceId);
  if (!source) throw unavailable(sources.length ? `No trend source called "${sourceId}".` : "No trend-data vendor is connected yet. Import a CSV, or add a signal by hand.");
  const fetched = await source.fetch({ regions: TREND_REGIONS });
  if (fetched.length > 5000) throw invalid(`${source.label} returned ${fetched.length} signals; the limit is 5,000 a sync.`);
  return asUser(ctx, async (sql) => {
    await staffOnly(sql);
    return { source: source.id, ...(await upsert(sql, ctx.principal.userId, source.id, fetched.map((input, k) => ({ line: k + 1, input })), false)) };
  });
}

/* ---- review ---------------------------------------------------------------------- */

export async function setTrendSignalStatus(ctx: Ctx, id: string, status: "new" | "dismissed") {
  requireScope(ctx.principal, "mcp:write");
  return asUser(ctx, async (sql) => {
    await staffOnly(sql);
    const r = await loadOne(sql, id);
    await sql.query("update public.trend_signals set status = $2, reviewed_by = $3 where id = $1", [r.id, status, ctx.principal.userId]);
    return present(await loadOne(sql, r.id));
  });
}

/** Mark a signal used by a saved trend template. */
export async function linkTrendSignal(ctx: Ctx, id: string, templateId: string) {
  requireScope(ctx.principal, "mcp:write");
  return asUser(ctx, async (sql) => {
    await staffOnly(sql);
    const r = await loadOne(sql, id);
    const [t] = await sql.query("select 1 from public.templates where id = $1", [templateId]);
    if (!t) throw notFound("Trend template");
    await sql.query("update public.trend_signals set status = 'used', template_id = $2, reviewed_by = $3 where id = $1", [r.id, templateId, ctx.principal.userId]);
    return present(await loadOne(sql, r.id));
  });
}

export const DraftFromSignalInput = z.object({
  signal_id: z.uuid(),
  /** What the curator has seen of the format: structure, pacing, text pattern. The signal alone is often just a hashtag. */
  notes: z.string().trim().max(3000).default(""),
});

/** Draft a trend template from a signal plus the curator's notes (AI; nothing saved). */
export async function draftFromTrendSignal(ctx: Ctx, raw: z.input<typeof DraftFromSignalInput>) {
  const i = parseInput(DraftFromSignalInput, raw);
  const s = await asUser(ctx, async (sql) => {
    await staffOnly(sql);
    return loadOne(sql, i.signal_id);
  });
  const metrics = Object.entries(s.metrics).map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`).join(", ");
  const lines = [
    `Trend signal from ${s.source}: ${s.kind} on ${s.platform}, region ${s.region}: "${s.title}".`,
    s.description ? `Source description: ${s.description}` : null,
    metrics ? `Numbers from the source: ${metrics}.` : null,
    s.kind === "sound" ? "This is a trending SOUND. Businesses can't use the sound itself in exported videos: describe the format that goes with it and give a matching music mood and tempo instead." : null,
    i.notes ? `Curator's notes on the format: ${i.notes}` : "The curator added no notes: keep the template simple and general.",
  ].filter(Boolean);
  const draft = await draftTrendTemplate(ctx, { notes: lines.join("\n").slice(0, 4000) });
  return { ...draft, example_links: s.url ? [s.url] : [], signal: present(s) };
}
