/**
 * Ask Pi conversation threads, one per journey.
 *
 * In-memory module store (same pattern as the other stores): leaving the
 * builder and coming back restores the conversation; a hard refresh starts
 * over. Approval timers live here too, so a template submitted from Ask Pi
 * still gets approved if the merchant closes the panel meanwhile.
 */
import type { Edge } from "reactflow";
import type { WorkflowNodeData } from "@/lib/campaign-types";
import type { WaTemplate } from "@/lib/waba-templates";
import type { SmsTemplate } from "@/lib/sms-templates";
import type { RcsTemplate } from "@/lib/rcs-templates";
import { getWaTemplates, upsertWaTemplate } from "@/lib/waba-templates-store";
import { getRcsTemplates, upsertRcsTemplate } from "@/lib/rcs-store";

export type DraftChannel = "whatsapp" | "sms" | "rcs";

export type PiCard =
  | { type: "brief" }
  | { type: "plan" }
  | { type: "sender"; nodeId: string }
  | { type: "audience-data"; nodeId: string }
  | { type: "wa-options"; nodeId: string }
  | { type: "sms-options"; nodeId: string }
  | { type: "rcs-options"; nodeId: string }
  | { type: "agent-options"; nodeId: string; agentType: "voice" | "chat" }
  | { type: "draft"; nodeId: string; draftId: string }
  | { type: "var-map"; nodeId: string }
  | { type: "data-gap"; nodeId: string; variable: string }
  | { type: "wiring"; nodeId: string }
  | { type: "settings"; nodeId: string }
  | { type: "pending"; nodeId: string; templateId: string; channel: DraftChannel }
  | { type: "applied"; nodeId: string; title: string; lines: string[]; undoId?: string }
  | { type: "explain"; nodeId: string }
  | { type: "ready" };

export type PiMessage = {
  id: string;
  role: "user" | "pi";
  text?: string;
  /** Posted by the app, not typed (the journey brief). */
  auto?: boolean;
  /** Short reasoning trace shown while Ask Pi works on its first reply. */
  thinking?: string[];
  cards?: PiCard[];
  /** One-tap follow-ups under the message. */
  chips?: string[];
  /** Per-card outcome once the merchant acted on it (index -> label). */
  resolved?: Record<number, string>;
};

export type PiDraft = {
  id: string;
  channel: DraftChannel;
  nodeId: string;
  wa?: WaTemplate;
  sms?: SmsTemplate;
  rcs?: RcsTemplate;
  status: "editing" | "submitted" | "cancelled";
};

export type PiUndo = { nodeId: string; prev: WorkflowNodeData; removedEdges: Edge[]; extra?: { nodeId: string; prev: WorkflowNodeData }[] };

export type PiPending = { templateId: string; nodeId: string; channel: DraftChannel; bound?: boolean };

export type PiThread = {
  messages: PiMessage[];
  started: boolean;
  /** Issue ids the merchant chose to leave for later. */
  skipped: string[];
  /** Issue ids seen since the start, in order: drives the plan checklist. */
  planIds: string[];
  /** The audience source step (file, upload or API) has been confirmed. */
  audienceDone: boolean;
  drafts: Record<string, PiDraft>;
  undo: Record<string, PiUndo>;
  pending: PiPending[];
};

const threads = new Map<string, PiThread>();

export function getThread(journeyId: string): PiThread {
  let t = threads.get(journeyId);
  if (!t) {
    t = { messages: [], started: false, skipped: [], planIds: [], audienceDone: false, drafts: {}, undo: {}, pending: [] };
    threads.set(journeyId, t);
  }
  return t;
}

export function saveThread(journeyId: string, t: PiThread) {
  threads.set(journeyId, t);
}

export function resetThread(journeyId: string) {
  threads.delete(journeyId);
  opened.delete(journeyId);
}

/** Journeys whose opening sequence has run. Effects can mount twice; only the first call wins. */
const opened = new Set<string>();
export function claimOpening(journeyId: string): boolean {
  if (opened.has(journeyId)) return false;
  opened.add(journeyId);
  return true;
}

let seq = 0;
export const piId = (p = "m") => `${p}_${Date.now().toString(36)}_${++seq}`;

/**
 * Simulated review: Meta (WhatsApp) and Netcore-VI (RCS) approve after a short
 * wait; JIO approves on submit. Runs at module scope so it completes even if
 * the panel unmounts.
 */
export function scheduleApproval(channel: "whatsapp" | "rcs", templateId: string, ms: number) {
  setTimeout(() => {
    if (channel === "whatsapp") {
      const t = getWaTemplates().find((x) => x.id === templateId);
      if (t && t.status === "Pending") upsertWaTemplate({ ...t, status: "Approved" });
    } else {
      const t = getRcsTemplates().find((x) => x.id === templateId);
      if (t && t.approvalStatus === "Pending") upsertRcsTemplate({ ...t, approvalStatus: "Approved" });
    }
  }, ms);
}
