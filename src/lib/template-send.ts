/**
 * Get-cURL helpers — builds the ready-to-fire curl shown in the template row's
 * "Get Curl" dialog. A template is callable directly: POST its id + records,
 * the platform creates a campaign + run internally. Mock only; no real backend.
 *
 * The request shape must match Developer > API Docs (`api-docs.ts`), which is
 * the source of truth for field names, headers and value formats.
 */

import { type WaTemplate } from "@/lib/waba-templates";
import { couponButton } from "@/lib/wa-outputs";
import { type SmsTemplate, smsPlaceholders } from "@/lib/sms-templates";
import { type RcsTemplate, templatePlaceholders } from "@/lib/rcs-templates";
import { SEED_RCS_CONFIG } from "@/lib/rcs-config";
import { SAMPLE_LOCATION, type WaLocation } from "@/lib/wa-location";
import type { Waba } from "@/lib/waba-onboarding";

/** The (fake) send endpoint we advertise. */
export const SEND_API_BASE = "https://api.picommerce.paytm.com/v1";

/** A demo API key. Real product would mint merchant-scoped, revocable keys. */
export const DEMO_API_KEY = "pk_live_9f2c7b41a8e34d02b6c1f5e9d7a03c88";

export type CurlChannel = "whatsapp" | "sms" | "rcs";
export type TemplateVar = { token: string; sample: string };

/** Channel-agnostic descriptor the Get-cURL dialog renders from. */
export type CurlTemplate = {
  channel: CurlChannel;
  id: string;
  name: string;
  language?: string;
  /** WhatsApp only: the WABA that owns the template, so only its numbers are offered. */
  wabaId?: string;
  variables: TemplateVar[];
  /** Sample code for WhatsApp templates with a Copy Code button. Set only when
   *  the template has one, because every recipient then needs a `coupon_code`. */
  couponCode?: string;
  /** Sample place for WhatsApp templates with a location header. Set only then,
   *  because every recipient needs a `location`. */
  location?: WaLocation;
  /**
   * The sender this template is already pinned to, if any. SMS templates carry a
   * DLT header and RCS templates carry an agent, so those resolve automatically;
   * WhatsApp templates belong to a WABA that may hold several numbers, so there is
   * no default and the caller must choose one.
   */
  defaultSenderId?: string;
};

/**
 * A sending identity for a channel. The API key scopes to a *merchant*, not a
 * *sender*, and a merchant can run several per channel — multiple WhatsApp numbers
 * under one WABA, multiple DLT headers, multiple RCS agents — so the send payload
 * must name the one to use.
 */
export type Sender = { id: string; label: string; meta?: string };

/**
 * Per-channel sender metadata: the JSON field the API expects, plus the copy used
 * in the dialog. WhatsApp sends from a phone number ID (`from`), SMS from a DLT header
 * (`sender_id`), RCS from an agent (`agent_id`).
 */
export const SENDER_META: Record<
  CurlChannel,
  { field: string; label: string; hint: string; placeholder: string; empty: string }
> = {
  whatsapp: {
    field: "from",
    label: "Send from",
    hint: "A WABA can hold several numbers, so the API needs an explicit one.",
    placeholder: "PHONE_NUMBER_ID",
    empty: "No WhatsApp number connected — add one in Channels → WhatsApp.",
  },
  sms: {
    field: "sender_id",
    label: "Sender ID (DLT header)",
    hint: "The DLT-registered header the SMS is sent under.",
    placeholder: "SENDER_ID",
    empty: "No SMS header registered.",
  },
  rcs: {
    field: "agent_id",
    label: "RCS agent",
    hint: "The RCS agent the message is sent from.",
    placeholder: "AGENT_ID",
    empty: "No RCS agent configured.",
  },
};

/** Merchant's DLT-registered headers. */
const SMS_SENDERS: Sender[] = [
  { id: "PICOMM", label: "PICOMM", meta: "Transactional" },
  { id: "PICOTP", label: "PICOTP", meta: "OTP" },
  { id: "PIOFFR", label: "PIOFFR", meta: "Promotional" },
];

/** The senders a template can go out from, in display order. A WhatsApp template
 *  can only be sent from numbers on its own WABA; `from` takes the number's ID. */
export function sendersFor(t: CurlTemplate, wabas: Waba[] = []): Sender[] {
  if (t.channel === "whatsapp") {
    const waba = wabas.find((w) => w.id === t.wabaId);
    return (waba?.phones ?? []).map((p) => ({ id: p.id, label: p.display, meta: `${p.displayName} · ID ${p.id}` }));
  }
  if (t.channel === "sms") return SMS_SENDERS;
  // RCS — flatten every agent across the merchant's brands.
  return SEED_RCS_CONFIG.brands.flatMap((b) =>
    b.agents.map((a) => ({ id: a.id, label: a.name, meta: `${b.name} · ${a.type}` })),
  );
}

const SAMPLE_VALUES = ["Aniket", "OD-2291", "12 Aug", "499", "20", "Paytm", "31 Dec", "Gold", "5", "Mumbai"];

/** A friendly sample value for variable {{n}}. */
export function sampleFor(n: number): string {
  return SAMPLE_VALUES[(n - 1) % SAMPLE_VALUES.length];
}

/** Distinct {{n}} tokens across one or more strings, ascending. */
export function extractVariables(...texts: (string | undefined)[]): number[] {
  const set = new Set<number>();
  for (const text of texts) {
    if (!text) continue;
    for (const m of text.matchAll(/\{\{(\d+)\}\}/g)) set.add(Number(m[1]));
  }
  return [...set].sort((a, b) => a - b);
}

/** Adapt a WhatsApp template into the channel-agnostic curl descriptor. */
export function waToCurlTemplate(t: WaTemplate): CurlTemplate {
  const coupon = couponButton(t);
  return {
    channel: "whatsapp",
    id: t.id,
    name: t.name,
    language: t.language,
    wabaId: t.wabaId,
    variables: extractVariables(t.body).map((n) => ({ token: String(n), sample: sampleFor(n) })),
    // A draft can still be missing its sample code.
    ...(coupon ? { couponCode: coupon.couponExample?.trim() || "YOUR_COUPON_CODE" } : {}),
    ...(t.format === "LOCATION" ? { location: SAMPLE_LOCATION } : {}),
  };
}

/**
 * A friendly sample value for a NAMED variable (SMS/RCS use `{{name}}` not
 * `{{1}}`). Matches on the variable name so the curl reads like a real payload;
 * falls back to a generic token for anything unrecognised.
 */
const NAMED_SAMPLES: Record<string, string> = {
  name: "Aniket",
  order_id: "OD-2291",
  amount: "499",
  eta: "12 Aug",
  link: "https://picomm.in/x/aZ92",
  otp: "482913",
  minutes: "5",
  hours: "6",
  plan: "Gold",
  discount: "20",
  expiry_date: "31 Aug",
  due_date: "31 Aug",
  item: "Wireless Earbuds",
  festival: "Diwali",
  city: "Mumbai",
};

export function sampleForName(name: string): string {
  return NAMED_SAMPLES[name.toLowerCase()] ?? `sample_${name}`;
}

/** Adapt an SMS DLT template into the channel-agnostic curl descriptor. */
export function smsToCurlTemplate(t: SmsTemplate): CurlTemplate {
  return {
    channel: "sms",
    id: t.id,
    name: t.name,
    variables: smsPlaceholders(t.content).map((name) => ({ token: name, sample: sampleForName(name) })),
    defaultSenderId: t.senderId,
  };
}

/** Adapt an RCS template into the channel-agnostic curl descriptor. */
export function rcsToCurlTemplate(t: RcsTemplate): CurlTemplate {
  return {
    channel: "rcs",
    id: t.id,
    name: t.name,
    variables: templatePlaceholders(t).map((name) => ({ token: name, sample: sampleForName(name) })),
    defaultSenderId: t.agentId,
  };
}

export function endpointFor(channel: CurlChannel): string {
  return `${SEND_API_BASE}/messages/${channel}/send`;
}

/** The copy-paste curl for a template. */
export function curlSnippet(
  t: CurlTemplate,
  opts: { apiKey: string; phone?: string; senderId?: string },
): string {
  const variables: Record<string, string> = {};
  for (const v of t.variables) variables[v.token] = v.sample;

  const record: Record<string, unknown> = { to: opts.phone ?? "919876543210" };
  if (t.variables.length) record.variables = variables;
  if (t.couponCode) record.coupon_code = t.couponCode;
  if (t.location) record.location = t.location;

  // Sender is a top-level field (per channel: `from` / `sender_id` / `agent_id`).
  // Fall back to the channel placeholder so the shape is always visible even
  // before the caller has picked one.
  const senderField = SENDER_META[t.channel].field;
  const senderValue = opts.senderId ?? SENDER_META[t.channel].placeholder;

  const body: Record<string, unknown> = {
    template_id: t.id,
    ...(t.language ? { language: t.language } : {}),
    [senderField]: senderValue,
    records: [record],
  };

  const json = JSON.stringify(body, null, 2)
    .split("\n")
    .map((line, i) => (i === 0 ? line : "  " + line))
    .join("\n");

  return [
    `curl -X POST '${endpointFor(t.channel)}' \\`,
    `  -H 'Content-Type: application/json' \\`,
    `  -H 'X-API-Key: ${opts.apiKey}' \\`,
    `  -d '${json}'`,
  ].join("\n");
}
