/**
 * Templates: AI copy assist (mock engine + guardrails).
 *
 * Every builder's "AI Assist" calls this to draft and refine message copy. There
 * is no backend in this prototype, so drafting is a deterministic on-device
 * heuristic: detect an intent from the brief, pick a copy pattern, render it in
 * the channel's variable style (WhatsApp numbered `{{1}}`, RCS / SMS named
 * `{{name}}`) and apply a tone. The API shape (brief in, text out) is what a real
 * model call returns, so swapping in the model is a one-function change.
 *
 * Production model (see the Channel Templates + AI Assist story):
 *  - inline assist (draft, refine, shorten, tone): Claude Haiku 5.5, low effort,
 *    structured output;
 *  - heavier multi-channel drafting: Claude Sonnet 5.5.
 *
 * Guardrails are enforced here in code, not left to the prompt: channel length
 * limits, offer facts only via variables (no invented amounts, dates or codes),
 * per-channel emoji policy, Utility vs Marketing language, no false urgency, and
 * SMS DLT rules (typed variables, fixed-text ratio, whitelisted links, opt-out).
 */
import type { StudioChannel } from "@/lib/studio-model";

export const COPY_MODELS = {
  inline: { id: "claude-haiku-5-5", label: "Claude Haiku 5.5" },
  drafting: { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
} as const;

export type AiTone = "Brand voice" | "Friendly" | "Professional" | "Urgent" | "Playful";
export const AI_TONES: AiTone[] = ["Brand voice", "Friendly", "Professional", "Urgent", "Playful"];

export type AiRefineOp = "shorten" | "expand" | "friendlier" | "formal" | "emoji" | "gsm";
export const AI_REFINE_OPS: { op: AiRefineOp; label: string; channels?: StudioChannel[] }[] = [
  { op: "shorten", label: "Shorten" },
  { op: "expand", label: "Expand" },
  { op: "friendlier", label: "Friendlier" },
  { op: "formal", label: "More formal" },
  { op: "emoji", label: "Add emoji", channels: ["whatsapp", "rcs"] },
  { op: "gsm", label: "Make GSM-7 safe", channels: ["sms"] },
];

/** Map the Brand kit's free-text tone onto a concrete tone. */
export function toneFromBrand(brandTone: string): Exclude<AiTone, "Brand voice"> {
  const t = brandTone.toLowerCase();
  if (/urgent|direct/.test(t)) return "Urgent";
  if (/playful|bold|fun/.test(t)) return "Playful";
  if (/professional|trust|premium|minimal|formal/.test(t)) return "Professional";
  return "Friendly";
}

/** Channels number vars; everyone else names them. */
function varStyle(channel: StudioChannel): "numbered" | "named" {
  return channel === "whatsapp" ? "numbered" : "named";
}

/* --------------------------- Intent patterns --------------------------- */

type IntentKey =
  | "welcome" | "offer" | "cart" | "reminder" | "shipping"
  | "otp" | "feedback" | "winback" | "renewal" | "generic";

/** Keyword → intent. First match wins (order matters — specific before generic). */
const INTENT_RULES: { key: IntentKey; words: string[] }[] = [
  { key: "otp", words: ["otp", "verification", "verify", "code", "login", "2fa"] },
  { key: "cart", words: ["cart", "abandon", "checkout", "left behind"] },
  { key: "shipping", words: ["ship", "deliver", "dispatch", "order", "track", "out for delivery"] },
  { key: "welcome", words: ["welcome", "onboard", "sign up", "signup", "joined", "new user"] },
  { key: "renewal", words: ["renew", "expire", "expiry", "subscription", "plan", "policy"] },
  { key: "winback", words: ["miss you", "winback", "win back", "come back", "inactive", "dormant"] },
  { key: "feedback", words: ["feedback", "review", "rate", "rating", "survey", "how did we do"] },
  { key: "offer", words: ["offer", "discount", "sale", "cashback", "deal", "% off", "promo", "coupon", "diwali", "festive"] },
  { key: "reminder", words: ["remind", "reminder", "pending", "due", "payment", "pay now", "emi"] },
];

/**
 * Copy patterns per intent (two variants each for "Regenerate"), written with
 * NAMED placeholders and rendered per channel. Offer facts (amounts, %, dates,
 * codes) are always variables, never literals: the offer-facts guardrail.
 */
const PATTERNS: Record<IntentKey, [string, string]> = {
  welcome: [
    "Hi {{name}}, welcome to {{brand}}! Here's {{discount}}% off your first order. Tap below to start shopping.",
    "Welcome aboard, {{name}}! Your {{brand}} account is ready, and your first order gets {{discount}}% off.",
  ],
  offer: [
    "Hi {{name}}, enjoy {{discount}}% off {{product}} this week. Use code {{code}} before {{expiry_date}} to claim your deal.",
    "{{name}}, our {{festival}} offer is here: {{discount}}% off {{product}} with code {{code}}, valid till {{expiry_date}}.",
  ],
  cart: [
    "Still thinking it over, {{name}}? Your {{product}} is waiting in your cart. Complete your order now and get {{discount}}% off.",
    "Hi {{name}}, you left {{product}} in your cart. It's saved for you, and checkout takes under a minute.",
  ],
  reminder: [
    "Hi {{name}}, a payment of {{amount}} for {{product}} is due on {{due_date}}. Pay now to avoid any late fees.",
    "Reminder for {{name}}: {{amount}} towards {{product}} is due on {{due_date}}. Tap below to pay securely.",
  ],
  shipping: [
    "Hi {{name}}, your order {{order_id}} is on its way and arrives by {{eta}}. Track it live anytime below.",
    "Good news, {{name}}! Order {{order_id}} has shipped and should reach you by {{eta}}.",
  ],
  otp: [
    "{{otp}} is your verification code. It is valid for {{minutes}} minutes. For your security, do not share it with anyone.",
    "Use {{otp}} to verify your login. The code expires in {{minutes}} minutes. Never share it with anyone.",
  ],
  feedback: [
    "Hi {{name}}, your order {{order_id}} was delivered. We'd love your feedback; it takes just 30 seconds.",
    "How was your experience, {{name}}? Rate your order {{order_id}} and help us serve you better.",
  ],
  winback: [
    "We miss you, {{name}}! Come back and claim {{reward}} reward points, plus {{discount}}% off your next order.",
    "It's been a while, {{name}}. Here's {{discount}}% off and {{reward}} bonus points to welcome you back.",
  ],
  renewal: [
    "Hi {{name}}, your {{plan}} renews on {{expiry_date}}. Renew now to keep it active and save {{discount}}%.",
    "{{name}}, your {{plan}} is due for renewal on {{expiry_date}}. Renew in one tap to stay covered.",
  ],
  generic: [
    "Hi {{name}}, {{message}}. Tap below to learn more or reply to this message if you have any questions.",
    "Hello {{name}}, {{message}}. Reply here and our team will help you out.",
  ],
};

function detectIntent(prompt: string): IntentKey {
  const p = prompt.toLowerCase();
  for (const rule of INTENT_RULES) {
    if (rule.words.some((w) => p.includes(w))) return rule.key;
  }
  return "generic";
}

/** Render a NAMED-placeholder pattern into the channel's variable style. */
function renderVars(pattern: string, style: "numbered" | "named"): string {
  if (style === "named") return pattern;
  const order: string[] = [];
  for (const m of pattern.matchAll(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g)) {
    if (!order.includes(m[1])) order.push(m[1]);
  }
  return pattern.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_m, name: string) => `{{${order.indexOf(name) + 1}}}`);
}

/** The named variables a draft uses, in order (for WhatsApp sample filling). */
export function draftVariableNames(prompt: string, variant = 0): string[] {
  const pattern = PATTERNS[detectIntent(prompt)][variant % 2];
  const order: string[] = [];
  for (const m of pattern.matchAll(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g)) if (!order.includes(m[1])) order.push(m[1]);
  return order;
}

/* --------------------------- Tone --------------------------- */

const EMOJI_BY_INTENT: Record<IntentKey, string> = {
  welcome: "🎉", offer: "🏷️", cart: "🛒", reminder: "⏰", shipping: "📦",
  otp: "🔒", feedback: "💬", winback: "💜", renewal: "🔄", generic: "✨",
};

const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/gu;

function stripEmoji(text: string): string {
  return text.replace(EMOJI_RE, "").replace(/\u{FE0F}/gu, "").replace(/\s{2,}/g, " ").trim();
}

function applyTone(text: string, tone: Exclude<AiTone, "Brand voice">, intent: IntentKey, hasExpiry: boolean): string {
  switch (tone) {
    case "Professional":
      return stripEmoji(text).replace(/^Hi\b/, "Dear").replace(/!/g, ".");
    case "Urgent":
      // No false urgency (CCPA dark-pattern guidelines): only point at a real,
      // variable-backed deadline; never invent "last chance" claims.
      return hasExpiry ? stripEmoji(text) : `${stripEmoji(text)} Tap below to act on it today.`;
    case "Playful":
      return `${text} ${EMOJI_BY_INTENT[intent]}`;
    case "Friendly":
    default:
      return text;
  }
}

/* --------------------------- Public API --------------------------- */

/** Draft a fresh template body from a free-text brief. */
export function draftCopy(opts: {
  prompt: string;
  channel: StudioChannel;
  tone?: AiTone;
  /** Brand kit tone, used when tone is "Brand voice". */
  brandTone?: string;
  /** Pattern variant (Regenerate cycles it). */
  variant?: number;
  /** Utility templates must stay non-promotional (WhatsApp re-categorises them otherwise). */
  utility?: boolean;
}): string {
  const intent = detectIntent(opts.prompt);
  const pattern = PATTERNS[intent][(opts.variant ?? 0) % 2];
  const base = renderVars(pattern, varStyle(opts.channel));
  const tone = !opts.tone || opts.tone === "Brand voice" ? toneFromBrand(opts.brandTone ?? "") : opts.tone;
  let out = applyTone(base, tone, intent, /expiry|due_date/.test(pattern));
  if (opts.channel === "sms") out = gsmSafe(stripEmoji(out));
  if (opts.utility) out = stripEmoji(out);
  return out;
}

/** Draft a rich-card title for RCS from the same brief. */
export function draftTitle(prompt: string): string {
  const intent = detectIntent(prompt);
  const titles: Record<IntentKey, string> = {
    welcome: "Welcome, {{name}}!", offer: "{{discount}}% off {{product}}", cart: "Your cart is waiting",
    reminder: "Payment due {{due_date}}", shipping: "Order {{order_id}} is on its way", otp: "Your verification code",
    feedback: "How did we do?", winback: "We miss you, {{name}}", renewal: "Time to renew your {{plan}}", generic: "An update for you",
  };
  return titles[intent];
}

/** Refine an existing body with a single operation. */
export function refineCopy(body: string, op: AiRefineOp): string {
  const text = body.trim();
  if (!text) return text;
  switch (op) {
    case "shorten": {
      const first = text.split(/(?<=[.!?])\s/)[0];
      return first || text.slice(0, 120);
    }
    case "expand":
      return `${text} Tap below to learn more, or reply to this message and we'll help you out.`;
    case "formal":
      return stripEmoji(text).replace(/^Hi\b/, "Dear").replace(/!/g, ".");
    case "friendlier":
      return text.replace(/^Dear\b/, "Hi").replace(/\.$/, "!");
    case "emoji":
      return countEmoji(text) ? text : `${text} ✨`;
    case "gsm":
      return gsmSafe(stripEmoji(text));
    default:
      return text;
  }
}

/** Replace characters that force UCS-2 with GSM-7 equivalents. */
export function gsmSafe(text: string): string {
  return text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/₹\s?/g, "Rs ")
    .replace(/ /g, " ");
}

export function countEmoji(text: string): number {
  return (text.match(EMOJI_RE) ?? []).length;
}

/* --------------------------- Guardrails --------------------------- */

export type CopyIssue = { level: "error" | "warn"; text: string };

const PROMO_WORDS = /\b(offer|discount|sale|cashback|deal|% ?off|coupon|promo|free gift|buy now|shop now)\b/i;
const BANNED_CLAIMS = /\b(guaranteed|risk[- ]free|lowest price|100% free|zero fee|no questions asked)\b/i;
const FALSE_URGENCY = /\b(last chance|only today|hurry|act now|ends tonight|won't last)\b/i;

/** Strip variables, then look for literal amounts / percents / dates the model must not invent. */
function literalOfferFacts(text: string): string[] {
  const plain = text.replace(/\{\{\s*[\w.]+\s*\}\}|\{#\w+#\}/g, " ");
  const hits = plain.match(/(₹|rs\.?|inr)\s?\d[\d,]*|\d+\s?%|\b\d{1,2}(st|nd|rd|th)?\s(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*/gi) ?? [];
  return [...new Set(hits.map((h) => h.trim()))];
}

/**
 * Check AI (or typed) copy against the channel's rules. Errors block "Use this";
 * warnings are shown but allowed.
 */
export function copyGuardrails(opts: {
  channel: StudioChannel;
  text: string;
  /** Character limit for the field the copy goes into. */
  limit: number;
  /** WhatsApp category (Utility gets the promo check). */
  category?: string;
  /** Emoji cap for this field (0 = none allowed). */
  emojiMax?: number;
}): CopyIssue[] {
  const { channel, text, limit } = opts;
  const issues: CopyIssue[] = [];
  if (!text.trim()) return issues;
  if (text.length > limit) issues.push({ level: "error", text: `${text.length}/${limit} characters: over the ${channelName(channel)} limit. Use Shorten.` });
  const facts = literalOfferFacts(text);
  if (facts.length) issues.push({ level: "warn", text: `Literal offer facts (${facts.join(", ")}): put amounts, percentages and dates in variables so they come from your campaign data, not the copy.` });
  const emojiMax = opts.emojiMax ?? (channel === "sms" ? 0 : 3);
  const emojis = countEmoji(text);
  if (emojis > emojiMax) issues.push({ level: channel === "sms" ? "error" : "warn", text: emojiMax === 0 ? "No emoji here: it switches SMS to Unicode (70 characters per part)." : `${emojis} emoji; keep it to ${emojiMax} or fewer.` });
  if (opts.category === "Utility" && PROMO_WORDS.test(text)) issues.push({ level: "warn", text: "Promotional wording in a Utility template: Meta will re-categorise it as Marketing." });
  if (opts.category === "Authentication" && /https?:\/\//i.test(text)) issues.push({ level: "error", text: "Authentication templates can't contain URLs, media or emoji." });
  if (BANNED_CLAIMS.test(text)) issues.push({ level: "warn", text: "Avoid absolute claims like \"guaranteed\" or \"risk-free\" unless legal has approved them." });
  if (FALSE_URGENCY.test(text)) issues.push({ level: "warn", text: "Urgency language without a real deadline is a dark pattern under India's CCPA guidelines. Tie it to an expiry variable." });
  return issues;
}

function channelName(c: StudioChannel): string {
  return c === "whatsapp" ? "WhatsApp" : c === "rcs" ? "RCS" : "SMS";
}

/* --------------------------- SMS / DLT --------------------------- */

/** TRAI typed variable tags (Direction of 18 Nov 2025). */
export type DltTag = "#numeric#" | "#url#" | "#urlott#" | "#cbn#" | "#email#" | "#alphanumeric#";

/** Best-guess DLT tag for a named Pi Commerce variable. */
export function dltTagFor(name: string): DltTag {
  const n = name.toLowerCase();
  if (/link|url|track/.test(n)) return "#url#";
  if (/app|apk|play/.test(n)) return "#urlott#";
  if (/phone|mobile|callback|helpline|number$/.test(n)) return "#cbn#";
  if (/email/.test(n)) return "#email#";
  if (/otp|amount|minutes|days|hours|count|qty|discount|points|reward/.test(n)) return "#numeric#";
  return "#alphanumeric#";
}

/** Max value length per DLT tag (TRAI 30 chars per variable; portals allow 40 / 120 for some tags). */
export const DLT_TAG_MAX: Record<DltTag, number> = {
  "#numeric#": 30, "#url#": 120, "#urlott#": 120, "#cbn#": 14, "#email#": 40, "#alphanumeric#": 30,
};

/** Convert `{{named}}` content into the DLT registration text with typed tags. */
export function toDltText(content: string): string {
  return content.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, name: string) => `{${dltTagFor(name)}}`);
}

/** The demo tenant's whitelisted link domains (DLT CTA whitelist). */
export const SMS_WHITELISTED_DOMAINS = ["picomm.in", "acme.in", "acme.co.in"];

/**
 * DLT rule check for SMS content (TRAI): typed variables, 2 variables normally
 * (3 in exigency), at least 30% fixed text, no adjacent variables, links only on
 * whitelisted domains or via a #url# variable, opt-out text on Promotional.
 */
export function dltChecks(opts: { content: string; category?: string }): CopyIssue[] {
  const { content } = opts;
  const issues: CopyIssue[] = [];
  if (!content.trim()) return issues;
  const vars = [...content.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]);
  if (vars.length > 3) issues.push({ level: "warn", text: `${vars.length} variables: DLT allows 2 (3 in exigency). More needs justification and pre-tagging.` });
  else if (vars.length === 3) issues.push({ level: "warn", text: "3 variables: allowed only in exigency on DLT; prefer 2." });
  const fixed = content.replace(/\{\{\s*[\w.]+\s*\}\}/g, "").replace(/\s+/g, "").length;
  const total = content.replace(/\s+/g, "").length;
  if (total && fixed / total < 0.3) issues.push({ level: "error", text: "Less than 30% fixed text: DLT rejects templates that are mostly variables." });
  if (/\}\}\s*[,.\-:;]?\s*\{\{/.test(content)) issues.push({ level: "error", text: "Adjacent variables (only a space or punctuation between them) aren't allowed on DLT." });
  const urls = content.match(/https?:\/\/[^\s]+|\b[\w-]+\.(in|com|co|io|app|link)(\/[^\s]*)?/gi) ?? [];
  for (const u of urls) {
    const host = u.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
    if (!SMS_WHITELISTED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))) {
      issues.push({ level: "error", text: `${host} isn't on your DLT URL whitelist (enforced since 1 Oct 2024). Use a whitelisted or branded short domain, or a #url# variable.` });
    }
  }
  if (opts.category === "Promotional" && !/\b(stop|opt[- ]?out|unsubscribe)\b/i.test(content)) {
    issues.push({ level: "warn", text: "Promotional SMS must include an opt-out (e.g. \"Reply STOP to opt out\"), and can only be sent 10:00 to 21:00." });
  }
  return issues;
}

/**
 * SMS patterns written for DLT from the start: at most 2 variables (never
 * adjacent), mostly fixed text, GSM-7 only, one 160-character segment, and any
 * link on a whitelisted domain.
 */
const SMS_PATTERNS: Record<IntentKey, [string, string]> = {
  welcome: ["Welcome to ACME, {{name}}! Your account is ready. Start shopping at acme.in", "Hi {{name}}, thanks for joining ACME. Explore today's picks at acme.in"],
  offer: ["Hi {{name}}, enjoy {{discount}}% off this festive season. Shop now at acme.in/sale", "{{name}}, festive deals are live with up to {{discount}}% off. Visit acme.in/sale"],
  cart: ["Hi {{name}}, items in your cart are waiting. Complete your order at acme.in/cart", "Still deciding, {{name}}? Your cart is saved at acme.in/cart"],
  reminder: ["Hi {{name}}, your payment of Rs {{amount}} is due soon. Pay securely at acme.in/pay", "Reminder: Rs {{amount}} is due on your account, {{name}}. Pay at acme.in/pay"],
  shipping: ["Hi {{name}}, your order {{order_id}} has been shipped. Track it at acme.in/track", "Good news {{name}}, order {{order_id}} is on its way. Track at acme.in/track"],
  otp: ["{{otp}} is your verification code. It is valid for 10 minutes. Do not share it with anyone.", "Use {{otp}} to verify your login. Never share this code with anyone."],
  feedback: ["Hi {{name}}, how was your order {{order_id}}? Rate us at acme.in/rate", "{{name}}, tell us about order {{order_id}} in 30 seconds at acme.in/rate"],
  winback: ["We miss you, {{name}}! Get {{discount}}% off your next order at acme.in", "It's been a while, {{name}}. Come back for {{discount}}% off at acme.in"],
  renewal: ["Hi {{name}}, your {{plan}} plan expires soon. Renew at acme.in/renew", "{{name}}, renew your {{plan}} plan in one step at acme.in/renew"],
  generic: ["Hi {{name}}, we have an update for you. Details at acme.in", "Hello {{name}}, please check your latest update at acme.in"],
};

/** Draft DLT-ready SMS copy: GSM-7 safe, one segment where possible, sender signature, opt-out for promotional. */
export function draftSms(opts: { prompt: string; tone?: AiTone; brandTone?: string; category?: string; senderId?: string; variant?: number }): string {
  const intent = detectIntent(opts.prompt);
  const tone = !opts.tone || opts.tone === "Brand voice" ? toneFromBrand(opts.brandTone ?? "") : opts.tone;
  // SMS carries no emoji, so the only tone change is the formal register.
  let text = SMS_PATTERNS[intent][(opts.variant ?? 0) % 2];
  if (tone === "Professional") text = text.replace(/^Hi\b/, "Dear").replace(/!/g, ".");
  if (opts.senderId) text = `${text} -${opts.senderId}`;
  if (opts.category === "Promotional") text = `${text} Reply STOP to opt out.`;
  return gsmSafe(text.replace(/\s{2,}/g, " ").trim());
}
