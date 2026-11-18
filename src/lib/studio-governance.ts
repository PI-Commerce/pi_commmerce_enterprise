/**
 * Pi Studio — template governance.
 *
 * Each channel approves templates through a *different authority*, and that
 * dictates what a merchant may do to a template inside Pi Studio. This module is
 * the single source of truth for that policy so the list, the preview and the
 * editor all behave identically.
 *
 * The rules mirror how the real platforms work (and how Sprinklr / Wati / Gupshup
 * expose them):
 *
 * - **WhatsApp (Meta).** New templates are submitted to Meta for review. Only
 *   Approved / Rejected templates can be edited, and *any* edit resubmits them for
 *   review. A template that is already **In review (Pending) is read-only** — to
 *   change it you must **duplicate** it. Category can't be changed once approved.
 * - **RCS (provider).** Same shape as WhatsApp, but the approver is the carrier/
 *   provider: **JIO** approves instantly, **Vi (Netcore)** reviews asynchronously.
 * - **SMS (DLT).** Content templates are registered and approved on the operator's
 *   DLT portal, not here. Pi Studio can only **view / import** them; the content is
 *   locked to the DLT registration and can't be authored or edited in-app.
 */
import type { StudioChannel, StudioTemplate } from "@/lib/studio-model";
import type { StudioAuditEvent } from "@/lib/studio-audit";

export type Approver = "Meta" | "Provider" | "DLT";

export type ChannelPolicy = {
  /** Can templates be authored (created & edited) inside Pi Studio? */
  canAuthor: boolean;
  approver: Approver;
  /** Human label for the approving authority, used in copy. */
  approverLabel: string;
  /** How a template is added for this channel. */
  addVerb: "Create" | "Import";
  /** One-line governance explainer. */
  note: string;
};

export const CHANNEL_POLICY: Record<StudioChannel, ChannelPolicy> = {
  whatsapp: {
    canAuthor: true,
    approver: "Meta",
    approverLabel: "Meta",
    addVerb: "Create",
    note: "WhatsApp templates are approved by Meta. Any edit resubmits the template for review.",
  },
  rcs: {
    canAuthor: true,
    approver: "Provider",
    approverLabel: "your RCS provider",
    addVerb: "Create",
    note: "RCS templates are approved by the carrier. JIO approves instantly; Vi (Netcore) reviews asynchronously.",
  },
  sms: {
    canAuthor: false,
    approver: "DLT",
    approverLabel: "the DLT portal",
    addVerb: "Import",
    note: "SMS templates are registered and approved on your operator's DLT portal. Import approved templates here — content can't be edited in Pi Studio.",
  },
};

/** What "editing" a given template actually means. */
export type EditIntent =
  | "edit" // free edit — a draft that hasn't been submitted
  | "resubmit" // editable, but saving re-enters approval
  | "locked" // in review → read-only, must duplicate to change
  | "unavailable"; // channel isn't authored here (SMS)

export type TemplateCapabilities = {
  canEdit: boolean;
  editIntent: EditIntent;
  /** Saving the edit pushes the template back into approval. */
  requiresReapproval: boolean;
  canClone: boolean;
  canDelete: boolean;
  /** True when the template is in review and therefore read-only. */
  locked: boolean;
  /** Label for the primary edit affordance ("Edit", "Edit & resubmit", "Duplicate to edit"). */
  editLabel: string;
  /** Why editing is blocked / what will happen — shown as a governance note. */
  note?: string;
};

/**
 * Resolve what a merchant may do to this template, from its channel + status.
 * This is the one function the UI should consult.
 */
export function templateCapabilities(t: StudioTemplate): TemplateCapabilities {
  const policy = CHANNEL_POLICY[t.channel];

  // SMS — registered on DLT, view-only here.
  if (!policy.canAuthor) {
    return {
      canEdit: false,
      editIntent: "unavailable",
      requiresReapproval: false,
      canClone: false,
      canDelete: true,
      locked: false,
      editLabel: "Edit",
      note: policy.note,
    };
  }

  const approver = policy.approverLabel;

  // In review → read-only. Duplicate to make changes (Meta/Wati behaviour).
  if (t.status === "Pending") {
    return {
      canEdit: false,
      editIntent: "locked",
      requiresReapproval: false,
      canClone: true,
      canDelete: true,
      locked: true,
      editLabel: "Duplicate to edit",
      note: `This template is in review with ${approver}. Duplicate it to make changes while the current version stays live.`,
    };
  }

  // Draft → never submitted, edit freely.
  if (t.status === "Draft") {
    return {
      canEdit: true,
      editIntent: "edit",
      requiresReapproval: false,
      canClone: true,
      canDelete: true,
      locked: false,
      editLabel: "Edit draft",
      note: `Draft — not yet submitted to ${approver}.`,
    };
  }

  // Approved / Rejected / Active — editable, but any change resubmits for approval.
  return {
    canEdit: true,
    editIntent: "resubmit",
    requiresReapproval: true,
    canClone: true,
    canDelete: true,
    locked: false,
    editLabel: "Edit & resubmit",
    note: `Editing resubmits this template to ${approver} for approval. It will show as In review until the changes are approved.`,
  };
}

/* --------------------------- Audit lookups --------------------------- */

const isTemplateEvent = (e: StudioAuditEvent, t: StudioTemplate) =>
  e.entity === "template" && e.entityName === t.name && e.channel === t.channel;

/** Most recent audit event for a template (events are stored newest-first). */
export function lastTouchFrom(
  events: StudioAuditEvent[],
  t: StudioTemplate,
): StudioAuditEvent | undefined {
  return events.find((e) => isTemplateEvent(e, t));
}

/** Full history for a template, newest-first. */
export function historyFor(
  events: StudioAuditEvent[],
  t: StudioTemplate,
): StudioAuditEvent[] {
  return events.filter((e) => isTemplateEvent(e, t));
}
