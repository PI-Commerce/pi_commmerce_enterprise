/**
 * Send test: fire one approved / registered template to a few real phones to
 * check the message flows end to end, from the template's own sender.
 *
 * Rules this module encodes (shared by the WhatsApp, SMS and RCS surfaces):
 *  - When a template can be tested ({@link waTestGate}, {@link rcsTestGate},
 *    {@link smsTestGate}). WhatsApp and RCS only once Approved (the channel
 *    rejects anything else); SMS as soon as its DLT record is complete, because
 *    a Pi Commerce SMS template is always a copy of a DLT-registered one.
 *  - Up to {@link TEST_MAX_RECIPIENTS} numbers per test, {@link TEST_DAILY_LIMIT}
 *    free test messages per workspace per day, and a short cooldown per number.
 *  - Test messages are not recorded anywhere a merchant reads: no analytics,
 *    no Inbox thread, no lead, no webhook. Only the daily count is kept.
 *
 * Front-end only: delivery is simulated with the same statuses and failure
 * reasons the channel reports.
 */
import { useSyncExternalStore } from "react";
import type { TemplateStatus, WaTemplate } from "./waba-templates";
import type { PhoneNumber } from "./waba-onboarding";
import { LIMIT_TIER_LABEL } from "./waba-onboarding";
import { smsPlaceholders, type SmsTemplate } from "./sms-templates";
import { templatePlaceholders, type RcsApprovalStatus, type RcsTemplate } from "./rcs-templates";
import { agentById, brandForAgent, providerLabel, type RcsChannelConfig } from "./rcs-config";
import { DLT_TAG_MAX, dltTagFor } from "./studio-ai";
import { WA_SAMPLES, namedValues } from "@/components/studio/preview-bits";

export type TestChannel = "whatsapp" | "sms" | "rcs";

/* --------------------------------- Limits --------------------------------- */

/** Numbers one test can go to. */
export const TEST_MAX_RECIPIENTS = 5;
/** Free test messages per workspace per day (each number counts as one). */
export const TEST_DAILY_LIMIT = 25;
/** Seconds before the same number can be tested again. */
export const TEST_COOLDOWN_SECONDS = 10;
/** Marketing tests one number can take in a day before WhatsApp's per-person cap bites. */
const WA_MARKETING_PER_NUMBER = 3;

/* ---------------------------------- Gates --------------------------------- */

export type TestGate = { ok: true } | { ok: false; reason: string };

/** WhatsApp: only an Approved template, opened without unsaved edits. */
export function waTestGate(status: TemplateStatus | undefined, opts: { isNew?: boolean; dirty?: boolean } = {}): TestGate {
  if (opts.isNew || !status) return { ok: false, reason: "Available once Meta approves this template." };
  if (status === "Draft") return { ok: false, reason: "Submit this draft and get it approved to test it." };
  if (status === "Pending") return { ok: false, reason: "In review with Meta. You can test it once it's approved." };
  if (status === "Rejected") return { ok: false, reason: "Meta rejected this template, so it can't be sent." };
  if (opts.dirty) return { ok: false, reason: "You have unsaved edits. A test sends the approved version: save and get the edits approved to test them." };
  return { ok: true };
}

/** RCS: only an Approved template, opened without unsaved edits. */
export function rcsTestGate(status: RcsApprovalStatus | undefined, opts: { isNew?: boolean; dirty?: boolean } = {}): TestGate {
  if (opts.isNew || !status) return { ok: false, reason: "Available once this template is approved." };
  if (status === "Pending") return { ok: false, reason: "Waiting for approval. You can test it once it's approved." };
  if (status === "Rejected") return { ok: false, reason: "This template was rejected, so it can't be sent." };
  if (opts.dirty) return { ok: false, reason: "You have unsaved edits. A test sends the approved version: save and get the edits approved to test them." };
  return { ok: true };
}

/** SMS: testable as soon as the DLT record (Template ID, PE ID, sender, content) is complete and valid. */
export function smsTestGate(errors: string[]): TestGate {
  if (errors.length) return { ok: false, reason: "Fill in the DLT details and content to test. The test checks they match your DLT registration." };
  return { ok: true };
}

/* --------------------------------- Targets -------------------------------- */

export type TestVariable = {
  key: string;
  /** How the field is labelled, e.g. `{{1}}`, `{{name}}`, `"Shop now" link ending`. */
  label: string;
  sample: string;
  maxLength?: number;
  hint?: string;
};

export type TestSender = {
  id: string;
  label: string;
  detail?: string;
  /** Shown as a warning when picked (e.g. low quality rating). */
  warning?: string;
  disabledReason?: string;
};

/** What a test needs to know about one template, channel-agnostic. */
export type TestTarget = {
  channel: TestChannel;
  templateId: string;
  templateName: string;
  /** "Approved", "DLT registered". */
  statusLabel: string;
  /** "Marketing", "Transactional", "Promotional agent". */
  categoryLabel?: string;
  /** Marketing WhatsApp / promotional SMS / promotional RCS agent. */
  promotional: boolean;
  senderLabel: string;
  /** One sender = shown read-only; several = the user picks. */
  senders: TestSender[];
  variables: TestVariable[];
  /** WhatsApp media header: the template's saved media is the default for the test. */
  media?: { kind: "image" | "video" | "document"; saved: boolean };
};

const WA_MEDIA_KIND = { IMAGE: "image", VIDEO: "video", DOCUMENT: "document" } as const;

export function waTestTarget(t: WaTemplate, phones: PhoneNumber[]): TestTarget {
  const isAuth = t.category === "Authentication";
  const variables: TestVariable[] = [];
  if (t.format === "TEXT" && /\{\{1\}\}/.test(t.header ?? "")) {
    variables.push({ key: "header.1", label: "Header {{1}}", sample: WA_SAMPLES[0] });
  }
  const bodyVars = [...new Set([...t.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
  for (const n of bodyVars) {
    variables.push(isAuth && n === 1
      ? { key: "body.1", label: "Verification code", sample: "482913", maxLength: 15 }
      : { key: `body.${n}`, label: `{{${n}}}`, sample: WA_SAMPLES[n - 1] ?? "sample" });
  }
  (t.buttons ?? []).forEach((b, i) => {
    if (b.type === "URL" && b.urlType === "Dynamic") {
      variables.push({
        key: `button.${i}`,
        label: `"${b.text || "Link"}" link ending`,
        sample: b.urlSample || "PC2381",
        hint: b.url ? `Appended to ${b.url}` : undefined,
      });
    }
  });
  return {
    channel: "whatsapp",
    templateId: t.id,
    templateName: t.name,
    statusLabel: "Approved",
    categoryLabel: t.category,
    promotional: t.category === "Marketing",
    senderLabel: "Send from",
    senders: phones.map((p) => ({
      id: p.id,
      label: `${p.display} · ${p.displayName}`,
      detail: `${LIMIT_TIER_LABEL[p.limitTier]} · quality ${p.qualityRating}`,
      warning: p.qualityRating === "red" ? "Low quality rating: Meta may limit sends from this number." : undefined,
      disabledReason: p.restriction === "restricted" ? "Restricted by Meta" : undefined,
    })),
    variables,
    media: t.format !== "TEXT" && !isAuth ? { kind: WA_MEDIA_KIND[t.format], saved: !!t.headerMedia } : undefined,
  };
}

export function smsTestTarget(t: Pick<SmsTemplate, "id" | "name" | "senderId" | "peId" | "category" | "content">): TestTarget {
  return {
    channel: "sms",
    templateId: t.id,
    templateName: t.name || "Untitled template",
    statusLabel: "DLT registered",
    categoryLabel: t.category,
    promotional: t.category === "Promotional",
    senderLabel: "Sender ID",
    senders: [{ id: t.senderId, label: t.senderId, detail: `${t.category} · PE ${t.peId} · fixed by DLT` }],
    variables: smsPlaceholders(t.content).map((name) => {
      const tag = dltTagFor(name);
      return {
        key: name,
        label: `{{${name}}}`,
        sample: namedValues([name])[name],
        maxLength: DLT_TAG_MAX[tag],
        hint: `Registered as {${tag}}`,
      };
    }),
  };
}

export function rcsTestTarget(t: RcsTemplate, config: RcsChannelConfig): TestTarget {
  const agent = agentById(config, t.agentId);
  const brand = brandForAgent(config, t.agentId);
  const names = templatePlaceholders({ body: t.body, title: t.title });
  const samples = namedValues(names);
  return {
    channel: "rcs",
    templateId: t.id,
    templateName: t.name,
    statusLabel: "Approved",
    categoryLabel: agent ? `${agent.type} agent` : undefined,
    promotional: agent?.type === "Promotional",
    senderLabel: "RCS agent",
    senders: [{
      id: t.agentId,
      label: agent?.name ?? t.agentId,
      detail: [brand?.name, brand ? providerLabel(brand.provider) : undefined, "fixed by the template"].filter(Boolean).join(" · "),
    }],
    variables: names.map((name) => ({ key: name, label: `{{${name}}}`, sample: samples[name] })),
  };
}

/* -------------------------------- Phone input ------------------------------ */

/** Parse a typed number to E.164, India (+91) by default. */
export function normalizeTestNumber(raw: string): { e164?: string; error?: string } {
  const s = raw.trim().replace(/[\s\-().]/g, "");
  if (!s) return { error: "Enter a mobile number." };
  let digits: string;
  if (s.startsWith("+")) digits = s.slice(1);
  else if (s.startsWith("00")) digits = s.slice(2);
  else if (/^0\d{10}$/.test(s)) digits = `91${s.slice(1)}`;
  else if (/^\d{10}$/.test(s)) digits = `91${s}`;
  else digits = s;
  if (!/^\d{8,15}$/.test(digits)) return { error: "Enter a valid mobile number, e.g. 98100 12345 or +44 7700 900123." };
  if (digits.startsWith("91") && !/^91[6-9]\d{9}$/.test(digits)) {
    return { error: "Indian mobile numbers have 10 digits and start with 6, 7, 8 or 9." };
  }
  return { e164: `+${digits}` };
}

/** "+91 98100 12345" for Indian numbers, plain E.164 otherwise. */
export function formatTestNumber(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
}

/* ------------------------------ Workspace state ---------------------------- */

export type SavedTestNumber = { id: string; e164: string; label?: string };

type State = {
  saved: SavedTestNumber[];
  /** Test messages sent today (the only thing kept about a test). */
  usedToday: number;
  lastSent: Record<string, number>;
  marketingToday: Record<string, number>;
  /** The numbers picked last time, so the next test starts from them. */
  lastRecipients: string[];
  /** Last WhatsApp sender used for a test. */
  lastWaSender?: string;
};

let state: State = {
  saved: [
    { id: "tn_1", e164: "+919810011223", label: "QA Android" },
    { id: "tn_2", e164: "+918879012345", label: "Ops iPhone" },
    { id: "tn_3", e164: "+919004455667", label: "Marketing lead" },
  ],
  usedToday: 4,
  lastSent: {},
  marketingToday: {},
  lastRecipients: [],
};
const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
const getState = () => state;

export function useTestState(): State {
  return useSyncExternalStore(subscribe, getState, getState);
}

export function saveTestNumbers(e164s: string[]) {
  const fresh = e164s.filter((n) => !state.saved.some((s) => s.e164 === n));
  if (!fresh.length) return;
  state = {
    ...state,
    saved: [...state.saved, ...fresh.map((e164, i) => ({ id: `tn_${Date.now().toString(36)}_${i}`, e164 }))],
  };
  emit();
}

export function removeSavedTestNumber(id: string) {
  state = { ...state, saved: state.saved.filter((s) => s.id !== id) };
  emit();
}

/** Seconds left before this number can be tested again (0 = ready). */
export function cooldownLeft(e164: string, now = Date.now()): number {
  const last = state.lastSent[e164];
  if (!last) return 0;
  return Math.max(0, Math.ceil(TEST_COOLDOWN_SECONDS - (now - last) / 1000));
}

/* --------------------------- Live sends (sender busy) ---------------------- */

/** Senders currently working through a live journey or broadcast (demo data). */
const LIVE_SENDS: Record<string, { name: string; pct: number }> = {
  "10934471290017": { name: "Retail · Seasonal Sale", pct: 42 },
  PIOFFR: { name: "Festive offers broadcast", pct: 67 },
};

export function liveSendOn(senderId: string): { name: string; pct: number } | undefined {
  return LIVE_SENDS[senderId];
}

/** Promotional SMS only delivers between 9 AM and 9 PM IST. */
export function inPromoSmsWindow(now = new Date()): boolean {
  const ist = new Date(now.getTime() + (now.getTimezoneOffset() + 330) * 60_000);
  const h = ist.getHours();
  return h >= 9 && h < 21;
}

/* --------------------------------- Delivery -------------------------------- */

export type TestStatus = "queued" | "sent" | "delivered" | "read" | "failed";
export type TestStep = { status: TestStatus; atMs: number; reason?: string; code?: string };

/**
 * Record a test (count + cooldown only) and return each number's delivery
 * timeline. Failure reasons mirror what the channel reports:
 *  - a number ending in 0000 stands in for one that can't receive the channel
 *  - WhatsApp's per-person marketing cap after a few marketing tests in a day
 */
export function sendTest(target: TestTarget, recipients: string[], senderId: string): Record<string, TestStep[]> {
  const now = Date.now();
  const lastSent = { ...state.lastSent };
  const marketingToday = { ...state.marketingToday };
  const out: Record<string, TestStep[]> = {};

  for (const n of recipients) {
    lastSent[n] = now;
    const queued: TestStep = { status: "queued", atMs: 0 };
    const unreachable = n.endsWith("0000");
    if (target.channel === "whatsapp") {
      if (target.promotional) marketingToday[n] = (marketingToday[n] ?? 0) + 1;
      if (unreachable) {
        out[n] = [queued, { status: "failed", atMs: 1200, reason: "This number isn't on WhatsApp.", code: "131026" }];
      } else if (target.promotional && marketingToday[n] > WA_MARKETING_PER_NUMBER) {
        out[n] = [queued, { status: "sent", atMs: 700 }, {
          status: "failed", atMs: 2000, code: "131049",
          reason: "WhatsApp's per-person marketing limit was reached for this number. Try again in 24 hours, or use another number.",
        }];
      } else {
        out[n] = [queued, { status: "sent", atMs: 700 }, { status: "delivered", atMs: 1900 }, { status: "read", atMs: 4200 }];
      }
    } else if (target.channel === "sms") {
      out[n] = unreachable
        ? [queued, { status: "sent", atMs: 800 }, { status: "failed", atMs: 2600, reason: "The operator couldn't deliver it: the number is switched off or inactive.", code: "DLR: UNDELIV" }]
        : [queued, { status: "sent", atMs: 800 }, { status: "delivered", atMs: 2600 }];
    } else {
      out[n] = unreachable
        ? [queued, { status: "failed", atMs: 1100, reason: `This number can't receive RCS from ${target.senders[0]?.label ?? "this agent"}. It wasn't sent as SMS.`, code: "Not RCS-capable" }]
        : [queued, { status: "sent", atMs: 700 }, { status: "delivered", atMs: 1800 }, { status: "read", atMs: 3900 }];
    }
  }

  state = {
    ...state,
    usedToday: state.usedToday + recipients.length,
    lastSent,
    marketingToday,
    lastRecipients: recipients,
    lastWaSender: target.channel === "whatsapp" ? senderId : state.lastWaSender,
  };
  emit();
  return out;
}
