import { z } from "zod";

/*
  Where trend signals come from (docs/templates-plan.md, phase T4).

  A source turns some outside data into SignalInput rows. Today there are two, both driven by
  staff: "manual" (one signal typed in) and "csv" (a file pasted in the staff inbox). A paid
  trend-data vendor plugs in here as a TrendSource once the owner has chosen one and its terms
  have been checked (no scraping of platforms whose terms forbid it). Add its key to
  src/env/server.ts and switch it on in configuredSources(), e.g.:

    if (serverEnv.ACME_TRENDS_API_KEY) sources.push(acmeSource(serverEnv.ACME_TRENDS_API_KEY));

  Rules for every source: links and words only (never download video or audio), regions
  limited to TREND_REGIONS unless staff say otherwise, and the vendor's numbers shown as given.
*/

/** NZ and Australia first (owner, 8 Dec 2026). GLOBAL = a signal with no single country. */
export const TREND_REGIONS = ["NZ", "AU", "GLOBAL"] as const;
export const PLATFORMS = ["tiktok", "instagram", "youtube", "other"] as const;
export const SIGNAL_KINDS = ["hashtag", "sound", "format", "other"] as const;

export const SignalInput = z.object({
  /** Stable id from the source, so a re-import updates instead of duplicating. Made from the content when missing. */
  external_id: z.string().trim().min(1).max(200).optional(),
  platform: z.enum(PLATFORMS),
  kind: z.enum(SIGNAL_KINDS),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).nullable().optional(),
  region: z.string().trim().toUpperCase().regex(/^([A-Z]{2}|GLOBAL)$/, "a two-letter country code, or GLOBAL"),
  url: z.url({ protocol: /^https$/ }).max(500).nullable().optional(),
  /** Numbers only (posts, views, growth_percent…). */
  metrics: z.record(z.string().max(40), z.number()).default({}),
  observed_at: z.coerce.date().optional(),
});
export type SignalInput = z.input<typeof SignalInput>;

export interface TrendSource {
  /** Lowercase id stored on each signal, e.g. "acme". */
  id: string;
  /** Shown to staff, e.g. "Acme Trends (hashtags, NZ and AU)". */
  label: string;
  /** Fetch the current signals for these regions. Throw on failure; nothing is saved then. */
  fetch(opts: { regions: readonly string[] }): Promise<SignalInput[]>;
}

/** Vendor sources switched on in this environment. None yet: no vendor has been chosen. */
export function configuredSources(): TrendSource[] {
  return [];
}

/* ---- CSV ------------------------------------------------------------------------ */

/** RFC 4180-style CSV: commas, double-quoted fields, "" for a quote, CRLF or LF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

const KNOWN = new Set(["id", "external_id", "platform", "kind", "title", "description", "region", "url", "observed_at"]);

/**
 * CSV with a header row. Columns: platform, kind, title, region (required), id, description,
 * url, observed_at (optional). Any other column with a number is kept as a metric (posts,
 * views, growth_percent…). Returns each row as raw input for SignalInput, with its line number.
 */
export function signalsFromCsv(text: string): { line: number; input: Record<string, unknown> }[] {
  const [header, ...rows] = parseCsv(text.replace(/^﻿/, ""));
  if (!header) return [];
  const cols = header.map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""));
  return rows.map((cells, k) => {
    const input: Record<string, unknown> = { metrics: {} };
    cols.forEach((c, j) => {
      const v = (cells[j] ?? "").trim();
      if (!v || !c) return;
      if (KNOWN.has(c)) input[c === "id" ? "external_id" : c] = c === "platform" || c === "kind" ? v.toLowerCase() : v;
      else {
        const n = Number(v.replace(/[,%\s]/g, ""));
        if (Number.isFinite(n)) (input.metrics as Record<string, number>)[c.slice(0, 40)] = n;
      }
    });
    return { line: k + 2, input };
  });
}
