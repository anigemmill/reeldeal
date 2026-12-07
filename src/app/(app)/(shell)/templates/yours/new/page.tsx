import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CustomTemplateEditor } from "@/components/app/templates/custom-template-editor";
import { PageLoading } from "@/components/app/page-loading";
import { permissionsFor } from "@/server/auth/principal";
import { requireAppContext } from "@/server/app/session";
import { AppError } from "@/server/errors";
import { listBrands } from "@/server/services/brands";
import { draftFromStoryboard, listCustomTemplates } from "@/server/services/custom-templates";

export const metadata: Metadata = { title: "Save as template" };

function Problem({ message }: { message: string }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 px-4 py-10 sm:px-6">
      <h1 className="font-display text-2xl font-semibold">Can&apos;t save this as a template yet</h1>
      <p className="text-ink-muted">{message}</p>
      <Link href="/templates/yours" className="text-link underline-offset-4 hover:underline">Your templates</Link>
    </div>
  );
}

async function NewTemplate({ searchParams }: { searchParams: Promise<{ project?: string; storyboard?: string }> }) {
  const { project, storyboard } = await searchParams;
  const { ctx } = await requireAppContext("/templates/yours/new");
  if (!project) return <Problem message="Open a project in Studio and choose “Save as template”." />;
  const list = await listCustomTemplates(ctx);
  const { limit, used, plan } = list.allowance;
  if (limit === 0) return <Problem message={`Custom templates are on the Creator plan and up. Your ${plan} plan includes Reeldeal's templates.`} />;
  if (limit !== null && used >= limit) return <Problem message={`Your ${plan} plan includes ${limit} custom template${limit === 1 ? "" : "s"}, and they're all in use. Archive one you no longer use, or upgrade for more.`} />;
  let draft;
  try {
    draft = await draftFromStoryboard(ctx, { project_id: project, storyboard_id: storyboard });
  } catch (e) {
    if (e instanceof AppError) return <Problem message={e.message} />;
    throw e;
  }
  const brands = list.allowance.brand_lock ? (await listBrands(ctx)).brands.map((b) => ({ id: b.id, name: b.name })) : [];
  return (
    <CustomTemplateEditor
      initial={draft.definition}
      notes={draft.notes}
      brands={brands}
      brandLock={list.allowance.brand_lock}
      sourceProjectId={draft.source.project_id}
      canEdit={permissionsFor(ctx.principal).can_create_and_edit}
    />
  );
}

export default function NewTemplatePage(props: { searchParams: Promise<{ project?: string; storyboard?: string }> }) {
  return (
    <Suspense fallback={<PageLoading label="Reading the storyboard" />}>
      <NewTemplate {...props} />
    </Suspense>
  );
}
