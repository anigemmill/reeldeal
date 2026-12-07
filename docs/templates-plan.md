# Plan: ready-to-use templates, including trend-based ones

Status: **T1 built** (7 Dec 2026): the engine, 20 evergreen templates, the gallery and MCP tools
(see "Built in T1" below). T2–T4 are still plans. Asked for by the owner: "templates ready to use based off
trending social media videos as well as just general trends". Background: `docs/competitors/templify.md`
(Templify's main pull is 1,000+ templates). Pricing already sells templates (Free "Basic", Starter
"Standard", Creator 5 custom, Business and up unlimited custom), so this also closes a
"sold but disabled" gap.

## What a Reeldeal template is

Templify-style templates are fixed designs: drop your clips into slots. Reeldeal's advantage is that
it has already analysed the customer's footage, so a template here is a **recipe** the AI fills from
the library, which the customer then edits in Studio like any storyboard.

A template definition (versioned jsonb) holds:

| Part | Example |
|---|---|
| Format and length | 9:16, 12–20 s |
| Hook | "Question on screen over the most striking wide shot, 1.5 s" |
| Slots (ordered scenes) | role, beats or seconds, footage wanted ("people enjoying", "food close-up", "wide landscape"), text pattern, transition |
| Text patterns | `POV: you finally booked [PLACE]`, `3 things to do in [PLACE]`, with brand-voice rewriting |
| Pacing | cut grid (every beat, 2 beats, bar), uses the beat sync that now exists |
| Captions | on or off, style, position |
| Music brief | tempo range and mood, never a specific trending track (see "Music" below) |
| End card | call to action from the brand profile (book now, link in bio) |
| Labels | industry, goal (awareness, bookings, seasonal), platform, plan tier, **trend** metadata |

Applying a template is a new storyboard version on a project. Slots are matched to footage from the
existing AI analysis, and empty slots are shown as "needs a shot like…", never filled with invented
footage. After that it is ordinary Studio editing, beat sync and render. MCP gets `list_templates`
and `apply_template`.

## Two kinds of template

**1. Evergreen formats (general trends).** Formats that have worked on Reels and TikTok for a long
time and suit tourism and hospitality: POV, "3 things to do in…", day in the life, behind the
scenes, menu or room reveal, before/after, countdown, "come with me", seasonal promo, guest-reaction
style (the customer's own footage only), "Book now" ad. These need no trend data. **About 20 to start.**

**2. Trending now.** Short-lived formats spotted on TikTok and Instagram, turned into recipes.
They're labelled "Trending" with the date they were added, and retired automatically after a set
time (suggest 6 weeks) unless renewed. Retired templates stay usable in existing projects.

## Where trend information comes from

Ideas, structure and pacing can be reused; other people's videos, footage, exact wording and sounds
cannot. Reeldeal therefore **never downloads, stores or re-cuts trending videos**. It records the
format in its own words.

| Option | What it gives | Limits | Suggestion |
|---|---|---|---|
| **Editorial curation**: someone watches the platforms' own public trend pages (e.g. TikTok Creative Center) and the feeds, then writes up formats in an admin tool | Good judgement about what suits a business; legal; cheap | People's time; cadence depends on someone doing it | **Start here.** Weekly or fortnightly "trend drop" |
| **AI-assisted drafting** of the write-up: curator pastes notes or a description, AI drafts the template definition, curator reviews and publishes | Faster curation, consistent definitions | Still needs a human check; no video ingestion | Build with the admin tool |
| **Platform APIs** | Some trend and ads data | TikTok's research API is for non-commercial research; most trend pages have no commercial API, and scraping breaks platform terms | Don't rely on them. Check current terms before any use |
| **Paid trend-data vendor** | Automated trend signals, maybe by region | Cost; their licence terms; still needs curation into recipes | Owner decision, later |

Linking out to a public example post is fine (it opens on the platform); embedding or copying it is
not.

## Music

Trending sounds are usually licensed for personal use inside the platform, not for business videos
exported from another tool. Business accounts on TikTok and Instagram get a separate commercial
library. So a trend template:

- carries a **music brief** (tempo, mood, where the drop lands) that beat sync uses with the
  customer's own or (later) licensed tracks;
- offers **"export without music, add the sound when you post"**. The customer then picks a sound
  the platform allows for their account type, and the cuts still land on the beat if the tempo matches.

The second needs a small render option: skip the music mix and say so on the export.

## Data model (sketch, needs a migration)

- `templates`: id, `org_id` (null = Reeldeal's own, otherwise a customer's custom template), slug,
  name, description, kind (`evergreen` | `trend`), industries[], goals[], formats[], min_plan,
  status (`draft` | `published` | `retired`), `trend_added_at`, `retire_after`, `example_links`,
  created_by, timestamps.
- `template_versions`: immutable definition jsonb, like storyboards. Projects record which template
  version they came from (for "what's working" analytics later).
- RLS: everyone signed in reads published Reeldeal templates their plan allows; members read their
  org's own; only Reeldeal staff (a new role) publish global ones.
- Custom templates: "Save as template" from any storyboard, counted against the plan's allowance
  (`config/pricing.json`, never hard-coded).

## Screens

- **Templates** in the app nav: gallery with filters (industry, goal, platform, length, Trending),
  each card showing a looping preview made from **labelled sample footage** that Reeldeal owns or
  has licensed, not someone's trending video.
- Template detail: what it needs ("5 shots: 2 wide, 1 people, 1 food, 1 logo"), how well the
  customer's library matches ("4 of 5 found"), **Use template**.
- Autopilot: "Pick a template" or "Let Reeldeal choose" step.
- Staff-only admin: draft, preview, publish, retire, with the AI drafting helper.
- Designs needed: none of this is in `design/` yet. Brief the designer before building screens.

## Built in T1

- **Where templates live:** in code, not the database (`src/lib/templates/catalogue.ts`,
  validated by `catalogue.test.ts`). They are Reeldeal's own, change with releases, and need no
  migration. Customer-made templates (T3) will need a table.
- **Format:** `src/lib/templates/schema.ts`. Slots carry the footage wanted (words and keywords),
  a text pattern with `{fields}` and a fallback for optional ones, length and transition. Every
  text is checked to fit 80 characters with each field at its maximum.
- **Footage matching** (`src/server/templates/match.ts`): tags, AI tags, titles, descriptions and
  AI scene descriptions against each slot's keywords, plus orientation, quality and "in this
  project". Shots are "found", "stand-in" (best unused clip, flagged) or "needs footage" (left
  empty). Two scenes never use the same seconds of a clip.
- **Applying** (`src/server/services/templates.ts`): a new project or a new version of an existing
  one; required fields must be filled (business name and call to action are prefilled); music
  already on the project is kept and the cuts are synced to it on the template's grid; existing
  captions take the template's style. No AI and no charge.
- **AI option:** `generate_storyboard` with `template_id` gives the AI writer the recipe, for
  text in the brand's voice (normal AI rules: no invented facts).
- **Plans:** `templateTier` per plan in `config/pricing.json`. Free: the 6 basic templates; paid
  plans: all 20.
- **Previews:** cards draw each template's scenes to length instead of a sample video, until
  there is licensed sample footage (owner item 4).
- **Not recorded yet:** which template a storyboard came from (it needs a column; add with T3,
  when it's useful for "what's working").
- **No design file** for the gallery: built from the app's existing patterns. Worth a design pass.

## Phases

1. **T1 engine + evergreen set (built).** Template schema, apply-to-project with footage matching, MCP tools,
   about 20 evergreen tourism and hospitality templates, gallery. No trend data needed.
2. **T2 trend drops.** Admin tool, AI drafting helper, Trending label and auto-retire, "export
   without music" option, the first curated drop.
3. **T3 custom templates.** Save storyboard as template, brand-locked templates for agencies
   (Business and Agency plans), plan allowances enforced.
4. **T4 (optional).** Trend-data vendor, region filters (NZ/AU first), "what's working" from
   customers' own published results, if a posting integration exists.

## Needs the owner

1. **Who curates trends, and how often** (Outside In weekly? fortnightly?). This sets whether T2 is
   worth building now.
2. Region focus for trends: NZ/AU, or global.
3. Industries after tourism and hospitality, and the first 20 evergreen formats (a draft list is above).
4. Sample footage for previews: shoot or license a small set Reeldeal can show publicly.
5. Budget for a trend-data vendor (T4), if any.
6. The licensed music partner (also open in `docs/audio-captions.md`). Until then templates use the
   customer's own tracks or export without music.
7. Gallery designs.
