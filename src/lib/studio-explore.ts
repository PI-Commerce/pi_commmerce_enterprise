/**
 * Templates workspace — **Explore** catalog.
 *
 * Explore is the "ready to use" gallery: curated, prefilled starting points a
 * merchant can preview and then drop straight into the matching builder with one
 * click ("Use this"). Four kinds of item, each landing in an existing builder:
 *
 *  - **WhatsApp / RCS templates** — authored {@link StudioTemplate}s (with
 *    placeholder `{{variables}}`). "Use this" opens the real Studio template
 *    editor in *clone* mode, hydrated from the sample, so the user tweaks a few
 *    fields and saves / submits for approval.
 *  - **Agents** — reference an {@link AGENT_TEMPLATES} entry (tools + input vars +
 *    prompt already in place). "Use this" opens `/agents/new?template=…`.
 *  - **Workflows** — reference an {@link EXAMPLE_CAMPAIGNS} graph (end-to-end,
 *    with channel templates / agents / tools wired). "Add this workflow" clones
 *    it into an editable campaign (campaign store) and opens the canvas.
 *
 * SMS is intentionally absent: SMS templates are registered off-platform on the
 * DLT portal and only mirrored read-only here, so there is no in-product builder
 * for a "Use this" to open into.
 *
 * Pure data + a filter helper. No stores are mutated here — "Use this" side
 * effects live in the Explore component.
 */
import { buildStudioTemplates, type StudioTemplate } from "./studio-model";
import type { WaTemplate } from "./waba-templates";
import type { RcsTemplate } from "./rcs-templates";
import type { AgentType } from "./agent-data";

/* --------------------------------- Taxonomy -------------------------------- */

/** Type pills across the top of the gallery. `all` is the default view. */
export const EXPLORE_TYPES = [
  { id: "all", label: "All" },
  { id: "workflow", label: "Workflows" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "rcs", label: "RCS" },
  { id: "agent", label: "Agents" },
] as const;
export type ExploreTypeFilter = (typeof EXPLORE_TYPES)[number]["id"];
/** The concrete item kinds (every value except the `all` pill). */
export type ExploreType = Exclude<ExploreTypeFilter, "all">;

/** Collections — industry / use-case groupings. An item can sit in several. */
export const EXPLORE_COLLECTIONS = [
  { id: "bfsi", label: "BFSI" },
  { id: "retail", label: "Retail & E-commerce" },
  { id: "support", label: "Customer Support" },
  { id: "marketing", label: "Marketing & Growth" },
  { id: "reengagement", label: "Re-engagement" },
  { id: "auth", label: "Authentication" },
] as const;
export type ExploreCollection = (typeof EXPLORE_COLLECTIONS)[number]["id"];

export const COLLECTION_LABEL: Record<ExploreCollection, string> = Object.fromEntries(
  EXPLORE_COLLECTIONS.map((c) => [c.id, c.label]),
) as Record<ExploreCollection, string>;

/* ------------------------------- Item shape -------------------------------- */

export type ExploreItem = {
  id: string;
  type: ExploreType;
  title: string;
  description: string;
  collections: ExploreCollection[];
  tags: string[];
  /** Set when `type` is `whatsapp` or `rcs`. */
  template?: StudioTemplate;
  /** Set when `type` is `agent`. */
  agent?: { agentType: AgentType; templateId: string };
  /** Set when `type` is `workflow` — an {@link EXAMPLE_CAMPAIGNS} id. */
  workflowExampleId?: string;
};

/**
 * Who each Explore workflow is for, one line each. The graph says what a
 * workflow does; this says which merchant and which customers it fits. Read by
 * the Explore description panel and by Ask Pi's journey brief.
 */
export const WORKFLOW_WHO_FOR: Record<string, string> = {
  wf_lead_qual: "Lenders and NBFCs with inbound loan leads (web forms, ads, partner referrals) that need qualifying before a sales call.",
  wf_collections: "Lenders recovering overdue EMIs from borrowers 1 to 90 days past due.",
  wf_insurance_renewal: "Insurers nudging policyholders whose policy expires in the next 30 days.",
  wf_activation: "Retail and D2C brands onboarding shoppers who signed up but haven't bought yet.",
  wf_cart_abandon: "D2C and e-commerce stores recovering carts left in the last 24 hours.",
  wf_back_in_stock: "E-commerce stores with a waitlist of shoppers for sold-out items.",
  wf_support_handoff: "Support teams that want AI to resolve common WhatsApp queries and hand the rest to agents.",
  wf_seasonal_sale: "Retail brands running a festive or seasonal sale to a segmented customer base.",
  wf_rcs_festive: "Retail brands reaching RCS-capable Android users with rich festive offers, with WhatsApp and SMS fallback.",
  wf_winback: "Retail brands re-engaging customers who haven't ordered in 60 days or more.",
  wf_voice_winback: "Brands with high-value lapsed customers worth a personal call before a WhatsApp follow-up.",
  wf_reward_expiry: "Loyalty programmes reminding members about points that expire soon.",
};

/** The Explore workflow item an example graph was published as, if any. */
export function exploreWorkflowFor(exampleId?: string): ExploreItem | undefined {
  if (!exampleId) return undefined;
  return EXPLORE_ITEMS.find((i) => i.type === "workflow" && i.workflowExampleId === exampleId);
}

/* ----------------------------- Template samples ---------------------------- */
/* Authored WhatsApp / RCS templates with placeholder variables. Each is projected
 * into a StudioTemplate so Explore can reuse the exact same preview + editor the
 * registry uses. Bodies deliberately avoid starting/ending on a variable so the
 * editor's validation passes on clone. */

const waStudio = (t: WaTemplate): StudioTemplate => buildStudioTemplates([t], [], [])[0];
const rcsStudio = (t: RcsTemplate): StudioTemplate => buildStudioTemplates([], [t], [])[0];

const SAMPLE_DATE = "01 Nov 2026";

const WA_LOAN_EMI = waStudio({
  id: "exp_wa_loan_emi_reminder",
  name: "loan_emi_reminder",
  category: "Utility",
  language: "en",
  format: "TEXT",
  status: "Approved",
  createdAt: SAMPLE_DATE,
  body: "Hi {{1}}, your EMI of ₹{{2}} for loan {{3}} is due on {{4}}. Pay now to avoid a late fee.",
  footer: "Paytm Lending",
  buttons: [
    { type: "URL", text: "Pay now", clickTracking: true },
    { type: "Quick Reply", text: "Talk to an agent" },
  ],
});

const WA_CARD_DUE = waStudio({
  id: "exp_wa_card_payment_due",
  name: "card_payment_due",
  category: "Utility",
  language: "en",
  format: "TEXT",
  status: "Approved",
  createdAt: SAMPLE_DATE,
  body: "Hi {{1}}, your credit card bill of ₹{{2}} is due on {{3}}. Please pay in time to avoid charges.",
  footer: "Paytm",
  buttons: [
    { type: "URL", text: "Pay bill", clickTracking: true },
    { type: "Quick Reply", text: "Set autopay" },
  ],
});

const WA_FESTIVE = waStudio({
  id: "exp_wa_festive_offer",
  name: "festive_offer",
  category: "Marketing",
  language: "en",
  format: "IMAGE",
  status: "Approved",
  createdAt: SAMPLE_DATE,
  header: "",
  body: "Hello {{1}}, celebrate with up to {{2}}% off everything! Use code {{3}} before {{4}}.",
  footer: "Reply STOP to opt out",
  buttons: [
    { type: "URL", text: "Shop now", clickTracking: true },
    { type: "Quick Reply", text: "Not now" },
  ],
});

const WA_WINBACK = waStudio({
  id: "exp_wa_winback_offer",
  name: "winback_offer",
  category: "Marketing",
  language: "en",
  format: "TEXT",
  status: "Approved",
  createdAt: SAMPLE_DATE,
  body: "We miss you, {{1}}! Here's {{2}}% off your next order — just for coming back. Use code {{3}}.",
  footer: "Reply STOP to opt out",
  buttons: [
    { type: "URL", text: "Claim offer", clickTracking: true },
    { type: "Quick Reply", text: "No thanks" },
  ],
});

const WA_TICKET = waStudio({
  id: "exp_wa_ticket_update",
  name: "ticket_update",
  category: "Utility",
  language: "en",
  format: "TEXT",
  status: "Approved",
  createdAt: SAMPLE_DATE,
  body: "Hi {{1}}, your support ticket {{2}} is now marked {{3}}. We'll keep you posted on any update.",
  footer: "Pi Commerce Support",
  buttons: [
    { type: "URL", text: "View ticket" },
    { type: "Quick Reply", text: "Reopen ticket" },
  ],
});

const WA_OTP = waStudio({
  id: "exp_wa_account_otp",
  name: "account_otp",
  category: "Authentication",
  language: "en",
  format: "TEXT",
  status: "Approved",
  createdAt: SAMPLE_DATE,
  body: "Your verification code is {{1}}. It expires in {{2}} minutes. Never share this code with anyone.",
  buttons: [{ type: "Quick Reply", text: "Copy code" }],
});

const RCS_ORDER_TRACK = rcsStudio({
  id: "exp_rcs_order_tracking_card",
  name: "order_tracking_card",
  agentId: "acme_utility_bot",
  type: "RICH_CARD",
  approvalStatus: "Approved",
  title: "Your order is on its way 📦",
  body: "Hi {{name}}, order {{order_id}} is out for delivery and arrives by {{eta}}. Track it live below.",
  media: { mediaType: "IMAGE", orientation: "VERTICAL", source: "url", url: "https://cdn.picomm.in/rcs/order-shipped.png" },
  buttons: [
    { type: "URL", text: "Track order", url: "https://picomm.in/track/{{order_id}}" },
    { type: "REPLY", text: "Change address", postback: "change_address" },
  ],
  createdAt: SAMPLE_DATE,
});

const RCS_FESTIVE = rcsStudio({
  id: "exp_rcs_festive_sale_card",
  name: "festive_sale_card",
  agentId: "acme_promo_bot",
  type: "RICH_CARD",
  approvalStatus: "Approved",
  title: "Festive Sale is live, {{name}}! 🎉",
  body: "Up to {{discount}}% off everything. Hurry — the offer ends {{expiry_date}}.",
  media: { mediaType: "IMAGE", orientation: "VERTICAL", source: "url", url: "https://cdn.picomm.in/rcs/festive.jpg" },
  buttons: [
    { type: "REPLY", text: "Shop the sale", postback: "shop_sale" },
    { type: "URL", text: "Visit store", url: "https://picomm.in/shop" },
  ],
  createdAt: SAMPLE_DATE,
});

const RCS_FEEDBACK = rcsStudio({
  id: "exp_rcs_feedback_request_card",
  name: "feedback_request_card",
  agentId: "acme_utility_bot",
  type: "RICH_CARD",
  approvalStatus: "Approved",
  title: "How did we do?",
  body: "Hi {{name}}, how was your experience with order {{order_id}}? Your feedback helps us improve.",
  media: { mediaType: "IMAGE", orientation: "VERTICAL", source: "url", url: "https://cdn.picomm.in/rcs/feedback.png" },
  buttons: [
    { type: "REPLY", text: "Rate us", postback: "rate_us" },
    { type: "REPLY", text: "Leave a comment", postback: "leave_comment" },
  ],
  createdAt: SAMPLE_DATE,
});

const RCS_PAYMENT_DUE = rcsStudio({
  id: "exp_rcs_payment_due_text",
  name: "payment_due_text",
  agentId: "acme_utility_bot",
  type: "TEXT",
  approvalStatus: "Approved",
  body: "Hi {{name}}, your payment of ₹{{amount}} for {{plan}} is due on {{due_date}}. Pay now to stay active.",
  buttons: [
    { type: "URL", text: "Pay now", url: "https://picomm.in/pay/{{plan}}" },
    { type: "REPLY", text: "Need help", postback: "need_help" },
  ],
  createdAt: SAMPLE_DATE,
});

/* ------------------------------- The catalog ------------------------------- */

export const EXPLORE_ITEMS: ExploreItem[] = [
  /* ---- Workflows (end-to-end example graphs) ---- */
  {
    id: "wf_lead_qual",
    type: "workflow",
    title: "BFSI · Lead Qualification",
    description: "Qualify inbound loan leads with a voice agent, then route hot leads to a human and nurture the rest.",
    collections: ["bfsi"],
    tags: ["voice agent", "conditional", "CRM"],
    workflowExampleId: "c_ex3",
  },
  {
    id: "wf_collections",
    type: "workflow",
    title: "BFSI · Collections",
    description: "Multi-step overdue-EMI recovery across WhatsApp and voice, with payment-commitment branching.",
    collections: ["bfsi", "reengagement"],
    tags: ["WhatsApp", "voice agent", "delay"],
    workflowExampleId: "c_ex6",
  },
  {
    id: "wf_insurance_renewal",
    type: "workflow",
    title: "BFSI · Insurance Renewal",
    description: "Nudge policyholders ahead of renewal, escalate non-responders, and confirm once they pay.",
    collections: ["bfsi", "reengagement"],
    tags: ["WhatsApp", "delay", "conditional"],
    workflowExampleId: "c_ex4",
  },
  {
    id: "wf_activation",
    type: "workflow",
    title: "Retail · Activation",
    description: "Welcome and activate new shoppers with a tiered WhatsApp + RCS onboarding journey.",
    collections: ["retail", "marketing"],
    tags: ["WhatsApp", "RCS", "A/B split"],
    workflowExampleId: "c_ex7",
  },
  {
    id: "wf_cart_abandon",
    type: "workflow",
    title: "D2C · Cart Abandonment",
    description: "Recover abandoned carts with a timed WhatsApp offer and a fallback reminder.",
    collections: ["retail", "reengagement"],
    tags: ["WhatsApp", "delay", "offer"],
    workflowExampleId: "c_ex14",
  },
  {
    id: "wf_back_in_stock",
    type: "workflow",
    title: "E-commerce · Back In Stock",
    description: "Alert waitlisted shoppers the moment an item returns and drive them back to checkout.",
    collections: ["retail", "reengagement"],
    tags: ["WhatsApp", "API trigger"],
    workflowExampleId: "c_ex16",
  },
  {
    id: "wf_support_handoff",
    type: "workflow",
    title: "Support · WhatsApp with human handoff",
    description: "AI chat handles the conversation and escalates cleanly to a human when it can't resolve.",
    collections: ["support"],
    tags: ["AI chat", "human escalation", "WhatsApp"],
    workflowExampleId: "c_ex20",
  },
  {
    id: "wf_seasonal_sale",
    type: "workflow",
    title: "Retail · Seasonal Sale",
    description: "Blast a festive promotion to a segmented audience and track conversions per variant.",
    collections: ["marketing"],
    tags: ["WhatsApp", "A/B split", "offer"],
    workflowExampleId: "c_ex11",
  },
  {
    id: "wf_rcs_festive",
    type: "workflow",
    title: "Retail · RCS Festive Engagement",
    description: "A rich-card RCS campaign showcasing festive offers with interactive suggestion chips.",
    collections: ["marketing", "retail"],
    tags: ["RCS", "rich card"],
    workflowExampleId: "c_ex19",
  },
  {
    id: "wf_winback",
    type: "workflow",
    title: "Retail · Winback",
    description: "Re-engage dormant shoppers with an escalating win-back offer across channels.",
    collections: ["reengagement", "retail"],
    tags: ["WhatsApp", "delay", "offer"],
    workflowExampleId: "c_ex9",
  },
  {
    id: "wf_voice_winback",
    type: "workflow",
    title: "Voice-led win-back",
    description: "A conversational voice agent calls lapsed customers and routes interested ones onward.",
    collections: ["reengagement"],
    tags: ["voice agent", "conditional"],
    workflowExampleId: "c_ex2",
  },
  {
    id: "wf_reward_expiry",
    type: "workflow",
    title: "Retail · Reward Expiry",
    description: "Remind members of expiring loyalty points and drive a redemption before they lapse.",
    collections: ["reengagement", "retail"],
    tags: ["WhatsApp", "delay"],
    workflowExampleId: "c_ex8",
  },

  /* ---- WhatsApp templates ---- */
  {
    id: "tpl_wa_loan_emi",
    type: "whatsapp",
    title: "Loan EMI reminder",
    description: "Utility reminder for an upcoming EMI with a one-tap pay button.",
    collections: ["bfsi"],
    tags: ["utility", "payment"],
    template: WA_LOAN_EMI,
  },
  {
    id: "tpl_wa_card_due",
    type: "whatsapp",
    title: "Card payment due",
    description: "Credit-card bill reminder with pay and autopay actions.",
    collections: ["bfsi"],
    tags: ["utility", "payment"],
    template: WA_CARD_DUE,
  },
  {
    id: "tpl_wa_festive",
    type: "whatsapp",
    title: "Festive offer",
    description: "Image-header marketing blast with a promo code and shop button.",
    collections: ["marketing"],
    tags: ["marketing", "offer", "image"],
    template: WA_FESTIVE,
  },
  {
    id: "tpl_wa_winback",
    type: "whatsapp",
    title: "Win-back offer",
    description: "Re-engagement message with a comeback discount code.",
    collections: ["reengagement", "marketing"],
    tags: ["marketing", "offer"],
    template: WA_WINBACK,
  },
  {
    id: "tpl_wa_ticket",
    type: "whatsapp",
    title: "Support ticket update",
    description: "Transactional status update for an open support ticket.",
    collections: ["support"],
    tags: ["utility", "status"],
    template: WA_TICKET,
  },
  {
    id: "tpl_wa_otp",
    type: "whatsapp",
    title: "Account OTP",
    description: "Authentication template delivering a one-time verification code.",
    collections: ["auth"],
    tags: ["authentication", "otp"],
    template: WA_OTP,
  },

  /* ---- RCS templates ---- */
  {
    id: "tpl_rcs_order_track",
    type: "rcs",
    title: "Order tracking card",
    description: "Rich card with a delivery image and live-tracking suggestion chip.",
    collections: ["retail"],
    tags: ["rich card", "transactional"],
    template: RCS_ORDER_TRACK,
  },
  {
    id: "tpl_rcs_festive",
    type: "rcs",
    title: "Festive sale card",
    description: "Promotional rich card with shop and visit-store chips.",
    collections: ["marketing", "retail"],
    tags: ["rich card", "offer"],
    template: RCS_FESTIVE,
  },
  {
    id: "tpl_rcs_feedback",
    type: "rcs",
    title: "Feedback request card",
    description: "Post-delivery CSAT rich card with rate and comment chips.",
    collections: ["support"],
    tags: ["rich card", "feedback"],
    template: RCS_FEEDBACK,
  },
  {
    id: "tpl_rcs_payment_due",
    type: "rcs",
    title: "Payment due (text)",
    description: "Plain-text RCS payment reminder with pay and help chips.",
    collections: ["bfsi"],
    tags: ["text", "payment"],
    template: RCS_PAYMENT_DUE,
  },

  /* ---- Agents (prefilled tools + input vars + prompt) ---- */
  {
    id: "agent_loan_collection",
    type: "agent",
    title: "Loan Collection (voice)",
    description: "Voice agent that reminds borrowers of an overdue EMI and secures a payment commitment.",
    collections: ["bfsi", "reengagement"],
    tags: ["voice", "customer_context", "send_whatsapp"],
    agent: { agentType: "voice", templateId: "t_loan_collection" },
  },
  {
    id: "agent_lead_qual",
    type: "agent",
    title: "Lead Qualification (voice)",
    description: "Voice agent that qualifies an inbound lead on budget, authority, and timeline.",
    collections: ["bfsi"],
    tags: ["voice", "crm_query"],
    agent: { agentType: "voice", templateId: "t_lead_qualification" },
  },
  {
    id: "agent_support",
    type: "agent",
    title: "Customer Support (chat)",
    description: "WhatsApp chat agent that answers common questions and resolves issues on first contact.",
    collections: ["support"],
    tags: ["chat", "order_lookup", "knowledge_lookup"],
    agent: { agentType: "chat", templateId: "t_customer_support" },
  },
  {
    id: "agent_order_tracking",
    type: "agent",
    title: "Order Tracking (chat)",
    description: "WhatsApp chat agent that looks up an order and tells the customer where it is.",
    collections: ["support", "retail"],
    tags: ["chat", "order_lookup"],
    agent: { agentType: "chat", templateId: "t_order_tracking" },
  },
];

/* --------------------------------- Lookups --------------------------------- */

export function getExploreItem(id: string): ExploreItem | undefined {
  return EXPLORE_ITEMS.find((i) => i.id === id);
}

/** Count of items per type (for the type-pill badges). `all` = everything. */
export function exploreTypeCounts(): Record<ExploreTypeFilter, number> {
  const counts = { all: EXPLORE_ITEMS.length, workflow: 0, whatsapp: 0, rcs: 0, agent: 0 };
  for (const i of EXPLORE_ITEMS) counts[i.type]++;
  return counts;
}

/** Filter the catalog by type pill, collection tab, and free-text search. */
export function filterExplore(
  items: ExploreItem[],
  typeFilter: ExploreTypeFilter,
  collection: ExploreCollection | "all",
  q: string,
): ExploreItem[] {
  const query = q.trim().toLowerCase();
  return items.filter((i) => {
    if (typeFilter !== "all" && i.type !== typeFilter) return false;
    if (collection !== "all" && !i.collections.includes(collection)) return false;
    if (query) {
      const hay = `${i.title} ${i.description} ${i.tags.join(" ")} ${i.template?.body ?? ""}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });
}
