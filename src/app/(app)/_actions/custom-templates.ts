"use server";

import type { z } from "zod";
import { withCtx } from "@/server/app/result";
import { archiveCustomTemplate, restoreCustomTemplate, saveCustomTemplate, type SaveCustomInput } from "@/server/services/custom-templates";

/* The workspace's own templates (editors and up; the service and RLS both check). */

export async function customSave(input: z.input<typeof SaveCustomInput>) {
  return withCtx((ctx) => saveCustomTemplate(ctx, input));
}

export async function customArchive(id: string) {
  return withCtx((ctx) => archiveCustomTemplate(ctx, id));
}

export async function customRestore(id: string) {
  return withCtx((ctx) => restoreCustomTemplate(ctx, id));
}
