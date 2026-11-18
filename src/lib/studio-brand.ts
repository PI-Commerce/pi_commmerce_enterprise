/**
 * Pi Studio — brand kit (store + seed).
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

export type BrandKit = {
  brandName: string;
  tagline?: string;
  /** Wordmark text used when no logo image is set (also drawn into generated art). */
  logoText: string;
  /** Uploaded logo (object URL / data URL in this prototype). */
  logoUrl?: string;
  /** Hex colours, most important first. The generator draws from these. */
  palette: string[];
  fonts: BrandFonts;
  /** Tone of voice, fed to copy + image prompts. */
  tone: string;
  /** Visual style cues, e.g. "clean", "vibrant", "minimal". */
  styleKeywords: string[];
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

const SEED_BRAND: BrandKit = {
  brandName: "ACME Corp",
  tagline: "Everyday commerce, delightfully done",
  logoText: "ACME",
  palette: ["#2563EB", "#7C3AED", "#F59E0B", "#0EA5E9", "#0F172A"],
  fonts: { heading: "Poppins", body: "Inter" },
  tone: "Warm, concise, upbeat",
  styleKeywords: ["clean", "vibrant", "modern"],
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
