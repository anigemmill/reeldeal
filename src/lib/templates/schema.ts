import { z } from "zod";

/*
  Template format (docs/templates-plan.md). A template is a RECIPE, not a finished design:
  ordered slots that say what footage each scene wants, what text goes on it and how long
  it runs. Applying one fills the slots from the customer's own analysed footage and the
  values they type in; nothing is invented, and a slot with no suitable footage is left
  for them to fill.

  Shared by the server (engine, MCP) and the browser (gallery), so no server imports here.
*/

export const TEMPLATE_FORMATS = ["9:16", "1:1", "16:9", "4:5"] as const;
export const INDUSTRIES = ["accommodation", "activities", "food", "attractions", "events"] as const;
export const GOALS = ["awareness", "bookings", "seasonal", "engagement"] as const;
/** Free gets "basic" templates, paid plans "standard" too (config/pricing.json, templateTier). */
export const TIERS = ["basic", "standard"] as const;

export const INDUSTRY_LABELS: Record<(typeof INDUSTRIES)[number], string> = {
  accommodation: "Accommodation",
  activities: "Tours and activities",
  food: "Food and drink",
  attractions: "Attractions",
  events: "Events",
};
export const GOAL_LABELS: Record<(typeof GOALS)[number], string> = {
  awareness: "Get noticed",
  bookings: "Bookings",
  seasonal: "Seasonal",
  engagement: "Engagement",
};

const key = z.string().regex(/^[a-z][a-z0-9_]*$/);
/** Placeholders are {field_key}; every one must be a declared field. */
const PLACEHOLDER = /\{([a-z][a-z0-9_]*)\}/g;

export const TemplateField = z.strictObject({
  key,
  label: z.string().min(1).max(60),
  /** Shown as the input's placeholder. An example, never used as a value. */
  example: z.string().min(1).max(60),
  help: z.string().max(160).optional(),
  required: z.boolean(),
  max: z.number().int().min(4).max(70),
  /** Prefilled from the workspace, still editable. "brand.name" = the project's brand (or workspace) name. */
  prefill: z.enum(["brand.name"]).optional(),
  /** Prefilled default the customer can change (e.g. "Book now"). */
  default: z.string().max(60).optional(),
});
export type TemplateField = z.infer<typeof TemplateField>;

export const TemplateSlot = z.strictObject({
  /** Short name of the scene's job: Hook, Reveal, Detail, Call to action… */
  role: z.string().min(1).max(40),
  seconds: z.number().min(1).max(15),
  /** What footage this scene wants, in plain words (shown to the customer). Null for a text card. */
  want: z.string().max(140).nullable(),
  /** Words matched against the footage's tags, titles, descriptions and AI scene descriptions. */
  keywords: z.array(z.string().min(2).max(30)).max(32),
  /** On-screen text with {placeholders}; null = no text. */
  text: z.string().max(80).nullable(),
  /** Used instead of `text` when an optional field in it is left empty; null = no text. */
  fallback: z.string().max(80).nullable().optional(),
  transition: z.enum(["cut", "dissolve", "fade"]),
});
export type TemplateSlot = z.infer<typeof TemplateSlot>;

export const Template = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    version: z.number().int().min(1),
    name: z.string().min(1).max(60),
    summary: z.string().min(1).max(120),
    description: z.string().min(1).max(500),
    /** evergreen: Reeldeal's, in code. trend: Reeldeal's, published by staff. custom: a workspace's own. */
    kind: z.enum(["evergreen", "trend", "custom"]),
    tier: z.enum(TIERS),
    industries: z.array(z.enum(INDUSTRIES)).min(1),
    goals: z.array(z.enum(GOALS)).min(1),
    /** First is the default. */
    formats: z.array(z.enum(TEMPLATE_FORMATS)).min(1),
    /** Cut on every beat (1), every 2 beats, or every bar (4) when the video has music. */
    cut_grid: z.union([z.literal(1), z.literal(2), z.literal(4)]),
    music: z.strictObject({ mood: z.string().min(1).max(60), bpm: z.tuple([z.number().int().min(50), z.number().int().max(200)]) }),
    captions: z.strictObject({ style: z.enum(["bold", "boxed", "minimal"]), position: z.enum(["bottom", "middle"]) }),
    /** Advice shown before use (e.g. permissions for guest footage). */
    note: z.string().max(240).optional(),
    fields: z.array(TemplateField).max(8),
    slots: z.array(TemplateSlot).min(2).max(12),
  })
  .superRefine((t, ctx) => {
    const fields = new Map(t.fields.map((f) => [f.key, f]));
    if (fields.size !== t.fields.length) ctx.addIssue({ code: "custom", message: `${t.id}: duplicate field keys` });
    t.slots.forEach((s, i) => {
      for (const text of [s.text, s.fallback]) {
        for (const m of (text ?? "").matchAll(PLACEHOLDER)) {
          if (!fields.has(m[1])) ctx.addIssue({ code: "custom", path: ["slots", i], message: `${t.id}: unknown field {${m[1]}}` });
        }
        // Worst case: every placeholder filled to its maximum length still fits a scene's text.
        const longest = (text ?? "").replace(PLACEHOLDER, (_, k: string) => "x".repeat(fields.get(k)?.max ?? 0));
        if (longest.length > 80) ctx.addIssue({ code: "custom", path: ["slots", i], message: `${t.id}: text can reach ${longest.length} characters (max 80)` });
      }
      const optional = placeholders(s.text).some((k) => fields.get(k) && !fields.get(k)!.required);
      if (optional && s.fallback === undefined) ctx.addIssue({ code: "custom", path: ["slots", i], message: `${t.id}: text uses an optional field, so it needs a fallback` });
      if (s.fallback && placeholders(s.fallback).some((k) => !fields.get(k)?.required)) ctx.addIssue({ code: "custom", path: ["slots", i], message: `${t.id}: a fallback may only use required fields` });
      if (s.want === null && !s.text) ctx.addIssue({ code: "custom", path: ["slots", i], message: `${t.id}: a text card needs text` });
      if (s.want !== null && !s.keywords.length) ctx.addIssue({ code: "custom", path: ["slots", i], message: `${t.id}: a footage slot needs keywords` });
    });
    if (!t.slots.some((s) => s.want !== null)) ctx.addIssue({ code: "custom", message: `${t.id}: needs at least one footage slot` });
  });
export type Template = z.infer<typeof Template>;

export function placeholders(text: string | null | undefined): string[] {
  return [...(text ?? "").matchAll(PLACEHOLDER)].map((m) => m[1]);
}

export type FieldValues = Record<string, string>;

/** Clean the customer's values: trim, drop empties and unknown keys, cut to each field's maximum. */
export function cleanValues(t: Template, raw: Record<string, string | null | undefined>): FieldValues {
  const out: FieldValues = {};
  for (const f of t.fields) {
    const v = (raw[f.key] ?? "").replace(/\s+/g, " ").trim().slice(0, f.max).trim();
    if (v) out[f.key] = v;
  }
  return out;
}

/** Required fields still empty. */
export function missingFields(t: Template, values: FieldValues): TemplateField[] {
  return t.fields.filter((f) => f.required && !values[f.key]);
}

/** One slot's on-screen text with the values put in (fallback when an optional value is missing). */
export function slotText(slot: TemplateSlot, values: FieldValues): string | null {
  const fill = (text: string | null | undefined) => (text ? text.replace(PLACEHOLDER, (_, k: string) => values[k] ?? "") : null);
  if (!slot.text) return null;
  if (placeholders(slot.text).every((k) => values[k])) return fill(slot.text);
  return fill(slot.fallback ?? null);
}

export const totalSeconds = (t: Template) => Math.round(t.slots.reduce((a, s) => a + s.seconds, 0) * 10) / 10;
export const footageSlots = (t: Template) => t.slots.filter((s) => s.want !== null).length;
