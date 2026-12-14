"use client";

import { Clock, ExternalLink, Film, LayoutTemplate, Lock, Music, Pencil, Search, TrendingUp, Type, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { makeFromTemplate, templatePreview } from "@/app/(app)/_actions/templates";
import { Badge, PillToggle } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { SegmentedControl } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { GOAL_LABELS, GOALS, INDUSTRIES, INDUSTRY_LABELS } from "@/lib/templates/schema";
import { cn } from "@/lib/utils";

/*
  Templates gallery (docs/templates-plan.md). No design file exists yet: built from the
  app's existing patterns and tokens. Cards show the template's structure (scenes drawn to
  length) rather than a sample video, because there is no licensed sample footage yet.
  The workspace's own templates come first ("Yours"), then trend templates (published by
  Reeldeal staff, labelled with the date added), then Reeldeal's evergreen formats.
*/

type Format = "9:16" | "1:1" | "16:9" | "4:5";
type Summary = {
  id: string; name: string; summary: string; kind: string; tier: string; available: boolean; industries: string[]; goals: string[]; formats: Format[];
  duration_seconds: number; scenes: number; footage_shots: number;
  trend: { added_at: string; retires_at: string; example_links: string[] } | null;
  custom: { brand_id: string | null; brand_name: string | null; updated_at: string } | null;
  structure: { seconds: number; footage: boolean }[];
};

const day = (iso: string) => new Date(iso).toLocaleDateString("en-NZ", { day: "numeric", month: "short" });
type Preview = Extract<Awaited<ReturnType<typeof templatePreview>>, { ok: true }>["data"];

export function TemplatesScreen({
  templates, plan, projects, brands, canEdit, staff = false,
}: {
  templates: Summary[];
  plan: { name: string; template_tier: string; custom_templates?: number | null };
  projects: { id: string; name: string }[];
  brands: { id: string; name: string }[];
  canEdit: boolean;
  staff?: boolean;
}) {
  const [show, setShow] = useState<"all" | "yours" | "trending">("all");
  const [industry, setIndustry] = useState<string | null>(null);
  const [goal, setGoal] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return templates.filter((t) => (show === "all" || (show === "trending" ? t.trend : t.custom)) && (!industry || t.industries.includes(industry)) && (!goal || t.goals.includes(goal)) && (!q || `${t.name} ${t.summary}`.toLowerCase().includes(q)));
  }, [templates, industry, goal, query, show]);
  const trends = templates.filter((t) => t.trend).length;
  const yours = templates.filter((t) => t.custom).length;
  const customAllowed = plan.custom_templates !== 0;

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h1 className="font-display text-[32px] font-semibold tracking-[-0.03em]">Templates</h1>
          <div className="flex flex-wrap gap-2">
            {staff ? (
              <Button asChild variant="secondary">
                <Link href="/templates/trends">Manage trends</Link>
              </Button>
            ) : null}
            {customAllowed || yours ? (
              <Button asChild variant="secondary">
                <Link href="/templates/yours">Your templates</Link>
              </Button>
            ) : null}
          </div>
        </div>
        <p className="max-w-2xl text-ink-muted">
          Proven short-video formats. Pick one and Reeldeal fills it with your own analysed footage, ready to edit in Studio. Nothing is charged until you render.
        </p>
        {plan.template_tier === "basic" ? <p className="text-sm text-ink-muted">Your {plan.name} plan includes the basic templates. The rest come with paid plans.</p> : null}
      </header>

      <section aria-label="Filters" className="flex flex-col gap-3">
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
          <Input type="search" aria-label="Search templates" placeholder="Search templates" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-10" />
        </div>
        <FilterRow label="Industry" value={industry} onChange={setIndustry} options={INDUSTRIES.map((k) => ({ value: k, label: INDUSTRY_LABELS[k] }))} />
        <FilterRow label="Goal" value={goal} onChange={setGoal} options={GOALS.map((k) => ({ value: k, label: GOAL_LABELS[k] }))} />
        {trends || yours ? (
          <div role="group" aria-label="Show" className="flex flex-wrap items-center gap-2">
            <span className="w-16 text-sm text-ink-muted">Show</span>
            <PillToggle size="sm" pressed={show === "all"} onClick={() => setShow("all")}>
              All
            </PillToggle>
            {yours ? (
              <PillToggle size="sm" pressed={show === "yours"} onClick={() => setShow(show === "yours" ? "all" : "yours")}>
                <UserRound aria-hidden /> Yours ({yours})
              </PillToggle>
            ) : null}
            {trends ? (
              <PillToggle size="sm" pressed={show === "trending"} onClick={() => setShow(show === "trending" ? "all" : "trending")}>
                <TrendingUp aria-hidden /> Trending now ({trends})
              </PillToggle>
            ) : null}
          </div>
        ) : null}
      </section>

      <p className="sr-only" aria-live="polite">{shown.length} templates</p>
      {shown.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {shown.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => setOpen(t.id)} className="group flex h-full w-full flex-col gap-3 rounded-xl border border-line bg-surface p-4 text-left hover:border-line-strong">
                <Structure slots={t.structure} />
                <span className="flex items-start justify-between gap-2">
                  <span className="font-display text-lg leading-tight font-semibold group-hover:underline">{t.name}</span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    {t.trend ? (
                      <Badge tone="primary" size="sm">
                        <TrendingUp aria-hidden /> Trending · {day(t.trend.added_at)}
                      </Badge>
                    ) : null}
                    {t.custom ? (
                      <Badge tone="neutral" size="sm">
                        <UserRound aria-hidden /> Yours
                      </Badge>
                    ) : null}
                    {t.custom?.brand_name ? (
                      <Badge tone="outline" size="sm">
                        <Lock aria-hidden /> {t.custom.brand_name}
                      </Badge>
                    ) : null}
                    {t.available ? null : (
                      <Badge tone="outline" size="sm">
                        <Lock aria-hidden /> {t.custom ? "Creator plan" : "Paid plans"}
                      </Badge>
                    )}
                  </span>
                </span>
                <span className="text-sm text-ink-muted">{t.summary}</span>
                <span className="mt-auto flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] text-ink-muted">
                  <span>{Math.round(t.duration_seconds)}s</span>
                  <span>{t.footage_shots} shots</span>
                  <span>{t.formats.join(" · ")}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-line bg-surface px-5 py-8 text-center text-ink-muted">No templates match those filters.</p>
      )}

      {open ? (
        <TemplateDialog
          key={open}
          summary={templates.find((t) => t.id === open)!}
          projects={projects}
          brands={brands}
          canEdit={canEdit}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </div>
  );
}

function FilterRow({ label, value, onChange, options }: { label: string; value: string | null; onChange: (v: string | null) => void; options: { value: string; label: string }[] }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <span className="w-16 text-sm text-ink-muted">{label}</span>
      <PillToggle size="sm" pressed={value === null} onClick={() => onChange(null)}>
        All
      </PillToggle>
      {options.map((o) => (
        <PillToggle key={o.value} size="sm" pressed={value === o.value} onClick={() => onChange(value === o.value ? null : o.value)}>
          {o.label}
        </PillToggle>
      ))}
    </div>
  );
}

/** The template's scenes drawn to length: footage shots in blue, text cards plain. */
export function Structure({ slots }: { slots: { seconds: number; footage: boolean }[] }) {
  const total = slots.reduce((a, s) => a + s.seconds, 0) || 1;
  return (
    <span className="flex h-16 w-full items-stretch gap-0.5 overflow-hidden rounded-md bg-surface-muted p-1" aria-hidden>
      {slots.map((s, i) => (
        <span
          key={i}
          style={{ flexGrow: s.seconds / total }}
          className={cn("flex min-w-0 basis-0 items-end rounded-[4px] px-1 pb-1", s.footage ? "bg-primary/80 text-primary-foreground" : "border border-line-strong bg-surface text-ink-muted")}
        >
          {s.footage ? <Film className="size-3 shrink-0 opacity-80" /> : <Type className="size-3 shrink-0" />}
        </span>
      ))}
    </span>
  );
}

function TemplateDialog({
  summary, projects, brands, canEdit, onClose,
}: {
  summary: Summary;
  projects: { id: string; name: string }[];
  brands: { id: string; name: string }[];
  canEdit: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [target, setTarget] = useState<string>("new");
  const [format, setFormat] = useState<Format>(summary.formats[0]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string> | null>(null);
  const [projectName, setProjectName] = useState(summary.name);
  const lock = summary.custom?.brand_id ?? null;
  const [brandId, setBrandId] = useState<string>(lock ?? brands[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; fields: string[] } | null>(null);

  // Library coverage depends on the project (its clips come first) and the format.
  useEffect(() => {
    let live = true;
    templatePreview(summary.id, target === "new" ? undefined : target, format).then((r) => {
      if (!live) return;
      if (!r.ok) return setLoadError(r.error.message);
      setPreview(r.data);
      setValues((v) => v ?? r.data.prefill);
    });
    return () => {
      live = false;
    };
  }, [summary.id, target, format]);

  const t = preview?.template;
  const submit = async () => {
    if (!values) return;
    setBusy(true);
    setError(null);
    const r = await makeFromTemplate({
      template_id: summary.id,
      format,
      values,
      ...(target === "new" ? { project_name: projectName.trim() || summary.name, brand_id: brandId || undefined } : { project_id: target }),
    });
    setBusy(false);
    if (!r.ok) return setError({ message: r.error.message, fields: (r.error.details?.missing_fields as string[] | undefined) ?? [] });
    const { missing, loose } = r.data.library;
    toast({
      title: "Storyboard ready",
      description: missing ? `${missing} shot${missing === 1 ? " needs" : "s need"} footage: look for "Needs footage" in Studio.` : loose ? `Check the ${loose} stand-in shot${loose === 1 ? "" : "s"}.` : "Every shot found footage.",
      tone: missing ? "warning" : "success",
    });
    router.push(`/studio?project=${r.data.project_id}`);
  };

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      size="lg"
      title={summary.name}
      description={summary.summary}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {summary.custom && canEdit ? (
            <Button asChild variant="ghost" className={summary.available ? "mr-auto" : undefined}>
              <Link href={`/templates/yours/${summary.id}`}><Pencil aria-hidden /> Edit template</Link>
            </Button>
          ) : null}
          {!summary.available ? <span className="mr-auto text-sm text-ink-muted">{summary.custom ? "Your plan keeps this template saved. Custom templates are on the Creator plan and up." : "This template comes with paid plans."}</span> : !canEdit ? <span className="mr-auto text-sm text-ink-muted">Viewers can browse templates but not use them.</span> : null}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="action" onClick={submit} loading={busy} disabled={!summary.available || !canEdit || !values}>
            Use template
          </Button>
        </div>
      }
    >
      {loadError ? (
        <p role="alert" className="text-sm text-danger">{loadError}</p>
      ) : !t || !values ? (
        <p className="text-sm text-ink-muted" role="status">Checking your library…</p>
      ) : (
        <div className="flex flex-col gap-6">
          <p className="text-sm">{t.description}</p>
          {t.note ? <p className="rounded-md border border-line bg-surface-muted px-3 py-2 text-sm">{t.note}</p> : null}
          {summary.trend ? <TrendNote trend={summary.trend} /> : null}
          {lock ? <p className="rounded-md border border-line bg-surface-muted px-3 py-2 text-sm">Locked to <span className="font-semibold">{summary.custom?.brand_name}</span>: it makes videos for that brand only, in a new project or one of its projects.</p> : null}
          <p className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-ink-muted">
            <span className="inline-flex items-center gap-1"><Clock className="size-3" aria-hidden /> {Math.round(t.duration_seconds)}s</span>
            <span className="inline-flex items-center gap-1"><Music className="size-3" aria-hidden /> {t.music.mood}, {t.music.bpm[0]}–{t.music.bpm[1]} BPM</span>
            <span>Cuts {t.cut_grid === 1 ? "on every beat" : t.cut_grid === 2 ? "every 2 beats" : "once a bar"} with music</span>
          </p>

          <section aria-labelledby="tpl-scenes" className="flex flex-col gap-2">
            <h3 id="tpl-scenes" className="text-sm font-semibold">
              Scenes and your footage{" "}
              <span className="font-normal text-ink-muted">
                ({preview.library.good + preview.library.loose} of {preview.library.footage_shots} shots found in {preview.library.clips} analysed clip{preview.library.clips === 1 ? "" : "s"})
              </span>
            </h3>
            <ol className="flex flex-col divide-y divide-line rounded-md border border-line">
              {preview.library.slots.map((s, i) => (
                <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                  <span className="w-6 font-mono text-[11px] text-ink-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{s.role}</span> <span className="text-ink-muted">· {s.seconds}s · {s.want ?? "Text card"}</span>
                  </span>
                  <SlotStatus slot={s} />
                </li>
              ))}
            </ol>
            {preview.library.missing ? <p className="text-sm text-ink-muted">Shots with no footage are left as “Needs footage” scenes for you to fill in Studio.</p> : null}
          </section>

          <section aria-labelledby="tpl-text" className="flex flex-col gap-3">
            <h3 id="tpl-text" className="text-sm font-semibold">On-screen text</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {t.fields.map((f) => (
                <Field key={f.key} label={f.label} hint={f.help} error={error?.fields.includes(f.key) ? "Fill this in" : undefined}>
                  <Input
                    value={values[f.key] ?? ""}
                    maxLength={f.max}
                    placeholder={f.example}
                    required={f.required}
                    onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                  />
                </Field>
              ))}
            </div>
          </section>

          <section aria-labelledby="tpl-where" className="flex flex-col gap-3">
            <h3 id="tpl-where" className="text-sm font-semibold">Where to put it</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Project">
                <Select value={target} onValueChange={setTarget} options={[{ value: "new", label: "New project" }, ...projects.map((p) => ({ value: p.id, label: p.name }))]} />
              </Field>
              {target === "new" ? (
                <Field label="Project name">
                  <Input value={projectName} onChange={(e) => setProjectName(e.target.value)} maxLength={160} />
                </Field>
              ) : null}
              {target === "new" && lock ? (
                <Field label="Brand" hint="This template is locked to one brand.">
                  <Input value={summary.custom?.brand_name ?? ""} readOnly />
                </Field>
              ) : target === "new" && brands.length ? (
                <Field label="Brand">
                  <Select value={brandId} onValueChange={setBrandId} options={brands.map((b) => ({ value: b.id, label: b.name }))} />
                </Field>
              ) : null}
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">Format</span>
                <SegmentedControl label="Format" value={format} onValueChange={(v) => setFormat(v as Format)} options={summary.formats.map((f) => ({ value: f, label: f }))} />
              </div>
            </div>
            {target !== "new" ? <p className="text-sm text-ink-muted">Saved as a new storyboard version. Earlier versions stay in the project&apos;s history.</p> : null}
          </section>
          {error ? <p role="alert" className="text-sm text-danger">{error.message}</p> : null}
        </div>
      )}
    </Modal>
  );
}

function TrendNote({ trend }: { trend: NonNullable<Summary["trend"]> }) {
  return (
    <div className="flex flex-col gap-2 rounded-md border border-line bg-surface-muted px-3 py-2.5 text-sm">
      <p>
        <span className="font-semibold">Trending format</span>, added {day(trend.added_at)}. In the gallery until {day(trend.retires_at)}; videos you make from it stay yours.
      </p>
      <p className="text-ink-muted">
        Trending sounds usually can&apos;t be used in business videos made outside the app. When you render, tick “Leave the music out”, then add a sound the platform allows for your account when you post.
      </p>
      {trend.example_links.length ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {trend.example_links.map((href, i) => (
            <li key={href}>
              <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-link underline-offset-4 hover:underline">
                Example {i + 1} <ExternalLink className="size-3" aria-hidden />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function SlotStatus({ slot }: { slot: Preview["library"]["slots"][number] }) {
  if (slot.match === "card") return <Badge tone="outline" size="sm"><LayoutTemplate aria-hidden /> Text card</Badge>;
  if (slot.match === "missing") return <Badge tone="danger" size="sm">Needs footage</Badge>;
  return (
    <span className="flex max-w-full min-w-0 items-center gap-2">
      <Badge tone={slot.match === "good" ? "success" : "warning"} size="sm">{slot.match === "good" ? "Found" : "Stand-in"}</Badge>
      <span className="truncate text-xs text-ink-muted">{slot.clip?.title}</span>
    </span>
  );
}
