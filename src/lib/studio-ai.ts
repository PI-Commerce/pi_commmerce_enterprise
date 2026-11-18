/**
 * Pi Studio — AI copy assist (mock).
 *
 * The editor's "AI assist" panel calls this to draft and refine message copy.
 * There is no backend in this prototype, so the generator is a deterministic,
 * on-device heuristic: it detects an intent from the user's prompt, picks a
 * matching copy pattern, renders it in the channel's variable style (WhatsApp
 * numbered `{{1}}`, RCS/SMS named `{{name}}`), and applies a tone. The shape of
 * the API — `draftCopy(...)` / `refineCopy(...)` returning a string — is exactly
 * what a real LLM call would return, so swapping in a network call later is a
 * one-function change.
 */
import type { StudioChannel } from "@/lib/studio-model";

export type AiTone = "Friendly" | "Professional" | "Urgent" | "Playful";
export const AI_TONES: AiTone[] = ["Friendly", "Professional", "Urgent", "Playful"];

export type AiRefineOp = "shorten" | "expand" | "friendlier" | "formal" | "emoji";
export const AI_REFINE_OPS: { op: AiRefineOp; label: string }[] = [
  { op: "shorten", label: "Shorten" },
  { op: "expand", label: "Expand" },
  { op: "friendlier", label: "Friendlier" },
  { op: "formal", label: "More formal" },
  { op: "emoji", label: "Add emoji" },
];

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
  { key: "offer", words: ["offer", "discount", "sale", "cashback", "deal", "% off", "promo", "coupon"] },
  { key: "reminder", words: ["remind", "reminder", "pending", "due", "payment", "pay now"] },
];

/** Copy patterns per intent, written with NAMED placeholders (rendered per channel). */
const PATTERNS: Record<IntentKey, string> = {
  welcome:
    "Hi {{name}}, welcome to {{brand}}! Here's {{discount}}% off your first order — tap below to start shopping.",
  offer:
    "Hi {{name}}, enjoy {{discount}}% off {{product}} this week. Use code {{code}} before {{expiry_date}} to claim your deal.",
  cart:
    "Still thinking it over, {{name}}? Your {{product}} is waiting in your cart. Complete your order now and get {{discount}}% off.",
  reminder:
    "Hi {{name}}, a payment of {{amount}} for {{product}} is due on {{due_date}}. Pay now to avoid any late fees.",
  shipping:
    "Hi {{name}}, your order {{order_id}} is on its way and arrives by {{eta}}. Track it live anytime below.",
  otp:
    "{{otp}} is your verification code. It is valid for {{minutes}} minutes. For your security, do not share it with anyone.",
  feedback:
    "Hi {{name}}, your order {{order_id}} was delivered. We'd love your feedback — it takes just 30 seconds.",
  winback:
    "We miss you, {{name}}! Come back and claim {{reward}} reward points, plus {{discount}}% off your next order.",
  renewal:
    "Hi {{name}}, your {{plan}} renews on {{expiry_date}}. Renew now to keep it active and save {{discount}}%.",
  generic:
    "Hi {{name}}, {{message}}. Tap below to learn more or reply to this message if you have any questions.",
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

/* --------------------------- Tone --------------------------- */

const EMOJI_BY_INTENT: Record<IntentKey, string> = {
  welcome: "🎉", offer: "🏷️", cart: "🛒", reminder: "⏰", shipping: "📦",
  otp: "🔒", feedback: "💬", winback: "💜", renewal: "🔄", generic: "✨",
};

function stripEmoji(text: string): string {
  return text.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}️]/gu, "").replace(/\s{2,}/g, " ").trim();
}

function applyTone(text: string, tone: AiTone, intent: IntentKey): string {
  switch (tone) {
    case "Professional":
      return stripEmoji(text).replace(/^Hi\b/, "Dear").replace(/!/g, ".");
    case "Urgent":
      return `${stripEmoji(text)} Act now — this won't last long.`;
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
}): string {
  const intent = detectIntent(opts.prompt);
  const base = renderVars(PATTERNS[intent], varStyle(opts.channel));
  return applyTone(base, opts.tone ?? "Friendly", intent);
}

/** Refine an existing body with a single operation. */
export function refineCopy(body: string, op: AiRefineOp): string {
  const text = body.trim();
  if (!text) return text;
  switch (op) {
    case "shorten": {
      // Keep the first sentence (preserving a trailing variable-safe period).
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
      return /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(text) ? text : `${text} ✨`;
    default:
      return text;
  }
}
