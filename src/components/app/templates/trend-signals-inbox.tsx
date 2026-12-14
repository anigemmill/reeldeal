"use client";

import { ExternalLink, Inbox, RefreshCw, Upload } from "lucide-react";
import { useState } from "react";
import { signalDraft, signalImport, signalList, signalStatus, signalSync } from "@/app/(app)/_actions/trends";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/choice";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";

/*
  Trend signals inbox (docs/templates-plan.md, T4), staff only. Signals come from a CSV
  today, or a trend-data vendor once one is connected. Staff dismiss the noise and turn a
  good signal into a trend template: the AI drafts it from the signal and the curator's
  notes, and the draft opens in the editor below.
*/

type Status = "new" | "used" | "dismissed";
export type SignalsData = Extract<Awaited<ReturnType<typeof signalList>>, { ok: true }>["data"];
type Signal = SignalsData["signals"][number];
export type SignalDraft = Extract<Awaited<ReturnType<typeof signalDraft>>, { ok: true }>["data"];

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-NZ", { day: "numeric", month: "short" }) : "–");
const PLATFORM: Record<string, string> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube", other: "Other" };
const number = (n: number) => new Intl.NumberFormat("en-NZ", { notation: n >= 10000 ? "compact" : "standard" }).format(n);

export function TrendSignalsInbox({ initial, aiAvailable, onDraft }: { initial: SignalsData; aiAvailable: boolean; onDraft: (d: SignalDraft) => void }) {
  const [data, setData] = useState(initial);
  const [status, setStatus] = useState<Status>("new");
  const [region, setRegion] = useState("all");
  const [csv, setCsv] = useState("");
  const [allRegions, setAllRegions] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<{ line: number; reason: string }[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [notes, setNotes] = useState("");

  const refresh = async (s = status, r = region) => {
    const res = await signalList(s, r === "all" ? undefined : r);
    if (res.ok) setData(res.data);
  };

  const doImport = async () => {
    setBusy("import");
    const r = await signalImport(csv, allRegions);
    setBusy(null);
    if (!r.ok) return toast({ title: "Couldn't import", description: r.error.message, tone: "danger" });
    setSkipped(r.data.skipped);
    toast({ title: `${r.data.added} new, ${r.data.updated} updated`, description: r.data.skipped.length ? `${r.data.skipped.length} row(s) skipped: see the list.` : undefined, tone: r.data.skipped.length ? "warning" : "success" });
    if (!r.data.skipped.length) setCsv("");
    await refresh();
  };

  const sync = async (id: string) => {
    setBusy(`sync:${id}`);
    const r = await signalSync(id);
    setBusy(null);
    if (!r.ok) return toast({ title: "Couldn't sync", description: r.error.message, tone: "danger" });
    setSkipped(r.data.skipped);
    toast({ title: `${r.data.added} new, ${r.data.updated} updated`, tone: "success" });
    await refresh();
  };

  const setSignal = async (s: Signal, to: "new" | "dismissed") => {
    setBusy(`status:${s.id}`);
    const r = await signalStatus(s.id, to);
    setBusy(null);
    if (!r.ok) return toast({ title: "Couldn't update", description: r.error.message, tone: "danger" });
    await refresh();
  };

  const draft = async (s: Signal) => {
    setBusy(`draft:${s.id}`);
    const r = await signalDraft(s.id, notes);
    setBusy(null);
    if (!r.ok) return toast({ title: "Couldn't draft", description: r.error.message, tone: "danger" });
    setOpen(null);
    setNotes("");
    onDraft(r.data);
  };

  return (
    <section aria-labelledby="signals-h" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="signals-h" className="flex items-center gap-2 font-display text-xl font-semibold"><Inbox className="size-5" aria-hidden /> Trend signals</h2>
          <p className="max-w-2xl text-sm text-ink-muted">
            Things that look like they&apos;re trending in {data.regions.filter((r) => r !== "GLOBAL").join(" and ")} (plus global). Dismiss the noise; turn a good one into a template. Signals are links and words only, and customers never see them.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl label="Status" value={status} onValueChange={(v) => { setStatus(v as Status); void refresh(v as Status); }} options={(["new", "used", "dismissed"] as const).map((s) => ({ value: s, label: `${s[0].toUpperCase()}${s.slice(1)} (${data.counts[s] ?? 0})` }))} />
          <SegmentedControl label="Region" value={region} onValueChange={(v) => { setRegion(v); void refresh(status, v); }} options={[{ value: "all", label: "All" }, ...data.regions.map((r) => ({ value: r, label: r === "GLOBAL" ? "Global" : r }))]} />
        </div>
      </div>

      {data.signals.length ? (
        <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
          {data.signals.map((s) => (
            <li key={s.id} className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-medium break-words">{s.title}</span>
                    <Badge tone="outline" size="sm">{PLATFORM[s.platform] ?? s.platform} · {s.kind}</Badge>
                    <Badge tone="neutral" size="sm">{s.region === "GLOBAL" ? "Global" : s.region}</Badge>
                  </p>
                  {s.description ? <p className="mt-1 text-sm text-ink-muted">{s.description}</p> : null}
                  <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] text-ink-muted">
                    <span>{s.source} · seen {day(s.observed_at)}</span>
                    {Object.entries(s.metrics).map(([k, v]) => <span key={k}>{k.replace(/_/g, " ")} {number(v)}</span>)}
                    {s.template_id ? <span>→ template {s.template_id}</span> : null}
                  </p>
                  {s.kind === "sound" ? <p className="mt-1 text-xs text-ink-muted">A sound: customers can&apos;t use it in exported videos. A template can follow the format and suggest a matching mood.</p> : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  {s.url ? (
                    <Button asChild size="sm" variant="ghost">
                      <a href={s.url} target="_blank" rel="noopener noreferrer nofollow">Open <ExternalLink aria-hidden /><span className="sr-only">(opens in a new tab)</span></a>
                    </Button>
                  ) : null}
                  {s.status === "new" ? (
                    <>
                      <Button size="sm" variant="secondary" disabled={!aiAvailable} title={aiAvailable ? undefined : "AI isn't configured on this server"} onClick={() => { setOpen(open === s.id ? null : s.id); setNotes(""); }}>
                        Draft template…
                      </Button>
                      <Button size="sm" variant="ghost" loading={busy === `status:${s.id}`} onClick={() => setSignal(s, "dismissed")}>Dismiss</Button>
                    </>
                  ) : s.status === "dismissed" ? (
                    <Button size="sm" variant="ghost" loading={busy === `status:${s.id}`} onClick={() => setSignal(s, "new")}>Back to new</Button>
                  ) : null}
                </div>
              </div>
              {open === s.id ? (
                <div className="flex flex-col gap-2 rounded-md border border-line bg-surface-muted p-3">
                  <Field label="What does the format look like?" hint="Watch a few posts first. Describe structure, pacing and the text pattern in your own words. A hashtag alone makes a vague template.">
                    <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={3000} />
                  </Field>
                  <Button size="sm" variant="primary" className="w-fit" loading={busy === `draft:${s.id}`} onClick={() => draft(s)}>
                    Draft with AI
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-line bg-surface px-5 py-8 text-center text-ink-muted">
          {status === "new" ? "No new signals. Import a CSV below." : `No ${status} signals.`}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Upload className="size-4" aria-hidden /> Import a CSV</h3>
          <Field label="CSV" hint="Header row with platform (tiktok, instagram, youtube, other), kind (hashtag, sound, format, other), title, region (NZ, AU, GLOBAL…). Optional: id, description, url (https), observed_at, and number columns such as posts or growth.">
            <Textarea value={csv} onChange={(e) => setCsv(e.target.value)} rows={5} spellCheck={false} className="font-mono text-xs" placeholder={"platform,kind,title,region,url,posts\ntiktok,hashtag,#slowtravel,NZ,https://…,12400"} />
          </Field>
          <Checkbox label="Keep regions outside NZ, AU and global" checked={allRegions} onCheckedChange={(c) => setAllRegions(c === true)} />
          <Button variant="secondary" className="w-fit" disabled={!csv.trim()} loading={busy === "import"} onClick={doImport}>Import</Button>
          {skipped.length ? (
            <div role="status" className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
              <p className="font-semibold">Skipped rows</p>
              <ul className="mt-1 list-disc pl-5">{skipped.slice(0, 20).map((x) => <li key={x.line}>Line {x.line}: {x.reason}</li>)}</ul>
            </div>
          ) : null}
        </div>
        <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><RefreshCw className="size-4" aria-hidden /> Trend-data vendors</h3>
          {data.sources.length ? (
            data.sources.map((s) => (
              <Button key={s.id} variant="secondary" className="w-fit" loading={busy === `sync:${s.id}`} onClick={() => sync(s.id)}>Sync {s.label}</Button>
            ))
          ) : (
            <p className="text-sm text-ink-muted">No vendor is connected yet. Once one is chosen and its terms are checked, it plugs in here and its signals land in this inbox.</p>
          )}
        </div>
      </div>
    </section>
  );
}
