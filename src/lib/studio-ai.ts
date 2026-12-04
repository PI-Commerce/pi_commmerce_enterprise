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

/**
 * Tones (Sprinklr-style "Modify tone" set, minus luxury, plus the Brand voice
 * default). No "Urgent": urgency is only ever tied to a real deadline variable.
 */
export type AiTone = "Brand voice" | "Friendly" | "Professional" | "Empathetic" | "Persuasive" | "Playful";
export const AI_TONES: AiTone[] = ["Brand voice", "Friendly", "Professional", "Empathetic", "Persuasive", "Playful"];
export type ConcreteTone = Exclude<AiTone, "Brand voice">;

/**
 * Improve actions on existing copy. Deliberately few and non-overlapping:
 * tone lives only in the tone menu; anything else goes through the free-text
 * instruction.
 */
export type AiImproveOp = "rephrase" | "shorter" | "longer" | "tone" | "gsm" | "instruction" | "fix";
export const AI_IMPROVE_OPS: { op: AiImproveOp; label: string; channels?: StudioChannel[] }[] = [
  { op: "rephrase", label: "Rephrase" },
  { op: "shorter", label: "Shorter" },
  { op: "longer", label: "Longer" },
  { op: "gsm", label: "Make GSM-7 safe", channels: ["sms"] },
];

/** Map the Brand kit's free-text tone onto a concrete tone. */
export function toneFromBrand(brandTone: string): ConcreteTone {
  const t = brandTone.toLowerCase();
  if (/urgent|direct|bold|persuasive/.test(t)) return "Persuasive";
  if (/playful|fun/.test(t)) return "Playful";
  if (/professional|trust|premium|minimal|formal/.test(t)) return "Professional";
  if (/empath|caring|support/.test(t)) return "Empathetic";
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
  // "code" alone is usually a coupon code, so OTP needs an unambiguous word.
  { key: "otp", words: ["otp", "verification", "verify", "login code", "one-time", "one time password", "2fa"] },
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

/**
 * Apply a tone to copy without touching its variables or inventing facts.
 * Persuasive stresses value, never false urgency (CCPA dark-pattern guidelines).
 */
function applyTone(text: string, tone: ConcreteTone, intent: IntentKey | null): string {
  const plain = stripEmoji(text);
  switch (tone) {
    case "Professional":
      return plain.replace(/^(Hi|Hello)\b/, "Dear").replace(/!/g, ".").replace(/\bWe'd\b/g, "We would").replace(/\byou're\b/g, "you are");
    case "Empathetic":
      return /here (to|if) (help|you need)/i.test(plain) ? plain : `${plain} We're here if you need any help.`;
    case "Persuasive":
      return /make the most of it/i.test(plain) ? plain : `${plain} It's a great time to make the most of it.`;
    case "Playful":
      return countEmoji(text) ? text : `${text.replace(/\.$/, "!")} ${intent ? EMOJI_BY_INTENT[intent] : "✨"}`;
    case "Friendly":
    default:
      return plain.replace(/^Dear\b/, "Hi");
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
  let out = applyTone(base, tone, intent);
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

/* --------------------------- Improve (variable-safe) --------------------------- */

const VAR_RE = /\{\{\s*[\w.]+\s*\}\}/g;
const hasVar = (s: string) => /\{\{\s*[\w.]+\s*\}\}/.test(s);

/** The variables a text uses, in order of first appearance. */
export function variablesIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(VAR_RE)) { const v = m[0].replace(/\s+/g, ""); if (!out.includes(v)) out.push(v); }
  return out;
}

const splitSentences = (t: string) => t.split(/(?<=[.!?])\s+/).filter(Boolean);
const tidy = (t: string) => t.replace(/\s{2,}/g, " ").replace(/\s+([.,!?])/g, "$1").replace(/\.\./g, ".").trim();

/** Filler phrases Shorter can drop without losing meaning. */
const FILLERS: RegExp[] = [
  /,?\s*(just|really|simply)\b/gi,
  /\s+this week\b/gi,
  /\s+anytime\b/gi,
  /,?\s*if you have any questions\b/gi,
  /\s*Tap below to (learn more|start shopping)[^.!?]*[.!?]/gi,
  /,? or reply to this message( and we'll help you out)?/gi,
  /\s*We're here if you need any help\./gi,
  /\s*It's a great time to make the most of it\./gi,
];

function shorter(text: string): string {
  let t = text;
  for (const f of FILLERS) t = t.replace(f, "");
  t = tidy(t);
  if (t.length > text.length * 0.85) {
    // Drop trailing sentences that carry no variables (never a variable-bearing one).
    const s = splitSentences(t);
    for (let i = s.length - 1; i > 0; i--) if (!hasVar(s[i])) { s.splice(i, 1); break; }
    t = s.join(" ");
  }
  return tidy(t);
}

function longer(text: string, channel: StudioChannel): string {
  const extra = channel === "sms"
    ? ["Thank you.", "Reach us any time for help."]
    : ["Tap below to see all the details.", "Reply to this message if you need any help."];
  const add = extra.find((e) => !text.includes(e));
  return add ? tidy(`${text} ${add}`) : text;
}

const REPHRASE: [RegExp, string][] = [
  [/^Hi\b/, "Hello"], [/^Hello\b/, "Hi"],
  [/\benjoy\b/i, "get"], [/\bclaim your deal\b/i, "redeem the offer"],
  [/\bis on its way\b/i, "has shipped"], [/\bhas shipped\b/i, "is on its way"],
  [/\bComplete your order\b/i, "Finish checking out"], [/\bTap below\b/, "Use the button below"],
  [/\bWe'd love\b/i, "We would love"], [/\bPay now\b/i, "Pay securely now"],
  [/\bwaiting in your cart\b/i, "saved in your cart"], [/\bwelcome to\b/i, "thanks for joining"],
];

function rephrase(text: string, variant: number): string {
  let t = text;
  let applied = 0;
  // Rotate the starting rule so Retry gives a different rephrase.
  for (let k = 0; k < REPHRASE.length && applied < 3; k++) {
    const [re, to] = REPHRASE[(k + variant * 3) % REPHRASE.length];
    if (re.test(t)) { t = t.replace(re, to); applied++; }
  }
  if (!applied) {
    const s = splitSentences(t);
    if (s.length > 2 && !hasVar(s[s.length - 1])) t = [s[0], s[s.length - 1], ...s.slice(1, -1)].join(" ");
  }
  return tidy(t);
}

/** Best-effort handling of a free-text instruction (the real model follows any instruction). */
function followInstruction(text: string, instruction: string, channel: StudioChannel): string {
  const i = instruction.trim();
  const low = i.toLowerCase();
  if (/short|concise|brief|trim/.test(low)) return shorter(text);
  if (/long|detail|elaborate|expand/.test(low)) return longer(text, channel);
  if (/formal|professional/.test(low)) return applyTone(text, "Professional", null);
  if (/friend|casual|warm/.test(low)) return applyTone(text, "Friendly", null);
  if (/empath|caring|kind/.test(low)) return applyTone(text, "Empathetic", null);
  if (/emoji/.test(low) && channel !== "sms") return applyTone(text, "Playful", null);
  const mention = /^(mention|add|include)\s+(.+)$/i.exec(i);
  if (mention) {
    const what = mention[2].replace(/[.]+$/, "");
    return tidy(`${text} ${what.charAt(0).toUpperCase()}${what.slice(1)} included.`);
  }
  const remove = /^(remove|drop|delete|no)\s+(?:the\s+)?(.+)$/i.exec(i);
  if (remove) {
    const what = remove[2].replace(/[.]+$/, "");
    const re = new RegExp(`\\s*${what.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");
    if (re.test(text)) return tidy(text.replace(re, ""));
  }
  return rephrase(text, 1);
}

/**
 * Improve existing copy with one action. Every action preserves the copy's
 * variables (names and order); if a free-text instruction would drop one, the
 * guardrails flag it and block Use this.
 */
export function improveCopy(opts: {
  text: string;
  op: AiImproveOp;
  channel: StudioChannel;
  tone?: AiTone;
  brandTone?: string;
  instruction?: string;
  variant?: number;
}): string {
  const text = opts.text.trim();
  if (!text) return text;
  let out: string;
  switch (opts.op) {
    case "shorter": out = shorter(text); break;
    case "longer": out = longer(text, opts.channel); break;
    case "rephrase": out = rephrase(text, opts.variant ?? 0); break;
    case "tone": {
      const t = !opts.tone || opts.tone === "Brand voice" ? toneFromBrand(opts.brandTone ?? "") : opts.tone;
      out = applyTone(text, t, null); break;
    }
    case "gsm": out = gsmSafe(stripEmoji(text)); break;
    case "instruction": out = followInstruction(text, opts.instruction ?? "", opts.channel); break;
    default: out = text;
  }
  if (opts.channel === "sms") out = gsmSafe(stripEmoji(out));
  return out;
}

/**
 * One-click fixes for guardrail issues (the deterministic ones run in code; a
 * real model handles rewrites that need judgement). Keeps all variables.
 */
export function fixCopy(opts: { text: string; channel: StudioChannel; limit: number; category?: string; emojiMax?: number }): string {
  let t = opts.text;
  const numbered = opts.channel === "whatsapp";
  // 1) Literal offer facts -> variables.
  const facts = literalOfferFacts(t);
  for (const f of facts) {
    const name = /%/.test(f) ? "discount" : /\d{1,2}(st|nd|rd|th)?\s[a-z]/i.test(f) ? "expiry_date" : "amount";
    t = t.replace(f, numbered ? "{{__NEW__}}" : `{{${name}}}`);
  }
  if (numbered) t = renumberPositional(t);
  // 2) Absolute claims and false urgency.
  t = t.replace(BANNED_CLAIMS, "").replace(FALSE_URGENCY, "");
  // 3) Promotional wording in a Utility template.
  if (opts.category === "Utility") {
    t = t.replace(/\b(offer|deal|sale)\b/gi, "update").replace(/\bdiscount\b/gi, "benefit").replace(/\b(shop|buy) now\b/gi, "view details").replace(/%\s?off\b/gi, "% benefit");
  }
  // 4) Emoji over the cap.
  const cap = opts.emojiMax ?? (opts.channel === "sms" ? 0 : 3);
  let seen = 0;
  t = t.replace(EMOJI_RE, (e) => (++seen > cap ? "" : e));
  if (opts.channel === "sms") t = gsmSafe(t);
  // 5) WhatsApp: no variable at the very start or end.
  if (numbered) {
    if (/^\s*\{\{\s*\d+\s*\}\}/.test(t)) t = `Hi ${t.trim()}`;
    if (/\{\{\s*\d+\s*\}\}\s*$/.test(t)) t = `${t.trim()}. Thank you.`;
  }
  // 6) Over the limit -> shorter, a few passes.
  for (let i = 0; i < 3 && t.length > opts.limit; i++) t = shorter(t);
  return tidy(t);
}

/** Renumber positional variables in order of appearance ({{__NEW__}} gets a slot too). */
function renumberPositional(text: string): string {
  const order: string[] = [];
  const tokens = text.match(/\{\{\s*(\d+|__NEW__)\s*\}\}/g) ?? [];
  let fresh = 0;
  const keyed = tokens.map((tok) => (/__NEW__/.test(tok) ? `new${fresh++}` : tok.replace(/\s+/g, "")));
  for (const k of keyed) if (!order.includes(k)) order.push(k);
  let i = 0;
  return text.replace(/\{\{\s*(\d+|__NEW__)\s*\}\}/g, () => `{{${order.indexOf(keyed[i++]) + 1}}}`);
}

/** Word-level diff: which words of `next` are new compared with `base` (for highlighting). */
export function changedWords(base: string, next: string): boolean[] {
  const a = base.split(/\s+/);
  const b = next.split(/\s+/);
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const changed = new Array(b.length).fill(true);
  let i = 0; let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { changed[j] = false; i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return changed;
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
  /** Variables of the version this one was derived from (an Improve must keep them all). */
  baseVars?: string[];
}): CopyIssue[] {
  const { channel, text, limit } = opts;
  const issues: CopyIssue[] = [];
  if (!text.trim()) return issues;
  if (opts.baseVars?.length) {
    const now = variablesIn(text);
    const lost = opts.baseVars.filter((v) => !now.includes(v));
    if (lost.length) issues.push({ level: "error", text: `This version dropped ${lost.join(", ")}. Variables must be kept; use Fix or pick another version.` });
  }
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
