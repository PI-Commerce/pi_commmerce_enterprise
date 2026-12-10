import { useCallback, useMemo, useState, useEffect, useRef } from "react";
import ReactFlow, {
  Background, BackgroundVariant, Controls, ControlButton, MiniMap,
  addEdge, useEdgesState, useNodesState,
  type Connection, type Edge, type Node, type NodeMouseHandler,
  type ReactFlowInstance,
} from "reactflow";
import { Wand2 } from "lucide-react";
import { toast } from "sonner";
import { nodeTypes, FreeformNodePreviewContext } from "./nodes";
import { FreeformCanvas } from "./FreeformCanvas";
import { getFreeformWorkflow } from "@/lib/freeform-types";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { edgeTypes } from "./edges";
import type { WorkflowNodeData, NodeKind, CampaignStatus } from "@/lib/campaign-types";
import { NODE_LABELS, SERIAL_PREFIX } from "@/lib/campaign-types";
import { whatsappOutputs, freeformOutputs, completedOutput, chatOutputs, smsOutputs, rcsOutputs, apiOutcomeOutputs, deriveNodeOutcomeVariables } from "@/lib/wa-outputs";
import { EXAMPLE_CAMPAIGNS } from "@/lib/campaign-examples";
import { getUserCampaign } from "@/lib/campaign-store";
import { elkLayout, type Point } from "@/lib/flow-layout";
import { useRegion, localizeTzAbbrev, localizeCurrency } from "@/lib/region";
import { ConfigPanel } from "./ConfigPanel";
import { NodePalette } from "./NodePalette";


const SEED_NODES: Node<WorkflowNodeData>[] = [
  { id: "start", type: "workflow", position: { x: 0, y: 0 },
    data: { kind: "start", title: "Start", locked: true, valid: true } },
  { id: "audience", type: "workflow", position: { x: 0, y: 120 },
    data: { kind: "audience", title: "Audience", subtitle: "CSV · 12,402 contacts", valid: true } },
  { id: "split", type: "workflow", position: { x: 0, y: 250 },
    data: { kind: "abSplit", title: "A/B Split", subtitle: "60% A · 40% B", valid: true,
      outputs: [
        { id: "vA", label: "A · 60%", kind: "variant" },
        { id: "vB", label: "B · 40%", kind: "variant" },
      ] } },
  { id: "wa", type: "workflow", position: { x: 320, y: 215 },
    data: { kind: "whatsapp", title: "WhatsApp", subtitle: "Send WhatsApp message", valid: true, outputs: whatsappOutputs(undefined) } },
  { id: "voice", type: "workflow", position: { x: 320, y: 335 },
    data: { kind: "voiceCall", title: "Voice Call", subtitle: "Conversational reactivation", valid: false, error: "Select voice agent" } },
  { id: "delay", type: "workflow", position: { x: 0, y: 470 },
    data: { kind: "delay", title: "Delay", subtitle: "24h", valid: true } },
  { id: "end", type: "workflow", position: { x: 0, y: 590 },
    data: { kind: "end", title: "End", locked: true, valid: true } },
];

const SEED_EDGES: Edge[] = [
  { id: "e1", source: "start", target: "audience" },
  { id: "e2", source: "audience", target: "split" },
  { id: "e3", source: "split", sourceHandle: "vA", target: "wa" },
  { id: "e4", source: "split", sourceHandle: "vB", target: "voice" },
  { id: "e5", source: "wa", target: "delay" },
  { id: "e6", source: "voice", target: "delay" },
  { id: "e7", source: "delay", target: "end" },
];

const DEFAULT_NODE_DATA: Record<NodeKind, Partial<WorkflowNodeData>> = {
  start: { valid: true, locked: true },
  end: { valid: true, locked: true },
  audience: { subtitle: "CSV or runtime API", valid: false, error: "Select source" },
  apiToolCall: { subtitle: "Call an API", valid: false, error: "Select API tool", outputs: apiOutcomeOutputs() },
  conditional: { subtitle: "Route on variable", valid: false, error: "Add a branch" },
  abSplit: { subtitle: "Split traffic", valid: false, error: "Set split %" },
  delay: { subtitle: "Wait", valid: false, error: "Set duration" },
  voiceCall: { subtitle: "AI voice outreach", valid: false, error: "Select agent", outputs: completedOutput() },
  whatsapp: { subtitle: "Send WhatsApp template", valid: false, error: "Pick template", outputs: whatsappOutputs(undefined) },
  whatsappFreeform: { subtitle: "Run a freeform workflow", valid: false, error: "Pick a workflow", outputs: freeformOutputs() },
  aiChat: { subtitle: "Hand chat to AI agent", valid: false, error: "Select agent", outputs: chatOutputs() },
  sms: { subtitle: "Send SMS", valid: false, error: "Select a DLT template", outputs: smsOutputs() },
  rcs: { subtitle: "Send RCS message", valid: false, error: "Select a template", outputs: rcsOutputs() },
  aiTransform: { subtitle: "Derive AI variables", valid: true },
  adsCampaign: { subtitle: "WhatsApp CTWA ad", valid: false, error: "Complete setup" },
  // Terminal — flags the lead as Human Escalation and exits to End (auto-wired on drop).
  needsReview: { subtitle: "Flag & optionally notify", valid: true },
};

let nodeCounter = 100;

/**
 * Imperative handle the builder hands to Ask Pi so the copilot can read the
 * live graph and apply the changes the merchant approves. Every write goes
 * through the same node-data path as the config panel.
 */
export type CanvasApi = {
  getNodes: () => Node<WorkflowNodeData>[];
  getEdges: () => Edge[];
  /** Merge a patch into a node's data (config is replaced, not deep-merged). */
  patchNode: (id: string, patch: Partial<WorkflowNodeData>) => void;
  /** Ring a node and pan to it (null clears the ring). */
  focusNode: (id: string | null) => void;
  /** Select a node so its config panel opens. */
  openNode: (id: string) => void;
  addEdges: (edges: Edge[]) => void;
};

// The AI Chat node hands over a *live* WhatsApp conversation, so its upstream edge must
// come from a WhatsApp output where the customer just messaged back — either the
// free-text reply (`reply_received`) OR a button tap (`btn_*`). Both keep the 24h window
// open. The deterministic "Timeout" (`no_response`) and `failure` paths are excluded:
// no customer message, no open window to take over.
const isChatHandoffHandle = (handle: string | null | undefined): boolean =>
  handle === "reply_received" || (handle ?? "").startsWith("btn_");

// Shown on an AI Chat node that isn't fed by a valid WhatsApp hand-off output, and in the
// toast when such a connection is rejected. Kept in one place so the inline hint and the
// toast stay in sync.
const CHAT_CONNECTION_ERROR = "Connect to a WhatsApp reply or button output";

// A fresh canvas always has the three structural nodes — Start, Audience, End —
// and all three are non-deletable (locked). Audience is the single entry point for
// contacts, so it can be neither duplicated nor added a second time (see NodePalette).
// Positions are pre-laid out left→right (same reading direction as example graphs
// and the ELK layout used everywhere else). End sits after Audience as a placeholder
// endpoint the user wires up once they've inserted action nodes.
const BLANK_NODES: Node<WorkflowNodeData>[] = [
  { id: "start", type: "workflow", position: { x: 0, y: 0 },
    data: { kind: "start", title: "Start", locked: true, valid: true } },
  { id: "audience", type: "workflow", position: { x: 230, y: 0 },
    data: { kind: "audience", title: "Audience", subtitle: "Drop a CSV", locked: true, valid: false, error: "Select source" } },
  { id: "end", type: "workflow", position: { x: 570, y: 0 },
    data: { kind: "end", title: "End", locked: true, valid: true } },
];

const BLANK_EDGES: Edge[] = [
  { id: "be1", source: "start", target: "audience" },
];

export function WorkflowCanvas({
  status,
  campaignId,
  onValidityChange,
  onDirty,
  isNew = false,
  previewOnly = false,
  apiRef,
  onGraphChange,
  onSelectionChange,
  cornerReserved = false,
}: {
  status: CampaignStatus;
  campaignId?: string;
  onValidityChange?: (validCount: number, total: number) => void;
  onDirty?: () => void;
  isNew?: boolean;
  /** Read-only snapshot mode (e.g. Version History): no palette, no editing, no run
   *  pulse — but nodes are still clickable and show their config read-only. */
  previewOnly?: boolean;
  /** Filled with the {@link CanvasApi} once the canvas mounts (Ask Pi bridge). */
  apiRef?: React.MutableRefObject<CanvasApi | null>;
  /** Called whenever nodes or edges change, with the live graph. */
  onGraphChange?: (nodes: Node<WorkflowNodeData>[], edges: Edge[]) => void;
  /** Called when the selected node changes (null when cleared). */
  onSelectionChange?: (id: string | null) => void;
  /** Keep the bottom-right corner free (the Ask Pi launcher sits there). */
  cornerReserved?: boolean;
}) {
  // Graph source resolution (priority order):
  //  1. User campaigns (e.g. workflows added from Templates → Explore) carry an
  //     editable, deep-cloned graph — these take precedence so "Add this
  //     workflow" opens its own copy, not the shared example it came from.
  //  2. Pre-built example campaigns ship their own authored (read-only) graph.
  //  3. Everything else falls back to the shared seed graph.
  const userCampaign = campaignId ? getUserCampaign(campaignId) : undefined;
  const example = campaignId ? EXAMPLE_CAMPAIGNS[campaignId] : undefined;
  const source = userCampaign ?? example;
  const { tzAbbrev, symbol } = useRegion();
  const [nodes, setNodes, onNodesChange] = useNodesState(
    isNew ? BLANK_NODES : source?.nodes ?? SEED_NODES,
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState(
    isNew ? BLANK_EDGES : source?.edges ?? SEED_EDGES,
  );
  const [selected, setSelected] = useState<{ id: string; data: WorkflowNodeData } | null>(null);
  // Debounce for the "AI Chat must follow a WhatsApp reply" rejection toast —
  // isValidConnection fires many times during a single drag hover.
  const chatToastAt = useRef(0);
  // ELK runs async at render-time for example/seed graphs; hide the graph until the
  // initial layout lands so we never flash positionless nodes stacked at the origin.
  // Blank new campaigns ship pre-laid-out and render immediately.
  const [layingOut, setLayingOut] = useState(!isNew);
  const rfRef = useRef<ReactFlowInstance | null>(null);
  // Keep live nodes/edges in refs so the run-once layout effect reads current
  // state without re-triggering on every change.
  const nodesRef = useRef(nodes); nodesRef.current = nodes;
  const edgesRef = useRef(edges); edgesRef.current = edges;

  // Localize region-sensitive node text — timezone abbreviations (e.g. the Voice
  // "Call window … IST" subtitle) and currency symbols in conditional labels
  // (e.g. "> ₹25,000") — to the active country, on both the subtitle and the
  // output port labels. Runs on mount and whenever the country changes; the
  // localizers are reversible so toggling is safe.
  useEffect(() => {
    const fix = (t: string) => localizeCurrency(localizeTzAbbrev(t, tzAbbrev), symbol);
    setNodes((nds) =>
      nds.map((n) => {
        const nextSub = n.data.subtitle != null ? fix(n.data.subtitle) : n.data.subtitle;
        const nextOuts = n.data.outputs?.map((o) => ({ ...o, label: fix(o.label) }));
        const subChanged = nextSub !== n.data.subtitle;
        const outsChanged = !!nextOuts && nextOuts.some((o, i) => o.label !== n.data.outputs![i].label);
        if (!subChanged && !outsChanged) return n;
        return { ...n, data: { ...n.data, subtitle: nextSub, outputs: nextOuts ?? n.data.outputs } };
      }),
    );
  }, [tzAbbrev, symbol, setNodes]);

  // Initial ELK layout for the example/seed graph. Blank new campaigns ship
  // pre-laid-out (see BLANK_NODES) so skip them here.
  //
  // Deliberately NO run-once ref guard: React can mount → clean up → remount the
  // same instance (client-side route navigation, StrictMode, Fast Refresh). A
  // ref guard survives that cycle and strands the reveal — the first run is
  // cancelled by the cleanup while the guard blocks the second from ever calling
  // setLayingOut(false), so the canvas stays blank until a full page reload. The
  // effect's deps are stable, so it only fires on a real (re)mount anyway, and
  // re-laying an example graph is idempotent. The `cancelled` flag alone is the
  // correct guard: on a double-invoke the second run reveals with a fresh flag.
  useEffect(() => {
    if (isNew) return;
    let cancelled = false;
    (async () => {
      const laid = await elkLayout(nodesRef.current, edgesRef.current);
      if (cancelled) return;
      setNodes(laid.nodes);
      setEdges(laid.edges);
      // Reveal ReactFlow only now — mounting it with the laid-out graph lets the
      // `fitView` prop do its nodesInitialized-aware fit (centered), instead of
      // a premature manual fit against unmeasured nodes that pins the graph to a
      // corner.
      setLayingOut(false);
    })();
    return () => { cancelled = true; };
  }, [isNew, setNodes, setEdges]);

  // Editing is allowed in every campaign status — even while a run is live
  // (publishing then mints a new version that only new leads follow).
  const editable = !previewOnly;

  // Report validity upwards
  useEffect(() => {
    const total = nodes.length;
    const valid = nodes.filter((n) => n.data.valid !== false).length;
    onValidityChange?.(valid, total);
  }, [nodes, onValidityChange]);

  // Each WhatsApp template-button output must be wired onward (it's a real branch
  // a lead can take). Only enforced in the editable builder — preset/read-only
  // example graphs are authored complete. Keyed on a signature of the button
  // outputs + edge wiring (NOT valid/error) so the effect's own valid/error
  // writes don't re-trigger it into an infinite update loop.
  const waButtonWiringSig = useMemo(() => {
    const waPart = nodes
      .filter((n) => n.data.kind === "whatsapp")
      .map((n) => n.id + ":" + (n.data.outputs ?? []).filter((o) => o.id.startsWith("btn_")).map((o) => o.id).join(","))
      .join("|");
    const edgePart = edges.map((e) => e.source + ">" + (e.sourceHandle ?? "")).join("|");
    return waPart + "#" + edgePart;
  }, [nodes, edges]);

  useEffect(() => {
    if (!editable) return;
    setNodes((nds) => {
      let changed = false;
      const next = nds.map((n) => {
        if (n.data.kind !== "whatsapp") return n;
        const buttonOuts = (n.data.outputs ?? []).filter((o) => o.id.startsWith("btn_"));
        const unwired = buttonOuts.find((o) => !edges.some((e) => e.source === n.id && (e.sourceHandle ?? null) === o.id));
        const error = unwired ? `Button '${unwired.label}' isn't connected` : undefined;
        // Don't override a pre-existing config error (e.g. "Pick template").
        const hadButtonError = (n.data.error ?? "").startsWith("Button '");
        if (error) {
          if (n.data.error === error && n.data.valid === false) return n;
          changed = true;
          return { ...n, data: { ...n.data, valid: false, error } };
        }
        if (hadButtonError) {
          changed = true;
          return { ...n, data: { ...n.data, valid: true, error: undefined } };
        }
        return n;
      });
      return changed ? next : nds;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waButtonWiringSig, editable, setNodes]);

  /**
   * WhatsApp Freeform Workflow can ONLY start after a WA Template opens the
   * 24-hour customer-service window, so its incoming edge must come from a WA
   * Template node's `reply_received` output OR any of its trackable button
   * outputs (`btn_*`). Any other wiring (or none) flips the node invalid with
   * a targeted error, giving the author a clear next step.
   *
   * Signature is derived from node kinds + edges (not from valid/error) so the
   * effect's own writes don't retrigger it.
   */
  const freeformIncomingSig = useMemo(() => {
    const ffPart = nodes.filter((n) => n.data.kind === "whatsappFreeform").map((n) => n.id).join(",");
    const waPart = nodes.filter((n) => n.data.kind === "whatsapp").map((n) => n.id).join(",");
    const edgePart = edges.map((e) => `${e.source}(${e.sourceHandle ?? ""})>${e.target}`).join("|");
    return `${ffPart}#${waPart}#${edgePart}`;
  }, [nodes, edges]);

  useEffect(() => {
    if (!editable) return;
    setNodes((nds) => {
      const waIds = new Set(nds.filter((n) => n.data.kind === "whatsapp").map((n) => n.id));
      let changed = false;
      const next = nds.map((n) => {
        if (n.data.kind !== "whatsappFreeform") return n;
        const incoming = edges.filter((e) => e.target === n.id);
        // Reject if not wired at all, or wired from a non-WA source, or wired
        // from a WA output that isn't `reply_received` / `btn_*`.
        const ok = incoming.some((e) => {
          if (!waIds.has(e.source)) return false;
          const handle = e.sourceHandle ?? "";
          return handle === "reply_received" || handle.startsWith("btn_");
        });
        // Preserve any config-level error (e.g. "Pick a workflow") — the wiring
        // error should not overwrite an actionable config error.
        const wiringError = "Wire from a WhatsApp Template's Reply Received or a button output";
        const hadWiringError = n.data.error === wiringError;
        if (!ok) {
          const cfgHasError = n.data.error && !hadWiringError;
          if (cfgHasError) return n;
          if (n.data.valid === false && n.data.error === wiringError) return n;
          changed = true;
          return { ...n, data: { ...n.data, valid: false, error: wiringError } };
        }
        if (hadWiringError) {
          changed = true;
          return { ...n, data: { ...n.data, valid: true, error: undefined } };
        }
        return n;
      });
      return changed ? next : nds;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freeformIncomingSig, editable, setNodes]);

  // AI Chat is a follow-up node, never standalone: it can only run if it's fed by a
  // WhatsApp node hand-off output — the customer either replied with free text
  // (`reply_received`) or tapped a button (`btn_*`), so the agent can take over the live
  // conversation (see isValidConnection / isChatHandoffHandle). Placement isn't blocked,
  // so a dropped-but-unwired (or mis-wired) AI Chat node is surfaced as INVALID with an
  // explanatory hint, mirroring the WhatsApp button-wiring guardrail above. This effect
  // is authoritative for aiChat validity: it folds in the config "agent selected" check
  // too, so the node can never read as valid while it has no upstream WhatsApp hand-off
  // feeding it. Keyed on a signature of aiChat ids + their selected agent + edge wiring
  // (NOT valid/error) to avoid an update loop.
  const aiChatWiringSig = useMemo(() => {
    const chatPart = nodes
      .filter((n) => n.data.kind === "aiChat")
      .map((n) => n.id + ":" + (n.data.config?.chatAgent ?? ""))
      .join("|");
    const edgePart = edges.map((e) => e.source + ">" + (e.sourceHandle ?? "") + ">" + e.target).join("|");
    return chatPart + "#" + edgePart;
  }, [nodes, edges]);

  useEffect(() => {
    if (!editable) return;
    setNodes((nds) => {
      let changed = false;
      const next = nds.map((n) => {
        if (n.data.kind !== "aiChat") return n;
        const fedByWaHandoff = edges.some(
          (e) =>
            e.target === n.id &&
            isChatHandoffHandle(e.sourceHandle) &&
            nds.find((s) => s.id === e.source)?.data.kind === "whatsapp",
        );
        const agentSet = !!n.data.config?.chatAgent;
        const nextValid = fedByWaHandoff && agentSet;
        const nextError = !fedByWaHandoff
          ? CHAT_CONNECTION_ERROR
          : !agentSet
            ? "Select a chat agent"
            : undefined;
        if (n.data.valid === nextValid && (n.data.error ?? undefined) === nextError) return n;
        changed = true;
        return { ...n, data: { ...n.data, valid: nextValid, error: nextError } };
      });
      return changed ? next : nds;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiChatWiringSig, editable, setNodes]);

  const outcomeVariables = useMemo(() => deriveNodeOutcomeVariables(nodes), [nodes]);

  // Campaign status is config-only (draft | ready) — liveness lives on Runs, not
  // the campaign — so the builder canvas always renders nodes idle (no run pulse).
  useEffect(() => {
    if (previewOnly) return;
    setNodes((nds) => nds.map((n) => ({ ...n, data: { ...n.data, runState: "idle" as const } })));
  }, [setNodes, previewOnly]);

  const onConnect = useCallback(
    (c: Connection) => {
      if (!editable) return;
      setEdges((eds) => addEdge(c, eds));
      onDirty?.();
    },
    [setEdges, editable, onDirty],
  );

  const onNodeClick = useCallback<NodeMouseHandler>((_, node) => {
    setSelected({ id: node.id, data: node.data as WorkflowNodeData });
  }, []);
  // Block invalid edges at the UI layer (self-loops, into Start, out of End, duplicates).
  const isValidConnection = useCallback(
    (c: Connection) => {
      if (!c.source || !c.target) return false;
      if (c.source === c.target) return false;
      const src = nodes.find((n) => n.id === c.source);
      const tgt = nodes.find((n) => n.id === c.target);
      if (!src || !tgt) return false;
      if (tgt.data.kind === "start") return false;
      if (src.data.kind === "end") return false;
      // AI Chat is not a standalone node: it exists only to take over a live
      // WhatsApp conversation once the customer has messaged back — either a free-text
      // reply (`reply_received`) or a button tap (`btn_*`), both of which open the 24h
      // window. So the ONLY valid edge into an AI Chat node comes from a WhatsApp node's
      // reply/button output (not Timeout, not Failure). Explain the rejection with a
      // toast (debounced — isValidConnection fires repeatedly during a drag hover).
      if (tgt.data.kind === "aiChat") {
        const ok = src.data.kind === "whatsapp" && isChatHandoffHandle(c.sourceHandle);
        if (!ok) {
          const now = Date.now();
          if (now - chatToastAt.current > 2500) {
            chatToastAt.current = now;
            toast.error("AI Chat can only follow a WhatsApp reply or button-tap output.");
          }
          return false;
        }
      }
      // Each output handle (branch / variant / exit path) routes to exactly one target.
      const srcHandle = c.sourceHandle ?? null;
      if (edges.some((e) => e.source === c.source && (e.sourceHandle ?? null) === srcHandle)) return false;
      // Don't allow the same handle→target pair twice.
      if (edges.some((e) => e.source === c.source && (e.sourceHandle ?? null) === srcHandle && e.target === c.target)) return false;
      return true;
    },
    [nodes, edges],
  );


  const updateNodeData = useCallback(
    (id: string, patch: Partial<WorkflowNodeData>) => {
      setNodes((nds) => nds.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)));
      setSelected((s) => (s && s.id === id ? { ...s, data: { ...s.data, ...patch } } : s));
      onDirty?.();
    },
    [setNodes, onDirty],
  );

  // ---- Ask Pi bridge -------------------------------------------------------
  // Report the live graph upward, and expose an imperative API so the copilot
  // can apply approved changes. A patch to the node whose config panel is open
  // closes the panel first: the panel keeps local form state and would
  // otherwise show (and re-publish) the stale config.
  useEffect(() => { onGraphChange?.(nodes, edges); }, [nodes, edges, onGraphChange]);
  useEffect(() => { onSelectionChange?.(selected?.id ?? null); }, [selected?.id, onSelectionChange]);

  useEffect(() => {
    if (!apiRef) return;
    apiRef.current = {
      getNodes: () => nodesRef.current,
      getEdges: () => edgesRef.current,
      patchNode: (id, patch) => {
        setSelected((s) => (s && s.id === id ? null : s));
        setNodes((nds) => nds.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)));
        // New outputs (a different template's buttons) can drop handles: prune
        // edges that leave from a handle the node no longer has.
        if (patch.outputs) {
          const ids = new Set(patch.outputs.map((o) => o.id));
          setEdges((eds) => eds.filter((e) => e.source !== id || !e.sourceHandle || ids.has(e.sourceHandle)));
        }
        onDirty?.();
      },
      focusNode: (id) => {
        setNodes((nds) => nds.map((n) => {
          const want = n.id === id;
          if (!!n.data.piFocus === want) return n;
          return { ...n, data: { ...n.data, piFocus: want || undefined } };
        }));
        if (!id) return;
        const n = nodesRef.current.find((x) => x.id === id);
        const rf = rfRef.current;
        if (n && rf) {
          const w = (n.width ?? 240) / 2;
          const h = (n.height ?? 80) / 2;
          rf.setCenter(n.position.x + w, n.position.y + h, { zoom: Math.max(rf.getZoom(), 0.85), duration: 450 });
        }
      },
      openNode: (id) => {
        const n = nodesRef.current.find((x) => x.id === id);
        if (n) setSelected({ id: n.id, data: n.data });
      },
      addEdges: (add) => {
        setEdges((eds) => [...eds, ...add.map((e) => ({ type: "routed" as const, ...e }))]);
        onDirty?.();
      },
    };
    return () => { apiRef.current = null; };
  }, [apiRef, setNodes, setEdges, onDirty]);

  const deleteNode = useCallback(
    (id: string) => {
      const target = nodes.find((n) => n.id === id);
      if (!target || target.data.locked) return;
      setNodes((nds) => nds.filter((n) => n.id !== id));
      setEdges((eds) => eds.filter((e) => e.source !== id && e.target !== id));
      setSelected(null);
      onDirty?.();
    },
    [nodes, setNodes, setEdges, onDirty],
  );

  const duplicateNode = useCallback(
    (id: string) => {
      const target = nodes.find((n) => n.id === id);
      if (!target || target.data.locked) return;
      const newId = `n_${++nodeCounter}`;
      setNodes((nds) => [
        ...nds,
        {
          ...target,
          id: newId,
          position: { x: target.position.x + 40, y: target.position.y + 40 },
          data: { ...target.data, title: `${target.data.title} (copy)` },
          selected: false,
        },
      ]);
      onDirty?.();
    },
    [nodes, setNodes, onDirty],
  );

  const addNode = useCallback(
    (kind: NodeKind) => {
      const newId = `n_${++nodeCounter}`;
      const defaults = DEFAULT_NODE_DATA[kind];
      setNodes((nds) => {
        // Per-kind, add-order serial (e.g. whatsapp_2, voice_1) — stable identity
        // consumed by the node sub-heading and the Conditional variable picker.
        const nextIndex = nds.filter((n) => n.data.kind === kind).length + 1;
        const serial = `${SERIAL_PREFIX[kind]}_${nextIndex}`;
        return [
          ...nds,
          {
            id: newId,
            type: "workflow",
            position: { x: 320, y: 200 + nds.length * 20 },
            data: { kind, title: NODE_LABELS[kind], serial, ...defaults },
          },
        ];
      });
      // Human Escalation is terminal — auto-wire an edge to End on drop so the
      // "always ends in End" invariant is preserved without user work. The
      // edge is a normal routed edge and can be re-routed by dragging.
      if (kind === "needsReview") {
        setEdges((eds) => {
          const end = nodesRef.current.find((n) => n.data.kind === "end");
          if (!end) return eds;
          return [
            ...eds,
            {
              id: `e_${newId}_end`,
              source: newId,
              target: end.id,
              type: "routed" as const,
            },
          ];
        });
      }
      onDirty?.();
    },
    [setNodes, setEdges, onDirty],
  );

  const defaultEdgeOptions = useMemo(() => ({ type: "routed" as const }), []);

  // One-click clean-up: re-run the ELK left-to-right layout on the current
  // graph (positions + routed edge lanes), then fit it to the viewport.
  const autoArrange = useCallback(async () => {
    const rf = rfRef.current;
    if (!rf) return;
    const ns = rf.getNodes() as Node<WorkflowNodeData>[];
    const es = rf.getEdges();
    if (ns.length === 0) return;
    const laid = await elkLayout(ns, es);
    const posById = new Map(laid.nodes.map((n) => [n.id, n.position] as const));
    const ptsById = new Map(laid.edges.map((e) => [e.id, (e.data?.points as Point[] | undefined) ?? []] as const));
    setNodes((nds) => nds.map((n) => ({ ...n, position: posById.get(n.id) ?? n.position })));
    setEdges((eds) => eds.map((e) => ({ ...e, type: "routed", data: { ...(e.data ?? {}), points: ptsById.get(e.id) ?? [] } })));
    onDirty?.();
    setTimeout(() => rfRef.current?.fitView({ padding: 0.2, duration: 400 }), 60);
  }, [setNodes, setEdges, onDirty]);

  // Preview modal for the WhatsApp Freeform Workflow node's eye button.
  // Reuses the same read-only FreeformCanvas that lives inside the config
  // panel's Preview action, so both entry points look identical.
  const [freeformPreview, setFreeformPreview] = useState<{ id?: string } | null>(null);
  const previewedWorkflow = useMemo(
    () => (freeformPreview?.id ? getFreeformWorkflow(freeformPreview.id) : undefined),
    [freeformPreview],
  );
  const handleFreeformPreview = useCallback((data: WorkflowNodeData) => {
    const wfId = data.config?.ffWorkflowId as string | undefined;
    setFreeformPreview({ id: wfId });
  }, []);

  return (
    <FreeformNodePreviewContext.Provider value={editable ? handleFreeformPreview : null}>
    <div className="relative h-full w-full">
      {layingOut && <div className="absolute inset-0" aria-hidden />}
      {!layingOut && (
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        nodesDraggable={editable}
        nodesConnectable={editable}
        onInit={(inst) => { rfRef.current = inst; }}
        onNodesChange={(c) => {
          if (!editable) return;
          // Locked structural nodes (Start, Audience, End) are non-deletable —
          // drop any removal change that targets one.
          const lockedIds = new Set(nodes.filter((n) => n.data.locked).map((n) => n.id));
          onNodesChange(c.filter((ch) => !(ch.type === "remove" && lockedIds.has(ch.id))));
        }}
        onEdgesChange={(c) => { if (editable) onEdgesChange(c); }}
        onConnect={onConnect}
        isValidConnection={isValidConnection}
        onNodeClick={onNodeClick}
        onPaneClick={() => setSelected(null)}
        defaultEdgeOptions={defaultEdgeOptions}
        fitView
        fitViewOptions={{ padding: 0.25, maxZoom: 1 }}
        proOptions={{ hideAttribution: true }}
        minZoom={0.3}
        maxZoom={1.6}
      >

        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="var(--canvas-dot)" />
        <Controls position="bottom-left" showInteractive={false}>
          {editable && (
            <ControlButton onClick={autoArrange} title="Auto-arrange & fit">
              <Wand2 />
            </ControlButton>
          )}
        </Controls>
        <MiniMap
          position="bottom-right"
          style={cornerReserved ? { marginRight: 76 } : undefined}
          pannable
          zoomable
          maskColor="color-mix(in oklch, var(--background) 70%, transparent)"
          nodeColor={() => "var(--foreground)"}
          nodeStrokeWidth={0}
          nodeBorderRadius={4}
        />
      </ReactFlow>
      )}

      {!previewOnly && <NodePalette onAdd={addNode} disabled={!editable} />}

      <ConfigPanel
        key={selected?.id}
        node={selected}
        readOnly={!editable}
        onClose={() => setSelected(null)}
        onChange={(patch) => selected && updateNodeData(selected.id, patch)}
        onDelete={() => selected && deleteNode(selected.id)}
        onDuplicate={() => selected && duplicateNode(selected.id)}
        extraVariables={outcomeVariables.filter((v) => {
          // Vars are namespaced by serial (e.g. `whatsapp_1.*`) — exclude the
          // selected node's own outputs so it can't reference itself.
          const ns = selected?.data?.serial ?? selected?.id;
          return !selected || !v.key.startsWith(`${ns}.`);
        })}
        allNodes={nodes.map((n) => ({ id: n.id, data: n.data }))}
      />

      <Dialog
        open={!!freeformPreview}
        onOpenChange={(o) => { if (!o) setFreeformPreview(null); }}
      >
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>{previewedWorkflow?.name ?? "Workflow preview"}</DialogTitle>
            <DialogDescription>
              Read-only view. Pan and zoom to inspect; nothing here is editable.
            </DialogDescription>
          </DialogHeader>
          <div className="h-[70vh] overflow-hidden rounded-lg border border-border bg-background">
            {previewedWorkflow ? (
              <FreeformCanvas
                initialNodes={previewedWorkflow.nodes}
                initialEdges={previewedWorkflow.edges}
                previewOnly
              />
            ) : (
              <div className="grid h-full place-items-center text-[13px] text-muted-foreground">
                Pick a workflow first, then click the eye to preview it.
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
    </FreeformNodePreviewContext.Provider>
  );
}
