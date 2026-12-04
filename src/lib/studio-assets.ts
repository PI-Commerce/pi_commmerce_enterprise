/**
 * Templates workspace — media asset library (store + seed data).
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
import { buildCandidateSvg } from "@/lib/studio-generate";

export type StudioAssetKind = "image" | "video" | "document";

/** Where an asset entered the library. Media added anywhere lands here too. */
export type AssetSurface = "assets" | "channel-templates" | "journeys" | "broadcasts" | "freeform-flows";
export type AssetVia = "upload" | "generate" | "url";

export const ASSET_SURFACE_LABEL: Record<AssetSurface, string> = {
  assets: "Assets",
  "channel-templates": "Channel Templates",
  journeys: "Journeys",
  broadcasts: "Broadcasts",
  "freeform-flows": "WhatsApp Flows",
};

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
  /**
   * Public HTTPS URL of the hosted file. Stable for the life of the asset: it is
   * what channels fetch at send time (WhatsApp header `link`, RCS `fileUrl`), what
   * "Copy link" copies, and what a template's media URL variable defaults to.
   */
  url: string;
  /** Renderable URL for in-app thumbnails and previews (object / data URL in this prototype). */
  previewUrl?: string;
  /** True when this asset was produced by AI generation rather than uploaded. */
  aiGenerated?: boolean;
  /** The generation prompt (provenance; powers "regenerate" + audit). */
  prompt?: string;
  /** Which surface added it, and how (upload / generate / URL import). */
  origin?: { surface: AssetSurface; via: AssetVia };
  /** Owner who uploaded it. */
  createdBy: string;
  /** Display date, e.g. "12 Jun 2026". */
  createdAt: string;
};

/* --------------------------- Library policy --------------------------- */

/**
 * Retention and storage policy for the tenant media library (Assets story).
 *
 * - Validity: no engagement platform publishes a standard; the recurring
 *   retention figure is 12 to 13 months (Twilio media, Airship library,
 *   Kameleoon). Default 12 months, max 24 months (an annual creative can be
 *   reused once), renewable only by an explicit action.
 * - Expired assets can't be attached to new templates or sends, but their public
 *   URL keeps serving for a grace period so live sends never break.
 * - Provider clocks (Meta media id 30 days, Google RCS file cache 60 days) are
 *   internal and refreshed automatically; they are never shown as "expiry".
 * - Storage: 10 GB per paid tenant (about 10k to 30k optimised message images).
 *   Warn at 80% and 95%; at 100% block new uploads and generations, never sends.
 */
export const ASSET_POLICY = {
  /** New uploads and generations default to this "valid until" window (12 months). */
  defaultValidityDays: 365,
  /** The furthest "valid until" a merchant can set (24 months, renewable). */
  maxValidityDays: 730,
  /** Quick presets offered next to the date picker. */
  validityPresets: [
    { label: "30 days", days: 30 },
    { label: "90 days", days: 90 },
    { label: "6 months", days: 182 },
    { label: "12 months", days: 365 },
  ],
  /** Assets inside this window are flagged "Expires soon" (owners notified at 14 and 3 days). */
  expiringSoonDays: 14,
  /** After expiry the public URL keeps serving this long, then the asset is archived. */
  expiredGraceDays: 30,
  /** Per-tenant storage quota (paid plans). */
  storageQuotaBytes: 10 * 1024 * 1024 * 1024,
  /** First and second storage warnings. */
  storageWarnRatio: 0.8,
  storageCriticalRatio: 0.95,
  /** AI image generations per tenant per month (each returns 4 candidates). */
  generationsPerMonth: 100,
  /** Tag hygiene. */
  maxTagsPerAsset: 10,
  maxTagLength: 32,
} as const;

/** Public URL the media host serves an asset at (mock host in this prototype). */
export function publicAssetUrl(id: string, name: string): string {
  const safe = name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
  return `https://cdn.picomm.in/media/${id}/${safe}`;
}

/** Renderable URL for an asset (preview if we have one, else the public URL). */
export function assetSrc(a: Pick<StudioAsset, "previewUrl" | "url">): string {
  return a.previewUrl ?? a.url;
}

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
  return d.getTime() < startOfToday().getTime();
}

/**
 * Expiry model: on its valid-until date an asset leaves the library and every
 * picker. For the grace period it is only listed under "Recently expired" (where
 * the owner can renew it) and its public link keeps serving so templates that
 * already use it don't break; after that it is deleted.
 */
export function isAssetInGrace(validUntil?: string): boolean {
  const d = parseAssetDate(validUntil);
  if (!d || !isAssetExpired(validUntil)) return false;
  const end = new Date(d);
  end.setDate(end.getDate() + ASSET_POLICY.expiredGraceDays);
  return end.getTime() >= startOfToday().getTime();
}

/** The date the public link stops working (valid-until + grace), as a label. */
export function graceEndsLabel(validUntil?: string): string | undefined {
  const d = parseAssetDate(validUntil);
  if (!d) return undefined;
  const end = new Date(d);
  end.setDate(end.getDate() + ASSET_POLICY.expiredGraceDays);
  return dateLabel(end);
}

/** Assets in the library and pickers: everything not expired. */
export function activeAssets(items: StudioAsset[]): StudioAsset[] {
  return items.filter((a) => !isAssetExpired(a.validUntil));
}

/** Expired assets still inside their grace period (renewable). */
export function recentlyExpiredAssets(items: StudioAsset[]): StudioAsset[] {
  return items.filter((a) => isAssetInGrace(a.validUntil));
}

/** True when the asset is still valid but expires within the "soon" window. */
export function isAssetExpiringSoon(validUntil?: string): boolean {
  const d = parseAssetDate(validUntil);
  if (!d || isAssetExpired(validUntil)) return false;
  const soon = startOfToday();
  soon.setDate(soon.getDate() + ASSET_POLICY.expiringSoonDays);
  return d.getTime() <= soon.getTime();
}

function startOfToday(): Date {
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  return t;
}

/** "31 Dec 2026" from a Date. */
export function dateLabel(d: Date): string {
  return `${String(d.getDate()).padStart(2, "0")} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Today + n days, as a display label. */
export function daysFromToday(n: number): string {
  const d = startOfToday();
  d.setDate(d.getDate() + n);
  return dateLabel(d);
}

/** "31 Dec 2026" → "2026-12-31" (for `<input type="date">`), or "". */
export function labelToIso(label?: string): string {
  const d = parseAssetDate(label);
  if (!d) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "2026-12-31" → "31 Dec 2026", or undefined. */
export function isoToLabel(iso?: string): string | undefined {
  if (!iso) return undefined;
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return undefined;
  return dateLabel(new Date(y, m - 1, d));
}

/** The allowed range for a "valid until" date picker: tomorrow … today + max. */
export function validUntilRange(): { minIso: string; maxIso: string; defaultIso: string } {
  const iso = (n: number) => labelToIso(daysFromToday(n));
  return { minIso: iso(1), maxIso: iso(ASSET_POLICY.maxValidityDays), defaultIso: iso(ASSET_POLICY.defaultValidityDays) };
}

/* Seed thumbnails are composed on-device (the mock CDN host isn't real), using
   the seeded brand palette so the library reads like a real merchant's. */
const SEED_PALETTE = ["#2563EB", "#7C3AED", "#F59E0B", "#0EA5E9", "#0F172A"];
const seedThumb = (prompt: string, width: number, height: number, seed: number) =>
  buildCandidateSvg({ prompt, palette: SEED_PALETTE, logoText: "ACME", width, height, seed });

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
    validUntil: "25 Nov 2026",
    url: "https://cdn.picomm.in/rcs/festive.png",
    previewUrl: seedThumb("Festive Diwali sale", 1200, 628, 3),
    origin: { surface: "assets", via: "upload" },
    createdBy: "Priya Nair",
    createdAt: "15 Jul 2026",
  },
  {
    id: "asset_diwali_4k",
    name: "diwali-hero-4k.jpg",
    kind: "image",
    mime: "image/jpeg",
    sizeBytes: 4_300_000,
    width: 3840,
    height: 2010,
    tags: ["festive", "diwali", "hero"],
    validUntil: "15 Jan 2027",
    url: "https://cdn.picomm.in/media/asset_diwali_4k/diwali-hero-4k.jpg",
    previewUrl: seedThumb("Festive Diwali lights", 1200, 628, 7),
    origin: { surface: "assets", via: "upload" },
    createdBy: "Priya Nair",
    createdAt: "20 Nov 2026",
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
    validUntil: "18 Jun 2027",
    url: "https://cdn.picomm.in/rcs/welcome.jpg",
    previewUrl: seedThumb("Welcome new customers", 1080, 1080, 2),
    origin: { surface: "assets", via: "upload" },
    createdBy: "Priya Nair",
    createdAt: "18 Jun 2026",
  },
  {
    id: "asset_order_shipped",
    name: "order-shipped.png",
    kind: "image",
    mime: "image/png",
    sizeBytes: 388_000,
    width: 1440,
    height: 720,
    tags: ["transactional", "shipping", "order"],
    validUntil: "12 Jun 2027",
    url: "https://cdn.picomm.in/rcs/order-shipped.png",
    previewUrl: seedThumb("Order on its way", 1440, 720, 5),
    origin: { surface: "assets", via: "upload" },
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
    validUntil: "08 Dec 2026",
    url: "https://cdn.picomm.in/rcs/festive.mp4",
    origin: { surface: "assets", via: "upload" },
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
    url: "https://cdn.picomm.in/media/asset_product_catalog/autumn-catalog.pdf",
    origin: { surface: "assets", via: "upload" },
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
    validUntil: "28 Jun 2027",
    url: "https://cdn.picomm.in/media/asset_terms_doc/offer-terms.pdf",
    origin: { surface: "assets", via: "upload" },
    createdBy: "Legal Ops",
    createdAt: "28 Jun 2026",
  },
  {
    id: "asset_festive_card",
    name: "festive.jpg",
    kind: "image",
    mime: "image/jpeg",
    sizeBytes: 612_000,
    width: 1440,
    height: 720,
    tags: ["festive", "sale", "rcs"],
    validUntil: "31 Jan 2027",
    url: "https://cdn.picomm.in/rcs/festive.jpg",
    previewUrl: seedThumb("Festive sale lights", 1440, 720, 11),
    origin: { surface: "channel-templates", via: "upload" },
    createdBy: "Arjun Mehta",
    createdAt: "02 Oct 2026",
  },
  {
    id: "asset_feedback_card",
    name: "feedback.png",
    kind: "image",
    mime: "image/png",
    sizeBytes: 296_000,
    width: 1440,
    height: 480,
    tags: ["feedback", "support", "rcs"],
    validUntil: "30 Sep 2027",
    url: "https://cdn.picomm.in/rcs/feedback.png",
    previewUrl: seedThumb("Welcome thank you", 1440, 480, 13),
    origin: { surface: "channel-templates", via: "upload" },
    createdBy: "Support Ops",
    createdAt: "30 Sep 2026",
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

/* --------------------------- Taxonomy + storage --------------------------- */

/** Every tag in the library with its usage count, most used first. */
export function tagCounts(items: StudioAsset[]): { tag: string; count: number }[] {
  const m = new Map<string, number>();
  for (const a of items) for (const t of a.tags) m.set(t, (m.get(t) ?? 0) + 1);
  return [...m.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** Hook: the library's tag list (for tag dropdowns). */
export function useAssetTags(): { tag: string; count: number }[] {
  return tagCounts(useStudioAssets());
}

export type StorageUsage = {
  usedBytes: number;
  quotaBytes: number;
  ratio: number;
  level: "ok" | "warn" | "full";
};

export function storageUsage(items: StudioAsset[], extraBytes = 0): StorageUsage {
  const usedBytes = items.reduce((s, a) => s + a.sizeBytes, 0) + extraBytes;
  const quotaBytes = ASSET_POLICY.storageQuotaBytes;
  const ratio = usedBytes / quotaBytes;
  return {
    usedBytes,
    quotaBytes,
    ratio,
    level: ratio >= 1 ? "full" : ratio >= ASSET_POLICY.storageWarnRatio ? "warn" : "ok",
  };
}

/** Days until an asset's valid-until date (negative once expired), or null when evergreen. */
export function daysUntil(validUntil?: string): number | null {
  const d = parseAssetDate(validUntil);
  if (!d) return null;
  return Math.round((d.getTime() - startOfToday().getTime()) / 86_400_000);
}

/** Whether adding `bytes` keeps the tenant inside its storage quota. */
export function fitsInQuota(bytes: number): boolean {
  return storageUsage(assets, bytes).ratio <= 1;
}

/* --------------------------- Filtering --------------------------- */

export type AssetFilter = { kind: StudioAssetKind | "all"; q: string; tag?: string; createdBy?: string };

export function filterStudioAssets(items: StudioAsset[], f: AssetFilter): StudioAsset[] {
  const q = f.q.trim().toLowerCase();
  return items.filter((a) => {
    if (f.kind !== "all" && a.kind !== f.kind) return false;
    if (f.tag && !a.tags.includes(f.tag)) return false;
    if (f.createdBy && a.createdBy !== f.createdBy) return false;
    if (q) {
      const hay = `${a.name} ${a.tags.join(" ")} ${a.createdBy}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
