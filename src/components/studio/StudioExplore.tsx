import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Search, ArrowRight, Eye, Workflow, MessageCircle, MessageSquareText, Bot,
  Wrench, Braces, PhoneCall, MessagesSquare, Sparkles, CornerDownRight,
} from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  EXPLORE_TYPES, EXPLORE_COLLECTIONS, COLLECTION_LABEL, EXPLORE_ITEMS,
  filterExplore, exploreTypeCounts,
  type ExploreItem, type ExploreType, type ExploreTypeFilter, type ExploreCollection,
} from "@/lib/studio-explore";
import type { StudioTemplate, StudioChannel } from "@/lib/studio-model";
import {
  StudioTemplateEditor, PhoneScreen, WA_SAMPLES, namedValues, WaButtonIcon, RcsButtonIcon,
} from "@/components/studio/StudioTemplateEditor";
import { fillVariables, type WaTemplate } from "@/lib/waba-templates";
import { fillRcsVariables, templatePlaceholders, type RcsTemplate } from "@/lib/rcs-templates";
import { getAgentTemplate, type AgentRecord } from "@/lib/agent-data";
import { EXAMPLE_CAMPAIGNS } from "@/lib/campaign-examples";
import { NODE_LABELS, NODE_GROUPS, type NodeGroup, type NodeKind } from "@/lib/campaign-types";
import { createCampaignFromExample } from "@/lib/campaign-store";

/* ------------------------------- Type styling ------------------------------ */

const TYPE_META: Record<ExploreType, {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge: string;
  tile: string;
}> = {
  workflow: {
    label: "Workflow",
    icon: Workflow,
    badge: "border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
    tile: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
  },
  whatsapp: {
    label: "WhatsApp",
    icon: MessageCircle,
    badge: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    tile: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
  rcs: {
    label: "RCS",
    icon: MessageSquareText,
    badge: "border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400",
    tile: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  },
  agent: {
    label: "Agent",
    icon: Bot,
    badge: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
    tile: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  },
};

/** The CTA label differs: a workflow is *added* (persisted + opened), the rest are used in place. */
const useLabel = (type: ExploreType) => (type === "workflow" ? "Add workflow" : "Use this");

/* ========================================================================= */
/* Gallery                                                                   */
/* ========================================================================= */

/**
 * Pi Studio → **Explore**. A gallery of ready-to-use starting points: end-to-end
 * workflows, WhatsApp / RCS templates (with placeholder variables), and
 * agents (tools + prompt already wired). Filter by type pill, collection tab
 * and search; **Preview** opens a channel-styled look, and **Use this** drops the
 * item straight into the matching builder:
 *
 *  - template → the Studio editor in *clone* mode (tweak + submit for approval)
 *  - agent    → the Agent builder, hydrated from the template
 *  - workflow → cloned into an editable campaign (added to Campaigns) and opened
 *
 * SMS is intentionally absent — SMS templates are registered off-platform on the
 * DLT portal, so there's no in-product builder for a "Use this" to open into.
 */
export function StudioExplore() {
  const navigate = useNavigate();
  const [type, setType] = useState<ExploreTypeFilter>("all");
  const [collection, setCollection] = useState<ExploreCollection | "all">("all");
  const [q, setQ] = useState("");

  // Preview dialog (click a card) and the clone editor (template "Use this").
  const [preview, setPreview] = useState<ExploreItem | null>(null);
  const [clone, setClone] = useState<StudioTemplate | null>(null);

  const counts = useMemo(() => exploreTypeCounts(), []);
  const items = useMemo(
    () => filterExplore(EXPLORE_ITEMS, type, collection, q),
    [type, collection, q],
  );

  /** Shared "Use this" handoff, called from both the card and the preview footer. */
  const useItem = (item: ExploreItem) => {
    if (item.type === "workflow" && item.workflowExampleId) {
      const id = createCampaignFromExample(item.workflowExampleId);
      if (!id) { toast.error("Couldn't start that workflow — example not found."); return; }
      setPreview(null);
      toast.success("Workflow added to Campaigns", { description: `${item.title} — opening the builder.` });
      navigate({ to: "/campaigns/$id", params: { id } });
      return;
    }
    if (item.type === "agent" && item.agent) {
      setPreview(null);
      navigate({ to: "/agents/new", search: { type: item.agent.agentType, template: item.agent.templateId } });
      return;
    }
    if (item.template) {
      setPreview(null);
      setClone(item.template);
    }
  };

  return (
    <div className="flex h-full flex-col px-8 pb-6">
      {/* Toolbar: type pills + search */}
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {EXPLORE_TYPES.map((t) => {
            const active = type === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setType(t.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition-colors",
                  active
                    ? "border-foreground/15 bg-foreground text-background"
                    : "border-border bg-background text-muted-foreground hover:border-foreground/20 hover:text-foreground",
                )}
              >
                {t.label}
                <span className={cn("tabular-nums", active ? "text-background/70" : "text-muted-foreground/70")}>
                  {counts[t.id]}
                </span>
              </button>
            );
          })}
        </div>
        <div className="relative ml-auto min-w-56 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search Explore…"
            className="h-9 pl-9"
          />
        </div>
      </div>

      {/* Collection tabs */}
      <div className="mt-3 flex shrink-0 flex-wrap items-center gap-1.5">
        <CollectionChip active={collection === "all"} onClick={() => setCollection("all")}>All collections</CollectionChip>
        {EXPLORE_COLLECTIONS.map((c) => (
          <CollectionChip key={c.id} active={collection === c.id} onClick={() => setCollection(c.id)}>
            {c.label}
          </CollectionChip>
        ))}
      </div>

      {/* Cards */}
      <div className="mt-4 min-h-0 flex-1 overflow-y-auto">
        {items.length === 0 ? (
          <div className="grid h-full place-items-center px-4 py-16 text-center text-[13px] text-muted-foreground">
            Nothing here yet — try a different type, collection or search.
          </div>
        ) : (
          <div className="grid gap-4 pb-2 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((item) => (
              <ExploreCard
                key={item.id}
                item={item}
                onPreview={() => setPreview(item)}
                onUse={() => useItem(item)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Footer count */}
      <p className="shrink-0 pt-3 text-[11.5px] text-muted-foreground">
        {items.length === 0
          ? "No matches"
          : `Showing ${items.length} of ${EXPLORE_ITEMS.length} ready-to-use starting points`}
      </p>

      {/* Preview dialog */}
      <ExplorePreviewDialog
        item={preview}
        open={!!preview}
        onOpenChange={(o) => { if (!o) setPreview(null); }}
        onUse={() => preview && useItem(preview)}
      />

      {/* Template "Use this" → clone editor (writes to the channel store, shows in
          Templates + Channels, lands on save / submit for approval). */}
      {clone && (
        <StudioTemplateEditor
          key={`clone:${clone.uid}`}
          open={!!clone}
          onOpenChange={(o) => { if (!o) setClone(null); }}
          channel={clone.channel as StudioChannel}
          mode="clone"
          existing={clone}
        />
      )}
    </div>
  );
}

function CollectionChip({ active, onClick, children }: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-[11.5px] font-medium transition-colors",
        active
          ? "border-primary/30 bg-primary/10 text-primary"
          : "border-border bg-background text-muted-foreground hover:border-foreground/20 hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

/* ------------------------------- Card ------------------------------------- */

function ExploreCard({ item, onPreview, onUse }: {
  item: ExploreItem;
  onPreview: () => void;
  onUse: () => void;
}) {
  const meta = TYPE_META[item.type];
  const Icon = meta.icon;
  return (
    <div className="group flex flex-col rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/20">
      <div className="flex items-start gap-3">
        <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg", meta.tile)}>
          <Icon className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium", meta.badge)}>
              {meta.label}
            </span>
          </div>
          <h3 className="mt-1.5 truncate text-[14px] font-semibold leading-tight text-foreground">{item.title}</h3>
        </div>
      </div>

      <p className="mt-2.5 line-clamp-2 text-[12.5px] leading-relaxed text-muted-foreground">{item.description}</p>

      {/* Tags */}
      {item.tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {item.tags.slice(0, 4).map((tag) => (
            <span key={tag} className="rounded-md bg-accent px-1.5 py-0.5 text-[10.5px] text-muted-foreground">{tag}</span>
          ))}
        </div>
      )}

      {/* Collections + actions */}
      <div className="mt-auto flex items-center justify-between gap-2 pt-4">
        <span className="truncate text-[10.5px] text-muted-foreground/80">
          {item.collections.map((c) => COLLECTION_LABEL[c]).join(" · ")}
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button variant="outline" size="sm" className="h-8 gap-1.5 text-[12px]" onClick={onPreview}>
            <Eye className="h-3.5 w-3.5" /> Preview
          </Button>
          <Button size="sm" className="h-8 gap-1.5 text-[12px]" onClick={onUse}>
            {useLabel(item.type)} <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ========================================================================= */
/* Preview dialog                                                            */
/* ========================================================================= */

function ExplorePreviewDialog({ item, open, onOpenChange, onUse }: {
  item: ExploreItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUse: () => void;
}) {
  const meta = item ? TYPE_META[item.type] : null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        {item && meta && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium", meta.badge)}>
                  {meta.label}
                </span>
                {item.title}
              </DialogTitle>
              <DialogDescription>{item.description}</DialogDescription>
            </DialogHeader>

            <div className="max-h-[60vh] overflow-y-auto pr-1">
              <ExplorePreviewBody item={item} />
            </div>

            <DialogFooter className="items-center">
              <p className="mr-auto text-[11px] text-muted-foreground">
                {item.collections.map((c) => COLLECTION_LABEL[c]).join(" · ")}
              </p>
              <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>Close</Button>
              <Button size="sm" className="gap-1.5" onClick={onUse}>
                {useLabel(item.type)} <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ExplorePreviewBody({ item }: { item: ExploreItem }) {
  if (item.template?.raw.channel === "whatsapp") return <WaPreview t={item.template.raw.template} />;
  if (item.template?.raw.channel === "rcs") return <RcsPreview t={item.template.raw.template} />;
  if (item.type === "agent" && item.agent) {
    const record = getAgentTemplate(item.agent.agentType, item.agent.templateId)?.record;
    return record ? <AgentPreview record={record} /> : <Empty>Agent template not found.</Empty>;
  }
  if (item.type === "workflow" && item.workflowExampleId) {
    return <WorkflowPreview exampleId={item.workflowExampleId} />;
  }
  return <Empty>Nothing to preview.</Empty>;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-2 py-8 text-center text-[13px] text-muted-foreground">{children}</p>;
}

/* ---- Template previews (channel-styled phone) ---- */

function WaPreview({ t }: { t: WaTemplate }) {
  return (
    <div className="mx-auto max-w-xs">
      <PhoneScreen caption="WhatsApp preview with sample values">
        <div className="overflow-hidden rounded-lg rounded-tl-sm bg-white text-[13px] shadow-sm dark:bg-zinc-700">
          {t.format !== "TEXT" && (
            <div className="flex h-24 items-center justify-center bg-black/5 text-[10px] uppercase text-muted-foreground dark:bg-white/5">
              {t.format} header
            </div>
          )}
          <div className="space-y-1.5 px-3 py-2.5">
            {t.format === "TEXT" && t.header?.trim() && (
              <p className="font-semibold text-foreground dark:text-white">{fillVariables(t.header, WA_SAMPLES)}</p>
            )}
            <p className="whitespace-pre-wrap text-zinc-800 dark:text-zinc-100">{fillVariables(t.body, WA_SAMPLES)}</p>
            {t.footer?.trim() && <p className="text-[11px] text-muted-foreground">{t.footer}</p>}
            <p className="pt-0.5 text-right text-[10px] text-muted-foreground">11:30 AM</p>
          </div>
          {t.buttons && t.buttons.length > 0 && (
            <div className="divide-y divide-black/5 border-t border-black/5 dark:divide-white/10 dark:border-white/10">
              {t.buttons.map((b, i) => (
                <div key={i} className="flex items-center justify-center gap-1.5 py-2 text-[12.5px] font-medium text-sky-600 dark:text-sky-400">
                  <WaButtonIcon type={b.type} /> {b.text || "Button"}
                </div>
              ))}
            </div>
          )}
        </div>
      </PhoneScreen>
    </div>
  );
}

function RcsPreview({ t }: { t: RcsTemplate }) {
  const sample = namedValues(templatePlaceholders({ body: t.body, title: t.title }));
  return (
    <div className="mx-auto max-w-xs">
      <PhoneScreen caption="RCS preview with sample values">
        <div className="overflow-hidden rounded-lg rounded-tl-sm bg-white text-[13px] shadow-sm dark:bg-zinc-700">
          {t.type === "RICH_CARD" && (
            <div className="flex h-36 items-center justify-center bg-black/5 text-[10px] uppercase text-muted-foreground dark:bg-white/5">
              {t.media ? t.media.mediaType : "card media"}
            </div>
          )}
          <div className="space-y-1 px-3 py-2.5">
            {t.type === "RICH_CARD" && t.title?.trim() && (
              <p className="font-semibold text-foreground dark:text-white">{fillRcsVariables(t.title, sample)}</p>
            )}
            <p className="whitespace-pre-wrap text-zinc-800 dark:text-zinc-100">{fillRcsVariables(t.body, sample)}</p>
          </div>
        </div>
        {t.buttons && t.buttons.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {t.buttons.map((b, i) => (
              <span key={i} className="inline-flex items-center gap-1 rounded-full border border-sky-500/40 bg-white px-2.5 py-1 text-[11.5px] font-medium text-sky-700 dark:bg-zinc-700 dark:text-sky-300">
                <RcsButtonIcon type={b.type} /> {b.text || "Suggestion"}
              </span>
            ))}
          </div>
        )}
      </PhoneScreen>
    </div>
  );
}

/* ---- Agent preview ---- */

function AgentPreview({ record }: { record: AgentRecord }) {
  const isVoice = record.type === "voice";
  const TypeIcon = isVoice ? PhoneCall : MessagesSquare;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-[12.5px]">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 py-1 font-medium text-foreground">
          <TypeIcon className="h-3.5 w-3.5" /> {isVoice ? "Voice agent" : "WhatsApp chat agent"}
        </span>
        <span className="text-muted-foreground">Prefilled and ready to tweak</span>
      </div>

      <PreviewSection icon={Wrench} label="Tools">
        {record.tools.length ? (
          <div className="flex flex-wrap gap-1.5">
            {record.tools.map((h) => (
              <span key={h} className="rounded-md border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-muted-foreground">{h}</span>
            ))}
          </div>
        ) : <Muted>No tools</Muted>}
      </PreviewSection>

      <PreviewSection icon={Braces} label="Input variables">
        {record.inputVars?.length ? (
          <div className="flex flex-wrap gap-1.5">
            {record.inputVars.map((v) => (
              <span key={v.id} className="rounded-md border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-muted-foreground">{`{{${v.name}}}`}</span>
            ))}
          </div>
        ) : <Muted>None</Muted>}
      </PreviewSection>

      <PreviewSection icon={Sparkles} label="Prompt">
        <p className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border bg-secondary/40 p-3 text-[12px] leading-relaxed text-foreground">
          {record.masterPrompt}
        </p>
      </PreviewSection>

      {record.postCall.length > 0 && (
        <PreviewSection icon={CornerDownRight} label={isVoice ? "Post-call captures" : "Outcomes captured"}>
          <div className="space-y-1.5">
            {record.postCall.map((p) => (
              <div key={p.id} className="text-[12px]">
                <span className="font-mono text-[11px] text-foreground">{p.name}</span>
                {p.values?.length ? (
                  <span className="ml-2 text-muted-foreground">{p.values.join(" · ")}</span>
                ) : null}
              </div>
            ))}
          </div>
        </PreviewSection>
      )}
    </div>
  );
}

/* ---- Workflow preview (flow summary) ---- */

const GROUP_DOT: Record<NodeGroup, string> = {
  system: "bg-muted-foreground/40",
  data: "bg-sky-500",
  logic: "bg-amber-500",
  action: "bg-emerald-500",
  ai: "bg-violet-500",
  ads: "bg-pink-500",
};

function WorkflowPreview({ exampleId }: { exampleId: string }) {
  const campaign = EXAMPLE_CAMPAIGNS[exampleId];
  if (!campaign) return <Empty>Workflow not found.</Empty>;

  // Flow order ≈ node order (example graphs are authored start → end).
  const steps = campaign.nodes
    .filter((n) => n.data.kind !== "start" && n.data.kind !== "end")
    .map((n) => ({
      kind: n.data.kind as NodeKind,
      title: n.data.title || NODE_LABELS[n.data.kind],
      description: n.data.description,
    }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
        <span className="rounded-md bg-accent px-2 py-0.5 font-medium text-foreground">{campaign.nodes.length} nodes</span>
        <span className="rounded-md bg-accent px-2 py-0.5">{campaign.edges.length} connections</span>
        <span>End-to-end — channel templates, agents and tools already wired.</span>
      </div>

      <div className="rounded-xl border border-border p-3">
        <ol className="space-y-0">
          {steps.map((s, i) => (
            <li key={i} className="flex gap-3">
              {/* Rail */}
              <div className="flex flex-col items-center">
                <span className={cn("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", GROUP_DOT[NODE_GROUPS[s.kind]])} />
                {i < steps.length - 1 && <span className="my-0.5 w-px flex-1 bg-border" />}
              </div>
              {/* Step */}
              <div className="min-w-0 pb-3">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{NODE_LABELS[s.kind]}</p>
                <p className="truncate text-[13px] font-medium text-foreground">{s.title}</p>
                {s.description && <p className="truncate text-[11.5px] text-muted-foreground">{s.description}</p>}
              </div>
            </li>
          ))}
        </ol>
      </div>
      <p className="text-[11.5px] text-muted-foreground">
        Adding this clones the full graph into an editable campaign — it lands in your Campaigns list and opens here in the builder.
      </p>
    </div>
  );
}

/* ---- Small shared bits ---- */

function PreviewSection({ icon: Icon, label, children }: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      {children}
    </div>
  );
}

function Muted({ children }: { children: React.ReactNode }) {
  return <p className="text-[12px] text-muted-foreground">{children}</p>;
}
