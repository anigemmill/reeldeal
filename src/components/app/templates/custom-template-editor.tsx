"use client";

import { ArrowDown, ArrowLeft, ArrowUp, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { customSave } from "@/app/(app)/_actions/custom-templates";
import { PillToggle } from "@/components/ui/badge";
import { Button, IconButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/choice";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { GOAL_LABELS, GOALS, INDUSTRIES, INDUSTRY_LABELS, placeholders, Template, TEMPLATE_FORMATS, type TemplateField, type TemplateSlot } from "@/lib/templates/schema";
import { Preview } from "./trend-manager";

/*
  Editor for a workspace's own template (docs/templates-plan.md, T3). A form rather than
  JSON: customers edit what each scene wants, its text and timing. Words in {curly_brackets}
  become fields filled in each time the template is used; the fields list follows the text.
  Checked live with the same schema the server uses.
*/

type Def = Omit<Template, "id" | "version" | "kind" | "tier">;
type Brand = { id: string; name: string };

const human = (key: string) => key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Keep the fields in step with the {placeholders} the scenes use: add new ones, drop unused ones. */
function syncFields(def: Def): Def {
  const used = [...new Set(def.slots.flatMap((s) => [...placeholders(s.text), ...placeholders(s.fallback)]))];
  const fields: TemplateField[] = used.map((key) => def.fields.find((f) => f.key === key) ?? { key, label: human(key), example: human(key), required: true, max: 20 });
  return { ...def, fields };
}

export function CustomTemplateEditor({
  templateId, initial, notes = [], brands, brandLock, initialBrand = null, sourceProjectId, canEdit,
}: {
  /** Leave out to create a template. */
  templateId?: string;
  initial: Def;
  notes?: string[];
  /** Brand profiles to lock to (only when the plan allows brand-locked templates). */
  brands: Brand[];
  brandLock: boolean;
  initialBrand?: string | null;
  sourceProjectId?: string;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [def, setDef] = useState<Def>(() => syncFields(initial));
  // Stable keys for the scene rows, so per-row input state follows a scene when it moves.
  const [keys, setKeys] = useState<number[]>(() => initial.slots.map((_, i) => i));
  const [brand, setBrand] = useState<string>(initialBrand ?? "");
  const [busy, setBusy] = useState(false);
  const [serverIssues, setServerIssues] = useState<string[]>([]);

  const check = useMemo(() => {
    const r = Template.safeParse({ ...def, id: "preview", version: 1, kind: "custom", tier: "basic" });
    const where = (path: PropertyKey[]) =>
      path[0] === "slots" && typeof path[1] === "number" ? `Scene ${path[1] + 1}` : path[0] === "fields" && typeof path[1] === "number" ? `Field {${def.fields[path[1]]?.key}}` : path.length ? human(String(path[0])) : "Template";
    return r.success ? { ok: true as const, template: r.data } : { ok: false as const, issues: r.error.issues.map((x) => `${where(x.path)}: ${x.message.replace(/^preview: /, "")}`) };
  }, [def]);

  const set = <K extends keyof Def>(k: K, v: Def[K]) => setDef((d) => ({ ...d, [k]: v }));
  const setSlot = (i: number, patch: Partial<TemplateSlot>) => setDef((d) => syncFields({ ...d, slots: d.slots.map((s, k) => (k === i ? { ...s, ...patch } : s)) }));
  const swap = <T,>(list: T[], i: number, j: number) => {
    const out = [...list];
    [out[i], out[j]] = [out[j], out[i]];
    return out;
  };
  const moveSlot = (i: number, by: -1 | 1) => {
    setDef((d) => ({ ...d, slots: swap(d.slots, i, i + by) }));
    setKeys((k) => swap(k, i, i + by));
  };
  const removeSlot = (i: number) => {
    setDef((d) => syncFields({ ...d, slots: d.slots.filter((_, k) => k !== i) }));
    setKeys((k) => k.filter((_, n) => n !== i));
  };
  const addSlot = () => {
    setDef((d) => ({ ...d, slots: [...d.slots, { role: `Scene ${d.slots.length + 1}`, seconds: 2.5, want: "", keywords: [], text: null, transition: "cut" }] }));
    setKeys((k) => [...k, Math.max(-1, ...k) + 1]);
  };
  const setField = (key: string, patch: Partial<TemplateField>) => setDef((d) => ({ ...d, fields: d.fields.map((f) => (f.key === key ? { ...f, ...patch } : f)) }));
  const toggle = <T extends string>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const optionalKeys = new Set(def.fields.filter((f) => !f.required).map((f) => f.key));

  const save = async () => {
    if (!check.ok) return;
    setBusy(true);
    const r = await customSave({
      template_id: templateId,
      definition: def,
      brand_id: brandLock ? brand || null : undefined,
      source_project_id: templateId ? undefined : sourceProjectId,
    });
    setBusy(false);
    if (!r.ok) {
      setServerIssues((r.error.details?.issues as string[] | undefined) ?? [r.error.message]);
      return;
    }
    toast({ title: `Saved “${r.data.name}”`, description: r.data.note, tone: "success" });
    router.push("/templates/yours");
  };

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
      <header className="flex flex-col gap-3">
        <Link href="/templates/yours" className="inline-flex w-fit items-center gap-1.5 text-sm text-link underline-offset-4 hover:underline">
          <ArrowLeft className="size-4" aria-hidden /> Your templates
        </Link>
        <h1 className="font-display text-[32px] font-semibold tracking-[-0.03em]">{templateId ? "Edit template" : "Save as template"}</h1>
        <p className="max-w-3xl text-ink-muted">
          A template is a recipe: what each scene shows, for how long, and what it says. Next time, Reeldeal fills it from your library. Put words that change each time in curly brackets, like
          <code className="mx-1 rounded bg-surface-muted px-1 font-mono text-[13px]">{"{place}"}</code>, and they become fields to fill in.
        </p>
        {notes.length ? (
          <ul className="max-w-3xl list-disc rounded-md border border-line bg-surface-muted py-2 pr-3 pl-8 text-sm">
            {notes.map((n) => <li key={n}>{n}</li>)}
          </ul>
        ) : null}
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
        <div className="flex flex-col gap-6">
          <section aria-labelledby="about-h" className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
            <h2 id="about-h" className="font-display text-lg font-semibold">About</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name">
                <Input value={def.name} maxLength={60} onChange={(e) => set("name", e.target.value)} />
              </Field>
              <Field label="Summary" hint="One line for the gallery card.">
                <Input value={def.summary} maxLength={120} onChange={(e) => set("summary", e.target.value)} />
              </Field>
            </div>
            <Field label="Description">
              <Textarea value={def.description} maxLength={500} rows={2} onChange={(e) => set("description", e.target.value)} />
            </Field>
            <Chips label="Industries" options={INDUSTRIES.map((k) => ({ value: k, label: INDUSTRY_LABELS[k] }))} selected={def.industries} onToggle={(v) => set("industries", toggle(def.industries, v))} />
            <Chips label="Goals" options={GOALS.map((k) => ({ value: k, label: GOAL_LABELS[k] }))} selected={def.goals} onToggle={(v) => set("goals", toggle(def.goals, v))} />
            <Chips label="Formats" hint="The first is the default." options={TEMPLATE_FORMATS.map((k) => ({ value: k, label: k }))} selected={def.formats} onToggle={(v) => set("formats", toggle(def.formats, v))} />
            {brandLock ? (
              <Field label="Brand" hint="Lock the template to one brand: it always makes videos for that brand, with its name filled in.">
                <Select value={brand || "any"} onValueChange={(v) => setBrand(v === "any" ? "" : v)} options={[{ value: "any", label: "Any brand" }, ...brands.map((b) => ({ value: b.id, label: `Only ${b.name}` }))]} />
              </Field>
            ) : null}
          </section>

          <section aria-labelledby="scenes-h" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <h2 id="scenes-h" className="font-display text-lg font-semibold">Scenes <span className="font-normal text-ink-muted">({def.slots.length} of up to 12)</span></h2>
              <Button variant="secondary" size="sm" disabled={def.slots.length >= 12} onClick={addSlot}>
                <Plus aria-hidden /> Add scene
              </Button>
            </div>
            <ol className="flex flex-col gap-3">
              {def.slots.map((s, i) => (
                <li key={keys[i] ?? `extra-${i}`} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-ink-muted">Scene {i + 1}</span>
                    <div className="flex-1" />
                    <IconButton label={`Move scene ${i + 1} up`} size="sm" variant="ghost" disabled={i === 0} onClick={() => moveSlot(i, -1)}><ArrowUp aria-hidden /></IconButton>
                    <IconButton label={`Move scene ${i + 1} down`} size="sm" variant="ghost" disabled={i === def.slots.length - 1} onClick={() => moveSlot(i, 1)}><ArrowDown aria-hidden /></IconButton>
                    <IconButton label={`Remove scene ${i + 1}`} size="sm" variant="ghost" disabled={def.slots.length <= 2} onClick={() => removeSlot(i)}><Trash2 aria-hidden /></IconButton>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_120px_160px_140px]">
                    <Field label="Job of this scene">
                      <Input value={s.role} maxLength={40} onChange={(e) => setSlot(i, { role: e.target.value })} />
                    </Field>
                    <Field label="Seconds">
                      <Input type="number" min={1} max={15} step={0.5} value={s.seconds} onChange={(e) => setSlot(i, { seconds: Number(e.target.value) })} />
                    </Field>
                    <Field label="Shows">
                      <Select value={s.want === null ? "card" : "footage"} onValueChange={(v) => setSlot(i, v === "card" ? { want: null, keywords: [] } : { want: "" })} options={[{ value: "footage", label: "Footage" }, { value: "card", label: "Text card" }]} />
                    </Field>
                    <Field label="Then">
                      <Select value={s.transition} onValueChange={(v) => setSlot(i, { transition: v as TemplateSlot["transition"] })} options={[{ value: "cut", label: "Cut" }, { value: "dissolve", label: "Dissolve" }, { value: "fade", label: "Fade" }]} />
                    </Field>
                  </div>
                  {s.want !== null ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Footage wanted" hint="In plain words. Shown when someone uses the template.">
                        <Input value={s.want} maxLength={140} onChange={(e) => setSlot(i, { want: e.target.value })} />
                      </Field>
                      <KeywordsField value={s.keywords} onChange={(keywords) => setSlot(i, { keywords })} />
                    </div>
                  ) : null}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="On-screen text" hint={s.want === null ? "A text card needs text." : "Optional."}>
                      <Input value={s.text ?? ""} maxLength={80} onChange={(e) => setSlot(i, { text: e.target.value.trim() ? e.target.value : null })} />
                    </Field>
                    {placeholders(s.text).some((k) => optionalKeys.has(k)) ? (
                      <Field label="If an optional field is left empty, show" hint="Leave empty for no text. Can only use required fields.">
                        <Input value={s.fallback ?? ""} maxLength={80} onChange={(e) => setSlot(i, { fallback: e.target.value.trim() ? e.target.value : null })} />
                      </Field>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          </section>

          {def.fields.length ? (
            <section aria-labelledby="fields-h" className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
              <h2 id="fields-h" className="font-display text-lg font-semibold">Fields</h2>
              <p className="text-sm text-ink-muted">Filled in each time the template is used. They come from the {"{words}"} in your scenes&apos; text.</p>
              <ul className="flex flex-col divide-y divide-line">
                {def.fields.map((f) => (
                  <li key={f.key} className="flex flex-col gap-3 py-3">
                    <code className="font-mono text-xs text-ink-muted">{`{${f.key}}`}</code>
                    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_100px]">
                      <Field label="Label">
                        <Input value={f.label} maxLength={60} onChange={(e) => setField(f.key, { label: e.target.value })} />
                      </Field>
                      <Field label="Example" hint="Shown as a hint, never used as the value.">
                        <Input value={f.example} maxLength={60} onChange={(e) => setField(f.key, { example: e.target.value })} />
                      </Field>
                      <Field label="Max length">
                        <Input type="number" min={4} max={70} value={f.max} onChange={(e) => setField(f.key, { max: Number(e.target.value) })} />
                      </Field>
                    </div>
                    <div className="flex flex-wrap gap-x-6 gap-y-2">
                      <Checkbox label="Required" checked={f.required} onCheckedChange={(c) => setField(f.key, { required: c === true })} />
                      <Checkbox label="Fill in the brand's name" checked={f.prefill === "brand.name"} onCheckedChange={(c) => setField(f.key, { prefill: c === true ? "brand.name" : undefined })} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby="sound-h" className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
            <h2 id="sound-h" className="font-display text-lg font-semibold">Music and captions</h2>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_100px_100px]">
              <Field label="Music to suggest" hint="A mood, never a particular track.">
                <Input value={def.music.mood} maxLength={60} onChange={(e) => set("music", { ...def.music, mood: e.target.value })} />
              </Field>
              <Field label="BPM from">
                <Input type="number" min={50} max={200} value={def.music.bpm[0]} onChange={(e) => set("music", { ...def.music, bpm: [Number(e.target.value), def.music.bpm[1]] })} />
              </Field>
              <Field label="BPM to">
                <Input type="number" min={50} max={200} value={def.music.bpm[1]} onChange={(e) => set("music", { ...def.music, bpm: [def.music.bpm[0], Number(e.target.value)] })} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="With music, cut">
                <Select value={String(def.cut_grid)} onValueChange={(v) => set("cut_grid", Number(v) as Def["cut_grid"])} options={[{ value: "1", label: "On every beat" }, { value: "2", label: "Every 2 beats" }, { value: "4", label: "Once a bar" }]} />
              </Field>
              <Field label="Caption style">
                <Select value={def.captions.style} onValueChange={(v) => set("captions", { ...def.captions, style: v as Def["captions"]["style"] })} options={[{ value: "bold", label: "Bold" }, { value: "boxed", label: "Boxed" }, { value: "minimal", label: "Minimal" }]} />
              </Field>
              <Field label="Caption position">
                <Select value={def.captions.position} onValueChange={(v) => set("captions", { ...def.captions, position: v as Def["captions"]["position"] })} options={[{ value: "bottom", label: "Lower" }, { value: "middle", label: "Middle" }]} />
              </Field>
            </div>
          </section>
        </div>

        <aside aria-label="Check and preview" className="flex flex-col gap-3 lg:sticky lg:top-6 lg:self-start">
          {!check.ok || serverIssues.length ? (
            <div role="alert" className="rounded-md border border-danger/40 bg-danger/10 p-3 text-sm">
              <p className="font-semibold">Fix before saving</p>
              <ul className="mt-1 list-disc pl-5">
                {[...(check.ok ? [] : check.issues), ...serverIssues].slice(0, 10).map((x) => <li key={x}>{x}</li>)}
              </ul>
            </div>
          ) : null}
          {check.ok ? <Preview template={check.template} /> : null}
          <Button variant="primary" className="w-full" disabled={!check.ok || !canEdit} loading={busy} onClick={save}>
            {templateId ? "Save new version" : "Save template"}
          </Button>
          {!canEdit ? <p className="text-sm text-ink-muted">Viewers can look but not save.</p> : null}
          {templateId ? <p className="text-xs text-ink-muted">Videos already made from this template keep their storyboards.</p> : null}
        </aside>
      </div>
    </div>
  );
}

function Chips<T extends string>({ label, hint, options, selected, onToggle }: { label: string; hint?: string; options: { value: T; label: string }[]; selected: T[]; onToggle: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <span className="w-24 text-sm text-ink-muted">{label}</span>
      {options.map((o) => (
        <PillToggle key={o.value} size="sm" pressed={selected.includes(o.value)} onClick={() => onToggle(o.value)}>
          {o.label}
        </PillToggle>
      ))}
      {hint ? <span className="text-xs text-ink-muted">{hint}</span> : null}
    </div>
  );
}

/** Comma-separated keywords, typed freely and stored as a list. */
function KeywordsField({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join(", "));
  return (
    <Field label="Keywords" hint="Comma-separated words matched against your footage's tags and descriptions.">
      <Input
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onChange([...new Set(e.target.value.split(",").map((w) => w.trim().toLowerCase()).filter((w) => w.length >= 2))].slice(0, 32));
        }}
      />
    </Field>
  );
}
