/**
 * WhatsApp Freeform Workflows  -  types + in-memory store.
 *
 * A freeform workflow is a reusable, campaign-agnostic conversation flow used
 * inside WhatsApp's 24-hour customer-service window. Authored on a Campaign-
 * Builder-style canvas but with a limited palette:
 *
 *  - Message nodes (WhatsApp primitives)  -  Text, Image, Video, Document, List.
 *  Each optionally carries a Buttons block (Meta interactive buttons: either
 *  up to 3 Quick Replies OR one CTA URL button  -  Meta doesn't allow mixing).
 *  - Location nodes  -  Send location (coordinates only: Meta allows no caption
 *  or buttons) and Request location (body + WhatsApp's own "send location"
 *  button).
 *  - Logic nodes  -  API Call and Conditional. Rendered by the campaign
 *  WorkflowNode + configured by the campaign ConfigPanel so the two surfaces
 *  stay 1:1 with the main builder.
 *  - Structural  -  Start and End (locked, always present).
 *
 * There's no standalone "Buttons" or "CTA URL" node kind: per Meta's API those
 * are properties of the container message, not messages themselves.
 */

import { flowById, flowFields, getFlowForms } from "./flow-forms-seed";
import type { NodeOutput } from "./campaign-types";
import { locationFieldError, type WaLocationKey } from "./wa-location";

export type FreeformStatus = "draft" | "ready";

/** Kinds owned by the freeform builder (rendered by FreeformNode). Logic nodes
 *  (API, Conditional) come from the main campaign construct and use `type:
 *  "workflow"` in ReactFlow, so they don't appear here. */
export type FreeformNodeKind =
  | "start"
  | "end"
  | "text"
  | "image"
  | "video"
  | "document"
  | "list"
  | "location"
  | "location_request"
  | "product"
  | "product_list"
  | "delay";

export const FREEFORM_NODE_LABELS: Record<FreeformNodeKind, string> = {
  start: "Start",
  end: "End",
  text: "Text",
  image: "Image",
  video: "Video",
  document: "Document",
  list: "List",
  location: "Send location",
  location_request: "Request location",
  product: "Send product",
  product_list: "Send product list",
  delay: "Delay",
};

/** Serial prefix  -  matches the campaign-builder convention (text_1, list_2). */
export const FREEFORM_SERIAL_PREFIX: Record<FreeformNodeKind, string> = {
  start: "start",
  end: "end",
  text: "text",
  image: "image",
  video: "video",
  document: "document",
  list: "list",
  location: "location",
  location_request: "location_request",
  product: "product",
  product_list: "product_list",
  delay: "delay",
};

/* --------------------------------- Buttons --------------------------------- */

/** Meta interactive buttons come in two mutually-exclusive flavours:
 *  - "quick_reply"  -  up to 3 tap-to-reply buttons (label ≤20 chars).
 *  - "cta_url"  -  exactly one URL button (label ≤20 chars, valid URL).
 *  We model both as a single Buttons block with a `mode` toggle. */
export type ButtonsMode = "quick_reply" | "cta_url" | "flow";

export type QuickReplyButton = { id: string; label: string };
/** URL button.
 *  `clickTracking` mirrors the WhatsApp template shape: when true (default),
 *  Pi Commerce shortens the link through its tracking domain and logs every tap
 *  so a freeform step can advance on click. When explicitly false, the raw URL
 *  is dispatched and the step falls back to advancing on delivered. */
export type UrlButton = {
  id: string;
  label: string;
  url: string;
  clickTracking?: boolean;
};

/** Flow CTA. Meta sends this as `interactive.type: "flow"` with a single
 *  `flow_cta` label — so it is a message *mode*, not an extra button: a message
 *  carries exactly one `interactive.type`, which is why a Flow CTA can never
 *  sit alongside quick replies or a URL button. */
export type FlowCtaButton = {
  id: string;
  label: string;
  /** The mirrored Flow Form this opens (see flow-forms-seed). */
  flowId?: string;
  /** `flow_action_payload.screen`; defaults to the Flow's entry screen. */
  flowScreenId?: string;
};

export type ButtonsBlock =
  | { mode: "quick_reply"; buttons: QuickReplyButton[] }
  | { mode: "cta_url"; button: UrlButton }
  | { mode: "flow"; button: FlowCtaButton };

/** Meta limits  -  single source of truth referenced by config panel + validation. */
export const META_LIMITS = {
  textBody: 1024, // interactive text body (with buttons)
  captionBody: 1024, // image / video / document body/caption
  listHeader: 60, // list header text (optional)
  listBody: 4096, // list body text (required)
  listFooter: 60, // list footer text (optional)
  listButtonLabel: 20, // Meta interactive list button label
  listMaxRows: 10,
  listRowTitle: 24,
  listRowDescription: 72,
  buttonLabel: 20, // Meta button label limit (both quick reply & CTA)
  maxQuickReplyButtons: 3,
  locationRequestBody: 1024, // location_request_message body text
  flowCtaLabel: 30, // Meta advises <=30 chars, no emoji, on a Flow CTA
} as const;

/* -------------------------------- Node config ------------------------------- */

/** Per-kind config. All fields optional in Draft; validation promotes to Ready. */
export type FreeformNodeConfig = {
  // Text
  text?: string;

  // Media (image / video / document)
  mediaSource?: "url" | "upload";
  mediaUrl?: string;
  mediaFileName?: string; // display name for upload / document
  mediaBlobUrl?: string; // transient URL.createObjectURL for uploaded file preview
  caption?: string;

  // List
  header?: string;
  body?: string;
  footer?: string;
  buttonLabel?: string;
  rows?: Array<{ id: string; title: string; description?: string }>;

  // Optional Buttons block  -  Text and all media nodes may attach one.
  buttonsBlock?: ButtonsBlock;

  // Catalog message types (interactive type `product` and `product_list`).
  // Both message types reuse `body` / `header` / `footer` from the list fields
  // above because Meta's interactive spec maps SPM `body.text` and MPM
  // `body.text`, `header.text`, `footer.text` to the same shape.
  productRetailerId?: string; // SPM — picks a single catalog item by retailer_id
  productSetId?: string; // MPM — picks a product set (list of items)

  // Send location. Request location reuses `body` above. Values are strings
  // because a field can hold a fixed value or a {{variable}}.
  latitude?: string;
  longitude?: string;
  locationName?: string;
  locationAddress?: string;

  // Delay (pure control flow, no message out). The runtime pauses the lead's
  // position in the workflow for `delayValue` of `delayUnit` before firing the
  // next downstream node. Not a message, so no WhatsApp send happens.
  delayValue?: number;
  delayUnit?: "minutes" | "hours" | "days";
};

/** Serialised graph  -  plain JSON so the store round-trips without ReactFlow types. */
export type FreeformNodeRecord = {
  id: string;
  type: "freeform" | "workflow";
  position: { x: number; y: number };
  data: {
    kind: FreeformNodeKind | "apiToolCall" | "conditional";
    title: string;
    description?: string;
    serial?: string;
    locked?: boolean;
    valid?: boolean;
    error?: string;
    /** Logic nodes only: the branch handles drawn on the canvas. */
    outputs?: NodeOutput[];
    config?: FreeformNodeConfig | Record<string, unknown>;
  };
};
export type FreeformEdgeRecord = {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
};

export type FreeformWorkflowRow = {
  id: string;
  name: string;
  description?: string;
  status: FreeformStatus;
  lastModified: string;
  createdAt: string;
  usedInCampaigns: number;
  /** Persisted graph the builder round-trips via Save and the campaign-side
   *  WhatsApp Freeform Workflow node reads to extract `{{}}` placeholders and
   *  render the read-only preview modal. */
  nodes: FreeformNodeRecord[];
  edges: FreeformEdgeRecord[];
  /** True once at least one campaign Run has been created referencing this
   *  workflow. Locked workflows are read-only in the builder and can only be
   *  cloned to iterate. Analytics is only available on locked workflows. */
  locked?: boolean;
  /** ISO timestamp when the workflow was locked (first run created). Displayed
   *  on the top bar's locked banner. */
  lockedAt?: string;
};

/* --------------------------------- Seed data --------------------------------- */

/** A small pre-configured example graph  -  greeting Text + slot picker List  -
 *  so the campaign-side preview modal and variable mapping have something to
 *  render out of the box against the ready seed workflows. */
const EXAMPLE_TESTDRIVE_NODES: FreeformNodeRecord[] = [
  {
    id: "start",
    type: "freeform",
    position: { x: 0, y: 60 },
    data: { kind: "start", title: "Start", locked: true, valid: true },
  },
  {
    id: "n_text_1",
    type: "freeform",
    position: { x: 240, y: 60 },
    data: {
      kind: "text",
      title: "Greet",
      serial: "text_1",
      valid: true,
      config: {
        text: "Hi {{name}}, thanks for your interest in the {{model}}. Are you looking to book a test drive?",
        buttonsBlock: {
          mode: "quick_reply",
          buttons: [
            { id: "yes", label: "Yes" },
            { id: "not_now", label: "Not now" },
          ],
        },
      },
    },
  },
  {
    id: "n_list_1",
    type: "freeform",
    position: { x: 560, y: 60 },
    data: {
      kind: "list",
      title: "Pick slot",
      serial: "list_1",
      valid: true,
      config: {
        header: "Available slots",
        body: "Pick a time slot at {{dealership}} for your test drive on {{preferred_date}}.",
        footer: "Slots update every 15 minutes.",
        buttonLabel: "Choose",
        rows: [
          { id: "r_am", title: "10 AM - 12 PM", description: "Morning" },
          { id: "r_noon", title: "12 PM - 2 PM", description: "Noon" },
          { id: "r_pm", title: "4 PM - 6 PM", description: "Afternoon" },
        ],
      },
    },
  },
  {
    id: "end",
    type: "freeform",
    position: { x: 880, y: 60 },
    data: { kind: "end", title: "End", locked: true, valid: true },
  },
];
const EXAMPLE_TESTDRIVE_EDGES: FreeformEdgeRecord[] = [
  { id: "e1", source: "start", target: "n_text_1" },
  { id: "e2", source: "n_text_1", target: "n_list_1", sourceHandle: "btn_yes" },
  { id: "e3", source: "n_text_1", target: "end", sourceHandle: "btn_not_now" },
  { id: "e4", source: "n_list_1", target: "end", sourceHandle: "row_r_am" },
  { id: "e5", source: "n_list_1", target: "end", sourceHandle: "row_r_noon" },
  { id: "e6", source: "n_list_1", target: "end", sourceHandle: "row_r_pm" },
];

/**
 * A conversational flow that hands off to a Flow Form.
 *
 * The contrast with the test-drive example above is the point: that one asks
 * for a slot with a List, which is fine for three options and nothing else.
 * This one greets in chat, then opens "Book a Service Slot" — a real form with
 * a date picker, a pincode and free-text notes — because the ask is richer than
 * a list can carry. Chat for the conversation, a Flow Form for the data entry.
 */
const EXAMPLE_SERVICE_NODES: FreeformNodeRecord[] = [
  {
    id: "start",
    type: "freeform",
    position: { x: 0, y: 60 },
    data: { kind: "start", title: "Start", locked: true, valid: true },
  },
  {
    id: "n_text_1",
    type: "freeform",
    position: { x: 240, y: 60 },
    data: {
      kind: "text",
      title: "Greet",
      serial: "text_1",
      valid: true,
      config: {
        text: "Hi {{name}}, your {{appliance}} is due for a service visit. Want to book a slot now?",
        buttonsBlock: {
          mode: "quick_reply",
          buttons: [
            { id: "book", label: "Book a slot" },
            { id: "later", label: "Maybe later" },
          ],
        },
      },
    },
  },
  {
    id: "n_flow_1",
    type: "freeform",
    position: { x: 560, y: 60 },
    data: {
      kind: "text",
      title: "Service slot form",
      serial: "text_2",
      valid: true,
      config: {
        text: "Great. Tap below to pick a date and time — it takes under a minute.",
        buttonsBlock: {
          mode: "flow",
          button: {
            id: "slot_form",
            label: "Pick a slot",
            flowId: "1284907361204858",
            flowScreenId: "SLOT",
          },
        },
      },
    },
  },
  {
    id: "end",
    type: "freeform",
    position: { x: 880, y: 60 },
    data: { kind: "end", title: "End", locked: true, valid: true },
  },
];
const EXAMPLE_SERVICE_EDGES: FreeformEdgeRecord[] = [
  { id: "e1", source: "start", target: "n_text_1" },
  {
    id: "e2",
    source: "n_text_1",
    target: "n_flow_1",
    sourceHandle: "btn_book",
  },
  { id: "e3", source: "n_text_1", target: "end", sourceHandle: "btn_later" },
  {
    id: "e4",
    source: "n_flow_1",
    target: "end",
    sourceHandle: "btn_slot_form",
  },
];

/**
 * Nearest store: ask for the customer's location, look up the closest store
 * with it, then send that store back as a location. The last step reads the
 * API node's outputs directly, so nothing needs mapping in the journey.
 */
const EXAMPLE_STORE_NODES: FreeformNodeRecord[] = [
  {
    id: "start",
    type: "freeform",
    position: { x: 0, y: 60 },
    data: { kind: "start", title: "Start", locked: true, valid: true },
  },
  {
    id: "n_locreq_1",
    type: "freeform",
    position: { x: 200, y: 0 },
    data: {
      kind: "location_request",
      title: "Ask for location",
      serial: "location_request_1",
      valid: true,
      config: {
        body: "Hi {{name}}, share your location and we'll find the store closest to you.",
      },
    },
  },
  {
    id: "n_api_1",
    type: "workflow",
    position: { x: 540, y: 0 },
    data: {
      kind: "apiToolCall",
      title: "Find nearest store",
      serial: "api_1",
      valid: true,
      outputs: [
        { id: "success", label: "Success", kind: "outcome" },
        { id: "timeout", label: "Timeout", kind: "outcome" },
        { id: "failure", label: "Failure", kind: "outcome" },
      ],
      config: {
        apiTool: "store_locator",
        apiInputMap: [
          { v: "lat", def: "location_request_1.latitude", mode: "variable" },
          { v: "lng", def: "location_request_1.longitude", mode: "variable" },
        ],
      },
    },
  },
  {
    id: "n_loc_1",
    type: "freeform",
    position: { x: 880, y: -40 },
    data: {
      kind: "location",
      title: "Send store",
      serial: "location_1",
      valid: true,
      config: {
        latitude: "{{api_1.store_latitude}}",
        longitude: "{{api_1.store_longitude}}",
        locationName: "{{api_1.store_name}}",
        locationAddress: "{{api_1.store_address}}",
      },
    },
  },
  {
    id: "n_text_1",
    type: "freeform",
    position: { x: 880, y: 260 },
    data: {
      kind: "text",
      title: "Fallback",
      serial: "text_1",
      valid: true,
      config: {
        text: "Thanks for your message. Our team will get back to you with store details shortly.",
      },
    },
  },
  {
    id: "end",
    type: "freeform",
    position: { x: 1220, y: 120 },
    data: { kind: "end", title: "End", locked: true, valid: true },
  },
];
const EXAMPLE_STORE_EDGES: FreeformEdgeRecord[] = [
  { id: "e1", source: "start", target: "n_locreq_1" },
  {
    id: "e2",
    source: "n_locreq_1",
    target: "n_api_1",
    sourceHandle: "location_shared",
  },
  {
    id: "e3",
    source: "n_locreq_1",
    target: "n_text_1",
    sourceHandle: "text_reply_received",
  },
  { id: "e4", source: "n_api_1", target: "n_loc_1", sourceHandle: "success" },
  { id: "e5", source: "n_api_1", target: "n_text_1", sourceHandle: "timeout" },
  { id: "e6", source: "n_api_1", target: "n_text_1", sourceHandle: "failure" },
  { id: "e7", source: "n_loc_1", target: "end" },
  { id: "e8", source: "n_text_1", target: "end" },
];

export const SEED_FREEFORM_WORKFLOWS: FreeformWorkflowRow[] = [
  {
    id: "ff_nearest_store",
    name: "Nearest Store Finder",
    description:
      "Ask for the customer's location, then send the closest store.",
    status: "ready",
    lastModified: "2026-12-21T16:40:00+05:30",
    createdAt: "2026-12-21T15:10:00+05:30",
    usedInCampaigns: 0,
    nodes: EXAMPLE_STORE_NODES,
    edges: EXAMPLE_STORE_EDGES,
  },
  {
    id: "ff_service_slot_booking",
    name: "Service Visit Booking",
    description:
      "Greet in chat, then collect the visit details in a Flow Form.",
    status: "ready",
    lastModified: "2026-12-19T11:20:00+05:30",
    createdAt: "2026-12-05T10:00:00+05:30",
    usedInCampaigns: 0,
    nodes: EXAMPLE_SERVICE_NODES,
    edges: EXAMPLE_SERVICE_EDGES,
  },
  {
    id: "ff_pre_book_test_drive",
    name: "Pre-book & Test Drive Interest",
    description:
      "Post-broadcast follow-up: capture interest, offer callback or slot booking.",
    status: "ready",
    lastModified: "2026-08-05T14:22:00Z",
    createdAt: "2026-07-18T09:10:00Z",
    usedInCampaigns: 3,
    nodes: EXAMPLE_TESTDRIVE_NODES,
    edges: EXAMPLE_TESTDRIVE_EDGES,
    // Seeded as locked so the demo shows the "used in a live campaign run"
    // state out of the box: builder is read-only, badge appears in the table,
    // and this workflow is eligible for the Channel Analytics workflow picker.
    locked: true,
    lockedAt: "2026-07-20T10:00:00Z",
  },
  {
    id: "ff_callback_slot_picker",
    name: "Callback Slot Picker",
    description: "Present available time slots, capture selection.",
    status: "ready",
    lastModified: "2026-08-01T11:05:00Z",
    createdAt: "2026-07-22T15:30:00Z",
    usedInCampaigns: 1,
    nodes: [
      {
        id: "start",
        type: "freeform",
        position: { x: 0, y: 60 },
        data: { kind: "start", title: "Start", locked: true, valid: true },
      },
      {
        id: "n_list_1",
        type: "freeform",
        position: { x: 240, y: 60 },
        data: {
          kind: "list",
          title: "Slot picker",
          serial: "list_1",
          valid: true,
          config: {
            body: "Hi {{name}}, when should our team call you back?",
            buttonLabel: "Choose",
            rows: [
              {
                id: "r_morning",
                title: "Tomorrow morning",
                description: "9 AM - 12 PM",
              },
              {
                id: "r_afternoon",
                title: "Tomorrow afternoon",
                description: "1 PM - 4 PM",
              },
              {
                id: "r_evening",
                title: "Tomorrow evening",
                description: "5 PM - 8 PM",
              },
            ],
          },
        },
      },
      {
        id: "end",
        type: "freeform",
        position: { x: 560, y: 60 },
        data: { kind: "end", title: "End", locked: true, valid: true },
      },
    ],
    edges: [
      { id: "e1", source: "start", target: "n_list_1" },
      {
        id: "e2",
        source: "n_list_1",
        target: "end",
        sourceHandle: "row_r_morning",
      },
      {
        id: "e3",
        source: "n_list_1",
        target: "end",
        sourceHandle: "row_r_afternoon",
      },
      {
        id: "e4",
        source: "n_list_1",
        target: "end",
        sourceHandle: "row_r_evening",
      },
    ],
  },
  {
    id: "ff_kyc_document_upload",
    name: "KYC Document Upload",
    description: "Ask for PAN, Aadhaar, address proof  -  post to KYC API.",
    status: "draft",
    lastModified: "2026-08-07T08:00:00Z",
    createdAt: "2026-08-06T18:45:00Z",
    usedInCampaigns: 0,
    nodes: [],
    edges: [],
  },
];

/* --------------------------------- Store --------------------------------- */

let workflows: FreeformWorkflowRow[] = [...SEED_FREEFORM_WORKFLOWS];
type Listener = () => void;
const listeners = new Set<Listener>();

export function getFreeformWorkflows(): FreeformWorkflowRow[] {
  return workflows;
}

export function getFreeformWorkflow(
  id: string,
): FreeformWorkflowRow | undefined {
  return workflows.find((w) => w.id === id);
}

export function createFreeformWorkflow(input: {
  name: string;
  description?: string;
}): FreeformWorkflowRow {
  const now = new Date().toISOString();
  const row: FreeformWorkflowRow = {
    id: `ff_${Math.random().toString(36).slice(2, 10)}`,
    name: input.name.trim(),
    description: input.description?.trim() || undefined,
    status: "draft",
    lastModified: now,
    createdAt: now,
    usedInCampaigns: 0,
    nodes: [],
    edges: [],
  };
  workflows = [row, ...workflows];
  listeners.forEach((l) => l());
  return row;
}

/** Persist an in-progress graph + updated status. Called by the builder's Save
 *  handler. Preserves createdAt but bumps lastModified. */
export function saveFreeformWorkflow(
  id: string,
  patch: {
    name?: string;
    description?: string;
    status?: FreeformStatus;
    nodes?: FreeformNodeRecord[];
    edges?: FreeformEdgeRecord[];
  },
): void {
  workflows = workflows.map((w) => {
    if (w.id !== id) return w;
    // Locked workflows are immutable — a caller reaching here is a bug (the
    // builder gates Save behind the same lock check), but we still short-circuit
    // to keep the store honest.
    if (w.locked) return w;
    return {
      ...w,
      ...patch,
      lastModified: new Date().toISOString(),
    };
  });
  listeners.forEach((l) => l());
}

/**
 * Delete a workflow. v1 rule: only Draft workflows can be deleted. Ready and
 * Locked rows show no delete affordance in the table, but we still guard here
 * so a rogue caller can't wipe protected data.
 */
export function deleteFreeformWorkflow(id: string): void {
  const target = workflows.find((w) => w.id === id);
  if (!target || target.status !== "draft" || target.locked) return;
  workflows = workflows.filter((w) => w.id !== id);
  listeners.forEach((l) => l());
}

/**
 * Freeze a workflow. Called by campaign Run creation when the campaign version
 * references this workflow. Idempotent: locking an already-locked workflow is
 * a no-op (preserves the original `lockedAt` timestamp).
 */
export function lockFreeformWorkflow(id: string): void {
  workflows = workflows.map((w) =>
    w.id === id && !w.locked
      ? { ...w, locked: true, lockedAt: new Date().toISOString() }
      : w,
  );
  listeners.forEach((l) => l());
}

export function subscribeFreeformWorkflows(l: Listener): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/* --------------------------------- Helpers --------------------------------- */

/** All source-handle ids a freeform message node exposes. Used by the canvas to
 *  enforce "every branch must be wired"  -  an unwired button/row is treated as
 *  an incomplete configuration and blocks the workflow from going Ready. */
export function getBranchOutputs(
  kind: FreeformNodeKind,
  cfg: FreeformNodeConfig | undefined,
): Array<{ id: string; label: string }> {
  const out: Array<{ id: string; label: string }> = [];
  if (!cfg) return out;
  if (kind === "list" && cfg.rows?.length) {
    for (const r of cfg.rows)
      out.push({ id: `row_${r.id}`, label: r.title || "Untitled" });
  }
  if (cfg.buttonsBlock) {
    if (cfg.buttonsBlock.mode === "quick_reply") {
      for (const b of cfg.buttonsBlock.buttons)
        out.push({ id: `btn_${b.id}`, label: b.label || "Untitled" });
    } else if (cfg.buttonsBlock.mode === "cta_url") {
      const b = cfg.buttonsBlock.button;
      out.push({ id: `btn_${b.id}`, label: b.label || "URL" });
    } else {
      // Flow CTA. The handle hangs off the button, exactly like a quick reply
      // or a URL CTA — the lead taps it, fills the form, and the submission
      // (Meta's `nfm_reply`) is what advances the step. Deliberately NOT the
      // catalog node's named-branch pair: a catalog message has no button to
      // carry a handle, which is the only reason that node names its branches.
      const b = cfg.buttonsBlock.button;
      out.push({ id: `btn_${b.id}`, label: b.label || "Open form" });
    }
  }
  // The customer either taps "send location" or types something instead. Both
  // must be wired so neither reply strands the lead.
  if (kind === "location_request") {
    out.push({ id: "location_shared", label: "Location shared" });
    out.push({ id: "text_reply_received", label: "Text reply received" });
  }
  // Catalog message types expose two explicit branches instead of relying on
  // the shell's default source handle. "Cart sent" fires when Meta's `order`
  // webhook arrives; "Text reply received" fires on any inbound text (no
  // cart). Both are wiring-mandatory so an author cannot silently drop either
  // signal. Per-product routing lives on a downstream Conditional node
  // branching on `order_items` and `order_total`  -  since a cart can contain
  // many SKUs, per-SKU branches on this node would need parallel fan-out
  // which freeform does not model. Timeout as an explicit branch is deferred.
  if (kind === "product" || kind === "product_list") {
    out.push({ id: "cart_sent", label: "Cart sent" });
    out.push({ id: "text_reply_received", label: "Text reply received" });
  }
  return out;
}

/** A field holding exactly one variable: a `{{name}}` mapped in the journey, or
 *  an earlier step's output such as `{{api_1.store_latitude}}`. */
const SINGLE_VARIABLE_RE =
  /^\{\{\s*(?:[a-zA-Z_]+|[a-zA-Z_]\w*(?:\.\w+)+)\s*\}\}$/;

/** Fixed coordinates are range-checked; a variable is only known at send time. */
export function coordinateFieldError(
  key: Extract<WaLocationKey, "latitude" | "longitude">,
  value: string | undefined,
): string | null {
  const v = value?.trim() ?? "";
  if (SINGLE_VARIABLE_RE.test(v)) return null;
  if (v.includes("{") || v.includes("}"))
    return `${key === "latitude" ? "Latitude" : "Longitude"} must be one number or one {{variable}}`;
  return locationFieldError(key, v);
}

/** Compute validity + error for a given kind + config. Used by the config panel
 *  every edit and by the canvas to derive the ready/draft workflow status. */
export function validateFreeformNode(
  kind: FreeformNodeKind,
  cfg: FreeformNodeConfig | undefined,
): { valid: boolean; error?: string } {
  const c = cfg ?? {};
  const buttonsErr = validateButtons(c.buttonsBlock);
  if (buttonsErr) return { valid: false, error: buttonsErr };

  switch (kind) {
    case "start":
    case "end":
      return { valid: true };
    case "text":
      if (!c.text?.trim()) return { valid: false, error: "Add message text" };
      if (c.text.length > META_LIMITS.textBody)
        return {
          valid: false,
          error: `Text exceeds ${META_LIMITS.textBody} chars`,
        };
      return { valid: true };
    case "image":
    case "video":
    case "document":
      if (!c.mediaSource) return { valid: false, error: "Choose media source" };
      if (c.mediaSource === "url" && !c.mediaUrl?.trim())
        return { valid: false, error: "Add media URL" };
      if (c.mediaSource === "upload" && !c.mediaFileName?.trim())
        return { valid: false, error: "Upload a file" };
      if (!c.caption?.trim())
        return { valid: false, error: "Caption is required" };
      if (c.caption.length > META_LIMITS.captionBody)
        return {
          valid: false,
          error: `Caption exceeds ${META_LIMITS.captionBody} chars`,
        };
      return { valid: true };
    case "list":
      if (!c.body?.trim()) return { valid: false, error: "Body is required" };
      if (c.body.length > META_LIMITS.listBody)
        return {
          valid: false,
          error: `Body exceeds ${META_LIMITS.listBody} chars`,
        };
      if ((c.header?.length ?? 0) > META_LIMITS.listHeader)
        return {
          valid: false,
          error: `Header exceeds ${META_LIMITS.listHeader} chars`,
        };
      if ((c.footer?.length ?? 0) > META_LIMITS.listFooter)
        return {
          valid: false,
          error: `Footer exceeds ${META_LIMITS.listFooter} chars`,
        };
      if (!c.buttonLabel?.trim())
        return { valid: false, error: "List button label is required" };
      if (c.buttonLabel.length > META_LIMITS.listButtonLabel)
        return {
          valid: false,
          error: `Button label exceeds ${META_LIMITS.listButtonLabel} chars`,
        };
      if (!c.rows?.length)
        return { valid: false, error: "Add at least one row" };
      if (c.rows.length > META_LIMITS.listMaxRows)
        return { valid: false, error: `Max ${META_LIMITS.listMaxRows} rows` };
      for (const r of c.rows) {
        if (!r.title.trim())
          return { valid: false, error: "Every row needs a title" };
        if (r.title.length > META_LIMITS.listRowTitle)
          return {
            valid: false,
            error: `Row title exceeds ${META_LIMITS.listRowTitle} chars`,
          };
        if ((r.description?.length ?? 0) > META_LIMITS.listRowDescription)
          return {
            valid: false,
            error: `Row description exceeds ${META_LIMITS.listRowDescription} chars`,
          };
      }
      return { valid: true };
    case "location": {
      const error =
        coordinateFieldError("latitude", c.latitude) ??
        coordinateFieldError("longitude", c.longitude);
      return error ? { valid: false, error } : { valid: true };
    }
    case "location_request":
      if (!c.body?.trim()) return { valid: false, error: "Body is required" };
      if (c.body.length > META_LIMITS.locationRequestBody)
        return {
          valid: false,
          error: `Body exceeds ${META_LIMITS.locationRequestBody} chars`,
        };
      return { valid: true };
    case "product":
      if (!c.productRetailerId?.trim())
        return { valid: false, error: "Pick a catalog item" };
      if ((c.body?.length ?? 0) > META_LIMITS.textBody)
        return {
          valid: false,
          error: `Body exceeds ${META_LIMITS.textBody} chars`,
        };
      return { valid: true };
    case "product_list":
      if (!c.productSetId?.trim())
        return { valid: false, error: "Pick a product set" };
      if (!c.body?.trim()) return { valid: false, error: "Body is required" };
      if (c.body.length > META_LIMITS.listBody)
        return {
          valid: false,
          error: `Body exceeds ${META_LIMITS.listBody} chars`,
        };
      if ((c.header?.length ?? 0) > META_LIMITS.listHeader)
        return {
          valid: false,
          error: `Header exceeds ${META_LIMITS.listHeader} chars`,
        };
      if ((c.footer?.length ?? 0) > META_LIMITS.listFooter)
        return {
          valid: false,
          error: `Footer exceeds ${META_LIMITS.listFooter} chars`,
        };
      return { valid: true };
    case "delay":
      if (!c.delayValue || c.delayValue <= 0)
        return { valid: false, error: "Delay must be greater than 0" };
      if (!c.delayUnit) return { valid: false, error: "Pick a delay unit" };
      return { valid: true };
  }
}

/**
 * Freeform disposition variables  -  the only variables a Conditional node inside
 * a freeform workflow can branch on. Deliberately narrow: this workflow runs in
 * isolation from the campaign audience/schema, and its only observable outputs
 * are the interactions the lead had with the message nodes above it.
 *
 *  - Text / Media with quick replies > `<serial>.button`  (value = clicked label)
 *  - Text / Media with CTA URL  > `<serial>.opened`  (bool)
 *  - List  > `<serial>.selected` (value = row title)
 *  - Request location  > `<serial>.latitude`, `.longitude` (always sent) and
 *    `.name`, `.address` (only when the customer picks a named place)
 *  - Any message node  > `<serial>.replied`  (bool, timeout gates)
 *
 *  - Catalog SPM / MPM  -  Meta does NOT emit a per-tap event. The only signal
 *    is a `cart`-shape inbound (webhook event `order`) when the buyer sends
 *    their cart back. So catalog nodes expose:
 *      `<serial>.replied`      (bool  -  any inbound text / cart)
 *      `<serial>.ordered`      (bool  -  true when inbound is an order webhook)
 *      `<serial>.order_items`  (array of {retailer_id, quantity, item_price, currency})
 *      `<serial>.order_total`  (number  -  sum of item_price * quantity)
 *
 * API node outputs come from the tool schema and are handled by the campaign's
 * own `deriveNodeOutcomeVariables` (which our canvas composes with these).
 */
export function deriveFreeformOutcomes(
  nodes: Array<{
    id: string;
    data: {
      kind: string;
      title?: string;
      serial?: string;
      config?: FreeformNodeConfig;
    };
  }>,
): { key: string; source: string }[] {
  const vars: { key: string; source: string }[] = [];
  const push = (key: string, source: string) => vars.push({ key, source });
  for (const n of nodes) {
    const { kind, title, serial, config } = n.data;
    if (!serial) continue;
    if (
      kind !== "text" &&
      kind !== "image" &&
      kind !== "video" &&
      kind !== "document" &&
      kind !== "list" &&
      kind !== "location" &&
      kind !== "location_request" &&
      kind !== "product" &&
      kind !== "product_list"
    )
      continue;
    const source = serial || title || kind;
    push(`${serial}.replied`, source);
    // A Flow CTA's signal is the submitted payload, not a tap — every named
    // input in the Flow becomes an addressable variable downstream.
    if (config?.buttonsBlock?.mode === "flow") {
      const flow = flowById(getFlowForms(), config.buttonsBlock.button.flowId);
      if (flow) {
        for (const f of flowFields(flow))
          push(`${serial}.flow.${f.name}`, source);
      }
      continue;
    }
    if (kind === "list") {
      if (config?.rows?.length) push(`${serial}.selected`, source);
    } else if (kind === "location_request") {
      push(`${serial}.latitude`, source);
      push(`${serial}.longitude`, source);
      push(`${serial}.name`, source);
      push(`${serial}.address`, source);
    } else if (kind === "product" || kind === "product_list") {
      // Meta webhook `order` fires when the buyer sends a cart back. Items
      // are an array even from an SPM (buyer can bump quantity in-cart).
      push(`${serial}.ordered`, source);
      push(`${serial}.order_items`, source);
      push(`${serial}.order_total`, source);
    } else if (
      config?.buttonsBlock?.mode === "quick_reply" &&
      config.buttonsBlock.buttons.length
    ) {
      push(`${serial}.button`, source);
    } else if (config?.buttonsBlock?.mode === "cta_url") {
      push(`${serial}.opened`, source);
    }
  }
  const seen = new Set<string>();
  return vars.filter((v) =>
    seen.has(v.key) ? false : (seen.add(v.key), true),
  );
}

/* --------------------------- Placeholder scan --------------------------- */

/** A single `{{var}}` occurrence inside a freeform workflow  -  location tracked
 *  so the campaign-side mapping UI can tell the author *where* the variable
 *  came from (e.g. "text_1 · body" or "list_1 · row 'Morning' description"). */
export type FreeformPlaceholderLocation = {
  nodeId: string;
  nodeSerial: string;
  nodeTitle: string;
  part: string; // human label for the field
};
export type FreeformPlaceholder = {
  key: string; // the raw variable name inside {{ }}
  locations: FreeformPlaceholderLocation[];
};

// v1: variables inside `{{}}` are letters + underscore only. Tighter than the
// broader `[a-zA-Z0-9_.]+` we started with; dot-notation and digits inside
// placeholders are deferred. Digits still land in internal disposition names
// (e.g. `text_1.button`) but those don't sit inside `{{}}` placeholders.
const PLACEHOLDER_RE = /\{\{\s*([a-zA-Z_]+)\s*\}\}/g;

function scanText(
  text: string | undefined,
  loc: Omit<FreeformPlaceholderLocation, "part"> & { part: string },
  sink: Map<string, FreeformPlaceholder>,
) {
  if (!text) return;
  PLACEHOLDER_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = PLACEHOLDER_RE.exec(text))) {
    const key = m[1];
    if (!key) continue;
    const existing = sink.get(key);
    if (existing) {
      // Avoid duplicate locations if the same var appears twice in the same field.
      const seen = existing.locations.some(
        (l) => l.nodeId === loc.nodeId && l.part === loc.part,
      );
      if (!seen) existing.locations.push({ ...loc });
    } else {
      sink.set(key, { key, locations: [{ ...loc }] });
    }
  }
}

/**
 * Scan every text-bearing field in a workflow's freeform message nodes for
 * `{{var}}` placeholders. Button labels are deliberately skipped  -  Meta's
 * interactive-button spec doesn't allow variables in labels, so authors
 * shouldn't be lured into mapping them.
 *
 * Locations are grouped per unique key; the campaign-side mapping UI can show
 * a single input per variable and list all its occurrences underneath.
 */
export function getFreeformPlaceholders(
  nodes: FreeformNodeRecord[],
): FreeformPlaceholder[] {
  const sink = new Map<string, FreeformPlaceholder>();
  for (const n of nodes) {
    if (n.type !== "freeform") continue;
    const cfg = n.data.config as FreeformNodeConfig | undefined;
    const loc = {
      nodeId: n.id,
      nodeSerial: n.data.serial ?? n.id,
      nodeTitle:
        n.data.title ||
        FREEFORM_NODE_LABELS[n.data.kind as FreeformNodeKind] ||
        "",
    };
    switch (n.data.kind) {
      case "text":
        scanText(cfg?.text, { ...loc, part: "body" }, sink);
        break;
      case "image":
      case "video":
      case "document":
        scanText(cfg?.mediaUrl, { ...loc, part: "media URL" }, sink);
        scanText(cfg?.caption, { ...loc, part: "caption" }, sink);
        break;
      case "list":
        scanText(cfg?.header, { ...loc, part: "header" }, sink);
        scanText(cfg?.body, { ...loc, part: "body" }, sink);
        scanText(cfg?.footer, { ...loc, part: "footer" }, sink);
        for (const r of cfg?.rows ?? []) {
          scanText(
            r.title,
            { ...loc, part: `row "${r.title || "…"}" title` },
            sink,
          );
          scanText(
            r.description,
            { ...loc, part: `row "${r.title || "…"}" description` },
            sink,
          );
        }
        break;
      case "location":
        // Step outputs like {{api_1.store_latitude}} contain a dot, so the
        // scan skips them: they resolve inside the flow, not in the journey.
        scanText(cfg?.latitude, { ...loc, part: "latitude" }, sink);
        scanText(cfg?.longitude, { ...loc, part: "longitude" }, sink);
        scanText(cfg?.locationName, { ...loc, part: "place name" }, sink);
        scanText(cfg?.locationAddress, { ...loc, part: "address" }, sink);
        break;
      case "location_request":
      case "product":
        scanText(cfg?.body, { ...loc, part: "body" }, sink);
        break;
      case "product_list":
        scanText(cfg?.header, { ...loc, part: "header" }, sink);
        scanText(cfg?.body, { ...loc, part: "body" }, sink);
        scanText(cfg?.footer, { ...loc, part: "footer" }, sink);
        break;
    }
  }
  // Insertion order feels natural (top-to-bottom in the workflow).
  return Array.from(sink.values());
}

/* --------------------------- Campaign outputs --------------------------- */

/** Outputs a WhatsApp Freeform Workflow node exposes downstream in the parent
 *  *campaign*. Namespaced by the campaign node's serial, e.g. `ffw_1.status`,
 *  `ffw_1.text_1.button`, so a Conditional can branch on the freeform's result
 *  without breaking the campaign's variable-namespacing convention.
 *
 *  `status` is always present; per-node interaction variables come from the
 *  freeform's own dispositions, prefixed with the campaign serial.
 */
export function getFreeformCampaignOutputs(
  campaignSerial: string,
  nodes: FreeformNodeRecord[],
): { key: string; source: string }[] {
  const source = campaignSerial;
  const out: { key: string; source: string }[] = [
    { key: `${campaignSerial}.status`, source }, // completed | timed_out | failed
  ];
  const inner = deriveFreeformOutcomes(
    nodes
      .filter((n) => n.type === "freeform")
      .map((n) => ({
        id: n.id,
        data: n.data as {
          kind: string;
          title?: string;
          serial?: string;
          config?: FreeformNodeConfig;
        },
      })),
  );
  for (const v of inner)
    out.push({ key: `${campaignSerial}.${v.key}`, source });
  return out;
}

function validateButtons(b?: ButtonsBlock): string | undefined {
  if (!b) return undefined;
  if (b.mode === "quick_reply") {
    if (b.buttons.length === 0) return "Add at least one quick reply";
    if (b.buttons.length > META_LIMITS.maxQuickReplyButtons)
      return `Max ${META_LIMITS.maxQuickReplyButtons} quick replies`;
    for (const q of b.buttons) {
      if (!q.label.trim()) return "Every quick reply needs a label";
      if (q.label.length > META_LIMITS.buttonLabel)
        return `Button label exceeds ${META_LIMITS.buttonLabel} chars`;
    }
  } else if (b.mode === "cta_url") {
    if (!b.button.label.trim()) return "CTA button label is required";
    if (b.button.label.length > META_LIMITS.buttonLabel)
      return `Button label exceeds ${META_LIMITS.buttonLabel} chars`;
    if (!b.button.url.trim()) return "CTA URL is required";
    if (!/^https?:\/\//i.test(b.button.url))
      return "CTA URL must start with http(s)://";
  } else {
    // Flow CTA. Meta allows a longer label here than on a quick reply or URL
    // button (30 vs 20) because it is the message's only interactive element.
    if (!b.button.flowId?.trim()) return "Pick a Flow Form";
    if (!b.button.label.trim()) return "CTA button label is required";
    if (b.button.label.length > META_LIMITS.flowCtaLabel)
      return `Button label exceeds ${META_LIMITS.flowCtaLabel} chars`;
  }
  return undefined;
}
