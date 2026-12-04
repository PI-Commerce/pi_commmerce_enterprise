/**
 * Templates workspace — brand kit (store + seed).
 *
 * The brand kit is the context that makes AI generation *on-brand* rather than
 * generic stock. It's the differentiator the market competes on (Adobe Firefly
 * Custom Models, Sprinklr brand controls, Braze "brand guidelines as context"):
 * the image model is a commodity, the brand wrapper is the product. Here it's a
 * single merchant-level record with three things the merchant owns: logo, colour
 * palette and tone of voice. Logo and palette feed image generation
 * ({@link file://./studio-generate.ts}); tone is the Brand voice of AI copy.
 * Style, composition and hard constraints are our fixed platform prompt.
 *
 * In-memory only, like the other Studio stores: a hard refresh restores the seed
 * so the demo replays cleanly.
 */
import { useSyncExternalStore } from "react";

export type LogoPlacement = "top-left" | "top-right" | "bottom-left" | "bottom-right";

export const LOGO_PLACEMENTS: { value: LogoPlacement; label: string }[] = [
  { value: "top-left", label: "Top left" },
  { value: "top-right", label: "Top right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "bottom-right", label: "Bottom right" },
];

export type BrandKit = {
  brandName: string;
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
  /** Tone of voice: the Brand voice default for AI copy. Never sent to the image model. */
  tone: string;
};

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
  logoText: "ACME",
  logoPlacement: "bottom-left",
  logoSizePct: 18,
  palette: ["#2563EB", "#7C3AED", "#F59E0B", "#0EA5E9", "#0F172A"],
  tone: "Warm, concise, upbeat",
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
