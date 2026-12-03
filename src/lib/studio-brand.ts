/**
 * Templates workspace — brand kit (store + seed).
 *
 * The brand kit is the context that makes AI generation *on-brand* rather than
 * generic stock. It's the differentiator the market competes on (Adobe Firefly
 * Custom Models, Sprinklr brand controls, Braze "brand guidelines as context"):
 * the image model is a commodity, the brand wrapper is the product. Here it's a
 * single merchant-level record — logo, colour palette, fonts, tone of voice and
 * style keywords — that the generation engine ({@link file://./studio-generate.ts})
 * reads to seed every candidate.
 *
 * In-memory only, like the other Studio stores: a hard refresh restores the seed
 * so the demo replays cleanly.
 */
import { useSyncExternalStore } from "react";

export type BrandFonts = { heading: string; body: string };

export type LogoPlacement = "top-left" | "top-right" | "bottom-left" | "bottom-right";

export const LOGO_PLACEMENTS: { value: LogoPlacement; label: string }[] = [
  { value: "top-left", label: "Top left" },
  { value: "top-right", label: "Top right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "bottom-right", label: "Bottom right" },
];

/**
 * How generated imagery is composed. Scene = full-bleed photographic plate with
 * reserved empty space; Cut-out = hero object on a transparent background, the
 * renderer draws the exact brand-hex backdrop (the only way to guarantee
 * colour); Illustration = flat vector-style art (palette can be enforced).
 */
export type ImageryMode = "scene" | "cutout" | "illustration";

export const IMAGERY_MODES: { value: ImageryMode; label: string; hint: string }[] = [
  { value: "scene", label: "Photographic scene", hint: "Full-bleed lifestyle or still-life photo with clean space for the logo." },
  { value: "cutout", label: "Cut-out product", hint: "Hero object on a transparent background; we draw your exact brand colour behind it." },
  { value: "illustration", label: "Flat illustration", hint: "Vector-style festive and offer graphics; palette is enforced exactly." },
];

export type BrandKit = {
  brandName: string;
  /** How generated images are composed (drives the recommended model). */
  imageryMode: ImageryMode;
  tagline?: string;
  /** Wordmark text used when no logo image is set (also drawn into generated art). */
  logoText: string;
  /** Uploaded logo as a data URL (so it can be composited into generated art). */
  logoUrl?: string;
  /**
   * Where the logo is composited on generated images. The model is told to keep
   * this corner empty; the logo is placed afterwards, pixel-exact, never drawn by
   * the model (image models distort logos and lettering).
   */
  logoPlacement: LogoPlacement;
  /** Logo width as a % of the image's short side (clear space is added around it). */
  logoSizePct: number;
  /** Hex colours, most important first. The generator draws from these. */
  palette: string[];
  fonts: BrandFonts;
  /** Tone of voice, fed to copy + image prompts. */
  tone: string;
  /** Visual style cues, e.g. "clean", "vibrant", "minimal". */
  styleKeywords: string[];
  /** Things generation must avoid (becomes the negative prompt), e.g. "competitor logos". */
  avoid: string[];
};

/** Curated font choices for the kit (display only in this prototype). */
export const BRAND_FONTS = [
  "Inter", "Poppins", "Roboto", "Lato", "Montserrat", "DM Sans", "Playfair Display", "Merriweather",
];

/** Tone-of-voice presets. */
export const BRAND_TONES = [
  "Warm, concise, upbeat",
  "Professional and trustworthy",
  "Playful and bold",
  "Premium and minimal",
  "Urgent and direct",
];

/* --------------------------- Seed --------------------------- */

export const SEED_BRAND: BrandKit = {
  brandName: "ACME Corp",
  imageryMode: "scene",
  tagline: "Everyday commerce, delightfully done",
  logoText: "ACME",
  logoPlacement: "bottom-left",
  logoSizePct: 18,
  palette: ["#2563EB", "#7C3AED", "#F59E0B", "#0EA5E9", "#0F172A"],
  fonts: { heading: "Poppins", body: "Inter" },
  tone: "Warm, concise, upbeat",
  styleKeywords: ["clean", "vibrant", "modern"],
  avoid: ["competitor logos", "real people's faces", "prices or offer text in the image"],
};

/* --------------------------- Recommended models --------------------------- */

export type ModelRec = { use: string; model: string; id: string; why: string };

/**
 * Recommended generation models (research as of Dec 2026). Generation goes
 * through one adapter, so the model can change per merchant without touching
 * the Brand kit contract. Avoid: Imagen 4 (shut down on the Gemini API, Aug
 * 2026) and Gemini 2.5 Flash Image (retiring Mar 2027).
 */
export const IMAGE_MODEL_RECS: Record<ImageryMode, ModelRec> = {
  scene: {
    use: "Photographic scenes (default)",
    model: "Google Nano Banana 2.1",
    id: "gemini-nano-banana-2.1",
    why: "Strong text-free composition, native 1:1 / 16:9 / 21:9, up to 14 reference images, about $0.03 to $0.05 per image. Crop to 1.91:1, 2:1 or 3:1.",
  },
  cutout: {
    use: "Cut-outs and exact sizes",
    model: "OpenAI GPT Image 2.6",
    id: "gpt-image-2.6",
    why: "Any size from 1:3 to 3:1 (every channel ratio is native), transparent backgrounds, and the best hex-colour fidelity in current benchmarks.",
  },
  illustration: {
    use: "Flat illustration",
    model: "Recraft V4.1",
    id: "recraftv4_1",
    why: "Explicit palette control (up to 10 weighted colours), reusable saved styles and SVG output that can be recoloured to exact brand hex.",
  },
};

export const INDEMNITY_MODEL_REC: ModelRec = {
  use: "When a merchant needs IP indemnity",
  model: "Adobe Firefly Image 5",
  id: "firefly-image-5",
  why: "Trained on licensed content with enterprise indemnity for Firefly outputs. Note that every vendor's indemnity excludes trademarks, which is another reason the logo is never generated.",
};

/* --------------------------- Store --------------------------- */

let brand: BrandKit = SEED_BRAND;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function getBrandKit(): BrandKit {
  return brand;
}

/** Reactive hook for the brand kit. */
export function useBrandKit(): BrandKit {
  return useSyncExternalStore(subscribe, () => brand, () => SEED_BRAND);
}

/** Replace the whole brand kit (used by the Brand kit editor's Save). */
export function setBrandKit(next: BrandKit) {
  brand = next;
  emit();
}

/** Merge a partial update into the brand kit. */
export function updateBrandKit(patch: Partial<BrandKit>) {
  brand = { ...brand, ...patch };
  emit();
}

/** Reset to the seeded ACME kit. */
export function resetBrandKit() {
  brand = SEED_BRAND;
  emit();
}
