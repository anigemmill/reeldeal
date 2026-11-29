import type { MediaId } from "./media";

/*
  Homepage copy and showcase data (design/website/W-Home.dc.html).
  Business names on tiles are invented placeholders (docs/decisions.md):
  replace with real customers only with permission.
*/

export const HERO_TILES: { media: MediaId; title: string; meta: string }[] = [
  { media: "hero-1", title: "Waterfall walk", meta: "REEL · 0:12" },
  { media: "hero-2", title: "Paddle out", meta: "REEL · 0:12" },
  { media: "hero-6", title: "Morning coffee", meta: "REEL · 0:12" },
  { media: "hero-5", title: "Silica terraces", meta: "REEL · 0:12" },
  { media: "hero-8", title: "Trail day", meta: "REEL · 0:12" },
  { media: "hero-7", title: "Chef's table", meta: "REEL · 0:12" },
  { media: "hero-3", title: "Golden hour paddle", meta: "REEL · 0:12" },
  { media: "hero-10", title: "Room ready", meta: "REEL · 0:12" },
  { media: "hero-4", title: "Steam valley", meta: "REEL · 0:12" },
  { media: "hero-9", title: "Ride the ridge", meta: "REEL · 0:12" },
  { media: "hero-11", title: "Campfire stories", meta: "REEL · 0:12" },
  { media: "hero-12", title: "Gondola views", meta: "REEL · 0:12" },
];

export const HERO_PROMPTS = [
  "30s reel for summer bookings",
  "Kayak tour highlights, 15 seconds",
  "Christmas offer for the café",
  "Sunrise walk for our website",
  "Behind the scenes at the hot pools",
];

export const WALL_FEATURED: { prompt: string; media: MediaId }[] = [
  { prompt: "Wedding venue tour, 45 seconds", media: "wall-wedding" },
  { prompt: "Weekend specials for Instagram", media: "wall-specials" },
  { prompt: "Meet our guides", media: "wall-guides" },
  { prompt: "Hot pools at golden hour", media: "wall-hot-pools" },
];

export const WALL_PROMPTS = [
  "Weekend specials", "Meet the team", "New season menu", "Group bookings", "Sunset cruise teaser", "Thank our guests",
  "Rainy day ideas", "Staff picks", "Launch the trail", "Last-minute deals", "Wedding venue tour", "Family pass promo",
];
export const WALL_WORDS = ["Go.", "Book", "now", "Reel", "Hey!", "wow"];

export const STEPS = [
  { n: "01", title: "Upload", who: "YOU", text: "Drop in clips from your phone, drive or camera roll. Any length, any order." },
  { n: "02", title: "Brand", who: "ONCE", text: "Set your colours, fonts, logo and tone a single time. Every video follows it." },
  { n: "03", title: "Brief", who: "YOU", text: "Pick a goal and describe the video in a sentence." },
  { n: "04", title: "Generate", who: "AI", text: "It finds the best moments and cuts three on-brand options." },
  { n: "05", title: "Refine", who: "YOU + AI", text: "Approve, ask for changes in plain words, or open it in Studio." },
  { n: "06", title: "Export", who: "AI", text: "Sized for every channel you post to, ready to go." },
];

export const INDUSTRIES = ["Tours and activities", "Accommodation", "Attractions", "Hospitality", "Destinations", "Agencies"];

/** Plans shown in the homepage pricing teaser (values come from config/pricing.json). */
export const TEASER_PLANS = ["starter", "creator", "business"] as const;
