"use server";

import type { z } from "zod";
import { withCtx } from "@/server/app/result";
import { applyTemplate, type ApplyTemplateInput, templateDetails } from "@/server/services/templates";

/* Templates gallery actions: thin wrappers over the shared templates service. */

export async function templatePreview(templateId: string, projectId?: string, format?: "9:16" | "1:1" | "16:9" | "4:5") {
  return withCtx((ctx) => templateDetails(ctx, { template_id: templateId, project_id: projectId, format }));
}

export async function makeFromTemplate(input: z.input<typeof ApplyTemplateInput>) {
  return withCtx(async (ctx) => {
    const r = await applyTemplate(ctx, input);
    return { project_id: r.project_id, renderable: r.renderable, library: { good: r.library.good, loose: r.library.loose, missing: r.library.missing }, notes: r.notes };
  });
}
