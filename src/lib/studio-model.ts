/**
 * Pi Studio — unified template model.
 *
 * Pi Studio is the cross-channel template + asset workspace. Each channel keeps
 * its own, genuinely-different template shape (WhatsApp numbered `{{1}}` vars and
 * Meta approval; RCS named vars + rich cards + provider approval; SMS DLT records
 * with no approval state). Rather than flatten those into one lossy row, Studio
 * projects each into a common **{@link StudioTemplate}** view for listing,
 * filtering and stats, while carrying the original record in `raw` so a future
 * editor can round-trip to the channel-native form.
 *
 * Read model only: WhatsApp templates come from the static {@link SEED_TEMPLATES}
 * (component-local today, no shared store yet), RCS/SMS from their reactive
 * stores. {@link useStudioTemplates} stitches all three together.
 */
import {
  variableCount,
  type WaTemplate,
  type TemplateFormat,
} from "@/lib/waba-templates";
import {
  templatePlaceholders,
  type RcsTemplate,
} from "@/lib/rcs-templates";
import { smsPlaceholders, type SmsTemplate } from "@/lib/sms-templates";
import { useWaTemplates } from "@/lib/waba-templates-store";
import { useRcsTemplates } from "@/lib/rcs-store";
import { useSmsTemplates } from "@/lib/sms-store";

export type StudioChannel = "whatsapp" | "rcs" | "sms";

/**
 * Unified status. WhatsApp and RCS both carry a review state; SMS is DLT-verified
 * on the client panel and has no status, so it maps to "Active".
 */
export type StudioStatus = "Approved" | "Pending" | "Rejected" | "Draft" | "Active";

export type StudioTemplate = {
  /** Unique across channels — `${channel}:${id}`. */
  uid: string;
  channel: StudioChannel;
  /** Channel-native id (Meta template id / RCS id / DLT Template ID). */
  id: string;
  name: string;
  status: StudioStatus;
  /** WhatsApp category / SMS category; RCS has none. */
  category?: string;
  /** Display label for the content kind ("Text", "Image", "Rich card", ...). */
  contentType: string;
  hasMedia: boolean;
  body: string;
  /** Distinct variable count. */
  variables: number;
  /** Display date, e.g. "12 Jun 2026". */
  createdAt: string;
  /** Parsed created date for sorting. */
  createdDate: Date;
  /** Original channel record, discriminated by channel. */
  raw:
    | { channel: "whatsapp"; template: WaTemplate }
    | { channel: "rcs"; template: RcsTemplate }
    | { channel: "sms"; template: SmsTemplate };
};

/* --------------------------- Channel + status meta --------------------------- */

export const CHANNEL_META: Record<
  StudioChannel,
  { label: string; short: string; badge: string }
> = {
  whatsapp: {
    label: "WhatsApp",
    short: "WA",
    badge: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
  rcs: {
    label: "RCS",
    short: "RCS",
    badge: "border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400",
  },
  sms: {
    label: "SMS",
    short: "SMS",
    badge: "border-violet-500/30 bg-violet-500/10 text-violet-600 dark:text-violet-400",
  },
};

export const STATUS_META: Record<StudioStatus, { label: string; badge: string }> = {
  Approved: { label: "Approved", badge: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  Active: { label: "Active", badge: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  Pending: { label: "Pending", badge: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  Rejected: { label: "Rejected", badge: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400" },
  Draft: { label: "Draft", badge: "border-border bg-secondary text-muted-foreground" },
};

export const STUDIO_CHANNELS: StudioChannel[] = ["whatsapp", "rcs", "sms"];

/* --------------------------- Date parsing --------------------------- */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "12 Jun 2026" → Date (local midnight). Falls back to epoch on bad input. */
export function parseStudioDate(s: string): Date {
  const [d, mon, y] = (s ?? "").split(" ");
  const mi = MONTHS.indexOf(mon);
  if (!d || mi < 0 || !y) return new Date(0);
  return new Date(Number(y), mi, Number(d));
}

/* --------------------------- Adapters --------------------------- */

const WA_FORMAT_LABEL: Record<TemplateFormat, string> = {
  TEXT: "Text",
  IMAGE: "Image",
  VIDEO: "Video",
  DOCUMENT: "Document",
  CAROUSEL: "Carousel",
};

function fromWa(t: WaTemplate): StudioTemplate {
  return {
    uid: `whatsapp:${t.id}`,
    channel: "whatsapp",
    id: t.id,
    name: t.name,
    status: t.status,
    category: t.category,
    contentType: WA_FORMAT_LABEL[t.format] ?? "Text",
    hasMedia: t.format !== "TEXT",
    body: t.body,
    variables: variableCount(t.body),
    createdAt: t.createdAt,
    createdDate: parseStudioDate(t.createdAt),
    raw: { channel: "whatsapp", template: t },
  };
}

function fromRcs(t: RcsTemplate): StudioTemplate {
  return {
    uid: `rcs:${t.id}`,
    channel: "rcs",
    id: t.id,
    name: t.name,
    status: t.approvalStatus,
    category: undefined,
    contentType: t.type === "RICH_CARD" ? "Rich card" : "Text",
    hasMedia: !!t.media,
    body: t.body,
    variables: templatePlaceholders(t).length,
    createdAt: t.createdAt,
    createdDate: parseStudioDate(t.createdAt),
    raw: { channel: "rcs", template: t },
  };
}

function fromSms(t: SmsTemplate): StudioTemplate {
  return {
    uid: `sms:${t.id}`,
    channel: "sms",
    id: t.id,
    name: t.name,
    status: "Active",
    category: t.category,
    contentType: t.smsType,
    hasMedia: false,
    body: t.content,
    variables: smsPlaceholders(t.content).length,
    createdAt: t.createdAt,
    createdDate: parseStudioDate(t.createdAt),
    raw: { channel: "sms", template: t },
  };
}

/** Build the unified list from channel-native arrays (pure — easy to test). */
export function buildStudioTemplates(
  wa: WaTemplate[],
  rcs: RcsTemplate[],
  sms: SmsTemplate[],
): StudioTemplate[] {
  return [
    ...wa.map(fromWa),
    ...rcs.map(fromRcs),
    ...sms.map(fromSms),
  ].sort((a, b) => b.createdDate.getTime() - a.createdDate.getTime());
}

/**
 * Reactive unified template list. All three channels subscribe to their shared
 * stores, so a template created/edited anywhere (Channels pages, Pi Studio) shows
 * up here immediately.
 */
export function useStudioTemplates(): StudioTemplate[] {
  const wa = useWaTemplates();
  const rcs = useRcsTemplates();
  const sms = useSmsTemplates();
  return buildStudioTemplates(wa, rcs, sms);
}

/* --------------------------- Filtering + stats --------------------------- */

export type StudioFilter = {
  channel: StudioChannel | "all";
  status: StudioStatus | "all";
  q: string;
};

export function filterStudioTemplates(
  items: StudioTemplate[],
  f: StudioFilter,
): StudioTemplate[] {
  const q = f.q.trim().toLowerCase();
  return items.filter((t) => {
    if (f.channel !== "all" && t.channel !== f.channel) return false;
    if (f.status !== "all" && t.status !== f.status) return false;
    if (q) {
      const hay = `${t.name} ${t.body} ${t.id} ${t.category ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export type StudioStats = {
  total: number;
  byChannel: Record<StudioChannel, number>;
  approved: number;
  pending: number;
};

export function studioStats(items: StudioTemplate[]): StudioStats {
  const byChannel: Record<StudioChannel, number> = { whatsapp: 0, rcs: 0, sms: 0 };
  let approved = 0;
  let pending = 0;
  for (const t of items) {
    byChannel[t.channel]++;
    if (t.status === "Approved" || t.status === "Active") approved++;
    if (t.status === "Pending") pending++;
  }
  return { total: items.length, byChannel, approved, pending };
}
