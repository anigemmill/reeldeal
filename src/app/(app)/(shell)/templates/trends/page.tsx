import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageLoading } from "@/components/app/page-loading";
import { TrendManager } from "@/components/app/templates/trend-manager";
import { requireAppContext } from "@/server/app/session";
import { CATALOGUE } from "@/lib/templates/catalogue";
import { listTrendSignals } from "@/server/services/trend-signals";
import { isStaff, listTrendTemplates } from "@/server/services/trends";

export const metadata: Metadata = { title: "Manage trends" };

async function Trends() {
  const { ctx } = await requireAppContext("/templates/trends");
  // Not staff: the page doesn't exist for you (nothing here is useful without the rights).
  if (!(await isStaff(ctx))) notFound();
  const [list, signals] = await Promise.all([listTrendTemplates(ctx), listTrendSignals(ctx)]);
  return <TrendManager signals={signals} initial={list.templates} weeksDefault={list.weeks_default} starters={CATALOGUE.map((t) => ({ id: t.id, name: t.name }))} aiAvailable={Boolean(ctx.ai)} />;
}

export default function TrendsPage() {
  return (
    <Suspense fallback={<PageLoading label="Loading trend templates" />}>
      <Trends />
    </Suspense>
  );
}
