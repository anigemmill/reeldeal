"use client";

import { ArrowLeft, Sparkles } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { signalLink, trendDraft, trendList, trendPublish, trendRetire, trendSave } from "@/app/(app)/_actions/trends";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { getTemplate } from "@/lib/templates/catalogue";
import { cleanValues, slotText, Template } from "@/lib/templates/schema";
import { Structure } from "./templates-screen";
import { TrendSignalsInbox, type SignalsData } from "./trend-signals-inbox";

/*
  Trend drops, for Reeldeal staff only (the page 404s for everyone else; the service and the
  database check too). A curator describes a format they've seen trending, AI drafts the
  template (or they start from a built-in one), they check the definition here, then
  publish it to every workspace's gallery for a few weeks.
  The definition is edited as JSON for now: it is an internal tool for a few people.
*/

type Item = {
  id: string; name: string; status: string; state: string; version: number; versions: number; example_links: string[];
  trend_added_at: string | null; retire_after: string | null; updated_at: string | null; definition: Record<string, unknown>; valid: boolean; duration_seconds: number | null;
};

const STATE: Record<string, { label: string; tone: "success" | "neutral" | "warning" | "outline" }> = {
  live: { label: "Live", tone: "success" },
  draft: { label: "Draft", tone: "neutral" },
  expired: { label: "Expired", tone: "warning" },
  retired: { label: "Retired", tone: "outline" },
};
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-NZ", { day: "numeric", month: "short", year: "numeric" }) : "–");

export function TrendManager({ initial, weeksDefault, starters, aiAvailable, signals }: { initial: Item[]; weeksDefault: number; starters: { id: string; name: string }[]; aiAvailable: boolean; signals: SignalsData }) {
  const [items, setItems] = useState(initial);
  const [json, setJson] = useState("");
  const [links, setLinks] = useState("");
  const [notes, setNotes] = useState("");
  const [starter, setStarter] = useState(starters[0]?.id ?? "");
  const [weeks, setWeeks] = useState(String(weeksDefault));
  const [busy, setBusy] = useState<string | null>(null);
  const [serverIssues, setServerIssues] = useState<string[]>([]);
  // The signal the editor's draft came from; linked to the template when it's saved.
  const [fromSignal, setFromSignal] = useState<{ id: string; title: string } | null>(null);
  const [inboxKey, setInboxKey] = useState(0);

  const refresh = async () => {
    const r = await trendList();
    if (r.ok) setItems(r.data.templates as Item[]);
  };
  const load = (definition: unknown, exampleLinks: string[] = [], signal: { id: string; title: string } | null = null) => {
    setFromSignal(signal);
    setJson(JSON.stringify(definition, null, 2));
    setLinks(exampleLinks.join("\n"));
    setServerIssues([]);
    document.getElementById("trend-editor")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Live check with the same schema the server uses.
  const check = useMemo(() => {
    if (!json.trim()) return null;
    let raw: Record<string, unknown>;
    try {
      raw = JSON.parse(json);
    } catch (e) {
      return { ok: false as const, issues: [`Not valid JSON: ${(e as Error).message}`] };
    }
    const r = Template.safeParse({ ...raw, kind: "trend", version: 1 });
    return r.success ? { ok: true as const, template: r.data } : { ok: false as const, issues: r.error.issues.map((x) => `${x.path.join(".") || "template"}: ${x.message}`) };
  }, [json]);

  const draft = async () => {
    setBusy("draft");
    const r = await trendDraft(notes);
    setBusy(null);
    if (!r.ok) return toast({ title: "Couldn't draft", description: r.error.message, tone: "danger" });
    load(r.data.definition);
    toast({ title: "Draft ready", description: r.data.valid ? "Check the wording is your own, then save." : `${r.data.issues.length} thing(s) to fix before saving.`, tone: r.data.valid ? "success" : "warning" });
  };

  const save = async () => {
    if (!check?.ok) return;
    setBusy("save");
    const r = await trendSave({ definition: JSON.parse(json), example_links: links.split(/\s+/).filter(Boolean) });
    setBusy(null);
    if (!r.ok) {
      setServerIssues((r.error.details?.issues as string[] | undefined) ?? [r.error.message]);
      return;
    }
    setServerIssues([]);
    if (fromSignal) {
      const l = await signalLink(fromSignal.id, r.data.id);
      if (l.ok) setInboxKey((k) => k + 1);
      setFromSignal(null);
    }
    toast({ title: `Saved ${r.data.name} (v${r.data.version})`, description: r.data.note, tone: "success" });
    await refresh();
  };

  const act = async (id: string, what: "publish" | "retire") => {
    setBusy(`${what}:${id}`);
    const r = what === "publish" ? await trendPublish(id, Number(weeks)) : await trendRetire(id);
    setBusy(null);
    if (!r.ok) return toast({ title: "Couldn't update", description: r.error.message, tone: "danger" });
    toast({ title: what === "publish" ? `Live until ${date(r.data.retire_after)}` : "Retired: out of the gallery", tone: "success" });
    await refresh();
  };

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-8 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
      <header className="flex flex-col gap-3">
        <Link href="/templates" className="inline-flex w-fit items-center gap-1.5 text-sm text-link underline-offset-4 hover:underline">
          <ArrowLeft className="size-4" aria-hidden /> Templates
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-[32px] font-semibold tracking-[-0.03em]">Manage trends</h1>
          <Badge tone="outline">Reeldeal staff only</Badge>
        </div>
        <ul className="max-w-3xl list-disc pl-5 text-sm text-ink-muted">
          <li>Describe the format in your own words. Never copy a creator&apos;s caption, voice-over, name, footage or sound.</li>
          <li>Example links point to public posts. They open on the platform; nothing is embedded or downloaded.</li>
          <li>Published templates show in every workspace&apos;s gallery, labelled Trending, until their date. Saving a live template puts the new version live straight away.</li>
        </ul>
      </header>

      <section aria-labelledby="list-h" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="list-h" className="font-display text-xl font-semibold">Trend templates</h2>
          <Field label="Weeks live (publish or renew)" className="w-52">
            <Input type="number" min={1} max={12} value={weeks} onChange={(e) => setWeeks(e.target.value)} />
          </Field>
        </div>
        {items.length ? (
          <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
            {items.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{t.name}</span>
                    <Badge tone={STATE[t.state]?.tone ?? "neutral"} size="sm">{STATE[t.state]?.label ?? t.state}</Badge>
                    {!t.valid ? <Badge tone="danger" size="sm">Needs fixing</Badge> : null}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-ink-muted">
                    {t.id} · v{t.version} · added {date(t.trend_added_at)} · until {date(t.retire_after)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => load(t.definition, t.example_links)}>Edit</Button>
                  <Button size="sm" variant="primary" disabled={!t.valid || !(Number(weeks) >= 1 && Number(weeks) <= 12)} loading={busy === `publish:${t.id}`} onClick={() => act(t.id, "publish")}>
                    {t.state === "draft" ? "Publish" : t.state === "live" ? "Extend" : "Renew"}
                  </Button>
                  {t.state !== "retired" ? (
                    <Button size="sm" variant="ghost" loading={busy === `retire:${t.id}`} onClick={() => act(t.id, "retire")}>Retire</Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-line bg-surface px-5 py-8 text-center text-ink-muted">No trend templates yet. Draft the first one below.</p>
        )}
      </section>

      <TrendSignalsInbox
        key={inboxKey}
        initial={signals}
        aiAvailable={aiAvailable}
        onDraft={(d) => {
          load(d.definition, d.example_links, { id: d.signal.id, title: d.signal.title });
          toast({ title: "Draft ready", description: d.valid ? "Check the wording is your own, then save." : `${d.issues.length} thing(s) to fix before saving.`, tone: d.valid ? "success" : "warning" });
        }}
      />

      <section id="trend-editor" aria-labelledby="edit-h" className="flex scroll-mt-6 flex-col gap-5">
        <h2 id="edit-h" className="font-display text-xl font-semibold">Editor</h2>
        {fromSignal ? <p className="text-sm text-ink-muted" role="status">Drafted from the signal “{fromSignal.title}”. Saving marks it used.</p> : null}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-ai" aria-hidden /> Draft with AI</h3>
            <Field label="What's the trend?" hint="Its structure, pacing, the text pattern, why it works. At least a couple of sentences.">
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={4000} rows={5} placeholder="Creators open on a close detail and hold it, then a whip pan reveals the full view; one short line of text…" />
            </Field>
            <Button variant="secondary" className="w-fit" disabled={!aiAvailable || notes.trim().length < 20} loading={busy === "draft"} onClick={draft}>
              Draft template
            </Button>
            {!aiAvailable ? <p className="text-xs text-ink-muted">AI isn&apos;t configured on this server. Start from a built-in template instead.</p> : null}
          </div>
          <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
            <h3 className="text-sm font-semibold">Or start from a built-in template</h3>
            <Field label="Template">
              <Select value={starter} onValueChange={setStarter} options={starters.map((s) => ({ value: s.id, label: s.name }))} />
            </Field>
            <Button variant="secondary" className="w-fit" onClick={() => { const t = getTemplate(starter); if (t) load({ ...t, id: `${t.id}-trend`, kind: "trend" }); }}>
              Copy into the editor
            </Button>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
          <div className="flex flex-col gap-3">
            <Field label="Definition (JSON)" hint="Same format as the built-in templates (src/lib/templates/schema.ts). The id can't change once saved.">
              <Textarea value={json} onChange={(e) => setJson(e.target.value)} rows={24} spellCheck={false} className="font-mono text-xs" />
            </Field>
            <Field label="Example links (optional, one per line, https only, up to 5)">
              <Textarea value={links} onChange={(e) => setLinks(e.target.value)} rows={3} spellCheck={false} className="font-mono text-xs" />
            </Field>
            <Button variant="primary" className="w-fit" disabled={!check?.ok} loading={busy === "save"} onClick={save}>
              Save {items.some((t) => check?.ok && t.id === check.template.id) ? "new version" : "draft"}
            </Button>
          </div>
          <aside aria-label="Check and preview" className="flex flex-col gap-3">
            {!check ? (
              <p className="text-sm text-ink-muted">Draft, copy or paste a definition to check it here.</p>
            ) : !check.ok || serverIssues.length ? (
              <div role="alert" className="rounded-md border border-danger/40 bg-danger/10 p-3 text-sm">
                <p className="font-semibold">Fix before saving</p>
                <ul className="mt-1 list-disc pl-5">
                  {[...(check.ok ? [] : check.issues), ...serverIssues].slice(0, 12).map((x) => <li key={x}>{x}</li>)}
                </ul>
              </div>
            ) : null}
            {check?.ok ? <Preview template={check.template} /> : null}
          </aside>
        </div>
      </section>
    </div>
  );
}

/** How the template reads with its example values filled in. */
export function Preview({ template }: { template: Template }) {
  const values = cleanValues(template, Object.fromEntries(template.fields.map((f) => [f.key, f.default ?? f.example])));
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <p className="text-sm"><span className="font-semibold">{template.name}</span> · {template.summary}</p>
      <Structure slots={template.slots.map((s) => ({ seconds: s.seconds, footage: s.want !== null }))} />
      <ol className="flex flex-col gap-1.5 text-sm">
        {template.slots.map((s, i) => (
          <li key={i}>
            <span className="font-mono text-[11px] text-ink-muted">{i + 1}.</span> <span className="font-medium">{s.role}</span> · {s.seconds}s · {s.want ?? "Text card"}
            {slotText(s, values) ? <span className="block text-ink-muted">“{slotText(s, values)}”</span> : null}
          </li>
        ))}
      </ol>
      <p className="font-mono text-[11px] text-ink-muted">{template.tier} · {template.formats.join(" · ")} · {template.music.mood}, {template.music.bpm[0]}–{template.music.bpm[1]} BPM</p>
    </div>
  );
}
