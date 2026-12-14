import type { Template, TemplateField, TemplateSlot } from "./schema";

/*
  Reeldeal's own evergreen templates: long-running short-video formats that suit tourism
  and hospitality (docs/templates-plan.md). Written for this product; no other app's
  templates, wording or music are copied. Validated by catalogue.test.ts.

  To change a template, bump its version: projects made from it keep what they were given.
*/

/* ---- shared fields ------------------------------------------------------ */

const business: TemplateField = { key: "business", label: "Business name", example: "Lakeside Lodge", required: true, max: 30, prefill: "brand.name", help: "As you'd like it on screen. Shorten it if it's long." };
const place: TemplateField = { key: "place", label: "Place", example: "Rotorua", required: true, max: 24, help: "Town, region or spot people know." };
const cta: TemplateField = { key: "cta", label: "Call to action", example: "Book now", required: true, max: 24, default: "Book now" };
const offer: TemplateField = { key: "offer", label: "Offer (optional)", example: "Stay 3 nights, pay for 2", required: false, max: 40, help: "Only a real, current offer. Leave empty for none." };

/* ---- shared slot shapes -------------------------------------------------- */

const WIDE = ["landscape", "wide", "view", "aerial", "scenery", "lake", "mountains", "coast", "valley", "exterior"];
const PEOPLE = ["guests", "people", "person", "couple", "family", "friends", "smiling", "laughing", "guest"];
const ACTION = ["activity", "kayak", "cycling", "hiking", "walk", "swim", "ride", "tour", "adventure", "paddle", "sailing"];
const DETAIL = ["detail", "close-up", "closeup", "texture", "hands", "macro"];
const FOOD = ["food", "dish", "plate", "meal", "menu", "coffee", "drink", "brunch", "dinner", "chef", "kitchen", "wine"];
const ROOM = ["room", "bedroom", "bed", "suite", "interior", "lounge", "bathroom", "cabin"];
const CALM = ["calm", "morning", "mist", "sunrise", "lake", "quiet", "steam", "slow", "reflection"];
const GOLDEN = ["sunset", "golden hour", "dusk", "evening", "warm light"];
const NIGHT = ["night", "stars", "dark", "lights", "blue hour", "fire"];
const MOTION = ["walking", "pov", "trail", "drive", "road", "path", "arrival", "moving", "boat", "ride"];
const BEST = ["highlights", "landscape", "view", "guests", "activity", "sunset"];

const shot = (role: string, seconds: number, want: string, keywords: string[], text: string | null = null, extra: Partial<TemplateSlot> = {}): TemplateSlot => ({
  role, seconds, want, keywords, text, transition: "cut", ...extra,
});
const card = (role: string, seconds: number, text: string, extra: Partial<TemplateSlot> = {}): TemplateSlot => ({
  role, seconds, want: null, keywords: [], text, transition: "cut", ...extra,
});
const endCard = (seconds = 2.5) => card("Call to action", seconds, "{cta} · {business}", { transition: "fade" });

/* ---- the catalogue ------------------------------------------------------- */

export const CATALOGUE: Template[] = [
  {
    id: "pov-arrival", version: 1, name: "POV: you just arrived", kind: "evergreen", tier: "basic",
    summary: "First-person arrival: the moment people picture themselves there.",
    description: "Opens on a wide view with a POV line, then three quick moments of what's waiting, and ends on your call to action. Works with almost any library.",
    industries: ["accommodation", "activities", "attractions"], goals: ["awareness", "bookings"], formats: ["9:16", "4:5", "1:1"],
    cut_grid: 2, music: { mood: "Bright, building", bpm: [100, 128] }, captions: { style: "bold", position: "bottom" },
    fields: [place, business, cta],
    slots: [
      shot("Hook", 2.5, "Wide arrival view of the place", [...WIDE, ...MOTION], "POV: you just arrived in {place}"),
      shot("Moment", 2, "Something people do here", [...ACTION, ...PEOPLE]),
      shot("Moment", 2, "A beautiful corner or view", [...GOLDEN, ...CALM]),
      shot("Moment", 2, "A close detail: food, texture, a hand in the water", [...DETAIL, ...FOOD]),
      endCard(),
    ],
  },
  {
    id: "three-things", version: 1, name: "3 things to do", kind: "evergreen", tier: "basic",
    summary: "A numbered list of three things to do in your area.",
    description: "Hook with the list title, one shot per thing with its name on screen, then your call to action. Name things your footage actually shows.",
    industries: ["activities", "attractions", "accommodation", "food"], goals: ["awareness", "engagement"], formats: ["9:16", "4:5", "1:1"],
    cut_grid: 2, music: { mood: "Upbeat, playful", bpm: [105, 125] }, captions: { style: "boxed", position: "bottom" },
    fields: [
      place,
      { key: "thing1", label: "Thing 1", example: "Sunrise kayak", required: true, max: 28 },
      { key: "thing2", label: "Thing 2", example: "Hot pools", required: true, max: 28 },
      { key: "thing3", label: "Thing 3", example: "Forest ride", required: true, max: 28 },
      business, cta,
    ],
    slots: [
      shot("Hook", 2.5, "Your best wide shot", WIDE, "3 things to do in {place}"),
      shot("Thing 1", 3, "Footage of thing 1", [...ACTION, ...PEOPLE], "1. {thing1}"),
      shot("Thing 2", 3, "Footage of thing 2", [...ACTION, ...CALM], "2. {thing2}"),
      shot("Thing 3", 3, "Footage of thing 3", [...ACTION, ...GOLDEN], "3. {thing3}"),
      endCard(),
    ],
  },
  {
    id: "day-in-the-life", version: 1, name: "A day at…", kind: "evergreen", tier: "standard",
    summary: "Morning to night in one short reel.",
    description: "Four time-of-day moments in order, each labelled, so viewers live a whole day with you in 15 seconds.",
    industries: ["accommodation", "activities", "food"], goals: ["awareness", "engagement"], formats: ["9:16", "4:5"],
    cut_grid: 4, music: { mood: "Warm, easy", bpm: [85, 110] }, captions: { style: "minimal", position: "bottom" },
    fields: [business, cta],
    slots: [
      shot("Morning", 3, "Early light, coffee or a calm view", [...CALM, "coffee", "breakfast"], "A day at {business}"),
      shot("Midday", 3, "Something active in the middle of the day", [...ACTION, "day", "summer"], "Midday"),
      shot("Golden hour", 3, "Late light, a drink, a view", GOLDEN, "Golden hour"),
      shot("Night", 3, "Evening: lights, stars, dinner, fire", [...NIGHT, "dinner"], "Night"),
      endCard(),
    ],
  },
  {
    id: "behind-the-scenes", version: 1, name: "Behind the scenes", kind: "evergreen", tier: "standard",
    summary: "Show the work and the people that make it happen.",
    description: "A question hook, three working shots (prep, hands, team), and the finished result. Builds trust and works well between promotional posts.",
    industries: ["food", "accommodation", "activities", "events"], goals: ["engagement", "awareness"], formats: ["9:16", "4:5", "1:1"],
    cut_grid: 2, music: { mood: "Curious, light", bpm: [90, 115] }, captions: { style: "bold", position: "bottom" },
    fields: [{ key: "thing", label: "What you're making or preparing", example: "a Sunday roast", required: true, max: 30 }, business, cta],
    slots: [
      shot("Hook", 2.5, "Hands at work or prep under way", [...DETAIL, "prep", "work", "staff", "kitchen", "hands"], "What goes into {thing}?"),
      shot("Process", 2.5, "The work in progress", ["staff", "team", "kitchen", "prep", "workshop", "cleaning", "setup", ...DETAIL]),
      shot("People", 2.5, "Your team (with their OK)", ["staff", "team", "host", "chef", "guide", "people"]),
      shot("Result", 3, "The finished thing, at its best", [...FOOD, ...ROOM, ...BEST], "Made for you at {business}"),
      endCard(),
    ],
  },
  {
    id: "menu-reveal", version: 1, name: "Menu reveal", kind: "evergreen", tier: "standard",
    summary: "New dishes or drinks, one by one.",
    description: "A tease, four close-up food or drink shots on the beat, an optional offer, and your call to action.",
    industries: ["food"], goals: ["bookings", "seasonal", "engagement"], formats: ["9:16", "4:5", "1:1"],
    cut_grid: 1, music: { mood: "Punchy, upbeat", bpm: [110, 130] }, captions: { style: "boxed", position: "bottom" },
    fields: [{ key: "headline", label: "Headline", example: "New winter menu", required: true, max: 30, default: "New on the menu" }, { ...offer, example: "Two-course lunch, weekdays" }, business, { ...cta, default: "Book a table", example: "Book a table" }],
    slots: [
      shot("Hook", 2, "Your venue or a table being set", ["restaurant", "cafe", "table", "interior", "exterior", "venue"], "{headline}"),
      shot("Dish", 1.5, "Close-up of a dish or drink", FOOD),
      shot("Dish", 1.5, "Close-up of another dish or drink", FOOD),
      shot("Dish", 1.5, "Close-up of another dish or drink", FOOD),
      shot("Dish", 2, "Something being poured, plated or served", [...FOOD, "pour", "serving", "plating"]),
      card("Offer", 2.5, "{offer}", { fallback: null }),
      endCard(),
    ],
  },
  {
    id: "room-reveal", version: 1, name: "Room reveal", kind: "evergreen", tier: "standard",
    summary: "Open the door, show the room, finish on the view.",
    description: "Entrance, wide of the room, two details, then the view from it. The classic stay reel.",
    industries: ["accommodation"], goals: ["bookings", "awareness"], formats: ["9:16", "4:5"],
    cut_grid: 2, music: { mood: "Soft, inviting", bpm: [80, 105] }, captions: { style: "minimal", position: "bottom" },
    fields: [{ key: "room", label: "Room name", example: "The Lake Suite", required: true, max: 30 }, business, cta],
    slots: [
      shot("Arrival", 2.5, "Door, entrance or path to the room", ["door", "entrance", "arrival", "path", "exterior", "cabin"], "Welcome to {room}"),
      shot("Room", 3, "Wide of the room", ROOM),
      shot("Detail", 2, "Bed, bath or a styled detail", [...ROOM, ...DETAIL, "bath", "linen"]),
      shot("Detail", 2, "Another detail: coffee, robe, fireplace", [...DETAIL, "coffee", "fireplace", "robe", "bath"]),
      shot("View", 3, "The view from the room or deck", [...WIDE, ...CALM, ...GOLDEN], "And this view"),
      endCard(),
    ],
  },
  {
    id: "weekday-weekend", version: 1, name: "Your Monday vs your weekend", kind: "evergreen", tier: "standard",
    summary: "Text-card contrast, then the escape.",
    description: "A plain card sets up the working week, then your footage delivers the weekend. No office footage needed.",
    industries: ["accommodation", "activities", "attractions"], goals: ["awareness", "engagement", "bookings"], formats: ["9:16", "4:5", "1:1"],
    cut_grid: 2, music: { mood: "Builds into a release", bpm: [100, 125] }, captions: { style: "bold", position: "middle" },
    fields: [place, business, cta],
    slots: [
      card("Set-up", 2, "Your Monday:"),
      card("Set-up", 2, "Your weekend in {place}:"),
      shot("Escape", 2.5, "The most freeing shot you have", [...WIDE, ...ACTION]),
      shot("Escape", 2, "People enjoying themselves", [...PEOPLE, ...ACTION]),
      shot("Escape", 2.5, "A calm or golden moment", [...GOLDEN, ...CALM]),
      endCard(),
    ],
  },
  {
    id: "top-three-reasons", version: 1, name: "Top 3 reasons", kind: "evergreen", tier: "standard",
    summary: "Countdown of three reasons to visit.",
    description: "Counts down from 3 to 1, one reason per shot, and saves the best for last.",
    industries: ["accommodation", "activities", "attractions", "food"], goals: ["bookings", "engagement"], formats: ["9:16", "4:5", "1:1"],
    cut_grid: 2, music: { mood: "Confident, upbeat", bpm: [105, 128] }, captions: { style: "boxed", position: "bottom" },
    fields: [
      business,
      { key: "reason3", label: "Reason 3", example: "Sunrise from your deck", required: true, max: 32 },
      { key: "reason2", label: "Reason 2", example: "Private hot pools", required: true, max: 32 },
      { key: "reason1", label: "Reason 1 (the best)", example: "Kayaks are free", required: true, max: 32 },
      cta,
    ],
    slots: [
      shot("Hook", 2.5, "Your best establishing shot", WIDE, "3 reasons to visit {business}"),
      shot("Reason 3", 3, "Shows reason 3", [...CALM, ...WIDE, ...ROOM], "3. {reason3}"),
      shot("Reason 2", 3, "Shows reason 2", [...ACTION, ...DETAIL, ...FOOD], "2. {reason2}"),
      shot("Reason 1", 3.5, "Shows the best reason", [...ACTION, ...PEOPLE, ...GOLDEN], "1. {reason1}"),
      endCard(),
    ],
  },
  {
    id: "come-with-me", version: 1, name: "Come with me", kind: "evergreen", tier: "standard",
    summary: "Moving first-person journey through the place.",
    description: "Opens on movement (a walk, a drive, a paddle), then quick cuts of what you see along the way.",
    industries: ["activities", "attractions", "accommodation"], goals: ["awareness", "engagement"], formats: ["9:16", "4:5"],
    cut_grid: 1, music: { mood: "Driving, adventurous", bpm: [110, 135] }, captions: { style: "bold", position: "bottom" },
    fields: [place, business, cta],
    slots: [
      shot("Hook", 2.5, "Moving shot: walking, driving, paddling", MOTION, "Come with me to {place}"),
      shot("Along the way", 1.5, "Something seen on the way", [...WIDE, ...ACTION]),
      shot("Along the way", 1.5, "A detail on the way", [...DETAIL, ...CALM]),
      shot("Along the way", 1.5, "People or activity", [...PEOPLE, ...ACTION]),
      shot("Arrival", 3, "The payoff view", [...WIDE, ...GOLDEN]),
      endCard(),
    ],
  },
  {
    id: "seasonal-promo", version: 1, name: "Seasonal promo", kind: "evergreen", tier: "basic",
    summary: "Your season, your offer, your call to action.",
    description: "Names the season up front, shows three moments that fit it, and adds your offer if you have one.",
    industries: ["accommodation", "activities", "food", "attractions", "events"], goals: ["seasonal", "bookings"], formats: ["9:16", "4:5", "1:1", "16:9"],
    cut_grid: 2, music: { mood: "Matches the season", bpm: [90, 125] }, captions: { style: "bold", position: "bottom" },
    fields: [{ key: "season", label: "Season", example: "Winter", required: true, max: 16 }, business, offer, cta],
    slots: [
      shot("Hook", 2.5, "A shot that says the season", [...WIDE, "summer", "winter", "autumn", "spring", "snow", "beach"], "{season} at {business}"),
      shot("Moment", 2.5, "Something to do this season", [...ACTION, ...PEOPLE]),
      shot("Moment", 2.5, "A cosy or golden moment", [...GOLDEN, ...CALM, "fire"]),
      card("Offer", 2.5, "{offer}", { fallback: null }),
      endCard(),
    ],
  },
  {
    id: "book-now-ad", version: 1, name: "Book now ad", kind: "evergreen", tier: "basic",
    summary: "Short, direct ad: three strong shots and a clear ask.",
    description: "Ten seconds made for paid placements: strongest shot first, a reason, a feeling, and the call to action held long enough to act on.",
    industries: ["accommodation", "activities", "food", "attractions", "events"], goals: ["bookings"], formats: ["9:16", "4:5", "1:1", "16:9"],
    cut_grid: 2, music: { mood: "Bold, confident", bpm: [110, 130] }, captions: { style: "bold", position: "bottom" },
    fields: [{ key: "headline", label: "Headline", example: "Lakefront rooms, 20 min from town", required: true, max: 40 }, offer, business, cta],
    slots: [
      shot("Hook", 2.5, "Your single strongest shot", BEST, "{headline}"),
      shot("Reason", 2, "What they'll do", [...ACTION, ...PEOPLE]),
      shot("Feeling", 2.5, "How it will feel", [...GOLDEN, ...CALM], "{offer}", { fallback: null }),
      endCard(3),
    ],
  },
  {
    id: "guest-moments", version: 1, name: "Guest moments", kind: "evergreen", tier: "standard",
    summary: "Real people having a good time.",
    description: "Four people-led shots with one line on top. Social proof without quotes or ratings.",
    note: "Use only footage of guests who have agreed to appear in your marketing.",
    industries: ["accommodation", "activities", "food", "events", "attractions"], goals: ["engagement", "bookings"], formats: ["9:16", "4:5", "1:1"],
    cut_grid: 2, music: { mood: "Feel-good", bpm: [100, 124] }, captions: { style: "bold", position: "bottom" },
    fields: [business, cta],
    slots: [
      shot("Hook", 2.5, "Guests mid-laugh or mid-adventure", PEOPLE, "Moments at {business}"),
      shot("Moment", 2, "Guests doing something", [...PEOPLE, ...ACTION]),
      shot("Moment", 2, "Guests relaxing", [...PEOPLE, ...CALM, ...FOOD]),
      shot("Moment", 2.5, "Guests at golden hour or together", [...PEOPLE, ...GOLDEN]),
      endCard(),
    ],
  },
  {
    id: "sunrise-to-sunset", version: 1, name: "Sunrise to sunset", kind: "evergreen", tier: "standard",
    summary: "The light changing over one beautiful day.",
    description: "Dawn, day, golden hour and night, in order. Lets your best landscapes do the work.",
    industries: ["accommodation", "attractions", "activities"], goals: ["awareness"], formats: ["9:16", "16:9", "4:5", "1:1"],
    cut_grid: 4, music: { mood: "Cinematic, slow build", bpm: [70, 100] }, captions: { style: "minimal", position: "bottom" },
    fields: [place, business, cta],
    slots: [
      shot("Sunrise", 3.5, "Dawn or sunrise", ["sunrise", "dawn", "morning", "mist"], "Sunrise to sunset in {place}", { transition: "dissolve" }),
      shot("Day", 3, "Full daylight", [...WIDE, "day", "summer", "beach"], null, { transition: "dissolve" }),
      shot("Sunset", 3.5, "Golden hour or sunset", GOLDEN, null, { transition: "dissolve" }),
      shot("Night", 3, "Night sky or lights", NIGHT, null, { transition: "fade" }),
      endCard(),
    ],
  },
  {
    id: "hidden-gem", version: 1, name: "Hidden gem", kind: "evergreen", tier: "standard",
    summary: "Tease a spot most people don't know about.",
    description: "A curiosity hook, a slow reveal, two details, and where to find it.",
    industries: ["attractions", "activities", "food", "accommodation"], goals: ["awareness", "engagement"], formats: ["9:16", "4:5"],
    cut_grid: 2, music: { mood: "Mysterious, then warm", bpm: [85, 110] }, captions: { style: "bold", position: "middle" },
    fields: [place, business, cta],
    slots: [
      shot("Hook", 2.5, "Something partly hidden: trees, mist, a path", ["forest", "trail", "path", "mist", "steam", "hidden"], "{place}'s best-kept secret?"),
      shot("Reveal", 3, "The big reveal view", [...WIDE, ...GOLDEN]),
      shot("Detail", 2, "A detail that makes it special", [...DETAIL, ...CALM]),
      shot("Detail", 2, "People enjoying it", [...PEOPLE, ...ACTION]),
      endCard(),
    ],
  },
  {
    id: "know-before-you-go", version: 1, name: "Know before you go", kind: "evergreen", tier: "standard",
    summary: "Three practical tips, shot over your footage.",
    description: "Helpful, saveable tips (what to bring, best time, how to get there). Saved posts tell the platforms people found it useful.",
    industries: ["activities", "attractions", "accommodation", "events"], goals: ["engagement"], formats: ["9:16", "4:5", "1:1"],
    cut_grid: 4, music: { mood: "Light, friendly", bpm: [90, 115] }, captions: { style: "boxed", position: "bottom" },
    fields: [
      place,
      { key: "tip1", label: "Tip 1", example: "Come at sunrise for the mist", required: true, max: 40 },
      { key: "tip2", label: "Tip 2", example: "Bring a warm layer", required: true, max: 40 },
      { key: "tip3", label: "Tip 3", example: "Book kayaks the day before", required: true, max: 40 },
      business, cta,
    ],
    slots: [
      shot("Hook", 2.5, "A wide shot of the place", WIDE, "Visiting {place}? Know this first"),
      shot("Tip 1", 3.5, "Footage that goes with tip 1", [...CALM, ...WIDE], "{tip1}"),
      shot("Tip 2", 3.5, "Footage that goes with tip 2", [...ACTION, ...PEOPLE], "{tip2}"),
      shot("Tip 3", 3.5, "Footage that goes with tip 3", [...ACTION, ...DETAIL], "{tip3}"),
      endCard(),
    ],
  },
  {
    id: "event-announcement", version: 1, name: "Event announcement", kind: "evergreen", tier: "standard",
    summary: "What, when, where, and how to get in.",
    description: "Name and date up front, three shots of the atmosphere, then where to book.",
    industries: ["events", "food", "attractions", "activities"], goals: ["bookings", "seasonal"], formats: ["9:16", "4:5", "1:1", "16:9"],
    cut_grid: 2, music: { mood: "Energetic", bpm: [110, 130] }, captions: { style: "bold", position: "bottom" },
    fields: [
      { key: "event", label: "Event name", example: "Winter Jazz Night", required: true, max: 32 },
      { key: "when", label: "Date and time", example: "Sat 14 June, 7pm", required: true, max: 28 },
      business, { ...cta, default: "Get tickets", example: "Get tickets" },
    ],
    slots: [
      shot("Hook", 2.5, "Your venue looking its best", ["venue", "exterior", "lights", "night", "stage", ...WIDE], "{event}"),
      shot("When", 2.5, "Atmosphere: people, lights, music", [...PEOPLE, ...NIGHT, "music", "crowd"], "{when}"),
      shot("Atmosphere", 2, "More atmosphere", [...PEOPLE, ...FOOD, "music"]),
      shot("Atmosphere", 2, "A detail: drinks, decorations, instruments", [...DETAIL, ...FOOD, "lights"]),
      endCard(3),
    ],
  },
  {
    id: "meet-the-host", version: 1, name: "Meet the host", kind: "evergreen", tier: "standard",
    summary: "Put a face to the business.",
    description: "Introduce one person (owner, guide, chef) with their name and role, show them at work, and invite people in.",
    note: "Only use footage of people who have agreed to appear.",
    industries: ["accommodation", "activities", "food", "attractions"], goals: ["engagement", "awareness"], formats: ["9:16", "4:5", "1:1"],
    cut_grid: 4, music: { mood: "Warm, personal", bpm: [80, 105] }, captions: { style: "bold", position: "bottom" },
    fields: [
      { key: "name", label: "Their first name", example: "Aroha", required: true, max: 20 },
      { key: "role", label: "Their role", example: "your guide on the lake", required: true, max: 30 },
      business, { ...cta, default: "Come say hi", example: "Come say hi" },
    ],
    slots: [
      shot("Intro", 3, "The person, facing camera or close", ["host", "owner", "guide", "chef", "staff", "portrait", "person", "smiling"], "Meet {name}"),
      shot("Role", 3, "Them at work", ["guide", "chef", "staff", "host", "work", ...ACTION], "{role}"),
      shot("World", 3, "The place they look after", [...WIDE, ...CALM]),
      endCard(),
    ],
  },
  {
    id: "slow-down", version: 1, name: "Slow down", kind: "evergreen", tier: "basic",
    summary: "Calm, long shots. Breathing room in a busy feed.",
    description: "Four long, quiet shots with gentle dissolves and almost no text. Ideal for scenery, spas and retreats.",
    industries: ["accommodation", "attractions", "activities"], goals: ["awareness"], formats: ["9:16", "4:5", "1:1", "16:9"],
    cut_grid: 4, music: { mood: "Ambient, calm", bpm: [60, 90] }, captions: { style: "minimal", position: "bottom" },
    fields: [place, business, cta],
    slots: [
      shot("Open", 4, "A still, calm view", CALM, "Slow down in {place}", { transition: "dissolve" }),
      shot("Calm", 3.5, "Water, steam, trees or sky moving gently", [...CALM, "water", "trees", "sky", "steam"], null, { transition: "dissolve" }),
      shot("Calm", 3.5, "A peaceful detail", [...DETAIL, ...CALM], null, { transition: "dissolve" }),
      shot("Calm", 4, "Golden or evening light", [...GOLDEN, ...NIGHT], null, { transition: "fade" }),
      endCard(3),
    ],
  },
  {
    id: "quick-highlights", version: 1, name: "Highlights in 15 seconds", kind: "evergreen", tier: "basic",
    summary: "Your best shots, cut fast on the beat.",
    description: "Six of your highest-quality shots cut on every beat, with your name up front. The easiest template to start with.",
    industries: ["accommodation", "activities", "food", "attractions", "events"], goals: ["awareness"], formats: ["9:16", "4:5", "1:1", "16:9"],
    cut_grid: 1, music: { mood: "Energetic", bpm: [115, 135] }, captions: { style: "bold", position: "bottom" },
    fields: [business, cta],
    slots: [
      shot("Hook", 2, "Your strongest shot", BEST, "{business}"),
      shot("Highlight", 1.5, "A highlight", [...ACTION, ...PEOPLE]),
      shot("Highlight", 1.5, "A highlight", [...WIDE, ...GOLDEN]),
      shot("Highlight", 1.5, "A highlight", [...DETAIL, ...FOOD]),
      shot("Highlight", 1.5, "A highlight", [...CALM, ...NIGHT]),
      shot("Highlight", 2, "A highlight", BEST),
      endCard(),
    ],
  },
  {
    id: "guest-review", version: 1, name: "What guests say", kind: "evergreen", tier: "standard",
    summary: "One real review, set over your footage.",
    description: "A short quote from a real review, credited, over three calm shots. Put the quote in exactly as it was written.",
    note: "Use a real review, word for word, and credit it as the platform allows. Don't edit its meaning.",
    industries: ["accommodation", "activities", "food", "attractions"], goals: ["bookings", "engagement"], formats: ["9:16", "4:5", "1:1"],
    cut_grid: 4, music: { mood: "Warm, sincere", bpm: [75, 100] }, captions: { style: "minimal", position: "bottom" },
    fields: [
      { key: "quote", label: "Review quote (exact words)", example: "Best sleep we've had in years", required: true, max: 70 },
      { key: "source", label: "Credit", example: "Sarah, Google review", required: true, max: 30 },
      business, cta,
    ],
    slots: [
      shot("Quote", 4, "A calm, inviting shot", [...CALM, ...ROOM, ...WIDE], "“{quote}”"),
      shot("Credit", 3, "Another calm shot", [...GOLDEN, ...CALM], "– {source}"),
      shot("Place", 3, "People enjoying the place", [...PEOPLE, ...ACTION, ...WIDE]),
      endCard(),
    ],
  },
];

export function getTemplate(id: string): Template | undefined {
  return CATALOGUE.find((t) => t.id === id);
}
