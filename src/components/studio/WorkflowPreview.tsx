/**
 * Workflow template preview, shared by Templates → Explore and the Journeys
 * "Start from a template" picker, so both open the same thing and "Use" does
 * the same thing.
 *
 * The preview shows the real canvas graph on the left (read-only; pan and
 * zoom) and a description panel on the right that explains it in plain words:
 * who it's for, channels, what to set up before launch, the audience schema,
 * and every step in flow order with where each branch leads. Clicking a step
 * rings that node on the graph. The panel is built from the same journey brief
 * Ask Pi receives when the merchant uses the workflow, so what they read here
 * is what Ask Pi knows.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import ReactFlow, { Background, BackgroundVariant, Controls, type Edge, type Node, type ReactFlowInstance } from "reactflow";
import { ArrowRight, Eye, Sparkles, Workflow } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { COLLECTION_LABEL, type ExploreItem } from "@/lib/studio-explore";
import { EXAMPLE_CAMPAIGNS } from "@/lib/campaign-examples";
import type { WorkflowNodeData } from "@/lib/campaign-types";
import { createCampaignFromExample } from "@/lib/campaign-store";
import { exampleBrief } from "@/lib/journey-brief";
import { BriefBody } from "@/components/askpi/BriefSections";
import { nodeTypes } from "@/components/workflow/nodes";
import { edgeTypes } from "@/components/workflow/edges";
import { elkLayout } from "@/lib/flow-layout";

export const WORKFLOW_BADGE = "border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400";

/**
 * Copy a workflow template into a new Draft journey and open the builder,
 * where Ask Pi opens docked with the journey brief as its first message.
 */
export function useStartWorkflow() {
  const navigate = useNavigate();
  return (item: ExploreItem) => {
    if (!item.workflowExampleId) return;
    const id = createCampaignFromExample(item.workflowExampleId);
    if (!id) { toast.error("Couldn't start that workflow: template not found."); return; }
    toast.success("Draft journey created", { description: `${item.title}: Ask Pi will help you finish setup.` });
    navigate({ to: "/campaigns/$id", params: { id } });
  };
}

/** The full-size preview as its own dialog (used by the Journeys picker). */
export function WorkflowPreviewDialog({ item, onOpenChange, onUse, useLabel = "Use template" }: {
  item: ExploreItem | null;
  onOpenChange: (open: boolean) => void;
  onUse: (item: ExploreItem) => void;
  useLabel?: string;
}) {
  return (
    <Dialog open={!!item} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[88vh] w-[min(1280px,96vw)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none">
        {item && (
          <WorkflowPreviewContent item={item} onClose={() => onOpenChange(false)} onUse={() => onUse(item)} useLabel={useLabel} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Header, graph + description panel, footer. Render inside a full-size DialogContent. */
export function WorkflowPreviewContent({ item, onClose, onUse, useLabel }: {
  item: ExploreItem;
  onClose: () => void;
  onUse: () => void;
  useLabel: string;
}) {
  const exampleId = item.workflowExampleId!;
  const brief = useMemo(() => exampleBrief(exampleId), [exampleId]);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  return (
    <>
      <div className="flex shrink-0 items-start gap-3 border-b border-border px-6 py-4 pr-14">
        <div className="min-w-0 flex-1">
          <DialogTitle className="flex items-center gap-2 text-[17px]">
            <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium", WORKFLOW_BADGE)}>
              <Workflow className="h-3 w-3" /> Workflow
            </span>
            <span className="truncate">{item.title}</span>
          </DialogTitle>
          <DialogDescription className="mt-1 text-[12.5px]">
            {item.collections.map((c) => COLLECTION_LABEL[c]).join(" · ")}
            {brief && <> · {brief.counts.nodes} nodes · {brief.counts.connections} connections</>}
          </DialogDescription>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[minmax(0,1fr)_380px]">
        <div className="relative min-h-[320px]" style={{ background: "var(--canvas-bg)" }}>
          <WorkflowGraph exampleId={exampleId} focusedId={focusedId} />
          <span className="pointer-events-none absolute left-1/2 top-3 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-[11.5px] text-muted-foreground shadow-sm">
            <Eye className="h-3.5 w-3.5" /> Journey preview
          </span>
        </div>
        <aside className="min-h-0 overflow-y-auto border-l border-border bg-background px-5 py-5">
          {brief ? (
            <div className="space-y-5">
              <div className="space-y-2">
                <h3 className="text-[15px] font-semibold leading-snug text-foreground">{item.title}</h3>
                <p className="text-[12.5px] leading-relaxed text-muted-foreground">{item.description}</p>
              </div>
              <BriefBody brief={brief} focusedId={focusedId} onFocus={(id) => setFocusedId((f) => (f === id ? null : id))} />
            </div>
          ) : (
            <p className="px-2 py-8 text-center text-[13px] text-muted-foreground">Workflow not found.</p>
          )}
        </aside>
      </div>

      <div className="flex shrink-0 items-center gap-2 border-t border-border px-6 py-3">
        <p className="mr-auto flex items-start gap-1.5 text-[11.5px] leading-snug text-muted-foreground">
          <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ai" />
          Templates, agents and senders shown are examples. Using this copies the journey as a draft without them, and Ask Pi helps you bind your own.
        </p>
        <Button variant="outline" size="sm" onClick={onClose}>Close</Button>
        <Button size="sm" className="gap-1.5" onClick={onUse}>
          {useLabel} <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </>
  );
}

/**
 * The entire workflow as its real canvas graph (read-only). Reuses the builder's
 * node + edge components and the same ELK layout, so the preview looks exactly
 * like what lands when you use it. A focused step gets the Ask Pi ring and the
 * view pans to it.
 */
function WorkflowGraph({ exampleId, focusedId }: { exampleId: string; focusedId: string | null }) {
  const campaign = EXAMPLE_CAMPAIGNS[exampleId];
  const rf = useRef<ReactFlowInstance | null>(null);

  const { rawNodes, rawEdges } = useMemo(() => {
    if (!campaign) return { rawNodes: [] as Node<WorkflowNodeData>[], rawEdges: [] as Edge[] };
    const rawNodes = campaign.nodes.map((n) => ({
      ...n,
      draggable: false,
      selectable: false,
      connectable: false,
    }));
    const rawEdges = campaign.edges.map((e) => ({ ...e, type: e.type ?? "routed", animated: false }));
    return { rawNodes, rawEdges };
  }, [campaign]);

  // ELK is async and positions the graph left-to-right; mount ReactFlow only
  // once the layout exists so fitView centers on real coordinates.
  const [layout, setLayout] = useState<{ nodes: Node<WorkflowNodeData>[]; edges: Edge[] } | null>(null);
  useEffect(() => {
    let cancelled = false;
    setLayout(null);
    if (!campaign) return;
    elkLayout(rawNodes, rawEdges).then((laid) => { if (!cancelled) setLayout(laid); });
    return () => { cancelled = true; };
  }, [campaign, rawNodes, rawEdges]);

  const nodes = useMemo(
    () => (layout?.nodes ?? []).map((n) => (n.id === focusedId ? { ...n, data: { ...n.data, piFocus: true } } : n)),
    [layout, focusedId],
  );

  useEffect(() => {
    if (!focusedId || !rf.current) return;
    const n = layout?.nodes.find((x) => x.id === focusedId);
    if (!n) return;
    rf.current.setCenter(n.position.x + 120, n.position.y + 40, { zoom: 1, duration: 450 });
  }, [focusedId, layout]);

  if (!campaign) return <p className="px-2 py-8 text-center text-[13px] text-muted-foreground">Workflow not found.</p>;

  return layout ? (
    <ReactFlow
      nodes={nodes}
      edges={layout.edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onInit={(inst) => { rf.current = inst; }}
      fitView
      fitViewOptions={{ padding: 0.15 }}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable={false}
      panOnDrag
      zoomOnScroll
      minZoom={0.2}
      maxZoom={1.5}
      proOptions={{ hideAttribution: true }}
      defaultEdgeOptions={{ type: "routed" }}
    >
      <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="var(--canvas-dot)" />
      <Controls showInteractive={false} className="!shadow-none" />
    </ReactFlow>
  ) : (
    <div className="grid h-full place-items-center text-[12px] text-muted-foreground">Laying out the workflow…</div>
  );
}
