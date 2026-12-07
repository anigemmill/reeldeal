import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CustomTemplateEditor } from "@/components/app/templates/custom-template-editor";
import { PageLoading } from "@/components/app/page-loading";
import { Template } from "@/lib/templates/schema";
import { permissionsFor } from "@/server/auth/principal";
import { requireAppContext } from "@/server/app/session";
import { AppError } from "@/server/errors";
import { listBrands } from "@/server/services/brands";
import { getCustomTemplate, listCustomTemplates } from "@/server/services/custom-templates";

export const metadata: Metadata = { title: "Edit template" };

async function EditTemplate({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ctx } = await requireAppContext(`/templates/yours/${id}`);
  const t = await getCustomTemplate(ctx, id).catch((e) => {
    if (e instanceof AppError && e.code === "not_found") notFound();
    throw e;
  });
  const { allowance } = await listCustomTemplates(ctx);
  const brands = allowance.brand_lock || t.brand ? (await listBrands(ctx)).brands.map((b) => ({ id: b.id, name: b.name })) : [];
  // Stored definitions leave out what the row decides; fill them for the form's types.
  const def = { ...t.definition } as unknown as Omit<Template, "id" | "version" | "kind" | "tier">;
  return (
    <CustomTemplateEditor
      templateId={t.id}
      initial={def}
      brands={brands}
      brandLock={allowance.brand_lock}
      initialBrand={t.brand?.id ?? null}
      canEdit={permissionsFor(ctx.principal).can_create_and_edit && allowance.limit !== 0}
    />
  );
}

export default function EditTemplatePage(props: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageLoading label="Loading the template" />}>
      <EditTemplate {...props} />
    </Suspense>
  );
}
