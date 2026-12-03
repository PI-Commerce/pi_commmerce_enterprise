/**
 * Templates: channel media specs (single source of truth).
 *
 * Every place that accepts media for a channel template reads its rules from
 * here: the Assets library (upload caps + per-asset compatibility badges), the
 * template builders' media field (hard block at pick time), the AI generator
 * (channel-sized formats) and the send surfaces (Journeys, Broadcasts, WhatsApp
 * Flows).
 *
 * Validation model (see the Channel Templates + AI Assist story):
 *  1. **Library is channel-agnostic.** Upload accepts any format some channel can
 *     send, up to the largest per-kind cap across channels. Nothing unusable
 *     everywhere gets in; nothing usable somewhere is turned away.
 *  2. **Assets carry compatibility.** Each asset shows which slots it fits
 *     (WhatsApp header, RCS card, …) and why not, computed from these specs.
 *  3. **Hard block at pick time.** A template slot refuses an asset that breaks
 *     its channel's format or size limit, with the exact reason. Aspect ratio and
 *     resolution are warnings (the channel crops / scales), not blocks.
 *  4. **Generation is channel-sized.** The generator asks for a format preset
 *     (which carries the channel spec), so generated images fit by construction.
 *
 * WhatsApp values: Meta Cloud API template header media. RCS values: the India
 * provider caps the product already enforces (JIO and Netcore-VI, PICOM-4728),
 * which are stricter than Google RBM's upstream limits. SMS carries no media.
 */
import type { StudioAsset, StudioAssetKind } from "@/lib/studio-assets";
import { RCS_MEDIA_SPECS, type RcsMediaType } from "@/lib/rcs-templates";
import type { RcsProvider } from "@/lib/rcs-config";
import type { MediaHeaderFormat } from "@/lib/waba-templates";

export type SpecChannel = "whatsapp" | "rcs";

export const MB = 1024 * 1024;
export const KB = 1024;

export type MediaSlotSpec = {
  /** Stable id, e.g. "wa.header.image" or "rcs.jio.image". */
  id: string;
  channel: SpecChannel;
  kind: StudioAssetKind;
  /** Short label used in badges and errors, e.g. "WhatsApp image header". */
  label: string;
  /** Accepted MIME types. */
  mimes: string[];
  /** Accepted file extensions (lowercase, no dot). */
  exts: string[];
  maxBytes: number;
  /** Recommended aspect ratio (warn when off by more than ~8%). */
  aspect?: string;
  /** Recommended pixel size for generation and the spec panel. */
  recommendedPx?: { w: number; h: number };
  /** Smallest dimension (px) below which the image looks soft on device. */
  minShortSidePx?: number;
  /** Longest allowed edge (px); larger is a hard rejection. */
  maxEdgePx?: number;
  /** Rules shown in the spec panel (codec, crop behaviour, etc.). */
  notes: string[];
};

/* --------------------------------- WhatsApp -------------------------------- */

export const WA_SLOTS: Record<MediaHeaderFormat, MediaSlotSpec> = {
  IMAGE: {
    id: "wa.header.image",
    channel: "whatsapp",
    kind: "image",
    label: "WhatsApp image header",
    mimes: ["image/jpeg", "image/png"],
    exts: ["jpg", "jpeg", "png"],
    maxBytes: 5 * MB,
    aspect: "1.91:1",
    recommendedPx: { w: 1200, h: 628 },
    minShortSidePx: 300,
    maxEdgePx: 4096,
    notes: [
      "JPEG or PNG only, 8-bit RGB or RGBA. WebP, GIF and SVG are not accepted as template samples.",
      "Up to 5 MB, no edge longer than 4,096 px.",
      "WhatsApp crops header media to a wide ratio that varies by device (Meta publishes no fixed ratio). 1.91:1 is the BSP-recommended size; keep the subject centred.",
    ],
  },
  VIDEO: {
    id: "wa.header.video",
    channel: "whatsapp",
    kind: "video",
    label: "WhatsApp video header",
    mimes: ["video/mp4"],
    exts: ["mp4"],
    maxBytes: 16 * MB,
    aspect: "16:9",
    notes: [
      "MP4 only for template headers (3GPP works for session messages, not template samples), up to 16 MB.",
      "H.264 video (Main or Baseline profile, no B-frames, or Android won't play it) and AAC audio, one audio stream or none.",
      "Export with the moov atom first (fast start) so it plays before fully downloading.",
    ],
  },
  DOCUMENT: {
    id: "wa.header.document",
    channel: "whatsapp",
    kind: "document",
    label: "WhatsApp document header",
    mimes: ["application/pdf"],
    exts: ["pdf"],
    maxBytes: 100 * MB,
    notes: [
      "PDF only in template headers, up to 100 MB.",
      "The recipient sees the file name and an icon; keep the file name customer-friendly.",
    ],
  },
};

/**
 * WhatsApp link-handling facts the preview and URL checks rely on (Meta Cloud
 * API). Media sent by `link` must be publicly reachable; Meta caches a fetched
 * link for a fixed 10 minutes (same URL → cached copy).
 */
export const WA_LINK_RULES = {
  buttonUrlMax: 2000,
  /** A URL button may end in exactly one variable (the dynamic suffix). */
  buttonUrlVarsMax: 1,
  linkCacheMinutes: 10,
  /** Template bodies have no documented rich link preview (preview_url is for text messages). */
  bodyLinkPreview: false,
} as const;

/** The slot for a WhatsApp header format. */
export function waSlotFor(format: MediaHeaderFormat): MediaSlotSpec {
  return WA_SLOTS[format];
}

/* ----------------------------------- RCS ----------------------------------- */

const RCS_IMAGE_MIMES = ["image/jpeg", "image/png", "image/gif"];
const RCS_VIDEO_MIMES = ["video/mp4", "video/mpeg", "video/webm"];

/**
 * The RCS rich-card media slot for a provider + media type, optionally pinned to
 * the aspect the chosen orientation / height expects.
 */
export function rcsSlotFor(provider: RcsProvider, mediaType: RcsMediaType, aspect?: string): MediaSlotSpec {
  const spec = RCS_MEDIA_SPECS[provider][mediaType === "IMAGE" ? "image" : "video"];
  const isImage = mediaType === "IMAGE";
  const providerName = provider === "JIO" ? "JIO" : "Netcore-VI";
  return {
    id: `rcs.${provider.toLowerCase()}.${isImage ? "image" : "video"}`,
    channel: "rcs",
    kind: isImage ? "image" : "video",
    label: `RCS ${isImage ? "card image" : "card video"} (${providerName})`,
    mimes: isImage ? RCS_IMAGE_MIMES : RCS_VIDEO_MIMES,
    exts: [...spec.formats],
    maxBytes: spec.maxSizeMb * MB,
    aspect,
    recommendedPx: aspect ? pxForAspect(aspect, 1440) : undefined,
    minShortSidePx: isImage ? 300 : undefined,
    notes: [
      `${spec.formats.map((f) => f.toUpperCase()).join(", ")}, up to ${spec.maxSizeMb} MB (${providerName} cap; Google allows 100 MB, but Indian operators and aggregators cap standalone cards at 2 MB image / 10 MB video).`,
      isImage
        ? "The card zooms and centre-crops media to the orientation and height you pick; match the recommended aspect to avoid cropping. GIFs animate on Android, static on iOS."
        : `Videos need a thumbnail up to ${spec.thumbnail?.maxSizeKb ?? 40} KB with the same aspect as the video.`,
      "Media URLs must be public, send an accurate Content-Type and must not redirect. Google caches each URL for 60 days, so reuse the same link for the same file.",
      "The whole rich card payload (text and metadata) must stay under 250 KB.",
    ],
  };
}

/** RCS text and action limits (Google RBM, current). */
export const RCS_TEXT_RULES = {
  plainTextMax: 3072,
  titleMax: 200,
  descriptionMax: 2000,
  suggestionLabelMax: 25,
  suggestionsPerCard: 4,
  suggestionsPerMessage: 11,
  urlMax: 2048,
  /** Since 1 Dec 2026 Google Messages hides the destination URL in Open-URL buttons. */
  buttonShowsUrl: false,
} as const;

/** RCS video thumbnail slot. */
export function rcsThumbnailSlot(provider: RcsProvider, aspect?: string): MediaSlotSpec {
  const kb = RCS_MEDIA_SPECS[provider].video.thumbnail?.maxSizeKb ?? 40;
  return {
    id: `rcs.${provider.toLowerCase()}.thumbnail`,
    channel: "rcs",
    kind: "image",
    label: "RCS video thumbnail",
    mimes: ["image/jpeg", "image/png"],
    exts: ["jpg", "jpeg", "png"],
    maxBytes: kb * KB,
    aspect,
    notes: [`JPEG or PNG, up to ${kb} KB.`, "Shown before the video plays."],
  };
}

/* --------------------------- Library caps (upload) -------------------------- */

/** Every slot an asset can be checked against for the compatibility badges. */
export function compatibilitySlots(): MediaSlotSpec[] {
  return [
    WA_SLOTS.IMAGE, WA_SLOTS.VIDEO, WA_SLOTS.DOCUMENT,
    rcsSlotFor("JIO", "IMAGE"), rcsSlotFor("JIO", "VIDEO"),
    rcsSlotFor("Netcore-VI", "IMAGE"), rcsSlotFor("Netcore-VI", "VIDEO"),
  ];
}

/**
 * What the shared library accepts: the union of formats any channel sends, up to
 * the largest per-kind cap across channels. Anything outside this can't be sent
 * on any channel, so upload rejects it up front with a clear reason.
 */
export const LIBRARY_CAPS: Record<StudioAssetKind, { exts: string[]; mimes: string[]; maxBytes: number; hint: string }> = (() => {
  const slots = compatibilitySlots();
  const byKind = (k: StudioAssetKind) => slots.filter((s) => s.kind === k);
  const build = (k: StudioAssetKind) => {
    const ss = byKind(k);
    const exts = [...new Set(ss.flatMap((s) => s.exts))];
    const mimes = [...new Set(ss.flatMap((s) => s.mimes))];
    const maxBytes = Math.max(...ss.map((s) => s.maxBytes));
    return { exts, mimes, maxBytes, hint: `${exts.map((e) => e.toUpperCase()).join(", ")} up to ${formatMb(maxBytes)}` };
  };
  return { image: build("image"), video: build("video"), document: build("document") };
})();

/** The `accept` attribute for the library uploader. */
export const LIBRARY_ACCEPT = Object.values(LIBRARY_CAPS).flatMap((c) => c.exts.map((e) => `.${e}`)).join(",");

/** Reason a file can't enter the library at all, or null when it can. */
export function libraryRejectReason(file: { name: string; type: string; size: number }): string | null {
  const ext = extOf(file.name);
  const kind = (Object.keys(LIBRARY_CAPS) as StudioAssetKind[]).find((k) => LIBRARY_CAPS[k].exts.includes(ext));
  if (!kind) {
    return `.${ext || "?"} files can't be sent on WhatsApp or RCS. Use ${Object.values(LIBRARY_CAPS).map((c) => c.exts.map((e) => e.toUpperCase()).join("/")).join(", ")}.`;
  }
  const cap = LIBRARY_CAPS[kind];
  if (file.size > cap.maxBytes) {
    return `${formatMb(file.size)} is over the ${formatMb(cap.maxBytes)} limit for ${kind}s (the largest any channel accepts).`;
  }
  return null;
}

/* ------------------------------ Asset checking ------------------------------ */

export type SlotCheck = {
  ok: boolean;
  /** Hard failures: format, size, kind. Block attaching. */
  errors: string[];
  /** Soft issues: aspect, resolution. Attach allowed, shown as warnings. */
  warnings: string[];
};

type CheckableAsset = Pick<StudioAsset, "name" | "kind" | "mime" | "sizeBytes" | "width" | "height">;

/** Check an asset against one channel slot. */
export function checkAssetForSlot(a: CheckableAsset, slot: MediaSlotSpec): SlotCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (a.kind !== slot.kind) {
    errors.push(`${slot.label} needs ${article(slot.kind)} ${slot.kind}, not ${article(a.kind)} ${a.kind}.`);
    return { ok: false, errors, warnings };
  }
  const ext = extOf(a.name);
  const mimeOk = slot.mimes.includes(a.mime) || slot.exts.includes(ext);
  if (!mimeOk) errors.push(`${slot.label} accepts ${slot.exts.map((e) => e.toUpperCase()).join(", ")} only (this is ${(ext || a.mime).toUpperCase()}).`);
  if (a.sizeBytes > slot.maxBytes) errors.push(`${formatMb(a.sizeBytes)} is over the ${formatMb(slot.maxBytes)} limit for ${slot.label}.`);
  if (slot.maxEdgePx && a.width && a.height && Math.max(a.width, a.height) > slot.maxEdgePx) {
    errors.push(`${Math.max(a.width, a.height)} px edge is over the ${slot.maxEdgePx.toLocaleString()} px maximum for ${slot.label}.`);
  }
  if (slot.aspect && a.width && a.height) {
    const want = aspectValue(slot.aspect);
    const got = a.width / a.height;
    if (want && Math.abs(got - want) / want > 0.08) {
      warnings.push(`Aspect ${simplifyAspect(a.width, a.height)} vs recommended ${slot.aspect}: the channel will crop or letterbox it.`);
    }
  }
  if (slot.minShortSidePx && a.width && a.height && Math.min(a.width, a.height) < slot.minShortSidePx) {
    warnings.push(`Only ${Math.min(a.width, a.height)} px on the short side; it may look soft on high-density screens.`);
  }
  return { ok: errors.length === 0, errors, warnings };
}

export type ChannelFit = { channel: SpecChannel; label: string; ok: boolean; reason?: string };

/**
 * Per-channel compatibility for an asset (for the library badges): a channel
 * "fits" when the asset passes at least one of that channel's slots of its kind.
 */
export function assetChannelFit(a: CheckableAsset): ChannelFit[] {
  const out: ChannelFit[] = [];
  const wa = (Object.values(WA_SLOTS) as MediaSlotSpec[]).filter((s) => s.kind === a.kind);
  const waChecks = wa.map((s) => checkAssetForSlot(a, s));
  out.push(
    wa.length
      ? { channel: "whatsapp", label: "WhatsApp", ok: waChecks.some((c) => c.ok), reason: waChecks.find((c) => !c.ok)?.errors[0] }
      : { channel: "whatsapp", label: "WhatsApp", ok: false, reason: "WhatsApp headers don't take this kind of file." },
  );
  if (a.kind === "document") {
    out.push({ channel: "rcs", label: "RCS", ok: false, reason: "RCS template cards take images and video only." });
  } else {
    const providers: RcsProvider[] = ["JIO", "Netcore-VI"];
    const checks = providers.map((p) => checkAssetForSlot(a, rcsSlotFor(p, a.kind === "image" ? "IMAGE" : "VIDEO")));
    out.push({ channel: "rcs", label: "RCS", ok: checks.some((c) => c.ok), reason: checks.find((c) => !c.ok)?.errors[0] });
  }
  return out;
}

/* --------------------------------- URLs ------------------------------------ */

export type UrlCheck = { ok: boolean; error?: string; warning?: string; host?: string };

/** Shape-check a media URL for a slot (https, extension). Reachability is checked by the preview. */
export function checkMediaUrlForSlot(url: string, slot: MediaSlotSpec): UrlCheck {
  const trimmed = url.trim();
  if (!trimmed) return { ok: false, error: "Add a media URL." };
  if (/\{\{\s*[\w.]+\s*\}\}/.test(trimmed)) return { ok: true, warning: "Dynamic URL: the real file is checked at send time." };
  let u: URL;
  try { u = new URL(trimmed); } catch { return { ok: false, error: "That isn't a valid URL." }; }
  if (u.protocol !== "https:") return { ok: false, error: "Media URLs must be public HTTPS links.", host: u.host };
  const ext = extOf(u.pathname);
  if (ext && !slot.exts.includes(ext)) {
    return { ok: false, error: `${slot.label} accepts ${slot.exts.map((e) => e.toUpperCase()).join(", ")} only.`, host: u.host };
  }
  if (!ext) return { ok: true, warning: "No file extension: the host must send the right Content-Type.", host: u.host };
  return { ok: true, host: u.host };
}

/* --------------------------------- Helpers --------------------------------- */

export function extOf(nameOrPath: string): string {
  const m = /\.([a-z0-9]+)(?:$|[?#])/i.exec(nameOrPath);
  return m ? m[1].toLowerCase() : "";
}

export function formatMb(bytes: number): string {
  if (bytes < MB) return `${Math.round(bytes / KB)} KB`;
  const v = bytes / MB;
  return `${v < 10 ? v.toFixed(1).replace(/\.0$/, "") : Math.round(v)} MB`;
}

function article(k: string) {
  return /^[aeiou]/.test(k) ? "an" : "a";
}

function aspectValue(aspect: string): number | null {
  const [w, h] = aspect.split(":").map(Number);
  return w && h ? w / h : null;
}

export function pxForAspect(aspect: string, width: number): { w: number; h: number } {
  const v = aspectValue(aspect) ?? 1;
  return { w: width, h: Math.round(width / v) };
}

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}

/** "1080×1080" → "1:1"; falls back to a 2-decimal ratio for odd sizes. */
export function simplifyAspect(w: number, h: number): string {
  const g = gcd(w, h);
  const a = w / g;
  const b = h / g;
  return a <= 32 && b <= 32 ? `${a}:${b}` : `${(w / h).toFixed(2)}:1`;
}
