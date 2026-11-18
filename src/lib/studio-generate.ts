/**
 * Pi Studio — AI image generation (mock engine).
 *
 * There's no backend in this prototype, so "generation" is simulated locally: we
 * render branded SVG visuals from the {@link BrandKit} palette, sized to the exact
 * channel spec. That mock is deliberately faithful to the two things that are
 * genuinely ours to win versus Braze / Sprinklr / Meta Muse:
 *
 *   1. **Brand-aware** — every candidate is composed from the merchant's palette
 *      and wordmark, so turning the brand kit on visibly changes the output.
 *   2. **Channel-spec correct** — each format carries the real aspect/size a
 *      WhatsApp header or RCS rich card needs, so a generated image can't produce
 *      a template that Meta/the provider would reject for the wrong dimensions.
 *
 * Images are **text-light by design**: the words (offer, price, variables) live in
 * the channel's own text fields, so we render brand *scenes*, not baked-in promo
 * copy — only a small wordmark. See the product note in the Studio assets work.
 */
import type { BrandKit } from "@/lib/studio-brand";

/** A target size/aspect a visual can be generated to. */
export type GenFormat = {
  id: string;
  label: string;
  width: number;
  height: number;
  /** Always "image" — we don't generate video. */
  kind: "image";
  /** Short spec hint, e.g. "1.91:1 · WhatsApp image header". */
  hint: string;
};

export const GEN_FORMATS: GenFormat[] = [
  { id: "wa_header", label: "WhatsApp header", width: 1200, height: 628, kind: "image", hint: "1.91:1 · WhatsApp image header" },
  { id: "rcs_card_v", label: "RCS card · tall", width: 1080, height: 1350, kind: "image", hint: "4:5 · RCS rich card, vertical" },
  { id: "rcs_card_h", label: "RCS card · wide", width: 1440, height: 810, kind: "image", hint: "16:9 · RCS rich card, horizontal" },
  { id: "square", label: "Square", width: 1080, height: 1080, kind: "image", hint: "1:1 · social / general" },
  { id: "story", label: "Story", width: 1080, height: 1920, kind: "image", hint: "9:16 · status / story" },
];

export function genFormatById(id: string): GenFormat | undefined {
  return GEN_FORMATS.find((f) => f.id === id);
}

export function genFormatsByIds(ids: string[]): GenFormat[] {
  return ids.map((id) => genFormatById(id)).filter((f): f is GenFormat => !!f);
}

/** One produced candidate: a data-URL image at the requested size. */
export type GenCandidate = {
  id: string;
  dataUrl: string;
  width: number;
  height: number;
};

/* --------------------------- Deterministic RNG --------------------------- */

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(a: number): () => number {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* --------------------------- Motif from prompt --------------------------- */

type Motif = "festive" | "sale" | "welcome" | "default";

function motifFor(prompt: string): Motif {
  const p = prompt.toLowerCase();
  if (/festiv|diwali|festival|holi|eid|christmas|new year|navratri|pongal|onam/.test(p)) return "festive";
  if (/sale|offer|discount|deal|% ?off|flash|clearance|bogo|cashback/.test(p)) return "sale";
  if (/welcome|hello|onboard|thanks|thank you|hi /.test(p)) return "welcome";
  return "default";
}

/* --------------------------- Neutral (brand-off) palette --------------------------- */

const NEUTRAL_PALETTE = ["#64748B", "#94A3B8", "#475569", "#0F172A", "#CBD5E1"];

/* --------------------------- SVG composition --------------------------- */

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Build one branded visual as an SVG data URL. Synchronous and deterministic for
 * a given seed, so the Brand kit page can preview live as the palette changes.
 */
export function buildCandidateSvg(opts: {
  prompt: string;
  palette: string[];
  logoText: string;
  width: number;
  height: number;
  seed: number;
}): string {
  const { prompt, width: W, height: H, seed } = opts;
  const palette = opts.palette.length ? opts.palette : NEUTRAL_PALETTE;
  const rng = mulberry32(seed);
  const pick = (i: number) => palette[i % palette.length];

  const c1 = pick(seed);
  const c2 = pick(seed + 2);
  const accent = pick(seed + 4);
  const motif = motifFor(prompt);

  const angle = Math.floor(rng() * 360);
  const rad = (angle * Math.PI) / 180;
  const x2 = (50 + Math.cos(rad) * 50).toFixed(1);
  const y2 = (50 + Math.sin(rad) * 50).toFixed(1);

  const shapes: string[] = [];

  // Two large soft orbs bleeding off opposite corners.
  const r1 = Math.round(Math.max(W, H) * (0.45 + rng() * 0.2));
  shapes.push(
    `<circle cx='${Math.round(rng() * W)}' cy='${Math.round(rng() * H * 0.4)}' r='${r1}' fill='${esc(accent)}' opacity='0.45'/>`,
  );
  const r2 = Math.round(Math.max(W, H) * (0.3 + rng() * 0.18));
  shapes.push(
    `<circle cx='${Math.round(W - rng() * W * 0.3)}' cy='${Math.round(H - rng() * H * 0.3)}' r='${r2}' fill='${esc(c2)}' opacity='0.4'/>`,
  );

  // A few small dots scattered for texture.
  const dots = 3 + Math.floor(rng() * 4);
  for (let i = 0; i < dots; i++) {
    const r = Math.round(Math.min(W, H) * (0.01 + rng() * 0.03));
    shapes.push(
      `<circle cx='${Math.round(rng() * W)}' cy='${Math.round(rng() * H)}' r='${r}' fill='#FFFFFF' opacity='${(0.08 + rng() * 0.18).toFixed(2)}'/>`,
    );
  }

  // Motif accents.
  if (motif === "festive") {
    // Diamonds / sparkles.
    const n = 4 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) {
      const cx = Math.round(rng() * W);
      const cy = Math.round(rng() * H);
      const s = Math.round(Math.min(W, H) * (0.02 + rng() * 0.03));
      shapes.push(
        `<path d='M ${cx} ${cy - s} L ${cx + s} ${cy} L ${cx} ${cy + s} L ${cx - s} ${cy} Z' fill='${esc(accent)}' opacity='0.85'/>`,
      );
    }
  } else if (motif === "sale") {
    // A badge ring.
    const cx = Math.round(W * (0.68 + rng() * 0.15));
    const cy = Math.round(H * (0.28 + rng() * 0.15));
    const r = Math.round(Math.min(W, H) * (0.12 + rng() * 0.05));
    shapes.push(
      `<circle cx='${cx}' cy='${cy}' r='${r}' fill='none' stroke='#FFFFFF' stroke-width='${Math.max(3, Math.round(r * 0.06))}' opacity='0.8'/>`,
    );
    shapes.push(`<circle cx='${cx}' cy='${cy}' r='${Math.round(r * 0.62)}' fill='${esc(accent)}' opacity='0.85'/>`);
  } else if (motif === "welcome") {
    // Concentric arcs from a corner.
    const cx = Math.round(rng() * W);
    const cy = Math.round(rng() * H);
    for (let i = 1; i <= 3; i++) {
      const r = Math.round(Math.min(W, H) * 0.14 * i);
      shapes.push(
        `<circle cx='${cx}' cy='${cy}' r='${r}' fill='none' stroke='#FFFFFF' stroke-width='2' opacity='${(0.28 - i * 0.06).toFixed(2)}'/>`,
      );
    }
  }

  // Bottom vignette for depth + wordmark legibility.
  const vig = `<rect x='0' y='${Math.round(H * 0.6)}' width='${W}' height='${Math.round(H * 0.4)}' fill='url(#vig)'/>`;

  const fontSize = Math.round(H * 0.06);
  const pad = Math.round(Math.min(W, H) * 0.06);
  const wordmark = `<text x='${pad}' y='${H - pad}' font-family='Poppins, Inter, sans-serif' font-size='${fontSize}' font-weight='700' letter-spacing='${(fontSize * 0.04).toFixed(1)}' fill='#FFFFFF' opacity='0.92'>${esc(opts.logoText || "Brand")}</text>`;

  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${W}' height='${H}' viewBox='0 0 ${W} ${H}'>` +
    `<defs>` +
    `<linearGradient id='g' x1='0%' y1='0%' x2='${x2}%' y2='${y2}%'>` +
    `<stop offset='0%' stop-color='${esc(c1)}'/><stop offset='100%' stop-color='${esc(c2)}'/>` +
    `</linearGradient>` +
    `<linearGradient id='vig' x1='0%' y1='0%' x2='0%' y2='100%'>` +
    `<stop offset='0%' stop-color='#000000' stop-opacity='0'/><stop offset='100%' stop-color='#000000' stop-opacity='0.28'/>` +
    `</linearGradient>` +
    `</defs>` +
    `<rect width='${W}' height='${H}' fill='url(#g)'/>` +
    shapes.join("") +
    vig +
    wordmark +
    `</svg>`;

  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/* --------------------------- Public API --------------------------- */

/** Plausible file size for a raster of these dimensions (prototype display only). */
export function estimateImageBytes(w: number, h: number): number {
  return Math.round((w * h) / 1.7);
}

/**
 * "Generate" a set of candidates. Resolves after a short delay to mimic a model
 * round-trip. Each call uses a fresh salt so re-generating yields new variants,
 * while candidates within a call are deterministic from their seed.
 */
export function generateCandidates(opts: {
  prompt: string;
  brand: BrandKit;
  useBrand: boolean;
  format: GenFormat;
  count?: number;
}): Promise<GenCandidate[]> {
  const { prompt, brand, useBrand, format } = opts;
  const count = opts.count ?? 4;
  const palette = useBrand ? brand.palette : NEUTRAL_PALETTE;
  const logoText = useBrand ? brand.logoText : "";
  const salt = Math.floor(Math.random() * 1e9);

  return new Promise((resolve) => {
    setTimeout(() => {
      const list: GenCandidate[] = Array.from({ length: count }, (_, i) => {
        const seed = hashSeed(`${prompt}|${useBrand}|${format.id}|${salt}|${i}`);
        return {
          id: `cand_${salt.toString(36)}_${i}`,
          dataUrl: buildCandidateSvg({
            prompt,
            palette,
            logoText,
            width: format.width,
            height: format.height,
            seed,
          }),
          width: format.width,
          height: format.height,
        };
      });
      resolve(list);
    }, 850);
  });
}
