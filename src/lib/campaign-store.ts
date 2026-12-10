/**
 * In-memory store for **user-created** campaigns.
 *
 * The sales-demo campaigns in {@link EXAMPLE_CAMPAIGNS} are authored constants —
 * read-only showcases. This store holds the campaigns a user actually creates in
 * this session, most importantly the ones started from **Templates → Explore**
 * ("Add this workflow"): cloning an example graph into an editable, saveable
 * campaign that shows up in the Campaigns list *and* opens in the builder.
 *
 * Same pattern as the other Studio/channel stores: a module singleton backing a
 * {@link useSyncExternalStore} hook. Purely in-memory — a hard refresh restores
 * the seed-only state (there is no backend in this prototype).
 */
import { useSyncExternalStore } from "react";
import type { Edge, Node } from "reactflow";
import type { CampaignStatus, NodeKind, WorkflowNodeData } from "./campaign-types";
import { EXAMPLE_CAMPAIGNS } from "./campaign-examples";

export type UserCampaign = {
  id: string;
  name: string;
  status: CampaignStatus;
  nodes: Node<WorkflowNodeData>[];
  edges: Edge[];
  /** Creation time — drives list ordering (newest first). */
  createdAtTs: number;
  /** The Explore example id this campaign was cloned from, if any. */
  sourceId?: string;
};

const campaigns = new Map<string, UserCampaign>();
const listeners = new Set<() => void>();
let snapshot: UserCampaign[] = [];

function recompute() {
  snapshot = [...campaigns.values()].sort((a, b) => b.createdAtTs - a.createdAtTs);
}

function emit() {
  recompute();
  for (const l of listeners) l();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function getSnapshot() {
  return snapshot;
}

/** Non-reactive read of every user campaign (newest first). */
export function listUserCampaigns(): UserCampaign[] {
  return snapshot;
}

/** Non-reactive lookup by id. */
export function getUserCampaign(id: string): UserCampaign | undefined {
  return campaigns.get(id);
}

/** Reactive subscription to the user-campaign list. */
export function useUserCampaigns(): UserCampaign[] {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * Content nodes bind a merchant's own agent or channel template. Per the
 * guidance-first contract, an Explore clone lands these UNCONFIGURED so the
 * merchant wires their own: the node and its branch structure are kept, but the
 * bound agent / template / variable maps are not.
 */
const CONTENT_KINDS = new Set<NodeKind>([
  "voiceCall", "aiChat", "whatsapp", "whatsappFreeform", "rcs", "sms",
]);

/** Panel-accurate "needs configuration" message per content kind. */
const NEEDS_CONFIG_ERROR: Partial<Record<NodeKind, string>> = {
  voiceCall: "Select a voice agent",
  aiChat: "Select a chat agent",
  whatsapp: "Select a template",
  whatsappFreeform: "Pick a WhatsApp Flow",
  rcs: "Select a template",
  sms: "Select a DLT template",
};

/**
 * Deep-clone example nodes and strip the demo-only flags that make them
 * read-only, so the cloned graph is fully editable in the builder. `preset`
 * forces the config panel into read-only mode; `metrics` is the analytics
 * overlay; `runState` is live-run state.
 *
 * Guidance-first: a cloned CONTENT node keeps its name and its branch structure
 * (outputs / edges) but drops its bound config and lands `valid: false` ("needs
 * configuration"), so the merchant must wire its own agent / template /
 * variables before the campaign can publish. Logic and system nodes keep their
 * config, so the proven shape stays intact and the publish gate holds.
 */
function toEditableNodes(nodes: Node<WorkflowNodeData>[]): Node<WorkflowNodeData>[] {
  const hasWhatsApp = nodes.some((n) => n.data.kind === "whatsapp" || n.data.kind === "whatsappFreeform");
  return nodes.map((n) => {
    const cloned = structuredClone(n) as Node<WorkflowNodeData>;
    const data: WorkflowNodeData = { ...cloned.data, runState: "idle" };
    delete data.preset;
    delete data.metrics;

    // The Audience node keeps its schema (the journey's data contract) but
    // drops the source account's sender and file: those are tenant-bound.
    if (data.kind === "audience" && data.config) {
      const cfg = { ...data.config };
      delete cfg.audienceBmId;
      delete cfg.audienceWabaId;
      delete cfg.fileName;
      delete cfg.rowCount;
      delete cfg.csvPreview;
      data.config = cfg;
      if (hasWhatsApp) {
        data.valid = false;
        data.error = "Add BM and WABA in Sender: this workflow has a WhatsApp node";
      }
    }

    if (CONTENT_KINDS.has(data.kind)) {
      data.config = {};
      data.valid = false;
      data.error = NEEDS_CONFIG_ERROR[data.kind] ?? "Needs configuration";
    }
    return { ...cloned, data };
  });
}

let seq = 0;
function newId(): string {
  seq += 1;
  return `c_user_${Date.now().toString(36)}_${seq}`;
}

/**
 * Clone an Explore example into an editable, persisted user campaign and return
 * its new id. The graph is deep-copied and un-preset so the builder treats every
 * node as editable; status resets to `draft` (auto-promotes to `ready` once the
 * builder validates it). Returns `undefined` if the example id is unknown.
 */
export function createCampaignFromExample(exampleId: string): string | undefined {
  const ex = EXAMPLE_CAMPAIGNS[exampleId];
  if (!ex) return undefined;
  const id = newId();
  campaigns.set(id, {
    id,
    name: ex.name,
    status: "draft",
    nodes: toEditableNodes(ex.nodes),
    edges: structuredClone(ex.edges) as Edge[],
    createdAtTs: Date.now(),
    sourceId: exampleId,
  });
  emit();
  return id;
}

/** Patch a user campaign (name / status / graph). No-op if the id is unknown. */
export function updateUserCampaign(
  id: string,
  patch: Partial<Pick<UserCampaign, "name" | "status" | "nodes" | "edges">>,
): void {
  const cur = campaigns.get(id);
  if (!cur) return;
  campaigns.set(id, { ...cur, ...patch });
  emit();
}
