import { useEffect, useMemo, useState } from "react";
import {
  Search, Plus, ChevronLeft, ChevronRight, MoreHorizontal, Eye, Pencil, CopyPlus, Trash2, Terminal,
  MessageCircle, MessageSquare, MessageSquareText, Image as ImageIcon, Type as TypeIcon,
  Layers, CheckCircle2, Clock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogFooter,
  AlertDialogTitle, AlertDialogDescription, AlertDialogAction, AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  useStudioTemplates, filterStudioTemplates, studioStats,
  CHANNEL_META, STATUS_META,
  type StudioChannel, type StudioStatus, type StudioTemplate,
} from "@/lib/studio-model";
import { StudioTemplateEditor, type EditorMode } from "@/components/studio/StudioTemplateEditor";
import { StudioTemplatePreview } from "@/components/studio/StudioTemplatePreview";
import { GetCurlDialog } from "@/components/integrations/GetCurlDialog";
import {
  waToCurlTemplate, rcsToCurlTemplate, smsToCurlTemplate, type CurlTemplate,
} from "@/lib/template-send";
import { logStudioEvent } from "@/lib/studio-audit";
import { CHANNEL_POLICY, templateCapabilities } from "@/lib/studio-governance";
import { removeWaTemplate } from "@/lib/waba-templates-store";
import { removeRcsTemplate, useRcsConfig } from "@/lib/rcs-store";
import { removeSmsTemplate } from "@/lib/sms-store";
// Channel-native field accessors for the per-channel columns (parity with production).
import { languageLabel } from "@/lib/waba-templates";
import { smsSegments } from "@/lib/sms-templates";
import { agentById, type RcsChannelConfig } from "@/lib/rcs-config";

/** Project a Studio template onto the channel-agnostic Get-cURL descriptor. */
function curlForTemplate(t: StudioTemplate): CurlTemplate {
  if (t.raw.channel === "whatsapp") return waToCurlTemplate(t.raw.template);
  if (t.raw.channel === "rcs") return rcsToCurlTemplate(t.raw.template);
  return smsToCurlTemplate(t.raw.template);
}

const CHANNEL_ICON: Record<StudioChannel, React.ComponentType<{ className?: string }>> = {
  whatsapp: MessageCircle,
  rcs: MessageSquareText,
  sms: MessageSquare,
};

// Channel switcher order + active-icon tint, mirroring Analytics → Channel
// (WhatsApp, SMS, RCS — Voice has no templates, so it's absent here).
const CHANNEL_TABS: StudioChannel[] = ["whatsapp", "sms", "rcs"];
const CHANNEL_TINT: Record<StudioChannel, string> = {
  whatsapp: "text-emerald-500",
  rcs: "text-sky-500",
  sms: "text-violet-500",
};

const STATUS_OPTIONS: StudioStatus[] = ["Approved", "Active", "Pending", "Rejected", "Draft"];

const PAGE_SIZE = 9;

/** One rendered column in the per-channel templates table. */
type Column = {
  key: string;
  label: string;
  /** Right-align the header + cell (used for numeric columns like Segments). */
  align?: "right";
  render: (t: StudioTemplate) => React.ReactNode;
};

/** Resolve the RCS agent backing a template (null for non-RCS / unknown agent). */
function rcsAgent(t: StudioTemplate, cfg: RcsChannelConfig) {
  return t.raw.channel === "rcs" ? agentById(cfg, t.raw.template.agentId) : undefined;
}

/**
 * The channel-native column set, matching production's registry 1:1.
 *
 * - **WhatsApp:** ID · Name (language) · WABA ID · Create date · Category · Status
 * - **RCS:** Name (body) · Agent · Agent ID · Type · Template · Template ID · Approval · Create date
 * - **SMS:** Template ID · Name (body) · Category · Sender ID · Create date · Segments
 *
 * Every grid ends in an `auto` track for the trailing Action menu.
 */
function templateColumns(channel: StudioChannel, cfg: RcsChannelConfig): { grid: string; cols: Column[] } {
  if (channel === "whatsapp") {
    return {
      grid: "grid-cols-[minmax(0,0.9fr)_minmax(0,2fr)_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_auto]",
      cols: [
        { key: "id", label: "ID", render: (t) => <Mono>{t.id}</Mono> },
        { key: "name", label: "Name", render: (t) => <NameCell t={t} subtitle={t.raw.channel === "whatsapp" ? languageLabel(t.raw.template.language) : undefined} /> },
        { key: "waba", label: "WABA ID", render: (t) => <Mono>{(t.raw.channel === "whatsapp" && t.raw.template.wabaId) || "—"}</Mono> },
        { key: "created", label: "Create date", render: (t) => <Plain>{t.createdAt}</Plain> },
        { key: "category", label: "Category", render: (t) => <Badge>{t.category ?? "—"}</Badge> },
        { key: "status", label: "Status", render: (t) => <StatusBadge status={t.status} /> },
      ],
    };
  }
  if (channel === "rcs") {
    return {
      grid: "grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,1fr)_auto]",
      cols: [
        { key: "name", label: "Name", render: (t) => <NameCell t={t} subtitle={t.body} /> },
        { key: "agent", label: "Agent", render: (t) => <Plain>{rcsAgent(t, cfg)?.name ?? "—"}</Plain> },
        { key: "agentId", label: "Agent ID", render: (t) => <Mono>{rcsAgent(t, cfg)?.agentId ?? "—"}</Mono> },
        { key: "type", label: "Type", render: (t) => { const a = rcsAgent(t, cfg); return a ? <Badge>{a.type}</Badge> : <Plain>—</Plain>; } },
        { key: "template", label: "Template", render: (t) => <Plain>{t.contentType}</Plain> },
        { key: "templateId", label: "Template ID", render: (t) => <Mono>{t.id}</Mono> },
        { key: "approval", label: "Approval", render: (t) => <StatusBadge status={t.status} /> },
        { key: "created", label: "Create date", render: (t) => <Plain>{t.createdAt}</Plain> },
      ],
    };
  }
  return {
    grid: "grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.7fr)_auto]",
    cols: [
      { key: "templateId", label: "Template ID", render: (t) => <Mono>{t.id}</Mono> },
      { key: "name", label: "Name", render: (t) => <NameCell t={t} subtitle={t.body} /> },
      { key: "category", label: "Category", render: (t) => <Badge>{t.category ?? "—"}</Badge> },
      { key: "senderId", label: "Sender ID", render: (t) => <Mono>{t.raw.channel === "sms" ? t.raw.template.senderId : "—"}</Mono> },
      { key: "created", label: "Create date", render: (t) => <Plain>{t.createdAt}</Plain> },
      {
        key: "segments", label: "Segments", align: "right",
        render: (t) => <Mono className="text-right">{t.raw.channel === "sms" ? smsSegments(t.raw.template.content, t.raw.template.smsType).segments : "—"}</Mono>,
      },
    ],
  };
}

/**
 * Pi Studio → Templates. One searchable, filterable table across every channel's
 * template registry (WhatsApp / RCS / SMS), unified via {@link useStudioTemplates}.
 * Read + triage surface for the first increment: create/edit open the channel's
 * own form later; for now the create entry points are wired as stubs.
 */
export function StudioTemplates() {
  const all = useStudioTemplates();
  const rcsConfig = useRcsConfig();
  const [q, setQ] = useState("");
  // The registry is always viewed one channel at a time (no "all") — the switcher
  // picks the channel, and "New template" then targets exactly that channel.
  const [channel, setChannel] = useState<StudioChannel>("whatsapp");
  const [status, setStatus] = useState<StudioStatus | "all">("all");
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<{ channel: StudioChannel; mode: EditorMode; existing?: StudioTemplate } | null>(null);
  const [preview, setPreview] = useState<StudioTemplate | null>(null);
  const [toDelete, setToDelete] = useState<StudioTemplate | null>(null);
  const [curlFor, setCurlFor] = useState<StudioTemplate | null>(null);

  const editTemplate = (t: StudioTemplate) => setEditor({ channel: t.channel, mode: "edit", existing: t });
  const cloneTemplate = (t: StudioTemplate) => setEditor({ channel: t.channel, mode: "clone", existing: t });

  const deleteTemplate = (t: StudioTemplate) => {
    if (t.channel === "whatsapp") removeWaTemplate(t.id);
    else if (t.channel === "rcs") removeRcsTemplate(t.id);
    else removeSmsTemplate(t.id);
    logStudioEvent({ action: "deleted", entity: "template", entityName: t.name, channel: t.channel });
    toast.success(`${t.name} deleted`);
    setToDelete(null);
  };

  const stats = useMemo(() => studioStats(all), [all]);
  const filtered = useMemo(
    () => filterStudioTemplates(all, { channel, status, q }),
    [all, channel, status, q],
  );
  // Columns are channel-native (parity with production) — rebuilt when the
  // switcher changes channel or the RCS agent config updates.
  const { grid, cols } = useMemo(() => templateColumns(channel, rcsConfig), [channel, rcsConfig]);

  useEffect(() => { setPage(1); }, [q, channel, status, all.length]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);
  const pageRows = filtered.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE);
  const rangeStart = filtered.length === 0 ? 0 : (pageSafe - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(pageSafe * PAGE_SIZE, filtered.length);

  return (
    <div className="flex h-full flex-col px-8 pb-6">
      {/* Stats strip */}
      <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard icon={Layers} label="All templates" value={stats.total} />
        <StatCard icon={MessageCircle} label="WhatsApp" value={stats.byChannel.whatsapp} tint="text-emerald-500" />
        <StatCard icon={MessageSquareText} label="RCS" value={stats.byChannel.rcs} tint="text-sky-500" />
        <StatCard icon={MessageSquare} label="SMS" value={stats.byChannel.sms} tint="text-violet-500" />
        <StatCard icon={CheckCircle2} label="Approved" value={stats.approved} tint="text-emerald-500" />
        <StatCard icon={Clock} label="Pending" value={stats.pending} tint="text-amber-500" />
      </div>

      {/* Channel switcher — bifurcate the registry by channel (mirrors Analytics → Channel) */}
      <div className="mt-5 flex shrink-0 items-center gap-1 rounded-lg border border-border bg-card p-1">
        {CHANNEL_TABS.map((c) => {
          const Icon = CHANNEL_ICON[c];
          const active = channel === c;
          return (
            <button
              key={c}
              onClick={() => setChannel(c)}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                active ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className={cn("h-3.5 w-3.5", active && CHANNEL_TINT[c])} />
              {CHANNEL_META[c].label}
            </button>
          );
        })}
      </div>

      {/* Toolbar */}
      <div className="mt-3 flex shrink-0 flex-wrap items-end gap-3">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`Search ${CHANNEL_META[channel].label} templates…`}
            className="h-9 pl-9"
          />
        </div>
        <Field label="Status">
          <Select value={status} onValueChange={(v) => setStatus(v as StudioStatus | "all")}>
            <SelectTrigger className="h-9 w-36 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {STATUS_OPTIONS.map((s) => (
                <SelectItem key={s} value={s}>{STATUS_META[s].label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <div className="ml-auto">
          {/* The switcher already picks the channel, so creating targets it directly
              — no channel dropdown. SMS is imported from DLT, hence the verb swap. */}
          <Button size="sm" className="h-9 gap-1.5 text-xs" onClick={() => setEditor({ channel, mode: "create" })}>
            <Plus className="h-4 w-4" />
            {CHANNEL_POLICY[channel].addVerb === "Import"
              ? `Import ${CHANNEL_META[channel].label} template`
              : `New ${CHANNEL_META[channel].label} template`}
          </Button>
        </div>
      </div>

      {/* Table */}
      <div className="mt-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border">
        <div className={cn("grid shrink-0 items-center gap-3 border-b border-border bg-secondary/40 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground", grid)}>
          {cols.map((c) => (
            <span key={c.key} className={cn("truncate", c.align === "right" && "text-right")}>{c.label}</span>
          ))}
          <span className="w-16 text-right">Action</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="px-4 py-16 text-center text-[13px] text-muted-foreground">
              {all.length === 0 ? "No templates yet." : "No templates match your filters."}
            </div>
          ) : (
            pageRows.map((t) => (
              <TemplateRow
                key={t.uid}
                t={t}
                grid={grid}
                cols={cols}
                onOpen={() => setPreview(t)}
                onEdit={() => editTemplate(t)}
                onClone={() => cloneTemplate(t)}
                onDelete={() => setToDelete(t)}
                onCurl={() => setCurlFor(t)}
              />
            ))
          )}
        </div>
      </div>

      {/* Footer / pagination */}
      <div className="flex shrink-0 items-center justify-between gap-3 pt-3">
        <p className="text-[11.5px] text-muted-foreground">
          {filtered.length === 0
            ? `No ${CHANNEL_META[channel].label} templates`
            : `Showing ${rangeStart}–${rangeEnd} of ${filtered.length} ${CHANNEL_META[channel].label} templates`}
        </p>
        {totalPages > 1 && (
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={pageSafe <= 1}
              className="flex h-7 items-center gap-1 rounded-md border border-border px-2 text-[11.5px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <span className="px-1 text-[11.5px] tabular-nums text-muted-foreground">Page {pageSafe} of {totalPages}</span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={pageSafe >= totalPages}
              className="flex h-7 items-center gap-1 rounded-md border border-border px-2 text-[11.5px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Read-only preview (tile click) */}
      <StudioTemplatePreview
        template={preview}
        open={!!preview}
        onOpenChange={(o) => { if (!o) setPreview(null); }}
        onEdit={() => { if (preview) { const t = preview; setPreview(null); editTemplate(t); } }}
        onClone={() => { if (preview) { const t = preview; setPreview(null); cloneTemplate(t); } }}
        onDelete={() => { if (preview) { const t = preview; setPreview(null); setToDelete(t); } }}
      />

      {/* Get cURL — fire this template straight from the Send API */}
      <GetCurlDialog
        template={curlFor ? curlForTemplate(curlFor) : null}
        open={!!curlFor}
        onOpenChange={(o) => { if (!o) setCurlFor(null); }}
      />

      {/* Create / edit / clone editor */}
      {editor && (
        <StudioTemplateEditor
          key={`${editor.channel}:${editor.mode}:${editor.existing?.uid ?? "new"}`}
          open={!!editor}
          onOpenChange={(o) => { if (!o) setEditor(null); }}
          channel={editor.channel}
          mode={editor.mode}
          existing={editor.existing}
        />
      )}

      {/* Delete confirmation */}
      <AlertDialog open={!!toDelete} onOpenChange={(o) => { if (!o) setToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this template?</AlertDialogTitle>
            <AlertDialogDescription>
              {toDelete
                ? `"${toDelete.name}" (${CHANNEL_META[toDelete.channel].label}) will be removed from the registry. This can't be undone.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => toDelete && deleteTemplate(toDelete)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function TemplateRow({ t, grid, cols, onOpen, onEdit, onClone, onDelete, onCurl }: {
  t: StudioTemplate;
  grid: string;
  cols: Column[];
  onOpen: () => void;
  onEdit: () => void;
  onClone: () => void;
  onDelete: () => void;
  onCurl: () => void;
}) {
  const caps = templateCapabilities(t);
  return (
    <button
      onClick={onOpen}
      className={cn("grid w-full items-center gap-3 border-b border-border px-4 py-3 text-left text-[13px] transition-colors last:border-0 hover:bg-accent/40", grid)}
    >
      {cols.map((c) => (
        <span key={c.key} className={cn("min-w-0", c.align === "right" && "text-right")}>{c.render(t)}</span>
      ))}
      <span className="flex w-16 items-center justify-end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <span
              role="button"
              tabIndex={0}
              aria-label="More actions"
              className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground"
            >
              <MoreHorizontal className="h-4 w-4" />
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onSelect={onOpen}><Eye className="mr-2 h-3.5 w-3.5" /> Open</DropdownMenuItem>
            {caps.locked ? (
              // In review → read-only. Duplicate is the only way to change it.
              <DropdownMenuItem onSelect={onClone}><CopyPlus className="mr-2 h-3.5 w-3.5" /> {caps.editLabel}</DropdownMenuItem>
            ) : (
              <>
                {caps.canEdit && <DropdownMenuItem onSelect={onEdit}><Pencil className="mr-2 h-3.5 w-3.5" /> {caps.editLabel}</DropdownMenuItem>}
                {caps.canClone && <DropdownMenuItem onSelect={onClone}><CopyPlus className="mr-2 h-3.5 w-3.5" /> Clone</DropdownMenuItem>}
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onCurl}><Terminal className="mr-2 h-3.5 w-3.5" /> Get cURL</DropdownMenuItem>
            {caps.canDelete && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-3.5 w-3.5" /> Delete</DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </span>
    </button>
  );
}

/* --------------------------- Cell primitives --------------------------- */

/** Monospace, muted, single-line value (IDs, WABA IDs, segment counts). */
function Mono({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("block truncate font-mono text-[12px] text-muted-foreground", className)}>{children}</span>;
}

/** Plain, muted, single-line value (agent names, dates, template kind). */
function Plain({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("block truncate text-[12px] text-muted-foreground", className)}>{children}</span>;
}

/** Neutral pill for taxonomy values (category, agent type). */
function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full border border-border bg-secondary px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground">
      {children}
    </span>
  );
}

/** Review-state pill, coloured by status (Approved / Pending / Rejected / …). */
function StatusBadge({ status }: { status: StudioStatus }) {
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium", STATUS_META[status].badge)}>
      {STATUS_META[status].label}
    </span>
  );
}

/** The Name column: media/text glyph + template name, with an optional subtitle. */
function NameCell({ t, subtitle }: { t: StudioTemplate; subtitle?: string }) {
  return (
    <span className="min-w-0">
      <span className="flex items-center gap-2">
        <TypeGlyph hasMedia={t.hasMedia} />
        <span className="truncate font-medium text-foreground">{t.name}</span>
      </span>
      {subtitle ? <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{subtitle}</span> : null}
    </span>
  );
}

function StatCard({ icon: Icon, label, value, tint }: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number;
  tint?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card px-3.5 py-3">
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        <Icon className={cn("h-3.5 w-3.5", tint ?? "text-muted-foreground")} />
        {label}
      </div>
      <p className="mt-1.5 text-[22px] font-semibold tabular-nums leading-none">{value}</p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label className="block text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}

function TypeGlyph({ hasMedia }: { hasMedia: boolean }) {
  const Icon = hasMedia ? ImageIcon : TypeIcon;
  return (
    <span className="grid h-5 w-5 shrink-0 place-items-center rounded bg-accent text-muted-foreground" title={hasMedia ? "Has media" : "Text"}>
      <Icon className="h-3 w-3" />
    </span>
  );
}
