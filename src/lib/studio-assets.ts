/**
 * Pi Studio — media asset library (store + seed data).
 *
 * The asset library is the "DAM" half of Studio: a single catalogue of images,
 * videos and documents that templates across channels draw from, with the
 * metadata a real asset manager tracks — tags, a "valid until"
 * freshness date, owner and upload date (modelled on Sprinklr Asset Manager /
 * Braze Media Library, but scoped to what a *messaging* DAM needs: we don't
 * track copyright licensing, we track whether creative is still current).
 *
 * Today media handling across the product is a filename placeholder (no bytes
 * are stored), so this is a net-new in-memory store. It mirrors the module-level
 * `useSyncExternalStore` pattern of {@link file://./rcs-store.ts}: in-memory only,
 * a hard refresh restores the seed so the demo replays cleanly.
 */
import { useSyncExternalStore } from "react";

export type StudioAssetKind = "image" | "video" | "document";

export type StudioAsset = {
  id: string;
  name: string;
  kind: StudioAssetKind;
  /** MIME type, e.g. "image/png". */
  mime: string;
  sizeBytes: number;
  /** Pixel dimensions (image / video). */
  width?: number;
  height?: number;
  /** Duration in seconds (video). */
  durationSec?: number;
  /** Free-form taxonomy tags. */
  tags: string[];
  /**
   * Content-freshness guardrail: the date this creative stops being valid for
   * new sends (e.g. a festive banner once the festival is over). Display date,
   * e.g. "31 Dec 2026". Undefined = evergreen, never flagged stale. This is a
   * "use-by" date, not a copyright/licence clock.
   */
  validUntil?: string;
  /** Hosted preview URL (prototype — may be a CDN placeholder). */
  url?: string;
  /** True when this asset was produced by AI generation rather than uploaded. */
  aiGenerated?: boolean;
  /** The generation prompt (provenance; powers "regenerate" + audit). */
  prompt?: string;
  /** Owner who uploaded it. */
  createdBy: string;
  /** Display date, e.g. "12 Jun 2026". */
  createdAt: string;
};

/* --------------------------- Display meta --------------------------- */

export const ASSET_KIND_META: Record<
  StudioAssetKind,
  { label: string; badge: string }
> = {
  image: { label: "Image", badge: "border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  video: { label: "Video", badge: "border-fuchsia-500/30 bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400" },
  document: { label: "Document", badge: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400" },
};

export const ASSET_KINDS: StudioAssetKind[] = ["image", "video", "document"];

/** Human-readable file size, e.g. 1536 → "1.5 KB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}

/** Infer an asset kind from a MIME type or filename. */
export function kindFromMime(mimeOrName: string): StudioAssetKind {
  const s = mimeOrName.toLowerCase();
  if (s.startsWith("image/") || /\.(png|jpe?g|gif|webp|svg)$/.test(s)) return "image";
  if (s.startsWith("video/") || /\.(mp4|mov|webm|mpeg)$/.test(s)) return "video";
  return "document";
}

/* --------------------------- Seed data --------------------------- */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Today as "22 Jul 2026". */
export function todayLabel(): string {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, "0")} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Parse a display date like "31 Dec 2026" → Date (local midnight), or null. */
function parseAssetDate(s?: string): Date | null {
  if (!s) return null;
  const [d, mon, y] = s.trim().split(/\s+/);
  const mi = MONTHS.indexOf(mon);
  if (!d || mi < 0 || !y) return null;
  return new Date(Number(y), mi, Number(d));
}

/**
 * True when an asset's "valid until" date is in the past — i.e. the creative is
 * stale and shouldn't be attached to new sends. Evergreen assets (no date)
 * are never stale.
 */
export function isAssetExpired(validUntil?: string): boolean {
  const d = parseAssetDate(validUntil);
  if (!d) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return d.getTime() < today.getTime();
}

export const SEED_ASSETS: StudioAsset[] = [
  {
    id: "asset_festive_hero",
    name: "festive-sale-hero.png",
    kind: "image",
    mime: "image/png",
    sizeBytes: 842_000,
    width: 1200,
    height: 628,
    tags: ["festive", "diwali", "marketing", "hero"],
    validUntil: "31 Oct 2026",
    url: "https://cdn.picomm.in/rcs/festive.png",
    createdBy: "Priya Nair",
    createdAt: "15 Jul 2026",
  },
  {
    id: "asset_welcome_banner",
    name: "welcome-banner.jpg",
    kind: "image",
    mime: "image/jpeg",
    sizeBytes: 524_000,
    width: 1080,
    height: 1080,
    tags: ["onboarding", "welcome"],
    url: "https://cdn.picomm.in/rcs/welcome.jpg",
    createdBy: "Priya Nair",
    createdAt: "18 Jun 2026",
  },
  {
    id: "asset_order_shipped",
    name: "order-shipped.png",
    kind: "image",
    mime: "image/png",
    sizeBytes: 388_000,
    width: 1024,
    height: 512,
    tags: ["transactional", "shipping", "order"],
    url: "https://cdn.picomm.in/rcs/order-shipped.png",
    createdBy: "Arjun Mehta",
    createdAt: "12 Jun 2026",
  },
  {
    id: "asset_festive_reel",
    name: "festive-sale.mp4",
    kind: "video",
    mime: "video/mp4",
    sizeBytes: 6_200_000,
    width: 1280,
    height: 720,
    durationSec: 18,
    tags: ["festive", "sale", "video"],
    validUntil: "31 Dec 2026",
    url: "https://cdn.picomm.in/rcs/festive.mp4",
    createdBy: "Arjun Mehta",
    createdAt: "15 Jul 2026",
  },
  {
    id: "asset_product_catalog",
    name: "autumn-catalog.pdf",
    kind: "document",
    mime: "application/pdf",
    sizeBytes: 2_400_000,
    tags: ["catalog", "autumn", "product"],
    validUntil: "30 Nov 2026",
    createdBy: "Priya Nair",
    createdAt: "02 Jul 2026",
  },
  {
    id: "asset_terms_doc",
    name: "offer-terms.pdf",
    kind: "document",
    mime: "application/pdf",
    sizeBytes: 148_000,
    tags: ["legal", "terms", "compliance"],
    createdBy: "Legal Ops",
    createdAt: "28 Jun 2026",
  },
];

/* --------------------------- Store --------------------------- */

let assets: StudioAsset[] = SEED_ASSETS;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function getStudioAssets(): StudioAsset[] {
  return assets;
}

/** Reactive hook for the asset library. */
export function useStudioAssets(): StudioAsset[] {
  return useSyncExternalStore(subscribe, () => assets, () => SEED_ASSETS);
}

/** Add an asset, or replace the existing entry with the same id. */
export function upsertStudioAsset(a: StudioAsset) {
  const i = assets.findIndex((x) => x.id === a.id);
  if (i === -1) assets = [a, ...assets];
  else {
    const next = [...assets];
    next[i] = a;
    assets = next;
  }
  emit();
}

export function removeStudioAsset(id: string) {
  assets = assets.filter((a) => a.id !== id);
  emit();
}

/* --------------------------- Filtering --------------------------- */

export type AssetFilter = { kind: StudioAssetKind | "all"; q: string };

export function filterStudioAssets(items: StudioAsset[], f: AssetFilter): StudioAsset[] {
  const q = f.q.trim().toLowerCase();
  return items.filter((a) => {
    if (f.kind !== "all" && a.kind !== f.kind) return false;
    if (q) {
      const hay = `${a.name} ${a.tags.join(" ")} ${a.createdBy}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
