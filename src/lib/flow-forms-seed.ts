/**
 * Flow Forms — Pi Commerce's read-only mirror of Meta's WhatsApp Flows.
 *
 * A Flow is a structured form that opens inside WhatsApp: screens of input
 * components the customer fills in, submitted back to the business as a single
 * `interactive.nfm_reply` webhook carrying `response_json`. Flows are attached
 * either to a template message (a `FLOW` button) or to an interactive CTA sent
 * inside the 24-hour service window.
 *
 * Ownership model: Flows are authored in Meta's Flow Builder and live in the
 * WABA. Pi Commerce mirrors them read-only — we never create, edit or publish.
 * In production the list comes from GET /{waba_id}/flows and each Flow's screen
 * schema from GET /{flow_id}/assets. Unlike catalogs (Business-Portfolio owned,
 * assigned one-per-WABA), Flows are WABA-owned, so scoping matches
 * `templatesForWaba` rather than the catalog assignment map.
 *
 * Scope: static Flows only. A Flow with `data_api_version` set is
 * endpoint-powered — it calls the business server mid-flow for dynamic screens,
 * which needs an endpoint URL, an uploaded public key and RSA/AES request
 * encryption. None of that exists here, so every mirrored Flow has
 * `dataApiVersion: null` and the two endpoint-health statuses Meta can set
 * (BLOCKED, THROTTLED) are out of the status union.
 *
 * Terminology: Meta says "Flow"; we brand the surface "Flow Forms" because
 * `/whatsapp-flows` is already taken by Pi's own freeform conversation builder,
 * which is a different thing entirely.
 */

/* ------------------------------------------------------------------ */
/* Unions — Meta's own wire values, verbatim                           */
/* ------------------------------------------------------------------ */

/** Meta's Flow category enum (at least one required when creating a Flow). */
export type FlowFormCategory =
  | "SIGN_UP"
  | "SIGN_IN"
  | "APPOINTMENT_BOOKING"
  | "LEAD_GENERATION"
  | "CONTACT_US"
  | "CUSTOMER_SUPPORT"
  | "SURVEY"
  | "OTHER";

/**
 * Lifecycle states we mirror. Meta's full set also has BLOCKED and THROTTLED,
 * but both are endpoint-health states — unreachable for static Flows.
 *
 * Note PUBLISHED is terminal in Meta's model: a published Flow can never be
 * edited or deleted, only deprecated. That is why the library has no edit
 * affordance beyond a deep link out to Flow Builder.
 */
export type FlowFormStatus = "DRAFT" | "PUBLISHED" | "DEPRECATED";

/** Component types a static Flow screen can carry. */
export type FlowComponentType =
  | "TextInput"
  | "TextArea"
  | "Dropdown"
  | "DatePicker"
  | "CheckboxGroup"
  | "RadioButtonsGroup"
  | "OptIn"
  | "PhotoPicker"
  | "DocumentPicker"
  | "ChipsSelector"
  | "TextHeading"
  | "TextBody"
  | "Footer";

/** Components that render copy only — no `name`, nothing in `response_json`. */
type DisplayComponentType = "TextHeading" | "TextBody" | "Footer";

/* ------------------------------------------------------------------ */
/* Components and screens                                              */
/* ------------------------------------------------------------------ */

/**
 * An input component. `name` is the key it writes into `response_json`, which
 * makes it both the suffix of the workflow output variable this field produces
 * (`<serial>.flow.<name>`) and the slot a prefill mapping targets.
 */
export type FlowFieldComponent = {
  type: Exclude<FlowComponentType, DisplayComponentType>;
  name: string;
  label: string;
  required?: boolean;
  /** TextInput only — drives the keyboard and Meta's client-side validation. */
  inputType?: "text" | "number" | "email" | "phone" | "passcode";
  /** Dropdown / RadioButtonsGroup / CheckboxGroup / ChipsSelector. */
  options?: { id: string; title: string }[];
  /**
   * True when this field yields an ARRAY in `response_json` (multi-select).
   * Derived from `type`, but stored explicitly so the detail view and the
   * variable list can label it "list" without re-deriving every render.
   */
  multi?: boolean;
  /** Meta's caps: TextInput 80, TextArea 600. */
  maxLength?: number;
  /** PhotoPicker / DocumentPicker. */
  maxFiles?: number;
  helperText?: string;
  /**
   * Can be seeded from the sending message's `flow_action_payload.data`.
   * Only these appear in a node's Prefill mapping list.
   */
  prefillable?: boolean;
};

export type FlowDisplayComponent = {
  type: DisplayComponentType;
  text: string;
};

export type FlowComponent = FlowFieldComponent | FlowDisplayComponent;

export function isFlowField(c: FlowComponent): c is FlowFieldComponent {
  return (
    c.type !== "TextHeading" && c.type !== "TextBody" && c.type !== "Footer"
  );
}

export type FlowScreen = {
  /** SCREAMING_SNAKE, as in Meta's Flow JSON. */
  id: string;
  title: string;
  /**
   * Meta's `terminal: true`. A static Flow has exactly one — its Footer submit
   * is what produces the `nfm_reply` we branch on.
   */
  terminal?: boolean;
  components: FlowComponent[];
};

/* ------------------------------------------------------------------ */
/* The mirrored Flow                                                   */
/* ------------------------------------------------------------------ */

export type AvailableFlow = {
  flowId: string;
  name: string;
  /** Meta returns an array — a Flow can carry more than one category. */
  categories: FlowFormCategory[];
  status: FlowFormStatus;
  /** Flows are WABA-owned assets. */
  wabaId: string;
  /** Meta's own last-modified. */
  updatedAt: string;
  /** When Pi last mirrored this row. */
  syncedAt: string;
  /**
   * `null` ⇒ static. Endpoint-powered Flows are out of scope; the field exists
   * to document why every mirrored row is safe to send without a backend,
   * rather than silently omitting the distinction.
   */
  dataApiVersion: null;
  /** What `flow_action_payload.screen` targets by default. */
  entryScreenId: string;
  screens: FlowScreen[];
};

/* ------------------------------------------------------------------ */
/* Meta limits                                                         */
/* ------------------------------------------------------------------ */

/** Numbers from Meta's Flow JSON spec (Graph API v23+). */
export const META_FLOW_LIMITS = {
  /** Compiled Flow JSON ceiling. */
  flowJsonBytes: 10 * 1024 * 1024,
  /** Branches per routing model. */
  routingBranches: 10,
  textInput: 80,
  textArea: 600,
  /** Characters on a template's FLOW button label. */
  buttonLabel: 25,
  /** Characters on an interactive message's flow CTA. */
  ctaLabel: 30,
} as const;

export const FLOW_CATEGORIES: FlowFormCategory[] = [
  "SIGN_UP",
  "SIGN_IN",
  "APPOINTMENT_BOOKING",
  "LEAD_GENERATION",
  "CONTACT_US",
  "CUSTOMER_SUPPORT",
  "SURVEY",
  "OTHER",
];

/** Title-case labels for the SCREAMING_SNAKE category wire values. */
export const FLOW_CATEGORY_LABELS: Record<FlowFormCategory, string> = {
  SIGN_UP: "Sign up",
  SIGN_IN: "Sign in",
  APPOINTMENT_BOOKING: "Appointment booking",
  LEAD_GENERATION: "Lead generation",
  CONTACT_US: "Contact us",
  CUSTOMER_SUPPORT: "Customer support",
  SURVEY: "Survey",
  OTHER: "Other",
};

/** Friendly names for component types, for the detail view's field list. */
export const FLOW_COMPONENT_LABELS: Record<FlowComponentType, string> = {
  TextInput: "Text input",
  TextArea: "Paragraph",
  Dropdown: "Dropdown",
  DatePicker: "Date picker",
  CheckboxGroup: "Checkboxes",
  RadioButtonsGroup: "Radio buttons",
  OptIn: "Opt-in",
  PhotoPicker: "Photo upload",
  DocumentPicker: "Document upload",
  ChipsSelector: "Chips",
  TextHeading: "Heading",
  TextBody: "Body text",
  Footer: "Footer",
};

/* ------------------------------------------------------------------ */
/* Seed Flows                                                          */
/* ------------------------------------------------------------------ */

/**
 * WABA ids kept as string literals (not imports) for the same reason
 * `waba-templates.ts` does it — this file is read during module init and must
 * stay free of circular references with `waba-onboarding.ts`.
 */
const WABA_RETAIL_ID = "104882190034771";
const WABA_FINTECH_ID = "210094477120983";
const WABA_LABS_ID = "315221009887744";

export const SEED_FLOW_FORMS: AvailableFlow[] = [
  {
    flowId: "1284907361204857",
    name: "Personal Loan Eligibility",
    categories: ["LEAD_GENERATION"],
    status: "PUBLISHED",
    wabaId: WABA_FINTECH_ID,
    updatedAt: "2026-11-18T14:20:00+05:30",
    syncedAt: "2026-12-21T09:05:00+05:30",
    dataApiVersion: null,
    entryScreenId: "APPLICANT",
    screens: [
      {
        id: "APPLICANT",
        title: "About you",
        components: [
          { type: "TextHeading", text: "Check your eligibility" },
          {
            type: "TextInput",
            name: "full_name",
            label: "Full name",
            inputType: "text",
            required: true,
            maxLength: 80,
            prefillable: true,
          },
          {
            type: "TextInput",
            name: "monthly_income",
            label: "Monthly income (₹)",
            inputType: "number",
            required: true,
            maxLength: 80,
          },
          {
            type: "Dropdown",
            name: "employment_type",
            label: "Employment type",
            required: true,
            options: [
              { id: "salaried", title: "Salaried" },
              { id: "self_employed", title: "Self-employed" },
              { id: "business_owner", title: "Business owner" },
            ],
          },
          { type: "Footer", text: "Continue" },
        ],
      },
      {
        id: "CONSENT",
        title: "Confirm",
        terminal: true,
        components: [
          {
            type: "TextBody",
            text: "We'll run a soft credit check. This won't affect your score.",
          },
          {
            type: "Dropdown",
            name: "loan_amount",
            label: "Loan amount",
            required: true,
            options: [
              { id: "under_1l", title: "Under ₹1,00,000" },
              { id: "1l_5l", title: "₹1,00,000 – ₹5,00,000" },
              { id: "above_5l", title: "Above ₹5,00,000" },
            ],
          },
          {
            type: "OptIn",
            name: "credit_check_consent",
            label: "I consent to a soft credit check",
            required: true,
          },
          { type: "Footer", text: "Submit" },
        ],
      },
    ],
  },
  {
    flowId: "1284907361204858",
    name: "Book a Service Slot",
    categories: ["APPOINTMENT_BOOKING"],
    status: "PUBLISHED",
    wabaId: WABA_RETAIL_ID,
    updatedAt: "2026-12-02T11:40:00+05:30",
    syncedAt: "2026-12-21T09:05:00+05:30",
    dataApiVersion: null,
    entryScreenId: "SLOT",
    screens: [
      {
        id: "SLOT",
        title: "Pick a slot",
        terminal: true,
        components: [
          { type: "TextHeading", text: "When should we visit?" },
          {
            type: "DatePicker",
            name: "preferred_date",
            label: "Preferred date",
            required: true,
          },
          {
            type: "RadioButtonsGroup",
            name: "time_slot",
            label: "Time slot",
            required: true,
            options: [
              { id: "morning", title: "Morning (9am – 12pm)" },
              { id: "afternoon", title: "Afternoon (12pm – 4pm)" },
              { id: "evening", title: "Evening (4pm – 8pm)" },
            ],
          },
          {
            type: "TextInput",
            name: "pincode",
            label: "Service pincode",
            inputType: "number",
            required: true,
            maxLength: 80,
            prefillable: true,
          },
          {
            type: "TextArea",
            name: "notes",
            label: "Anything we should know?",
            maxLength: 600,
          },
          { type: "Footer", text: "Confirm booking" },
        ],
      },
    ],
  },
  {
    flowId: "1284907361204859",
    name: "Post-Delivery Feedback",
    categories: ["SURVEY", "CUSTOMER_SUPPORT"],
    status: "PUBLISHED",
    wabaId: WABA_RETAIL_ID,
    updatedAt: "2026-11-29T16:05:00+05:30",
    syncedAt: "2026-12-21T09:05:00+05:30",
    dataApiVersion: null,
    entryScreenId: "FEEDBACK",
    screens: [
      {
        id: "FEEDBACK",
        title: "How did we do?",
        terminal: true,
        components: [
          {
            type: "TextBody",
            text: "Your order arrived. Tell us how it went.",
          },
          {
            type: "RadioButtonsGroup",
            name: "rating",
            label: "Rate your delivery",
            required: true,
            options: [
              { id: "5", title: "Excellent" },
              { id: "4", title: "Good" },
              { id: "3", title: "Okay" },
              { id: "2", title: "Poor" },
              { id: "1", title: "Very poor" },
            ],
          },
          {
            type: "CheckboxGroup",
            name: "liked_most",
            label: "What worked well?",
            multi: true,
            options: [
              { id: "speed", title: "Delivery speed" },
              { id: "packaging", title: "Packaging" },
              { id: "agent", title: "Delivery agent" },
              { id: "tracking", title: "Order tracking" },
            ],
          },
          {
            type: "ChipsSelector",
            name: "improve_areas",
            label: "What could be better?",
            multi: true,
            options: [
              { id: "timing", title: "Timing" },
              { id: "communication", title: "Communication" },
              { id: "condition", title: "Item condition" },
            ],
          },
          {
            type: "TextArea",
            name: "comments",
            label: "Anything else?",
            maxLength: 600,
          },
          { type: "Footer", text: "Send feedback" },
        ],
      },
    ],
  },
  {
    flowId: "1284907361204860",
    name: "KYC Document Upload",
    categories: ["SIGN_UP"],
    status: "DRAFT",
    wabaId: WABA_LABS_ID,
    updatedAt: "2026-12-15T10:30:00+05:30",
    syncedAt: "2026-12-21T09:05:00+05:30",
    dataApiVersion: null,
    entryScreenId: "UPLOAD",
    screens: [
      {
        id: "UPLOAD",
        title: "Upload documents",
        terminal: true,
        components: [
          { type: "TextHeading", text: "Verify your identity" },
          {
            type: "Dropdown",
            name: "doc_type",
            label: "Document type",
            required: true,
            options: [
              { id: "pan", title: "PAN card" },
              { id: "aadhaar", title: "Aadhaar" },
              { id: "passport", title: "Passport" },
            ],
          },
          {
            type: "PhotoPicker",
            name: "doc_front",
            label: "Front of document",
            required: true,
            maxFiles: 1,
          },
          {
            type: "DocumentPicker",
            name: "address_proof",
            label: "Address proof",
            maxFiles: 2,
            helperText: "PDF or image, up to 2 files",
          },
          {
            type: "OptIn",
            name: "consent",
            label: "I confirm these documents are mine",
            required: true,
          },
          { type: "Footer", text: "Upload" },
        ],
      },
    ],
  },
  {
    flowId: "1284907361204861",
    name: "Contact Us (v1)",
    categories: ["CONTACT_US"],
    status: "DEPRECATED",
    wabaId: WABA_RETAIL_ID,
    updatedAt: "2026-06-11T12:00:00+05:30",
    syncedAt: "2026-12-21T09:05:00+05:30",
    dataApiVersion: null,
    entryScreenId: "CONTACT",
    screens: [
      {
        id: "CONTACT",
        title: "Get in touch",
        terminal: true,
        components: [
          {
            type: "Dropdown",
            name: "topic",
            label: "What's this about?",
            required: true,
            options: [
              { id: "order", title: "An order" },
              { id: "billing", title: "Billing" },
              { id: "other", title: "Something else" },
            ],
          },
          {
            type: "TextArea",
            name: "message",
            label: "Your message",
            required: true,
            maxLength: 600,
          },
          { type: "Footer", text: "Send" },
        ],
      },
    ],
  },
];

/* --------------------------------- Store --------------------------------- */

let flows: AvailableFlow[] = [...SEED_FLOW_FORMS];
type Listener = () => void;
const listeners = new Set<Listener>();

export function getFlowForms(): AvailableFlow[] {
  return flows;
}

export function subscribeFlowForms(l: Listener): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/**
 * Re-mirror from Meta. There is no real Graph call behind this yet, so it only
 * bumps `syncedAt` — enough for the library header to show a fresh timestamp
 * and prove the subscription wiring works end to end.
 */
export function resyncFlowForms(): void {
  const now = new Date().toISOString();
  flows = flows.map((f) => ({ ...f, syncedAt: now }));
  listeners.forEach((l) => l());
}

/* --------------------------------- Helpers -------------------------------- */

/**
 * Selectors take the live array as their first argument (the `productsBySet`
 * convention in catalog-seed) so they work against fetched data just as well as
 * the module seed.
 */
export function flowsForWaba(
  all: AvailableFlow[],
  wabaId: string,
): AvailableFlow[] {
  return all.filter((f) => f.wabaId === wabaId);
}

export function flowById(
  all: AvailableFlow[],
  id: string | null | undefined,
): AvailableFlow | null {
  if (!id) return null;
  return all.find((f) => f.flowId === id) ?? null;
}

/**
 * Flows a merchant can actually attach to a message. Draft Flows can only be
 * sent with `mode: "draft"` for testing, and a deprecated Flow refuses to open
 * — so both are excluded from every picker, the same contract the template
 * picker applies with `status === "Approved"`.
 */
export function selectableFlows(
  all: AvailableFlow[],
  wabaId: string,
): AvailableFlow[] {
  return flowsForWaba(all, wabaId).filter((f) => f.status === "PUBLISHED");
}

/** The screen whose submit produces the `nfm_reply`. */
export function terminalScreen(f: AvailableFlow): FlowScreen | undefined {
  return f.screens.find((s) => s.terminal);
}

/**
 * Every named input across every screen, in screen order, deduped by `name`.
 * One function serves both the prefill list (filtered to `prefillable`) and the
 * output-variable list, so the two can never drift apart.
 */
export function flowFields(
  f: AvailableFlow,
): Array<FlowFieldComponent & { screenId: string }> {
  const seen = new Set<string>();
  const out: Array<FlowFieldComponent & { screenId: string }> = [];
  for (const screen of f.screens) {
    for (const c of screen.components) {
      if (!isFlowField(c) || seen.has(c.name)) continue;
      seen.add(c.name);
      out.push({ ...c, screenId: screen.id });
    }
  }
  return out;
}

/** Fields that can be seeded from `flow_action_payload.data`. */
export function prefillableFields(
  f: AvailableFlow,
): Array<FlowFieldComponent & { screenId: string }> {
  return flowFields(f).filter((c) => c.prefillable);
}

/** Total named inputs — the "N fields" figure in the library table. */
export function flowFieldCount(f: AvailableFlow): number {
  return flowFields(f).length;
}

/** Deep link to this Flow in Meta's WhatsApp Manager. */
export function flowBuilderUrl(f: AvailableFlow): string {
  return `https://business.facebook.com/wa/manage/flows/${f.flowId}/`;
}
