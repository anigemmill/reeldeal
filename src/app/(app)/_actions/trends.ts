"use server";

import type { z } from "zod";
import { withCtx } from "@/server/app/result";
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
