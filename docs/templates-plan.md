# Plan: ready-to-use templates, including trend-based ones

Status: **T1 built** (7 Dec 2026): the engine, 20 evergreen templates, the gallery and MCP tools
(see "Built in T1" below). **T2 tooling built** (7 Dec 2026, see "Built in T2"); no trend is
published yet, because that needs a curator. **T3 custom templates built** (7 Dec 2026, see
"Built in T3"). **T4 trend signals built, vendor-neutral** (8 Dec 2026, see "Built in T4"); no
vendor is connected yet. Asked for by the owner: "templates ready to use based off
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

## Built in T2

**Before it goes live:** apply migration `20261208000001_trend_templates` (owner approval; additive:
three new tables and one function, nothing existing changes). Rollback:
`supabase/rollback/20261208000001_trend_templates.down.sql`. Deploy the code after the migration:
the gallery reads the new `templates` table. Then make the curator staff:
`npm run staff -- --add <email>` (also `--list`, `--remove`).

- **Where trend templates live:** in the database, so a drop goes live without a release.
  `templates` (status, dates, example links) and `template_versions` (immutable definitions, same
  format as the built-in ones). Saving a live template adds a version and puts it live at once.
- **Staff:** `platform_staff`, a list no app role can read or change; only the `staff` script (owner
  connection) edits it. `private.is_staff()` drives the RLS: staff read and write everything,
  everyone else reads only published templates that haven't passed their date. No one can delete
  a template or change a saved version.
- **Trending and auto-retire:** publishing sets `retire_after` (6 weeks by default, 1–12). Past it,
  the template disappears from every gallery and from `apply_template` by itself; staff can
  renew it (keeps the first "added" date) or retire it now. Projects already made from it keep
  their storyboards.
- **Gallery:** trend templates come first, with a "Trending · date" label, a "Trending now" filter,
  and in the details their dates, music advice and up to 5 example links (open on the platform;
  nothing embedded or downloaded). Trend templates are standard tier (paid plans).
- **Staff page** `/templates/trends` (404 for everyone else; "Manage trends" in the gallery for
  staff): list with Live / Draft / Expired / Retired, publish, extend, renew, retire; a JSON
  editor checked live against the template format, with a preview of the scenes; start from a
  built-in template.
- **AI drafting helper:** the curator describes the format in their own words; the AI returns a
  draft definition (checked against the format, with any problems listed) that the curator edits.
  It saves nothing, and is told not to copy any creator's caption, voice-over, name or sound.
- **Export without music:** "Leave the music out" in the render quote (and `without_music` on
  `create_video`), for posting with a platform's trending sound. The quote records the choice;
  exports show "Without music".
- **Not built:** the first drop itself. Trends need a person who watches the platforms
  (owner item 1); nothing is invented to fill the gallery.

## Built in T3

**Before it goes live:** apply migration `20261209000001_custom_templates` (owner approval;
additive: two new tables, nothing existing changes), after `20261208000001`. Rollback:
`supabase/rollback/20261209000001_custom_templates.down.sql`. Deploy the code after the migration:
the gallery reads the new tables.

- **Save as template:** Studio's header has "Save as template" for the version on screen
  (`/templates/yours/new`). Reeldeal drafts the recipe from the storyboard, with no AI:
  - each footage scene's "footage wanted" comes from the clip's analysis at that point (or the
    scene's description), with keywords from its tags;
  - text, timing and transitions are copied;
  - "Needs footage" scenes stay footage scenes;
  - the brand's name in the text becomes a Business name field, filled in for whichever brand
    uses the template next;
  - music becomes a mood and tempo range (never the track itself);
  - caption style and position are copied.
  The person checks and edits it in a form (not JSON) before saving.
- **Fields:** any `{word}` typed in a scene's text becomes a field to fill in. The fields list
  follows the text. Optional fields ask for fallback text.
- **Your templates** (`/templates/yours`): list, edit (adds a version), archive, restore. They show
  first in the gallery with a "Yours" label and a "Yours" filter. Only that workspace sees them.
- **Allowance** (`customTemplates` in `config/pricing.json`, enforced by the app under a lock):
  Free and Starter none, Creator 5, Business and up unlimited. It counts active templates;
  archiving frees a place. The pricing check makes sure the comparison table says the same.
- **Brand lock** (`brandLockedTemplates`: Business, Agency, Enterprise): a template can be locked
  to one brand profile. It then always makes videos for that brand: it fills in the brand's name,
  new projects get that brand, and it refuses another brand's project. Deleting the brand unlocks
  the template.
- **Downgrades:** templates stay saved. On a plan without custom templates they show as "Creator
  plan" and can't be used or edited until the workspace upgrades. Over the allowance after a
  downgrade, they all keep working, but no more can be added or restored.
- **Roles:** editors and up save, edit, archive and restore; viewers can browse them. Nothing is
  deleted (RLS has no delete).
- **MCP:** `save_as_template` (one step, optional `lock_to_brand`), `archive_template` (with
  `restore`). `list_templates`, `get_template` and `apply_template` include custom templates.
- **Not built:**
  - recording which template a storyboard came from;
  - sharing templates between an agency's client workspaces. "Client workspaces" isn't built
    yet; today one Agency workspace holds many brands, and brand lock covers that.

## Built in T4 (vendor-neutral)

The owner chose to build vendor-neutral first and focus on NZ and AU (8 Dec 2026). The research
behind that choice (8 Dec 2026):
- TikTok has no official trends API: Creative Center has none, and the Commercial Content API
  covers only ads in the EU, EEA, UK and Switzerland.
- Instagram has no Reels trends API.
- Most paid "trend APIs" scrape the platforms' public pages (e.g. Apify actors, about US$8 per
  1,000 trends) or sell hashtag analytics (TickerTrends, TrendsAPI). Their sources and
  commercial terms need checking before any use.

**Before it goes live:** apply migration `20261210000001_trend_signals` (owner approval; additive:
one new staff-only table), after `20261208000001`. Rollback:
`supabase/rollback/20261210000001_trend_signals.down.sql`.

- **Trend signals inbox** on the staff page `/templates/trends`. A signal is a hashtag, sound or
  format that looks like it's trending, with:
  - the platform, region and the source's numbers;
  - an optional link to a public post or page.
  Signals are links and words only. Staff dismiss the noise, or choose "Draft template…": they
  add notes on what the format looks like, the AI drafts a trend template from the signal plus
  the notes, and the draft opens in the editor. Saving it marks the signal used and records the
  template. Customers never see signals.
- **Sources** (`src/server/trends/sources.ts`):
  - CSV import today. Columns: platform, kind, title, region, and optionally id, description,
    url, observed_at and any number columns. Rows that fail are skipped, with the line and the
    reason.
  - A trend-data vendor plugs in as a `TrendSource` in `configuredSources()` (switched on by
    its API key), and gets a "Sync" button. A re-import updates the words and numbers and keeps
    what staff decided.
- **Regions:** NZ, AU and GLOBAL are kept. Other regions are skipped unless staff tick "Keep
  regions outside NZ, AU and global" (CSV only; vendor syncs always filter).
- **Sounds:** labelled as not usable in exports. A template drafted from a sound follows the
  format and suggests a matching mood and tempo instead.
- **Still to do, once there's a vendor:**
  - choose one and check its data sources and commercial terms (no scraping where a platform's
    terms forbid it);
  - add its adapter and key;
  - maybe schedule a daily sync.

## Phases

1. **T1 engine + evergreen set (built).** Template schema, apply-to-project with footage matching, MCP tools,
   about 20 evergreen tourism and hospitality templates, gallery. No trend data needed.
2. **T2 trend drops (tooling built, no drop yet).** Admin tool, AI drafting helper, Trending label and auto-retire, "export
   without music" option, the first curated drop.
3. **T3 custom templates (built).** Save storyboard as template, brand-locked templates for agencies
   (Business and Agency plans), plan allowances enforced.
4. **T4 (optional; the vendor-neutral inbox is built, no vendor yet).** Trend-data vendor, region filters (NZ/AU first), "what's working" from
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
