/**
 * WhatsApp message templates — demo data + types for the Template Manager
 * (Integrations → WhatsApp → Templates tab).
 *
 * Modeled on Meta's WhatsApp Cloud API template schema and the Paytm ConnectPlus
 * "Template Management" screens: a template has a category, language, a message
 * format (text / media / location header), header + body + footer text, optional buttons,
 * and an approval status. Mock only — nothing is submitted to Meta.
 */

export type TemplateStatus = "Approved" | "Pending" | "Rejected" | "Draft";
export type TemplateCategory = "Marketing" | "Utility" | "Authentication";
/** Header formats backed by a file, which need a media URL on every send. */
export type MediaFormat = "IMAGE" | "VIDEO" | "DOCUMENT";
/** LOCATION is a header too, but it carries coordinates rather than a file, and
 *  they are supplied on every send, never when the template is created. */
export type TemplateFormat = "TEXT" | MediaFormat | "LOCATION";
export type TemplateButtonType = "URL" | "Phone Number" | "Quick Reply" | "Link Flow" | "Copy Code";

export type TemplateButton = {
  type: TemplateButtonType;
  text: string;
  /** URL buttons: destination + URL type + optional dynamic suffix + click tracking. */
  url?: string;
  urlType?: "Static" | "Dynamic";
  urlSuffix?: string;
  clickTracking?: boolean;
  /** Phone Number buttons: national number + selected country dial code. */
  phone?: string;
  dialCode?: string;
  /** Link Flow buttons: which mirrored Flow Form this opens (see flow-forms-seed). */
  flowId?: string;
  /** Meta's `flow_action`. Always "navigate" here — "data_exchange" needs an
   *  endpoint, and we only mirror static Flows. */
  flowAction?: "navigate";
  /** `flow_action_payload.screen`. Defaults to the Flow's own entry screen. */
  flowActionScreen?: string;
  /** Copy Code buttons: sample coupon code submitted to Meta for review. The
   *  real code is supplied at send time. `text` is always COPY_CODE_LABEL. */
  couponExample?: string;
};

export type WaTemplate = {
  id: string;
  name: string; // lowercase_with_underscores
  category: TemplateCategory;
  language: string; // BCP-47-ish code, e.g. "en_US"
  format: TemplateFormat;
  status: TemplateStatus;
  createdAt: string; // e.g. "10 Jun 2026"
  header?: string;
  body: string;
  footer?: string;
  buttons?: TemplateButton[];
  /**
   * The WABA this template lives under. Meta approves templates per WABA per
   * language, so the same template name can exist independently across WABAs.
   * Optional in the type for historical seeds that predate multi-WABA; the
   * exported {@link SEED_TEMPLATES} always has it populated.
   */
  wabaId?: string;
};

export function isMediaFormat(format?: TemplateFormat): format is MediaFormat {
  return format === "IMAGE" || format === "VIDEO" || format === "DOCUMENT";
}

export const TEMPLATE_CATEGORIES: TemplateCategory[] = ["Marketing", "Utility", "Authentication"];

/**
 * Button types offered in the create form, in the order Meta uses in its
 * "Add button" menu: Custom (quick reply), Visit website (URL), Call phone
 * number, Flow — which opens a Flow Form inside WhatsApp — and Copy offer code,
 * which copies a coupon code to the customer's clipboard.
 */
export const TEMPLATE_BUTTON_TYPES: TemplateButtonType[] = [
  "Quick Reply",
  "URL",
  "Phone Number",
  "Link Flow",
  "Copy Code",
];

/** Friendly labels (the WhatsApp button names Meta shows) for each type. */
export const BUTTON_TYPE_LABELS: Record<TemplateButtonType, string> = {
  "Quick Reply": "Custom",
  "URL": "Visit website",
  "Phone Number": "Call phone number",
  "Link Flow": "Flow",
  "Copy Code": "Copy offer code",
};

/** WhatsApp sets this label itself; Meta doesn't allow customising it. */
export const COPY_CODE_LABEL = "Copy code";

/**
 * Meta's button rules for message templates (the ones we enforce):
 *  - up to 10 buttons total
 *  - at most 1 Phone Number button
 *  - at most 2 URL buttons
 *  - at most 1 Flow button
 *  - at most 1 Copy Code button, on Marketing templates only, and
 *    not under a location header: Meta's coupon docs only show text headers, so
 *    we hold that combination back until it's confirmed
 *  - Quick Reply buttons fill the remaining slots (up to the total)
 */
export const MAX_TEMPLATE_BUTTONS = 10;
export const BUTTON_TYPE_LIMITS: Record<TemplateButtonType, number> = {
  "URL": 2,
  "Phone Number": 1,
  "Quick Reply": 10,
  "Link Flow": 1,
  "Copy Code": 1,
};

/**
 * Sort position of a button type. Meta rejects templates that interleave quick
 * replies with other buttons, so quick replies always go last. Copy Code always
 * takes index 0 (our own rule), which also keeps the button index used in the
 * send payload constant.
 */
export function buttonRank(type: TemplateButtonType): 0 | 1 | 2 {
  if (type === "Copy Code") return 0;
  return type === "Quick Reply" ? 2 : 1;
}

/** Buttons in the order they are saved, sent and rendered. The sort is stable,
 *  so the author's order within each group is kept. */
export function orderButtons(buttons: TemplateButton[]): TemplateButton[] {
  return [...buttons].sort((a, b) => buttonRank(a.type) - buttonRank(b.type));
}

const countType = (buttons: TemplateButton[], type: TemplateButtonType) =>
  buttons.filter((b) => b.type === type).length;

/** Button types that are at their Meta cap given the current buttons (so the
 *  type picker can disable them). `exclude` skips the row being edited. */
export function cappedButtonTypes(
  buttons: TemplateButton[],
  excludeIndex?: number,
): Set<TemplateButtonType> {
  const others = excludeIndex == null ? buttons : buttons.filter((_, i) => i !== excludeIndex);
  const capped = new Set<TemplateButtonType>();
  for (const t of TEMPLATE_BUTTON_TYPES) {
    if (countType(others, t) >= BUTTON_TYPE_LIMITS[t]) capped.add(t);
  }
  return capped;
}

/** Human-readable rule violations for the current button set (empty = valid). */
export function buttonRuleErrors(
  buttons: TemplateButton[],
  category?: TemplateCategory | "",
  format?: TemplateFormat,
): string[] {
  const errors: string[] = [];
  if (buttons.length > MAX_TEMPLATE_BUTTONS) errors.push(`Templates allow at most ${MAX_TEMPLATE_BUTTONS} buttons.`);
  if (countType(buttons, "Phone Number") > 1) errors.push("Only one Phone Number button is allowed.");
  if (countType(buttons, "URL") > 2) errors.push("At most two URL buttons are allowed.");
  if (countType(buttons, "Link Flow") > 1) errors.push("Only one Flow button is allowed.");
  if (countType(buttons, "Copy Code") > 1) errors.push("Only one Copy offer code button is allowed.");
  if (countType(buttons, "Copy Code") > 0 && category && category !== "Marketing") {
    errors.push("Copy offer code buttons are only allowed on Marketing templates.");
  }
  if (countType(buttons, "Copy Code") > 0 && format === "LOCATION") {
    errors.push("Copy offer code buttons can't be used with a location header.");
  }
  if (countType(buttons, "Link Flow") > 0 && format === "LOCATION") {
    errors.push("Flow buttons can't be used with a location header.");
  }
  return errors;
}

/** Languages offered in the create form (label shown, code stored). */
// Master label lookup across all supported markets. The actual options shown in
// the Create Template form are filtered per active country (see useRegion().
// templateLanguages); this list only needs to resolve every code to a label.
export const TEMPLATE_LANGUAGES: { code: string; label: string }[] = [
  { code: "en_US", label: "English (US)" },
  { code: "en", label: "English" },
  { code: "ar", label: "Arabic" },
  { code: "ur", label: "Urdu" },
  { code: "hi", label: "Hindi" },
  { code: "mr", label: "Marathi" },
  { code: "ta", label: "Tamil" },
  { code: "te", label: "Telugu" },
  { code: "bn", label: "Bengali" },
  { code: "gu", label: "Gujarati" },
];

export function languageLabel(code: string): string {
  return TEMPLATE_LANGUAGES.find((l) => l.code === code)?.label ?? code;
}

/** Per-format header upload hint shown in the Content section. */
export const MEDIA_HINTS: Record<MediaFormat, { verb: string; accept: string }> = {
  IMAGE: { verb: "image", accept: "JPG, JPEG, PNG. Max 5MB" },
  VIDEO: { verb: "video", accept: "MP4. Max 16MB" },
  DOCUMENT: { verb: "document", accept: "PDF. Max 100MB" },
};

/**
 * Meta's per-format extension allow-list for template header media supplied via a
 * public URL. Mirrors https://developers.facebook.com/docs/whatsapp/cloud-api/reference/media —
 * we support the URL path for now (upload-then-media-ID isn't wired). The runtime
 * validates the file itself; we only shape-check the URL string at design time.
 */
export const MEDIA_URL_EXTENSIONS: Record<MediaFormat, string[]> = {
  IMAGE: ["jpg", "jpeg", "png"],
  VIDEO: ["mp4"],
  DOCUMENT: ["pdf"],
};

/**
 * Shape-check a media URL that's been mapped to a constant (a literal, not a
 * runtime variable). Returns an error message or `null` if the URL looks well
 * formed for the template's header format. Runtime still asks Meta — this catches
 * obvious typos in the config panel before the campaign ever runs.
 */
export function validateMediaUrl(
  url: string,
  format: MediaFormat,
): string | null {
  const trimmed = url.trim();
  if (!trimmed) return "Add a media URL.";
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return "Enter a valid URL (must start with https://).";
  }
  if (parsed.protocol !== "https:") return "Meta requires an HTTPS URL.";
  const allowed = MEDIA_URL_EXTENSIONS[format];
  const path = parsed.pathname.toLowerCase();
  const ext = path.includes(".") ? path.split(".").pop() ?? "" : "";
  if (!allowed.includes(ext)) {
    return `URL must end in ${allowed.map((e) => "." + e).join(" / ")} for ${format.toLowerCase()} headers.`;
  }
  return null;
}

/**
 * The three WABAs the demo seed distributes templates across. Kept as string
 * literals (not imports) so this file stays free of circular references with
 * `waba-onboarding.ts` and can be read during module init.
 */
const WABA_RETAIL_ID = "104882190034771";
const WABA_FINTECH_ID = "210094477120983";
const WABA_LABS_ID = "315221009887744";

/** Template names that live on the Fintech WABA. Bucket by product intent —
 *  BFSI / OTP / statements / collections. */
const FINTECH_TEMPLATE_NAMES = new Set<string>([
  "payment_reminder", "login_otp", "monthly_statement",
  // BFSI · Lead Qualification
  "application_link_v1", "lead_urgency_v1", "lead_offer_v1", "lead_followup_v1", "awareness_v1",
  // BFSI · Insurance Renewal
  "renewal_link_v1", "renewal_benefits_v1", "renewal_savings_v1", "renewal_followup_v1",
  "loan_eligibility_flow_v1",
  "loan_fee_waiver_coupon_v1",
  // BFSI · Upsell / Cross-Sell
  "offer_apply_v1", "upsell_offer_v1", "upsell_urgency_v1",
  // BFSI · Collections
  "collections_reminder_v1", "payment_link_v1",
]);

/** Template names that live on the Labs WABA — the mildly restricted /
 *  in-review WABA. Kept small on purpose so switching to Labs visibly shows
 *  a leaner catalog. Includes both approved and pending/rejected/draft rows
 *  so the picker inside a WA node has something to actually pick when the
 *  merchant is scoped to Labs. */
const LABS_TEMPLATE_NAMES = new Set<string>([
  "delivery_update_hi",
  "winback_we_miss_you",
  "welcome_series_1",
  // Approved Labs-only templates so the picker isn't empty here.
  "labs_pilot_intro",
  "labs_feedback_v1",
  "labs_beta_reminder",
]);

function bucketWabaId(name: string): string {
  if (FINTECH_TEMPLATE_NAMES.has(name)) return WABA_FINTECH_ID;
  if (LABS_TEMPLATE_NAMES.has(name)) return WABA_LABS_ID;
  return WABA_RETAIL_ID;
}

/** Raw catalog — Paytm-flavored templates seeded before multi-WABA. Do not
 *  export directly; consumers read the bucketed {@link SEED_TEMPLATES}. */
const RAW_SEED_TEMPLATES: WaTemplate[] = [
  {
    id: "10248301552093",
    name: "order_confirmation",
    category: "Utility",
    language: "en_US",
    format: "TEXT",
    status: "Approved",
    createdAt: "11 Jun 2026",
    header: "Order {{1}} confirmed",
    body: "Hi {{1}}, your order {{2}} is confirmed and will be delivered by {{3}}. Track it anytime in the Paytm app.",
    footer: "Paytm Commerce",
    buttons: [{ type: "URL", text: "Track order" }],
  },
  {
    id: "10248301338871",
    name: "payment_reminder",
    category: "Utility",
    language: "en",
    format: "TEXT",
    status: "Approved",
    createdAt: "10 Jun 2026",
    body: "Hi {{1}}, a payment of ₹{{2}} for {{3}} is due on {{4}}. Pay now to avoid late fees.",
    footer: "Paytm",
    buttons: [
      { type: "URL", text: "Pay now", clickTracking: true },
      { type: "Quick Reply", text: "Remind me later" },
    ],
  },
  {
    id: "10248300981244",
    name: "abandoned_cart_offer",
    category: "Marketing",
    language: "en_US",
    format: "IMAGE",
    status: "Approved",
    createdAt: "09 Jun 2026",
    header: "",
    body: "Still thinking it over, {{1}}? Your cart is waiting. Use code {{2}} for ₹{{3}} off — today only.",
    footer: "Reply STOP to opt out",
    buttons: [
      { type: "URL", text: "Complete purchase", clickTracking: true },
      { type: "Quick Reply", text: "Not interested" },
    ],
  },
  {
    id: "10248300774501",
    name: "login_otp",
    category: "Authentication",
    language: "en",
    format: "TEXT",
    status: "Approved",
    createdAt: "08 Jun 2026",
    body: "{{1}} is your Paytm verification code. For your security, do not share this code with anyone.",
    buttons: [{ type: "Quick Reply", text: "Copy code" }],
  },
  {
    id: "10248300552310",
    name: "delivery_update_hi",
    category: "Utility",
    language: "hi",
    format: "TEXT",
    status: "Pending",
    createdAt: "12 Jun 2026",
    body: "नमस्ते {{1}}, आपका ऑर्डर {{2}} बाहर डिलीवरी के लिए निकल चुका है और आज {{3}} तक पहुँच जाएगा।",
    footer: "Paytm Commerce",
  },
  {
    id: "10248300118876",
    name: "festive_cashback_diwali",
    category: "Marketing",
    language: "en_US",
    format: "IMAGE",
    status: "Approved",
    createdAt: "06 Jun 2026",
    body: "Happy Diwali, {{1}}! Get flat {{2}}% cashback on your next order above ₹{{3}}. Offer ends {{4}}.",
    footer: "T&C apply",
    buttons: [{ type: "URL", text: "Shop the sale" }],
  },
  {
    id: "10248299884412",
    name: "monthly_statement",
    category: "Utility",
    language: "en",
    format: "DOCUMENT",
    status: "Approved",
    createdAt: "03 Jun 2026",
    body: "Hi {{1}}, your account statement for {{2}} is ready. The PDF is attached for your records.",
    footer: "Paytm",
    buttons: [{ type: "URL", text: "View in app" }],
  },
  {
    id: "10248299772238",
    name: "product_launch_video",
    category: "Marketing",
    language: "en_US",
    format: "VIDEO",
    status: "Approved",
    createdAt: "05 Jun 2026",
    body: "Hi {{1}}, take 30 seconds to see what's new — introducing {{2}}, now live on Paytm.",
    footer: "Reply STOP to opt out",
    buttons: [
      { type: "URL", text: "Explore now", clickTracking: true },
      { type: "Quick Reply", text: "Remind me later" },
    ],
  },
  {
    id: "10248299551098",
    name: "winback_we_miss_you",
    category: "Marketing",
    language: "en_US",
    format: "TEXT",
    status: "Rejected",
    createdAt: "01 Jun 2026",
    body: "We miss you, {{1}}! Come back and claim {{2}} reward points — guaranteed best prices, only on Paytm.",
    footer: "Reply STOP to opt out",
    buttons: [{ type: "URL", text: "Claim now" }],
  },
  {
    id: "10248299220674",
    name: "welcome_series_1",
    category: "Marketing",
    language: "en_US",
    format: "TEXT",
    status: "Draft",
    createdAt: "12 Jun 2026",
    body: "Welcome to Paytm Commerce, {{1}}! Here's {{2}} off your first order. Tap below to start shopping.",
    footer: "Paytm Commerce",
    buttons: [{ type: "URL", text: "Start shopping" }],
  },

  /* ---- Journey templates: referenced by the example campaign library
   *      (campaign-examples.ts). A deliberate mix — text-only (no flow branch),
   *      single tracked button (URL / Quick Reply), and two-button templates
   *      that produce the full 4-way outcome split. Resolved by `name`. ---- */

  // BFSI · Lead Qualification
  { id: "10248298000101", name: "application_link_v1", category: "Utility", language: "en", format: "TEXT", status: "Approved", createdAt: "14 Jun 2026",
    body: "Hi {{1}}, your {{2}} application is ready to submit. Tap below to complete it in under 2 minutes.", footer: "Paytm Money",
    buttons: [{ type: "URL", text: "Apply now" }] },
  { id: "10248298000102", name: "lead_urgency_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "14 Jun 2026",
    body: "{{1}}, your eligibility for {{2}} expires soon. Speak to an advisor before the window closes.", footer: "Paytm Money",
    buttons: [{ type: "URL", text: "Talk to an advisor" }] },
  { id: "10248298000103", name: "lead_offer_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "14 Jun 2026",
    body: "Good news {{1}} — you're pre-approved for {{2}}. View your personalised offer below.", footer: "Paytm Money",
    buttons: [{ type: "URL", text: "View offer" }, { type: "Quick Reply", text: "Not now" }] },
  { id: "10248298000104", name: "lead_followup_v1", category: "Utility", language: "en", format: "TEXT", status: "Approved", createdAt: "14 Jun 2026",
    body: "Hi {{1}}, just following up on your {{2}} application. Reply here if you have any questions — we're happy to help.", footer: "Paytm Money" },
  { id: "10248298000105", name: "awareness_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "14 Jun 2026",
    body: "Hi {{1}}, did you know Paytm Money offers commission-free investing? Here's a quick guide to get you started.", footer: "Paytm Money" },

  // BFSI · Insurance Renewal
  { id: "10248298000201", name: "renewal_link_v1", category: "Utility", language: "en", format: "TEXT", status: "Approved", createdAt: "13 Jun 2026",
    body: "Hi {{1}}, your {{2}} policy renews on {{3}}. Renew now to keep your cover active without a break.", footer: "Paytm Insurance",
    buttons: [{ type: "URL", text: "Renew now" }] },
  { id: "10248298000202", name: "renewal_benefits_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "13 Jun 2026",
    body: "{{1}}, renewing your {{2}} keeps your no-claim bonus and adds {{3}} new benefits this year.", footer: "Paytm Insurance",
    buttons: [{ type: "Quick Reply", text: "See benefits" }] },
  { id: "10248298000203", name: "renewal_savings_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "13 Jun 2026",
    body: "{{1}}, renew your {{2}} early and save ₹{{3}} this year. Lock in the lower premium now.", footer: "Paytm Insurance",
    buttons: [{ type: "URL", text: "Renew & save" }, { type: "Quick Reply", text: "Remind me later" }] },
  { id: "10248298000204", name: "renewal_followup_v1", category: "Utility", language: "en", format: "TEXT", status: "Approved", createdAt: "13 Jun 2026",
    body: "Hi {{1}}, a quick reminder that your {{2}} policy is still pending renewal. Let us know if you'd like help.", footer: "Paytm Insurance" },

  // Retail · Flow Form capture. Opens the "Book a Service Slot" Flow Form.
  { id: "10248301552094", name: "service_booking_flow_v1", category: "Utility", language: "en", format: "TEXT", status: "Approved", createdAt: "02 Dec 2026",
    body: "Hi {{1}}, your {{2}} is due for a service visit. Pick a slot that works for you — takes under a minute.", footer: "ACME Retail",
    buttons: [{ type: "Link Flow", text: "Pick a slot", flowId: "1284907361204858", flowAction: "navigate", flowActionScreen: "SLOT" }] },

  // BFSI · Flow Form capture. Opens the "Personal Loan Eligibility" Flow Form
  // on its first screen.
  { id: "10248298000205", name: "loan_eligibility_flow_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "18 Nov 2026",
    body: "Hi {{1}}, you're pre-qualified for a personal loan up to ₹{{2}}. Check your exact eligibility in under a minute — no paperwork.", footer: "Paytm Money",
    buttons: [{ type: "Link Flow", text: "Check eligibility", flowId: "1284907361204857", flowAction: "navigate", flowActionScreen: "APPLICANT" }] },

  // BFSI · Upsell / Cross-Sell
  { id: "10248298000301", name: "offer_apply_v1", category: "Utility", language: "en", format: "TEXT", status: "Approved", createdAt: "12 Jun 2026",
    body: "Hi {{1}}, your pre-approved {{2}} offer is ready. Complete your application below to activate it.", footer: "Paytm Money",
    buttons: [{ type: "URL", text: "Apply now" }] },
  { id: "10248298000302", name: "upsell_offer_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "12 Jun 2026",
    body: "{{1}}, unlock {{2}} with an upgrade tailored to your usage. See what's included below.", footer: "Paytm Money",
    buttons: [{ type: "URL", text: "Upgrade now" }, { type: "Quick Reply", text: "Maybe later" }] },
  { id: "10248298000303", name: "upsell_urgency_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "12 Jun 2026",
    body: "{{1}}, your upgrade offer for {{2}} ends {{3}}. Upgrade now before it's gone.", footer: "Paytm Money",
    buttons: [{ type: "URL", text: "Upgrade now" }] },

  // BFSI · Collections
  { id: "10248298000401", name: "collections_reminder_v1", category: "Utility", language: "en", format: "TEXT", status: "Approved", createdAt: "11 Jun 2026",
    body: "Hi {{1}}, a gentle reminder that ₹{{2}} for {{3}} is now due. Clearing it today helps you avoid late charges.", footer: "Paytm" },
  { id: "10248298000402", name: "payment_link_v1", category: "Utility", language: "en", format: "TEXT", status: "Approved", createdAt: "11 Jun 2026",
    body: "Hi {{1}}, your payment of ₹{{2}} for {{3}} is pending. Pay securely via the link below.", footer: "Paytm",
    buttons: [{ type: "URL", text: "Pay now" }] },

  // Retail · Activation
  { id: "10248298000501", name: "cart_link_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "10 Jun 2026",
    body: "Hi {{1}}, your cart is ready. Complete your order in a tap and we'll get it on its way.", footer: "Reply STOP to opt out",
    buttons: [{ type: "URL", text: "Complete order" }] },
  { id: "10248298000502", name: "activation_discount_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "10 Jun 2026",
    body: "Welcome {{1}}! Here's {{2}}% off your first order. Shop now before it expires on {{3}}.", footer: "Reply STOP to opt out",
    buttons: [{ type: "URL", text: "Shop now" }, { type: "Quick Reply", text: "Not now" }] },
  { id: "10248298000503", name: "activation_free_delivery_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "10 Jun 2026",
    body: "{{1}}, enjoy free delivery on your first order this week. Tap to start shopping.", footer: "Reply STOP to opt out",
    buttons: [{ type: "URL", text: "Order now" }] },

  // Retail · Reward Expiry
  { id: "10248298000601", name: "redemption_link_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "09 Jun 2026",
    body: "Hi {{1}}, you have {{2}} reward points expiring on {{3}}. Redeem them before they're gone.", footer: "Paytm",
    buttons: [{ type: "URL", text: "Redeem now" }] },
  { id: "10248298000602", name: "reward_final_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "09 Jun 2026",
    body: "Last chance {{1}} — your {{2}} reward points expire tonight. Don't let them go to waste.", footer: "Paytm" },
  { id: "10248298000603", name: "reward_urgency_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "09 Jun 2026",
    body: "{{1}}, your {{2}} points expire in {{3}} days. Redeem now for instant savings.", footer: "Paytm",
    buttons: [{ type: "URL", text: "Redeem now" }] },
  { id: "10248298000604", name: "reward_offer_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "09 Jun 2026",
    body: "{{1}}, turn your {{2}} points into ₹{{3}} off your next order. Redeem below.", footer: "Paytm",
    buttons: [{ type: "URL", text: "Redeem now" }, { type: "Quick Reply", text: "Not interested" }] },

  // Retail · Winback
  { id: "10248298000701", name: "purchase_link_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "08 Jun 2026",
    body: "Hi {{1}}, the {{2}} you liked is back in your reach. Buy now and we'll ship it today.", footer: "Reply STOP to opt out",
    buttons: [{ type: "URL", text: "Buy now" }] },
  { id: "10248298000702", name: "winback_cashback_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "08 Jun 2026",
    body: "We miss you {{1}}! Come back for ₹{{2}} cashback on your next order. Claim it below.", footer: "Reply STOP to opt out",
    buttons: [{ type: "URL", text: "Claim cashback" }, { type: "Quick Reply", text: "No thanks" }] },
  { id: "10248298000703", name: "winback_discount_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "08 Jun 2026",
    body: "{{1}}, here's {{2}}% off to welcome you back. Shop your favourites before {{3}}.", footer: "Reply STOP to opt out",
    buttons: [{ type: "URL", text: "Shop now" }] },

  // Retail · Subscription Conversion
  { id: "10248298000801", name: "subscription_link_v1", category: "Utility", language: "en", format: "TEXT", status: "Approved", createdAt: "07 Jun 2026",
    body: "Hi {{1}}, subscribe to {{2}} and never run out. Set it up in a tap below.", footer: "Paytm Commerce",
    buttons: [{ type: "URL", text: "Subscribe now" }] },
  { id: "10248298000802", name: "subscription_extra_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "07 Jun 2026",
    body: "{{1}}, subscribe to {{2}} and get an extra {{3}}% off every delivery. Here's how it works.", footer: "Paytm Commerce",
    buttons: [{ type: "URL", text: "Subscribe" }, { type: "Quick Reply", text: "Tell me more" }] },
  { id: "10248298000803", name: "subscription_urgency_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "07 Jun 2026",
    body: "{{1}}, your intro price for {{2}} ends {{3}}. Lock in the lower rate by subscribing today.", footer: "Paytm Commerce",
    buttons: [{ type: "URL", text: "Subscribe now" }] },

  // Retail · Seasonal Sale
  { id: "10248298000901", name: "sale_link_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "06 Jun 2026",
    body: "Hi {{1}}, our {{2}} sale is live with up to {{3}}% off. Shop the best deals now.", footer: "T&C apply",
    buttons: [{ type: "URL", text: "Shop the sale" }] },
  { id: "10248298000902", name: "seasonal_trends_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "06 Jun 2026",
    body: "{{1}}, this season's top picks are here. Explore the trends everyone's shopping.", footer: "T&C apply",
    buttons: [{ type: "URL", text: "Shop now" }, { type: "Quick Reply", text: "Just browsing" }] },
  { id: "10248298000903", name: "seasonal_limited_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "06 Jun 2026",
    body: "{{1}}, our {{2}} edit is limited and selling fast. Grab yours before it's gone on {{3}}.", footer: "T&C apply",
    buttons: [{ type: "URL", text: "Shop now" }] },
  { id: "10248298000904", name: "sale_reminder_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "06 Jun 2026",
    body: "Hi {{1}}, our {{2}} sale ends tonight. Don't miss your chance to save on the items you've been eyeing." },

  // D2C · Order Confirmation
  { id: "10248298001001", name: "availability_link_v1", category: "Utility", language: "en", format: "TEXT", status: "Approved", createdAt: "05 Jun 2026",
    body: "Hi {{1}}, before we ship — please confirm {{2}} is available at your address using the link below.", footer: "Paytm Commerce",
    buttons: [{ type: "URL", text: "Check availability" }] },
  { id: "10248298001002", name: "order_confirm_v1", category: "Utility", language: "en", format: "TEXT", status: "Approved", createdAt: "05 Jun 2026",
    body: "Hi {{1}}, your order {{2}} is confirmed. We'll notify you as soon as it ships. Thank you for shopping with us.", footer: "Paytm Commerce" },

  // D2C · Outbound Sales
  { id: "10248298001101", name: "outbound_variety_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "04 Jun 2026",
    body: "Hi {{1}}, discover our full range of {{2}} — something for every need. Explore the collection below.", footer: "Reply STOP to opt out",
    buttons: [{ type: "URL", text: "Explore range" }, { type: "Quick Reply", text: "Not now" }] },
  { id: "10248298001102", name: "outbound_offers_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "04 Jun 2026",
    body: "{{1}}, this week's offers on {{2}} are live. See what's on sale before it ends.", footer: "Reply STOP to opt out",
    buttons: [{ type: "URL", text: "View offers" }] },

  // D2C · Cart Abandonment
  { id: "10248298001201", name: "cart_discount_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "03 Jun 2026",
    body: "Still thinking it over {{1}}? Here's {{2}}% off to complete your order. Offer ends {{3}}.", footer: "Reply STOP to opt out",
    buttons: [{ type: "URL", text: "Claim offer" }, { type: "Quick Reply", text: "Not now" }] },
  { id: "10248298001202", name: "cart_free_shipping_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "03 Jun 2026",
    body: "{{1}}, your cart qualifies for free shipping today. Complete your order before the offer expires.", footer: "Reply STOP to opt out",
    buttons: [{ type: "URL", text: "Complete order" }] },

  // E-commerce · Price Drop
  { id: "10248298001301", name: "pricedrop_pct_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "02 Jun 2026",
    body: "Good news {{1}} — {{2}} just dropped {{3}}% in price. Grab it now before stock runs out.", footer: "Reply STOP to opt out",
    buttons: [{ type: "URL", text: "Buy now" }, { type: "Quick Reply", text: "Watch item" }] },
  { id: "10248298001302", name: "pricedrop_amount_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "02 Jun 2026",
    body: "{{1}}, the {{2}} on your wishlist is now ₹{{3}} cheaper. Buy now while the price lasts.", footer: "Reply STOP to opt out",
    buttons: [{ type: "URL", text: "Buy now" }] },

  // E-commerce · Back In Stock
  { id: "10248298001401", name: "backinstock_scarcity_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "01 Jun 2026",
    body: "{{1}}, the {{2}} you wanted is back — but only {{3}} left. Buy now before it sells out again.", footer: "Reply STOP to opt out",
    buttons: [{ type: "URL", text: "Buy now" }, { type: "Quick Reply", text: "Remind me" }] },
  { id: "10248298001402", name: "backinstock_popularity_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "01 Jun 2026",
    body: "Great news {{1}}! The popular {{2}} is back in stock. Thousands grabbed it last time — get yours now.", footer: "Reply STOP to opt out",
    buttons: [{ type: "URL", text: "Buy now" }] },

  // Coupon codes · Copy Code button. The code itself is supplied at send time;
  // `couponExample` is only the sample Meta reviews.
  { id: "10248299700201", name: "festive_coupon_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "19 Jun 2026",
    header: "Your festive offer is here",
    body: "Hi {{1}}, get {{2}} off your next order above ₹{{3}}. Copy the code below and apply it at checkout.", footer: "Reply STOP to opt out",
    buttons: [
      { type: "Copy Code", text: COPY_CODE_LABEL, couponExample: "FESTIVE20" },
      { type: "URL", text: "Shop now", url: "https://picomm.in/sale", urlType: "Static", clickTracking: true },
      { type: "Quick Reply", text: "Not interested" },
    ] },
  { id: "10248299700202", name: "loan_fee_waiver_coupon_v1", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "19 Jun 2026",
    body: "Hi {{1}}, apply for your {{2}} by {{3}} and pay no processing fee. Copy the code below and enter it in your application.", footer: "Reply STOP to opt out",
    buttons: [
      { type: "Copy Code", text: COPY_CODE_LABEL, couponExample: "ZEROFEE" },
      { type: "Quick Reply", text: "Talk to an expert" },
    ] },

  // Location header. The place itself is supplied at send time.
  { id: "10248299700301", name: "pickup_ready_location_v1", category: "Utility", language: "en", format: "LOCATION", status: "Approved", createdAt: "21 Dec 2026",
    body: "Hi {{1}}, your order {{2}} is ready for pickup. Tap the map above for directions to the store.", footer: "ACME Retail",
    buttons: [{ type: "Quick Reply", text: "I'm on my way" }, { type: "Quick Reply", text: "Pick up later" }] },
  { id: "10248299700302", name: "store_opening_location_v1", category: "Marketing", language: "en", format: "LOCATION", status: "Approved", createdAt: "21 Dec 2026",
    body: "Hi {{1}}, our new store opens on {{2}}. Drop by for a welcome gift, and tap the map above for directions.", footer: "Reply STOP to opt out",
    buttons: [{ type: "URL", text: "See opening offers", url: "https://picomm.in/store", urlType: "Static", clickTracking: true }] },

  // Labs · Approved templates (so a merchant scoped to the Labs WABA still
  // has something to pick from — Labs otherwise ships only draft/pending
  // seeds which the picker filters out).
  { id: "10248299700101", name: "labs_pilot_intro", category: "Utility", language: "en", format: "TEXT", status: "Approved", createdAt: "18 Jun 2026",
    body: "Hi {{1}}, welcome to the {{2}} pilot. We'll send updates from this number as your test moves forward.", footer: "ACME Labs",
    buttons: [{ type: "URL", text: "See what's next" }] },
  { id: "10248299700102", name: "labs_feedback_v1", category: "Utility", language: "en", format: "TEXT", status: "Approved", createdAt: "17 Jun 2026",
    body: "Hi {{1}}, quick 30-second question — how has {{2}} worked for you so far? Tap below to answer.", footer: "ACME Labs",
    buttons: [{ type: "Quick Reply", text: "Share feedback" }] },
  { id: "10248299700103", name: "labs_beta_reminder", category: "Marketing", language: "en", format: "TEXT", status: "Approved", createdAt: "16 Jun 2026",
    body: "{{1}}, your {{2}} beta window closes {{3}}. Any last thing you want us to fix before general availability?", footer: "ACME Labs" },
];

/**
 * Seed templates with `wabaId` populated from {@link bucketWabaId}. This is the
 * export every consumer reads. Callers scoping to the selected WABA should use
 * {@link templatesForWaba}; the global-by-id lookup path in
 * {@link file://./wa-outputs.ts} still walks the whole list because a run
 * knows its template by id regardless of which WABA the operator is currently
 * viewing.
 */
export const SEED_TEMPLATES: WaTemplate[] = RAW_SEED_TEMPLATES.map((t) => ({
  ...t,
  wabaId: bucketWabaId(t.name),
}));

/** Templates that live under a specific WABA. Cheap linear filter — the seed
 *  is small enough that memoization would be overkill. */
export function templatesForWaba(wabaId: string): WaTemplate[] {
  return SEED_TEMPLATES.filter((t) => t.wabaId === wabaId);
}

/** Replace {{1}}, {{2}}… with sample params (for the live preview). */
export function fillVariables(text: string, params: string[]): string {
  return text.replace(/\{\{(\d+)\}\}/g, (_m, n) => {
    const v = params[Number(n) - 1];
    return v && v.trim() ? v : `{{${n}}}`;
  });
}

/** How many distinct {{n}} variables a string references. */
export function variableCount(text: string): number {
  const set = new Set<string>();
  for (const m of text.matchAll(/\{\{(\d+)\}\}/g)) set.add(m[1]);
  return set.size;
}

/**
 * Meta's character + variable limits for message templates (the ones we enforce
 * and surface in the create form).
 */
export const TEMPLATE_LIMITS = {
  nameMax: 512,
  headerMax: 60,
  bodyMax: 1024,
  footerMax: 60,
  buttonTextMax: 40,
  /** Website (URL) button destination length. */
  buttonUrlMax: 2000,
  /** Phone Number button national-number length. */
  buttonPhoneMax: 20,
  /** Coupon code length, for both the review sample and the code sent. */
  couponCodeMax: 20,
  /** Header text supports at most one variable. */
  headerVarsMax: 1,
  /** Footer text supports no variables. */
  footerVarsMax: 0,
  /** Practical cap on body variables. */
  bodyVarsMax: 10,
} as const;

/** Meta rejects templates whose body starts or ends with a variable. */
export function bodyEdgeVariable(text: string): boolean {
  return /^\s*\{\{\s*\d+\s*\}\}/.test(text) || /\{\{\s*\d+\s*\}\}\s*$/.test(text);
}

/**
 * Meta rejects a body that has "too many variables for its length" — there must
 * be enough surrounding copy. We approximate it: the count of non-variable words
 * must be at least the number of distinct variables.
 */
export function bodyTooManyVariables(text: string): boolean {
  const vars = variableCount(text);
  if (vars === 0) return false;
  const fixedWords = text.replace(/\{\{\s*\d+\s*\}\}/g, " ").trim().split(/\s+/).filter(Boolean).length;
  return vars > fixedWords;
}

/** Why a coupon code can't be used, or null when it's fine. Shared by the
 *  template sample, the journey node and broadcasts. */
export function couponCodeError(code?: string): string | null {
  const c = code?.trim() ?? "";
  if (!c) return "Enter a coupon code.";
  if (c.length > TEMPLATE_LIMITS.couponCodeMax) return `Coupon codes can be at most ${TEMPLATE_LIMITS.couponCodeMax} characters.`;
  return null;
}

/** Required-field errors for the current buttons (missing text / URL / phone,
 *  plus Meta's "no two buttons may share the same text" rule). */
export function buttonFieldErrors(buttons: TemplateButton[]): string[] {
  const errors: string[] = [];
  buttons.forEach((b, i) => {
    const n = i + 1;
    if (!b.text.trim()) errors.push(`Button ${n}: add button text.`);
    if (b.type === "URL" && !b.url?.trim()) errors.push(`Button ${n}: add a website URL.`);
    if (b.type === "Phone Number" && !b.phone?.trim()) errors.push(`Button ${n}: add a phone number.`);
    if (b.type === "Link Flow" && !b.flowId?.trim()) errors.push(`Button ${n}: pick a Flow Form.`);
    if (b.type === "Copy Code" && couponCodeError(b.couponExample)) errors.push(`Button ${n}: add a sample coupon code.`);
  });
  // Duplicate button text (case-insensitive) — Meta blocks identical labels.
  const counts = new Map<string, number>();
  buttons.forEach((b) => {
    const t = b.text.trim().toLowerCase();
    if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
  });
  if ([...counts.values()].some((c) => c > 1)) {
    errors.push("Each button needs unique text — two buttons share the same label.");
  }
  return errors;
}

/** Per-button text indexes that duplicate another button's label (for inline flags). */
export function duplicateButtonIndexes(buttons: TemplateButton[]): Set<number> {
  const byText = new Map<string, number[]>();
  buttons.forEach((b, i) => {
    const t = b.text.trim().toLowerCase();
    if (!t) return;
    const arr = byText.get(t) ?? [];
    arr.push(i);
    byText.set(t, arr);
  });
  const dup = new Set<number>();
  for (const arr of byText.values()) if (arr.length > 1) arr.forEach((i) => dup.add(i));
  return dup;
}
