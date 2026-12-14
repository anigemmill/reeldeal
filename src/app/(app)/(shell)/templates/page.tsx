import type { Metadata } from "next";
import { Suspense } from "react";
import { TemplatesScreen } from "@/components/app/templates/templates-screen";
import { PageLoading } from "@/components/app/page-loading";
import { permissionsFor } from "@/server/auth/principal";
import { requireAppContext } from "@/server/app/session";
import { listBrands } from "@/server/services/brands";
import { listProjects } from "@/server/services/projects";
import { listTemplates } from "@/server/services/templates";
import { isStaff } from "@/server/services/trends";

export const metadata: Metadata = { title: "Templates" };

async function Templates() {
  const { ctx } = await requireAppContext("/templates");
  const [list, projects, brands, staff] = await Promise.all([listTemplates(ctx), listProjects(ctx, { limit: 50 }), listBrands(ctx), isStaff(ctx)]);
  return (
    <TemplatesScreen
      templates={list.templates}
      plan={list.plan}
      projects={projects.projects.map((p) => ({ id: p.id, name: p.name }))}
      brands={brands.brands.map((b) => ({ id: b.id, name: b.name }))}
      canEdit={permissionsFor(ctx.principal).can_create_and_edit}
      staff={staff}
    />
  );
}

export default function TemplatesPage() {
  return (
    <Suspense fallback={<PageLoading label="Loading templates" />}>
      <Templates />
    </Suspense>
  );
}
