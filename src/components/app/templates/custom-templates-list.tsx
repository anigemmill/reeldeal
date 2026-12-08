"use client";

import { ArrowLeft, Lock } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { customArchive, customRestore } from "@/app/(app)/_actions/custom-templates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

/*
  The workspace's own templates (docs/templates-plan.md, T3): how many the plan allows,
  edit, archive and restore. New ones are saved from a storyboard in Studio.
*/

type Item = { id: string; name: string; status: string; version: number; brand: { id: string; name: string | null } | null; updated_at: string | null; valid: boolean; duration_seconds: number | null; scenes: number | null };
type Allowance = { used: number; limit: number | null; brand_lock: boolean; plan: string };

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-NZ", { day: "numeric", month: "short", year: "numeric" }) : "–");

export function CustomTemplatesList({ initial, allowance: initialAllowance, canEdit }: { initial: Item[]; allowance: Allowance; canEdit: boolean }) {
  const [items, setItems] = useState(initial);
  const [allowance, setAllowance] = useState(initialAllowance);
  const [busy, setBusy] = useState<string | null>(null);
  const none = allowance.limit === 0;
  const full = allowance.limit !== null && allowance.used >= allowance.limit;

  const act = async (t: Item) => {
    setBusy(t.id);
    const r = t.status === "active" ? await customArchive(t.id) : await customRestore(t.id);
    setBusy(null);
    if (!r.ok) return toast({ title: "Couldn't update", description: r.error.message, tone: "danger" });
    setItems((list) => list.map((x) => (x.id === t.id ? { ...x, status: r.data.status } : x)));
    setAllowance((a) => ({ ...a, used: a.used + (r.data.status === "active" ? 1 : -1) }));
    toast({ title: r.data.status === "active" ? `“${t.name}” is back in the gallery` : `Archived “${t.name}”`, tone: "success" });
  };

  const active = items.filter((t) => t.status === "active");
  const archived = items.filter((t) => t.status !== "active");
  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
      <header className="flex flex-col gap-3">
        <Link href="/templates" className="inline-flex w-fit items-center gap-1.5 text-sm text-link underline-offset-4 hover:underline">
          <ArrowLeft className="size-4" aria-hidden /> Templates
        </Link>
        <h1 className="font-display text-[32px] font-semibold tracking-[-0.03em]">Your templates</h1>
        <p className="max-w-2xl text-ink-muted">
          Save a storyboard you like as a template, and Reeldeal can make the same kind of video again from your library. To save one, open a project in Studio and choose “Save as template”.
        </p>
        <p className="text-sm" role="status">
          {none
            ? `Custom templates are on the Creator plan and up. Your ${allowance.plan} plan includes Reeldeal's templates.`
            : allowance.limit === null
              ? `${allowance.used} in use. Your ${allowance.plan} plan has no limit.`
              : `${allowance.used} of ${allowance.limit} in use on your ${allowance.plan} plan.${full ? " Archive one to make room, or upgrade for more." : ""}`}
          {!none && allowance.brand_lock ? " Templates can be locked to one brand." : ""}
        </p>
      </header>

      <Group title="In the gallery" items={active} empty="No templates yet." canEdit={canEdit} busy={busy} onAct={act} actLabel="Archive" />
      {archived.length ? <Group title="Archived" items={archived} canEdit={canEdit && !none} busy={busy} onAct={act} actLabel="Restore" disabled={full} /> : null}
    </div>
  );
}

function Group({ title, items, empty, canEdit, busy, onAct, actLabel, disabled }: { title: string; items: Item[]; empty?: string; canEdit: boolean; busy: string | null; onAct: (t: Item) => void; actLabel: string; disabled?: boolean }) {
  const id = `g-${title.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="font-display text-xl font-semibold">{title}</h2>
      {items.length ? (
        <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
          {items.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{t.name}</span>
                  {t.brand ? <Badge tone="outline" size="sm"><Lock aria-hidden /> {t.brand.name}</Badge> : null}
                  {!t.valid ? <Badge tone="danger" size="sm">Needs fixing</Badge> : null}
                </p>
                <p className="mt-1 font-mono text-[11px] text-ink-muted">
                  {t.scenes ?? "?"} scenes · {t.duration_seconds ? `${Math.round(t.duration_seconds)}s` : "?"} · v{t.version} · edited {date(t.updated_at)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm" variant="secondary">
                  <Link href={`/templates/yours/${t.id}`}>{canEdit ? "Edit" : "View"}</Link>
                </Button>
                {canEdit ? (
                  <Button size="sm" variant="ghost" loading={busy === t.id} disabled={disabled} title={disabled ? "Your plan's templates are all in use" : undefined} onClick={() => onAct(t)}>
                    {actLabel}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-line bg-surface px-5 py-8 text-center text-ink-muted">{empty}</p>
      )}
    </section>
  );
}
