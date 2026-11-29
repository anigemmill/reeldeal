import type { SceneVariant } from "@/components/media/scene";

/*
  MEDIA REGISTRY. Every image and clip shown on the Phase 1 screens comes from
  here. No production asset library exists yet, so entries are placeholders
  (illustrated scenes). To use real media, set `src` (and `poster` for video)
  on an entry, put the file in /public/media/ or object storage, and remove
  `placeholder`. Screens reference ids only and need no changes.

  Names, places and businesses here are invented sample data (docs/decisions.md).
*/
export type MediaAsset = {
  id: string;
  title: string;
  /** Alt text describing the picture. */
  alt: string;
  kind: "image" | "video";
  /** Seconds, for video. */
  duration?: number;
  /** Real file URL. When set, it is shown instead of the placeholder. */
  src?: string;
  /** Poster frame for real video. */
  poster?: string;
  /** Placeholder scene used until `src` is set. */
  placeholder?: SceneVariant;
};

const asset = (a: MediaAsset) => a;

export const MEDIA = {
  "alpine-sunrise": asset({ id: "alpine-sunrise", title: "Ridge walk at sunrise", alt: "Hiker on a mountain ridge at sunrise", kind: "video", duration: 14, placeholder: "alpine-dawn" }),
  "lake-kayak": asset({ id: "lake-kayak", title: "Morning paddle", alt: "Kayaker on a calm lake with misty hills", kind: "video", duration: 22, placeholder: "lake-morning" }),
  "coast-sail": asset({ id: "coast-sail", title: "Sunset sail", alt: "Sailboat silhouetted on the sea at sunset", kind: "video", duration: 18, placeholder: "coast-sunset" }),
  "forest-ride": asset({ id: "forest-ride", title: "Forest trail ride", alt: "Cyclist on a forest trail with light through the trees", kind: "video", duration: 31, placeholder: "forest-trail" }),
  "geo-valley": asset({ id: "geo-valley", title: "Geothermal valley", alt: "Steam rising over a geothermal valley and turquoise pool", kind: "video", duration: 12, placeholder: "geothermal" }),
  "lodge-night": asset({ id: "lodge-night", title: "Lodge under the stars", alt: "Lit lodge beneath a starry night sky and mountains", kind: "video", duration: 16, placeholder: "night-sky" }),
  "vineyard-gold": asset({ id: "vineyard-gold", title: "Golden hour vines", alt: "Rolling vineyard rows at golden hour", kind: "image", placeholder: "vineyard" }),
  "harbour-blue": asset({ id: "harbour-blue", title: "Harbour at blue hour", alt: "Jetty and harbour lights reflected at dusk", kind: "video", duration: 9, placeholder: "harbour-dusk" }),
  "beach-turquoise": asset({ id: "beach-turquoise", title: "Turquoise bay", alt: "Palm-fringed beach with turquoise water", kind: "video", duration: 20, placeholder: "beach-day" }),
  // Stock media from Pexels (free licence, no attribution required); sources in docs/media-credits.md.
  "hero-1": asset({ id: "hero-1", title: "Waterfall walk", alt: "Tall waterfall pouring into a misty pool between bush-covered cliffs", kind: "video", duration: 12, src: "/media/hero-1.mp4", poster: "/media/hero-1.poster.webp" }),
  "hero-2": asset({ id: "hero-2", title: "Paddle out", alt: "Two kayaks gliding over green water, seen from above", kind: "video", duration: 12, src: "/media/hero-2.mp4", poster: "/media/hero-2.poster.webp" }),
  "hero-3": asset({ id: "hero-3", title: "Golden hour paddle", alt: "Kayaker silhouetted on a lake at sunset, framed by trees", kind: "video", duration: 12, src: "/media/hero-3.mp4", poster: "/media/hero-3.poster.webp" }),
  "hero-4": asset({ id: "hero-4", title: "Steam valley", alt: "Steam drifting across a geothermal valley under grey sky", kind: "video", duration: 12, src: "/media/hero-4.mp4", poster: "/media/hero-4.poster.webp" }),
  "hero-5": asset({ id: "hero-5", title: "Silica terraces", alt: "Golden mineral terraces with steam rising against a blue sky", kind: "video", duration: 12, src: "/media/hero-5.mp4", poster: "/media/hero-5.poster.webp" }),
  "hero-6": asset({ id: "hero-6", title: "Morning coffee", alt: "Barista pouring steamed milk into a coffee cup", kind: "video", duration: 12, src: "/media/hero-6.mp4", poster: "/media/hero-6.poster.webp" }),
  "hero-7": asset({ id: "hero-7", title: "Chef's table", alt: "Chef in a blue apron plating a dish at the pass", kind: "video", duration: 12, src: "/media/hero-7.mp4", poster: "/media/hero-7.poster.webp" }),
  "hero-8": asset({ id: "hero-8", title: "Trail day", alt: "Two hikers with backpacks climbing a bush track", kind: "video", duration: 12, src: "/media/hero-8.mp4", poster: "/media/hero-8.poster.webp" }),
  "hero-9": asset({ id: "hero-9", title: "Ride the ridge", alt: "Mountain biker riding a dirt trail on a forested hillside", kind: "video", duration: 12, src: "/media/hero-9.mp4", poster: "/media/hero-9.poster.webp" }),
  "hero-10": asset({ id: "hero-10", title: "Room ready", alt: "Housekeeper smoothing the bed in a softly lit hotel room", kind: "video", duration: 12, src: "/media/hero-10.mp4", poster: "/media/hero-10.poster.webp" }),
  "hero-11": asset({ id: "hero-11", title: "Campfire stories", alt: "Person sitting by a crackling campfire at night", kind: "video", duration: 12, src: "/media/hero-11.mp4", poster: "/media/hero-11.poster.webp" }),
  "hero-12": asset({ id: "hero-12", title: "Gondola views", alt: "Gondola cabin gliding above a forested valley", kind: "video", duration: 12, src: "/media/hero-12.mp4", poster: "/media/hero-12.poster.webp" }),
  "home-autopilot": asset({ id: "home-autopilot", title: "Sunset sail", alt: "Sailboat moored on calm water at sunset", kind: "image", src: "/media/home-autopilot.webp" }),
  "home-studio": asset({ id: "home-studio", title: "At the lookout", alt: "Group of mountain bikers pausing at a valley lookout", kind: "image", src: "/media/home-studio.webp" }),
  "home-library": asset({ id: "home-library", title: "Kayaks on the lake", alt: "Two kayakers in red kayaks paddling across a lake", kind: "image", src: "/media/home-library.webp" }),
  "home-batch-1": asset({ id: "home-batch-1", title: "Rafting", alt: "Rafting crew cheering in white water", kind: "image", src: "/media/home-batch-1.webp" }),
  "home-batch-2": asset({ id: "home-batch-2", title: "Zipline", alt: "Smiling woman flying on a zipline through the forest", kind: "image", src: "/media/home-batch-2.webp" }),
  "home-batch-3": asset({ id: "home-batch-3", title: "The view", alt: "Three hikers resting on a rocky outlook above a valley", kind: "image", src: "/media/home-batch-3.webp" }),
  "home-tourism": asset({ id: "home-tourism", title: "Geothermal pool", alt: "Steaming turquoise geothermal pool ringed with orange mineral edges", kind: "image", src: "/media/home-tourism.webp" }),
  "wall-wedding": asset({ id: "wall-wedding", title: "Wedding venue", alt: "Floral wedding arch on a lawn in afternoon sun", kind: "image", src: "/media/wall-wedding.webp" }),
  "wall-specials": asset({ id: "wall-specials", title: "Weekend specials", alt: "Shared plates and white wine on a restaurant table", kind: "image", src: "/media/wall-specials.webp" }),
  "wall-guides": asset({ id: "wall-guides", title: "Meet our guides", alt: "Guide talking to a group of visitors", kind: "image", src: "/media/wall-guides.webp" }),
  "wall-hot-pools": asset({ id: "wall-hot-pools", title: "Hot pools", alt: "Steam rising off a terraced hot pool at golden hour", kind: "image", src: "/media/wall-hot-pools.webp" }),
  "wall-1": asset({ id: "wall-1", title: "Turn-down", alt: "Housekeeper arranging pillows on a made bed", kind: "image", src: "/media/wall-1.webp" }),
  "wall-2": asset({ id: "wall-2", title: "Dinner service", alt: "Wine glasses and plates on a candlelit restaurant table", kind: "image", src: "/media/wall-2.webp" }),
  "wall-3": asset({ id: "wall-3", title: "Flat white", alt: "Barista in a leather apron holding a cup of coffee", kind: "image", src: "/media/wall-3.webp" }),
  "wall-4": asset({ id: "wall-4", title: "Waterfall rafting", alt: "Raft crew paddling hard below a waterfall", kind: "image", src: "/media/wall-4.webp" }),
  "wall-5": asset({ id: "wall-5", title: "Over the water", alt: "Two people on ziplines flying over a lake", kind: "image", src: "/media/wall-5.webp" }),
  "wall-6": asset({ id: "wall-6", title: "Family walk", alt: "Parent and toddler walking hand in hand on a trail", kind: "image", src: "/media/wall-6.webp" }),
  "wall-7": asset({ id: "wall-7", title: "Spa time", alt: "Guest relaxing during a head massage", kind: "image", src: "/media/wall-7.webp" }),
  "wall-8": asset({ id: "wall-8", title: "Lodge at dusk", alt: "Timber lodge glowing with warm lights at dusk", kind: "image", src: "/media/wall-8.webp" }),
  "wall-9": asset({ id: "wall-9", title: "Mountain lake", alt: "Snow-capped mountains above a calm blue lake", kind: "image", src: "/media/wall-9.webp" }),
  "product-editor": asset({ id: "product-editor", title: "Wake up to this", alt: "Lone tree standing in a still lake at sunrise", kind: "image", src: "/media/product-editor.webp" }),
  "product-clip-1": asset({ id: "product-clip-1", title: "Reflections", alt: "Clouds reflected in a mirror-calm lake", kind: "image", src: "/media/product-clip-1.webp" }),
  "product-clip-2": asset({ id: "product-clip-2", title: "Lakeside", alt: "Wide lake with hills under scattered cloud", kind: "image", src: "/media/product-clip-2.webp" }),
  "product-clip-3": asset({ id: "product-clip-3", title: "Alpine lake", alt: "Blue alpine lake between golden hillsides", kind: "image", src: "/media/product-clip-3.webp" }),
  "product-clip-4": asset({ id: "product-clip-4", title: "Lake tree", alt: "Willow tree growing out of a turquoise lake", kind: "image", src: "/media/product-clip-4.webp" }),
  "product-grid-1": asset({ id: "product-grid-1", title: "Drone: boat", alt: "Boat cutting a wake across deep blue water, from above", kind: "image", src: "/media/product-grid-1.webp" }),
  "product-grid-2": asset({ id: "product-grid-2", title: "On deck", alt: "Passengers seated on the deck of a ferry at sea", kind: "image", src: "/media/product-grid-2.webp" }),
  "product-grid-3": asset({ id: "product-grid-3", title: "Sailing", alt: "Two people on the deck of a sailing boat", kind: "image", src: "/media/product-grid-3.webp" }),
  "product-grid-4": asset({ id: "product-grid-4", title: "Lake boat", alt: "Small red boat with passengers on dark water", kind: "image", src: "/media/product-grid-4.webp" }),
  "product-grid-5": asset({ id: "product-grid-5", title: "Speed", alt: "Two speedboats carving white wakes, from above", kind: "image", src: "/media/product-grid-5.webp" }),
  "product-grid-6": asset({ id: "product-grid-6", title: "Open water", alt: "Motorboat on open water under a bright sky", kind: "image", src: "/media/product-grid-6.webp" }),
  "product-orbit-1": asset({ id: "product-orbit-1", title: "Kayak grin", alt: "Kayaker in a life jacket grinning on the water", kind: "image", src: "/media/product-orbit-1.webp" }),
  "product-orbit-2": asset({ id: "product-orbit-2", title: "Forest walk", alt: "Two walkers in jackets on a forest path", kind: "image", src: "/media/product-orbit-2.webp" }),
  "product-orbit-3": asset({ id: "product-orbit-3", title: "Rapids", alt: "Raft running a rocky rapid in a green gorge", kind: "image", src: "/media/product-orbit-3.webp" }),
  "product-orbit-4": asset({ id: "product-orbit-4", title: "Forest ride", alt: "Two mountain bikers riding a forest road", kind: "image", src: "/media/product-orbit-4.webp" }),
  "product-orbit-5": asset({ id: "product-orbit-5", title: "Latte art", alt: "Latte art being poured into a cup", kind: "image", src: "/media/product-orbit-5.webp" }),
  "product-orbit-6": asset({ id: "product-orbit-6", title: "Carved pou", alt: "Carved wooden pou standing among palms and bush", kind: "image", src: "/media/product-orbit-6.webp" }),
  "product-orbit-7": asset({ id: "product-orbit-7", title: "Guest room", alt: "Hotel bedroom with colourful cushions and warm lighting", kind: "image", src: "/media/product-orbit-7.webp" }),
  "product-orbit-8": asset({ id: "product-orbit-8", title: "Zipline duo", alt: "Two riders on ziplines above a lake", kind: "image", src: "/media/product-orbit-8.webp" }),
  "product-orbit-9": asset({ id: "product-orbit-9", title: "Geothermal colour", alt: "Orange and blue geothermal pool below a forested hill", kind: "image", src: "/media/product-orbit-9.webp" }),
  "product-orbit-10": asset({ id: "product-orbit-10", title: "Mountain lodge", alt: "Lodge buildings below snowy peaks at dusk", kind: "image", src: "/media/product-orbit-10.webp" }),
  "product-lib-1": asset({ id: "product-lib-1", title: "Jetty at dusk", alt: "Small boats moored at a jetty in golden evening light", kind: "image", src: "/media/product-lib-1.webp" }),
  "product-lib-2": asset({ id: "product-lib-2", title: "Kayak", alt: "Kayaker in a red sea kayak on turquoise water", kind: "image", src: "/media/product-lib-2.webp" }),
  "product-lib-3": asset({ id: "product-lib-3", title: "Evening lodge", alt: "Cabins lit up at night among garden plants", kind: "image", src: "/media/product-lib-3.webp" }),
  "product-lib-4": asset({ id: "product-lib-4", title: "Ridge lake", alt: "Mountain lake below steep ridges", kind: "image", src: "/media/product-lib-4.webp" }),
  "product-export": asset({ id: "product-export", title: "One shot, every shape", alt: "Speedboat turning in a white curve on green water, from above", kind: "image", src: "/media/product-export.webp" }),
  "tourism-hero": asset({ id: "tourism-hero", title: "The lookout", alt: "Hikers on a ridge above a lake and mountains", kind: "image", src: "/media/tourism-hero.webp" }),
  "tourism-thumb-1": asset({ id: "tourism-thumb-1", title: "Bush track", alt: "Two walkers with packs on a forest track", kind: "image", src: "/media/tourism-thumb-1.webp" }),
  "tourism-thumb-2": asset({ id: "tourism-thumb-2", title: "Terraces", alt: "Steaming white mineral terraces beside grassland", kind: "image", src: "/media/tourism-thumb-2.webp" }),
  "tourism-thumb-3": asset({ id: "tourism-thumb-3", title: "Lake paddle", alt: "Kayakers on a lake below forested hills", kind: "image", src: "/media/tourism-thumb-3.webp" }),
  "fit-tours": asset({ id: "fit-tours", title: "Tours and activities", alt: "Guided group walking through dense forest", kind: "image", src: "/media/fit-tours.webp" }),
  "fit-accommodation": asset({ id: "fit-accommodation", title: "Accommodation", alt: "Bright hotel room with a made bed and garden view", kind: "image", src: "/media/fit-accommodation.webp" }),
  "fit-attractions": asset({ id: "fit-attractions", title: "Attractions", alt: "Woman on a zipline above a sea cliff", kind: "image", src: "/media/fit-attractions.webp" }),
  "fit-hospitality": asset({ id: "fit-hospitality", title: "Hospitality", alt: "Cooks preparing food in a busy kitchen", kind: "image", src: "/media/fit-hospitality.webp" }),
  "fit-destinations": asset({ id: "fit-destinations", title: "Destinations", alt: "Lake in a wide valley ringed by hills", kind: "image", src: "/media/fit-destinations.webp" }),
  "season-peak": asset({ id: "season-peak", title: "Peak season", alt: "Family looking out over a hillside on a sunny day", kind: "image", src: "/media/season-peak.webp" }),
  "season-winter": asset({ id: "season-winter", title: "Winter", alt: "Steaming blue hot pool among trees", kind: "image", src: "/media/season-winter.webp" }),
  "season-shoulder": asset({ id: "season-shoulder", title: "Shoulder season", alt: "Barista working in a café", kind: "image", src: "/media/season-shoulder.webp" }),
  "season-events": asset({ id: "season-events", title: "Events", alt: "Lodge lit up beneath a starry night sky", kind: "image", src: "/media/season-events.webp" }),
  "show-wake-up": asset({ id: "show-wake-up", title: "Wake up to this", alt: "Breakfast tray on a hotel bed", kind: "image", src: "/media/show-wake-up.webp" }),
  "show-friday": asset({ id: "show-friday", title: "Friday night set", alt: "Plates served at a moody restaurant table", kind: "image", src: "/media/show-friday.webp" }),
  "show-trail": asset({ id: "show-trail", title: "Today on the trail", alt: "Walkers on a forest trail among tall trees", kind: "image", src: "/media/show-trail.webp" }),
  "show-expect": asset({ id: "show-expect", title: "What to expect", alt: "Bubbling geothermal mud pool under a big sky", kind: "image", src: "/media/show-expect.webp" }),
  "show-sailing": asset({ id: "show-sailing", title: "Sunset sailing", alt: "Sailboat silhouetted at sunset", kind: "image", src: "/media/show-sailing.webp" }),
  "show-sunrise": asset({ id: "show-sunrise", title: "Spring sunrise", alt: "Calm lake at sunrise with distant hills", kind: "image", src: "/media/show-sunrise.webp" }),
  "show-menu": asset({ id: "show-menu", title: "New season menu", alt: "Shared dishes and drinks on a wooden table", kind: "image", src: "/media/show-menu.webp" }),
  "show-room": asset({ id: "show-room", title: "Room tour", alt: "Elegant hotel bedroom with a padded headboard", kind: "image", src: "/media/show-room.webp" }),
  "show-hot-pools": asset({ id: "show-hot-pools", title: "Hot pools at night", alt: "Steaming green crater lake", kind: "image", src: "/media/show-hot-pools.webp" }),
  "show-guides": asset({ id: "show-guides", title: "Meet your guides", alt: "Guide speaking to visitors in the forest", kind: "image", src: "/media/show-guides.webp" }),
  "show-summer": asset({ id: "show-summer", title: "Summer in the region", alt: "Lake and hills under a summer sky", kind: "image", src: "/media/show-summer.webp" }),
  "show-wedding": asset({ id: "show-wedding", title: "Wedding venue tour", alt: "Couple under a glowing floral arch", kind: "image", src: "/media/show-wedding.webp" }),
  "show-featured": asset({ id: "show-featured", title: "Zipline adventure", alt: "Group in helmets on a treetop zipline platform", kind: "image", src: "/media/show-featured.webp" }),
  "about-wide": asset({ id: "about-wide", title: "Editing desk", alt: "Laptop showing a video edit beside a keyboard", kind: "image", src: "/media/about-wide.webp" }),
  "about-narrow": asset({ id: "about-narrow", title: "Behind the camera", alt: "Hands holding a camera with a large lens", kind: "image", src: "/media/about-narrow.webp" }),
  "about-medium": asset({ id: "about-medium", title: "Colour grade", alt: "Editing software with colour wheels on a screen", kind: "image", src: "/media/about-medium.webp" }),
  "menu-1": asset({ id: "menu-1", title: "Paddle", alt: "Kayaker smiling as they paddle", kind: "image", src: "/media/menu-1.webp" }),
  "menu-2": asset({ id: "menu-2", title: "Geothermal", alt: "Steaming geothermal valley with mineral pools", kind: "image", src: "/media/menu-2.webp" }),
  "menu-3": asset({ id: "menu-3", title: "Sunset boat", alt: "Boat silhouetted against a red sunset", kind: "image", src: "/media/menu-3.webp" }),
} satisfies Record<string, MediaAsset>;

export type MediaId = keyof typeof MEDIA;

export function getMedia(id: MediaId): MediaAsset {
  return MEDIA[id];
}

/** "0:14" style duration. */
export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}
