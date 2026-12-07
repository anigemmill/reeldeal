import type { Metadata } from "next";
import { Suspense } from "react";
import { CustomTemplatesList } from "@/components/app/templates/custom-templates-list";
import { PageLoading } from "@/components/app/page-loading";
import { permissionsFor } from "@/server/auth/principal";
import { requireAppContext } from "@/server/app/session";
import { listCustomTemplates } from "@/server/services/custom-templates";

export const metadata: Metadata = { title: "Your templates" };

async function Yours() {
  const { ctx } = await requireAppContext("/templates/yours");
  const list = await listCustomTemplates(ctx, { include_archived: true });
  return <CustomTemplatesList initial={list.templates} allowance={list.allowance} canEdit={permissionsFor(ctx.principal).can_create_and_edit} />;
}

export default function YoursPage() {
  return (
    <Suspense fallback={<PageLoading label="Loading your templates" />}>
      <Yours />
    </Suspense>
  );
}
