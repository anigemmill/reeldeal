"use server";

import type { z } from "zod";
import { withCtx } from "@/server/app/result";
import { draftFromTrendSignal, importTrendCsv, linkTrendSignal, listTrendSignals, setTrendSignalStatus, syncTrendSource } from "@/server/services/trend-signals";
import { draftTrendTemplate, listTrendTemplates, publishTrendTemplate, retireTrendTemplate, saveTrendTemplate, type SaveTrendInput } from "@/server/services/trends";

/* Trend drops (staff only; the service and RLS both check). */

export async function trendList() {
  return withCtx((ctx) => listTrendTemplates(ctx));
}

export async function trendDraft(notes: string) {
  return withCtx((ctx) => draftTrendTemplate(ctx, { notes }));
}

export async function trendSave(input: z.input<typeof SaveTrendInput>) {
  return withCtx((ctx) => saveTrendTemplate(ctx, input));
}

export async function trendPublish(id: string, weeks: number) {
  return withCtx((ctx) => publishTrendTemplate(ctx, { id, weeks }));
}

export async function trendRetire(id: string) {
  return withCtx((ctx) => retireTrendTemplate(ctx, id));
}

/* Trend signals inbox (staff only). */

export async function signalList(status: "new" | "used" | "dismissed", region?: string) {
  return withCtx((ctx) => listTrendSignals(ctx, { status, region }));
}

export async function signalImport(csv: string, allRegions: boolean) {
  return withCtx((ctx) => importTrendCsv(ctx, { csv, all_regions: allRegions }));
}

export async function signalSync(sourceId: string) {
  return withCtx((ctx) => syncTrendSource(ctx, sourceId));
}

export async function signalStatus(id: string, status: "new" | "dismissed") {
  return withCtx((ctx) => setTrendSignalStatus(ctx, id, status));
}

export async function signalDraft(signalId: string, notes: string) {
  return withCtx((ctx) => draftFromTrendSignal(ctx, { signal_id: signalId, notes }));
}

export async function signalLink(signalId: string, templateId: string) {
  return withCtx((ctx) => linkTrendSignal(ctx, signalId, templateId));
}
