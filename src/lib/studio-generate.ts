/**
 * Templates workspace — AI image generation (mock engine).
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
import type { BrandKit, LogoPlacement } from "@/lib/studio-brand";

/** A target size/aspect a visual can be generated to. */
export type GenFormat = {
  id: string;
  label: string;
  width: number;
  height: number;
  /** Always "image" — we don't generate video. */
  kind: "image";
  /** Aspect ratio, e.g. "1.91:1". */
  aspect: string;
  /** Channels this preset is sized for (it also passes their size caps). */
  channels: ("whatsapp" | "rcs")[];
  /** Short spec hint, e.g. "1.91:1 · WhatsApp image header". */
  hint: string;
};

/**
 * Channel-sized presets. Each matches a real template media slot in
 * {@link file://./media-specs.ts}, and every output is exported as a PNG well
 * under the smallest cap of its channels (RCS India providers: 2 MB), so a
 * generated image can always be attached where its preset says it fits.
 */
export const GEN_FORMATS: GenFormat[] = [
  { id: "wa_header", label: "WhatsApp image header", width: 1200, height: 628, kind: "image", aspect: "1.91:1", channels: ["whatsapp"], hint: "1.91:1 · WhatsApp image header (JPEG/PNG, up to 5 MB)" },
  { id: "square", label: "Square", width: 1080, height: 1080, kind: "image", aspect: "1:1", channels: ["whatsapp"], hint: "1:1 · WhatsApp header alternative (no crop in the bubble)" },
  { id: "rcs_2_1", label: "RCS card · 2:1", width: 1440, height: 720, kind: "image", aspect: "2:1", channels: ["rcs"], hint: "2:1 · JIO vertical card, or horizontal Medium / Large (up to 2 MB)" },
  { id: "rcs_3_1", label: "RCS card · 3:1", width: 1440, height: 480, kind: "image", aspect: "3:1", channels: ["rcs"], hint: "3:1 · JIO horizontal Short (up to 2 MB)" },
  { id: "rcs_3_4", label: "RCS card · 3:4", width: 768, height: 1024, kind: "image", aspect: "3:4", channels: ["rcs"], hint: "3:4 · Netcore-VI horizontal card (up to 2 MB)" },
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
  /** Brand logo to composite (data URL), placement and size. Omit for wordmark-only art. */
  logo?: { dataUrl?: string; placement: LogoPlacement; sizePct: number };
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

  // Logo compositing: the model never draws the logo. It's placed afterwards in
  // the reserved corner with clear space, at the kit's size (or the wordmark text
  // when no logo file is set). Without a logo config we fall back to a small
  // bottom-left wordmark.
  const pad = Math.round(Math.min(W, H) * 0.06);
  const placement = opts.logo?.placement ?? "bottom-left";
  const right = placement.endsWith("right");
  const bottom = placement.startsWith("bottom");
  let wordmark = "";
  if (opts.logo?.dataUrl) {
    const lw = Math.round((Math.min(W, H) * (opts.logo.sizePct || 18)) / 100);
    const lh = lw;
    const x = right ? W - pad - lw : pad;
    const y = bottom ? H - pad - lh : pad;
    wordmark = `<image href='${esc(opts.logo.dataUrl)}' x='${x}' y='${y}' width='${lw}' height='${lh}' preserveAspectRatio='xMidYMid meet'/>`;
  } else if (opts.logoText) {
    const fontSize = Math.round(opts.logo ? (Math.min(W, H) * (opts.logo.sizePct || 18)) / 300 : H * 0.06);
    const x = right ? W - pad : pad;
    const y = bottom ? H - pad : pad + fontSize;
    wordmark = `<text x='${x}' y='${y}' text-anchor='${right ? "end" : "start"}' font-family='Poppins, Inter, sans-serif' font-size='${fontSize}' font-weight='700' letter-spacing='${(fontSize * 0.04).toFixed(1)}' fill='#FFFFFF' opacity='0.92'>${esc(opts.logoText)}</text>`;
  }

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

/* --------------------------- Prompt assembly --------------------------- */

const CORNER_WORDS: Record<LogoPlacement, string> = {
  "top-left": "top-left",
  "top-right": "top-right",
  "bottom-left": "bottom-left",
  "bottom-right": "bottom-right",
};

/**
 * Baseline negatives applied to every generation, brand kit on or off. Written
 * into the positive prompt too, because most current image APIs (Gemini, GPT
 * Image, FLUX) have no negative-prompt field.
 */
export const BASE_NEGATIVES = [
  "text", "letters", "numbers", "typography", "logos", "brand marks", "watermarks",
  "currency symbols", "banknotes", "coins", "credit cards", "QR codes", "app screens",
  "distorted hands", "low resolution", "blur",
];

/** Colour roles by palette position (most important first). */
export const PALETTE_ROLES = ["primary / background", "secondary", "accent", "accent", "highlight", "highlight"];

/**
 * Assemble the exact prompt sent to the image model, in the sectioned format
 * the research recommends ([PURPOSE] [SUBJECT] [STYLE] [PALETTE] [COMPOSITION]
 * [HARD CONSTRAINTS]). With the brand kit on it injects tone, style keywords,
 * each palette hex with its role, the logo safe zone and the avoid list; the
 * merchant's own words stay the subject. The same function powers the Brand kit
 * page's "prompt reference", so what the page says and what the model receives
 * can't drift apart.
 */
export function buildImagePrompt(opts: {
  prompt: string;
  brand: BrandKit;
  useBrand: boolean;
  format: Pick<GenFormat, "label" | "aspect" | "width" | "height">;
}): { prompt: string; negative: string } {
  const { brand, useBrand, format } = opts;
  const subject = opts.prompt.trim() || "an on-brand marketing background";
  const lines = [
    `[PURPOSE] ${format.aspect} marketing background for a ${format.label} (${format.width}x${format.height}px)${useBrand ? ` for the brand "${brand.brandName}"` : ""}.`,
    `[SUBJECT] ${subject}. Keep important objects at least 8% from every edge; the channel may crop.`,
  ];
  if (useBrand) {
    const mode =
      brand.imageryMode === "cutout"
        ? "Isolated hero object on a transparent background, no backdrop (the brand colour is drawn behind it afterwards)"
        : brand.imageryMode === "illustration"
          ? "Flat vector-style illustration with clean shapes and solid fills"
          : "Editorial photographic scene, soft natural light, shallow depth of field";
    lines.push(
      `[STYLE] ${mode}; ${brand.styleKeywords.join(", ") || "clean, modern"}; mood: ${brand.tone.toLowerCase()}.`,
      `[PALETTE, use only these as dominant tones] ${brand.palette
        .map((hex, i) => `${PALETTE_ROLES[i] ?? "accent"} ${hex}`)
        .join("; ")}. No other saturated hues.`,
      `[COMPOSITION] Keep the ${CORNER_WORDS[brand.logoPlacement]} corner (about ${Math.max(brand.logoSizePct + 8, 20)}% of the short side) plain and evenly lit: reserved for a logo added later.`,
    );
  } else {
    lines.push("[STYLE] Neutral, brand-free styling with a muted palette.");
  }
  lines.push(
    `[HARD CONSTRAINTS] No ${BASE_NEGATIVES.slice(0, 12).join(", ")}. Do not draw any logo. Offer copy and prices live in the message, never in the image.${useBrand && brand.avoid.length ? ` Also avoid: ${brand.avoid.join(", ")}.` : ""}`,
  );
  const negatives = [...BASE_NEGATIVES, ...(useBrand ? brand.avoid : [])];
  return { prompt: lines.join("\n"), negative: negatives.join(", ") };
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
  const logo = useBrand
    ? { dataUrl: brand.logoUrl, placement: brand.logoPlacement, sizePct: brand.logoSizePct }
    : undefined;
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
            logo,
          }),
          width: format.width,
          height: format.height,
        };
      });
      resolve(list);
    }, 850);
  });
}
