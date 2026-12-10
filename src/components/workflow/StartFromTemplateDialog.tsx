/**
 * Journeys → Create campaign → "Explore templates": pick a proven workflow
 * to start from. Same catalog as the Workflows in Templates → Explore, filtered
 * by category and channel. "Preview" opens the same full preview (graph plus
 * description panel) and "Use template" does the same as Explore's "Use this":
 * it copies the workflow into a Draft journey and opens the builder with Ask Pi.
 */
import { useMemo, useState } from "react";
import {
  LayoutTemplate, Search, Copy, Eye, FilePlus2, MessageCircle, MessageSquare, MessageSquareText, Phone, Bot,
  ListChecks, Waypoints,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { EXPLORE_ITEMS, EXPLORE_COLLECTIONS, COLLECTION_LABEL, WORKFLOW_WHO_FOR, type ExploreItem, type ExploreCollection } from "@/lib/studio-explore";
import { exampleBrief, CHANNEL_LABEL, type BriefChannel, type JourneyBrief } from "@/lib/journey-brief";
import { WorkflowPreviewDialog, useStartWorkflow } from "@/components/studio/WorkflowPreview";

const CHANNEL_ICON: Record<BriefChannel, React.ComponentType<{ className?: string }>> = {
  whatsapp: MessageCircle, sms: MessageSquare, rcs: MessageSquareText, voice: Phone, chat: Bot,
};
const CHANNEL_ORDER: BriefChannel[] = ["whatsapp", "sms", "rcs", "voice", "chat"];

type Entry = { item: ExploreItem; brief: JourneyBrief };

let cache: Entry[] | null = null;
/** Workflow templates with their briefs (channels, step and setup counts). */
function workflowTemplates(): Entry[] {
  if (!cache) {
    cache = EXPLORE_ITEMS
      .filter((i) => i.type === "workflow" && i.workflowExampleId)
      .map((item) => ({ item, brief: exampleBrief(item.workflowExampleId!)! }))
      .filter((e) => !!e.brief);
  }
  return cache;
}

export function StartFromTemplateDialog({ open, onOpenChange, onStartBlank }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Back to the blank-campaign form. */
  onStartBlank: () => void;
}) {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<ExploreCollection | "all">("all");
  const [channel, setChannel] = useState<BriefChannel | "all">("all");
  const [preview, setPreview] = useState<ExploreItem | null>(null);
  const start = useStartWorkflow();

  const all = useMemo(workflowTemplates, []);
  const categories = EXPLORE_COLLECTIONS.filter((c) => all.some((e) => e.item.collections.includes(c.id)));
  const channels = CHANNEL_ORDER.filter((c) => all.some((e) => e.brief.channels.includes(c)));

  const list = all.filter(({ item, brief }) => {
    if (category !== "all" && !item.collections.includes(category)) return false;
    if (channel !== "all" && !brief.channels.includes(channel)) return false;
    const needle = q.trim().toLowerCase();
    if (!needle) return true;
    return [item.title, item.description, WORKFLOW_WHO_FOR[item.id] ?? "", ...item.tags].join(" ").toLowerCase().includes(needle);
  });

  const use = (item: ExploreItem) => {
    setPreview(null);
    onOpenChange(false);
    start(item);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[88vh] w-[min(920px,96vw)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none">
          <DialogHeader className="shrink-0 space-y-1 border-b border-border px-6 pb-4 pt-5">
            <DialogTitle className="flex items-center gap-2 text-[17px]">
              <LayoutTemplate className="h-5 w-5 text-muted-foreground" /> Start from a template
            </DialogTitle>
            <DialogDescription className="text-[12.5px]">
              Copy a proven journey into a draft. The original account's sender, templates and agents are removed, and Ask Pi helps you bind your own and launch.
            </DialogDescription>
          </DialogHeader>

          <div className="shrink-0 space-y-3 border-b border-border px-6 py-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search templates…" className="h-10 pl-9" />
            </div>
            <div className="flex flex-wrap gap-2">
              <Select value={category} onValueChange={(v) => setCategory(v as ExploreCollection | "all")}>
                <SelectTrigger className="h-9 w-auto gap-2 text-[12.5px]">
                  <span className="text-muted-foreground">Category:</span>
                  <span>{category === "all" ? "All categories" : COLLECTION_LABEL[category]}</span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All categories</SelectItem>
                  {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={channel} onValueChange={(v) => setChannel(v as BriefChannel | "all")}>
                <SelectTrigger className="h-9 w-auto gap-2 text-[12.5px]">
                  <span className="text-muted-foreground">Channels:</span>
                  <span>{channel === "all" ? "All" : CHANNEL_LABEL[channel]}</span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  {channels.map((c) => <SelectItem key={c} value={c}>{CHANNEL_LABEL[c]}</SelectItem>)}
                </SelectContent>
              </Select>
              <span className="ml-auto self-center text-[11.5px] text-muted-foreground">{list.length} of {all.length} templates</span>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto bg-secondary/20 px-6 py-5">
            {list.length === 0 ? (
              <p className="py-16 text-center text-[13px] text-muted-foreground">No templates match. Try another category, channel or search.</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {list.map((e) => (
                  <TemplateCard key={e.item.id} entry={e} onUse={() => use(e.item)} onPreview={() => setPreview(e.item)} />
                ))}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-between border-t border-border px-6 py-3">
            <button onClick={onStartBlank} className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground">
              <FilePlus2 className="h-4 w-4" /> Start blank instead
            </button>
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
          </div>
        </DialogContent>
      </Dialog>

      <WorkflowPreviewDialog
        item={preview}
        onOpenChange={(o) => { if (!o) setPreview(null); }}
        onUse={use}
        useLabel="Use template"
      />
    </>
  );
}

function TemplateCard({ entry, onUse, onPreview }: { entry: Entry; onUse: () => void; onPreview: () => void }) {
  const { item, brief } = entry;
  const primary = item.collections[0];
  return (
    <div className="flex flex-col rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/20">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          <LayoutTemplate className="h-3 w-3" /> {primary ? COLLECTION_LABEL[primary] : "Workflow"}
        </span>
        <span className="rounded-full border border-border px-2 py-0.5 text-[10.5px] tabular-nums text-muted-foreground">{brief.counts.nodes} steps</span>
      </div>
      <h3 className="mt-2.5 text-[15px] font-semibold leading-snug text-foreground">{item.title}</h3>
      <p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-muted-foreground">{item.description}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted-foreground">
        <span className="inline-flex items-center gap-1"><ListChecks className="h-3.5 w-3.5" /> {brief.setup.length} to set up</span>
        <span className="inline-flex items-center gap-1"><Waypoints className="h-3.5 w-3.5" /> {brief.audience.fields.length} attributes</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {brief.channels.map((c) => {
          const Icon = CHANNEL_ICON[c];
          return (
            <span key={c} className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[11.5px] text-foreground">
              <Icon className="h-3 w-3 text-muted-foreground" /> {CHANNEL_LABEL[c]}
            </span>
          );
        })}
      </div>
      <div className="mt-auto pt-4">
        <div className="flex items-center gap-2 border-t border-border pt-3">
          <Button size="sm" className="h-8 flex-1 gap-1.5 text-[12.5px]" onClick={onUse}>
            <Copy className="h-3.5 w-3.5" /> Use template
          </Button>
          <Button size="sm" variant="outline" className="h-8 gap-1.5 text-[12.5px]" onClick={onPreview}>
            <Eye className="h-3.5 w-3.5" /> Preview
          </Button>
        </div>
      </div>
    </div>
  );
}
