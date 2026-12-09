import { useEffect, useMemo, useRef, useState } from "react";
import {
  Plus, Search, Trash2, Pencil, ChevronLeft, ChevronRight, AlertCircle, Info,
  Type as TypeIcon, Image as ImageIcon, Video, X, Link2, UploadCloud, Reply, ExternalLink, Phone,
  MoreHorizontal, CopyPlus, Terminal, Send as SendIcon, FlaskConical,
} from "lucide-react";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { GetCurlDialog } from "@/components/integrations/GetCurlDialog";
import { rcsToCurlTemplate } from "@/lib/template-send";
import { SendTestDialog, SendTestButton } from "@/components/studio/SendTestDialog";
import { rcsTestGate, rcsTestTarget } from "@/lib/template-test";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import type { RcsChannelConfig, RcsAgentType, RcsProvider } from "@/lib/rcs-config";
import { agentById, brandById, agentsForBrand, providerLabel, RCS_AGENT_TYPES } from "@/lib/rcs-config";
import {
  RCS_TEMPLATE_TYPES, RCS_CARD_ORIENTATIONS,
  RCS_BUTTON_TYPES, RCS_BUTTON_LABELS, MAX_BUTTONS, RCS_MAX_CARD_PAYLOAD_KB,
  templatePlaceholders, fillRcsVariables, mediaAccept, mediaFormatsHint,
  mediaKindSpec, orientationSpec, mediaAspectHint,
  validateRcsTemplate, todayLabel,
  type RcsTemplate, type RcsTemplateType, type RcsApprovalStatus,
  type RcsButton, type RcsButtonType, type RcsMedia, type RcsMediaType, type RcsCardOrientation,
} from "@/lib/rcs-templates";
import { useRcsTemplates, upsertRcsTemplate, removeRcsTemplate } from "@/lib/rcs-store";
import { useTemplateHandoff, takeTemplateHandoff } from "@/lib/template-handoff";
import { MediaSlotField, mediaValueErrors, mediaFromAsset, type MediaValue } from "@/components/studio/MediaSlotField";
import { LinksPreview, linksInText, type PreviewLink } from "@/components/studio/LinksPreview";
import { AiCopyAssist } from "@/components/studio/ai/AiCopyAssist";
import { namedValues } from "@/components/studio/preview-bits";
import { rcsSlotFor, rcsThumbnailSlot, RCS_TEXT_RULES } from "@/lib/media-specs";
import { draftCopy, draftTitle, type CopyIssue } from "@/lib/studio-ai";
import { getStudioAssets } from "@/lib/studio-assets";

/**
 * RCS → Templates tab. The RCS template registry: a searchable list plus a rich
 * create/edit form for Text and Rich-card templates.
 *
 * A template is created under an Agent (Brand → Agent), so its Type and the
 * provider that drives the media rules are inherited. Unlike SMS, RCS templates
 * carry a provider **approval status** (Netcore reviews; Jio auto-approves), so
 * the list shows a status column and only Approved templates are offered to
 * campaign nodes. Mock only.
 */
export function RcsTemplates({ config }: { config: RcsChannelConfig }) {
  const templates = useRcsTemplates();
  const [editing, setEditing] = useState<RcsTemplate | null>(null);
  const [creating, setCreating] = useState(false);
  const [isCopy, setIsCopy] = useState(false);

  const close = () => { setCreating(false); setEditing(null); setIsCopy(false); };

  // Explore → "Use this": open the builder pre-filled as a copy of the sample.
  const handoff = useTemplateHandoff();
  useEffect(() => {
    const h = takeTemplateHandoff("rcs");
    if (!h) return;
    setEditing({
      ...h.template,
      id: `rcs_tpl_${Date.now().toString(36)}`,
      name: `${h.template.name}_copy`,
      approvalStatus: "Pending",
      createdAt: todayLabel(),
    });
    setIsCopy(true);
    setCreating(true);
  }, [handoff]);

  const save = (t: RcsTemplate) => {
    upsertRcsTemplate(t);
    toast.success(editing && !isCopy ? `Template ${t.name} updated` : `Template ${t.name} added to the registry`);
    close();
  };

  if (creating) {
    return (
      <RcsTemplateForm
        config={config}
        initial={editing}
        isCopy={isCopy}
        existing={templates}
        onCancel={close}
        onSave={save}
      />
    );
  }

  return (
    <RcsTemplateList
      config={config}
      templates={templates}
      onCreate={() => { setEditing(null); setCreating(true); }}
      onEdit={(t) => { setEditing(t); setCreating(true); }}
      onClone={(t) => {
        const copy: RcsTemplate = {
          ...t,
          id: `rcs_tpl_${Date.now().toString(36)}`,
          name: `${t.name}_copy`,
          approvalStatus: "Pending",
          createdAt: todayLabel(),
        };
        upsertRcsTemplate(copy);
        toast.success(`Cloned as ${copy.name}`);
      }}
      onDelete={(id) => {
        removeRcsTemplate(id);
        toast.success("Template removed from the registry");
      }}
    />
  );
}

/* ================================ List view ================================ */

// Columns: Name | Agent | Agent ID | Type | Template | Template ID | Approval | Create date | Action
const GRID = "grid-cols-[1.6fr_1.2fr_1fr_0.9fr_0.9fr_1fr_1fr_1fr_auto]";

function RcsTemplateList({ config, templates, onCreate, onEdit, onClone, onDelete }: {
  config: RcsChannelConfig;
  templates: RcsTemplate[];
  onCreate: () => void;
  onEdit: (t: RcsTemplate) => void;
  onClone: (t: RcsTemplate) => void;
  onDelete: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const [curlFor, setCurlFor] = useState<RcsTemplate | null>(null);
  const [testFor, setTestFor] = useState<RcsTemplate | null>(null);
  const [typeFilter, setTypeFilter] = useState<RcsAgentType | "all">("all");
  const [status, setStatus] = useState<RcsApprovalStatus | "all">("all");
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return templates.filter((t) => {
      const agent = agentById(config, t.agentId);
      const agentName = agent?.name ?? t.agentId;
      if (needle && !`${t.name} ${t.id} ${agentName}`.toLowerCase().includes(needle)) return false;
      if (typeFilter !== "all" && agent?.type !== typeFilter) return false;
      if (status !== "all" && t.approvalStatus !== status) return false;
      return true;
    });
  }, [templates, q, typeFilter, status, config]);

  useEffect(() => { setPage(1); }, [q, typeFilter, status, templates.length]);

  const PAGE_SIZE = 8;
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);
  const pageRows = filtered.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE);
  const rangeStart = filtered.length === 0 ? 0 : (pageSafe - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(pageSafe * PAGE_SIZE, filtered.length);

  return (
    <div className="flex h-full flex-col px-8 pb-6">
      <div className="flex h-full w-full flex-col">
        {/* Frozen toolbar */}
        <div className="flex shrink-0 flex-wrap items-end gap-3">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search template name, ID or agent…"
              className="h-9 pl-9"
            />
          </div>
          <Field label="Type">
            <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as RcsAgentType | "all")}>
              <SelectTrigger className="h-9 w-40 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                {RCS_AGENT_TYPES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Approval">
            <Select value={status} onValueChange={(v) => setStatus(v as RcsApprovalStatus | "all")}>
              <SelectTrigger className="h-9 w-40 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {(["Approved", "Pending", "Rejected"] as RcsApprovalStatus[]).map((s) => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="ml-auto">
            <Button size="sm" onClick={onCreate} className="h-9 gap-1.5 text-xs">
              <Plus className="h-4 w-4" /> Add Template
            </Button>
          </div>
        </div>

        {/* Table */}
        <div className="mt-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border">
          <div className={cn("grid shrink-0 items-center gap-3 border-b border-border bg-secondary/40 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground", GRID)}>
            <span>Name</span><span>Agent</span><span>Agent ID</span><span>Type</span><span>Template</span><span>Template ID</span>
            <span>Approval</span><span>Create date</span><span className="w-16 text-right">Action</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="px-4 py-16 text-center text-[13px] text-muted-foreground">
                {templates.length === 0
                  ? "No templates yet. Add your first RCS template."
                  : "No templates match your filters."}
              </div>
            ) : (
              pageRows.map((t) => {
                const agent = agentById(config, t.agentId);
                return (
                  <button
                    key={t.id}
                    onClick={() => onEdit(t)}
                    className={cn("grid w-full items-center gap-3 border-b border-border px-4 py-3 text-left text-[13px] transition-colors last:border-0 hover:bg-accent/40", GRID)}
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <TypeGlyph type={t.type} />
                        <span className="truncate font-medium text-foreground">{t.name}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{t.body}</span>
                    </span>
                    <span className="min-w-0 truncate text-muted-foreground">{agent?.name ?? t.agentId}</span>
                    <span className="min-w-0 truncate font-mono text-[11.5px] text-muted-foreground">{t.agentId}</span>
                    <span>{agent ? <AgentTypeTag type={agent.type} /> : <span className="text-[12px] text-muted-foreground">—</span>}</span>
                    <span className="text-[12px] text-muted-foreground">{t.type === "TEXT" ? "Text" : "Rich card"}</span>
                    <span className="min-w-0 truncate font-mono text-[11.5px] text-muted-foreground">{t.id}</span>
                    <span><StatusTag status={t.approvalStatus} /></span>
                    <span className="text-muted-foreground">{t.createdAt}</span>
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
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuItem onSelect={() => onEdit(t)}><Pencil className="mr-2 h-3.5 w-3.5" /> Edit</DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => onClone(t)}><CopyPlus className="mr-2 h-3.5 w-3.5" /> Clone</DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setCurlFor(t)}><Terminal className="mr-2 h-3.5 w-3.5" /> Get Curl</DropdownMenuItem>
                          <DropdownMenuItem disabled={t.approvalStatus !== "Approved"} onSelect={() => setTestFor(t)}>
                            <FlaskConical className="mr-2 h-3.5 w-3.5" /> Send test
                            {t.approvalStatus !== "Approved" && <span className="ml-auto whitespace-nowrap pl-3 text-[10px]">After approval</span>}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            disabled={t.approvalStatus !== "Approved"}
                            onSelect={() => window.open(
                              `/broadcasts?channel=rcs&templateId=${encodeURIComponent(t.id)}`,
                              "_blank",
                              "noopener,noreferrer",
                            )}
                          >
                            <SendIcon className="mr-2 h-3.5 w-3.5" /> Send broadcast
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onSelect={() => onDelete(t.id)} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-3.5 w-3.5" /> Delete</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 pt-3">
          <p className="text-[11.5px] text-muted-foreground">
            {filtered.length === 0
              ? "No templates"
              : `Showing ${rangeStart}–${rangeEnd} of ${filtered.length} templates`}
            {" · submitted to your RCS provider for approval"}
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
      </div>

      <GetCurlDialog
        template={curlFor ? rcsToCurlTemplate(curlFor) : null}
        open={!!curlFor}
        onOpenChange={(open) => { if (!open) setCurlFor(null); }}
      />
      <RcsSendTestDialog config={config} template={testFor} onClose={() => setTestFor(null)} />
    </div>
  );
}

/** Send test for one approved RCS template, from the agent it's registered under. */
function RcsSendTestDialog({ config, template, onClose }: {
  config: RcsChannelConfig;
  template: RcsTemplate | null;
  onClose: () => void;
}) {
  const target = useMemo(() => (template ? rcsTestTarget(template, config) : null), [template, config]);
  return (
    <SendTestDialog
      target={target}
      open={!!template}
      onOpenChange={(open) => { if (!open) onClose(); }}
      renderPreview={({ values }) => template && (
        <RcsPreview
          agentName={agentById(config, template.agentId)?.name ?? "RCS Agent"}
          type={template.type}
          title={template.title ?? ""}
          body={template.body}
          media={template.media ?? { mediaType: "IMAGE", orientation: "VERTICAL", source: "url", url: "" }}
          buttons={template.buttons}
          values={values}
        />
      )}
    />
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

function TypeGlyph({ type }: { type: RcsTemplateType }) {
  const Icon = type === "RICH_CARD" ? ImageIcon : TypeIcon;
  return (
    <span className="grid h-5 w-5 shrink-0 place-items-center rounded bg-accent text-muted-foreground" title={type === "RICH_CARD" ? "Rich card" : "Text"}>
      <Icon className="h-3 w-3" />
    </span>
  );
}

function AgentTypeTag({ type }: { type: RcsAgentType }) {
  const tone =
    type === "Transactional"
      ? "border-ai/30 bg-ai/10 text-ai"
      : "border-border bg-secondary text-muted-foreground";
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium", tone)}>
      {type}
    </span>
  );
}

function StatusTag({ status }: { status: RcsApprovalStatus }) {
  const tone =
    status === "Approved" ? "border-success/30 bg-success/10 text-success"
    : status === "Pending" ? "border-warning/30 bg-warning/10 text-warning"
    : "border-destructive/30 bg-destructive/10 text-destructive";
  const dot =
    status === "Approved" ? "bg-success" : status === "Pending" ? "bg-warning" : "bg-destructive";
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium", tone)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", dot)} /> {status}
    </span>
  );
}

/* =============================== Create form =============================== */

function RcsTemplateForm({ config, initial, isCopy = false, existing, onCancel, onSave }: {
  config: RcsChannelConfig;
  initial: RcsTemplate | null;
  /** True when `initial` is a pre-filled copy (Explore "Use this"), not an edit. */
  isCopy?: boolean;
  existing: RcsTemplate[];
  onCancel: () => void;
  onSave: (t: RcsTemplate) => void;
}) {
  const soleBrandId = config.brands.length === 1 ? config.brands[0].id : "";
  const initialBrandId = initial?.agentId
    ? config.brands.find((b) => b.agents.some((a) => a.id === initial.agentId))?.id ?? soleBrandId
    : soleBrandId;
  const [brandId, setBrandId] = useState(initialBrandId);
  const [agentId, setAgentId] = useState(initial?.agentId ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [type, setType] = useState<RcsTemplateType>(initial?.type ?? "TEXT");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [media, setMedia] = useState<RcsMedia>(
    initial?.media ?? { mediaType: "IMAGE", orientation: "VERTICAL", source: "url", url: "" },
  );
  const [buttons, setButtons] = useState<RcsButton[]>(initial?.buttons ?? []);
  const [showErrors, setShowErrors] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const thumbFileRef = useRef<HTMLInputElement>(null);
  const setThumb = (patch: Partial<NonNullable<RcsMedia["thumbnail"]>>) =>
    setMedia((m) => ({ ...m, thumbnail: { source: "url", ...m.thumbnail, ...patch } }));

  const brand = brandById(config, brandId);
  const provider = brand?.provider;
  const agents = brandId ? agentsForBrand(config, brandId) : [];

  // Agent picker narrows to the chosen brand. Clear an agent that no longer fits.
  useEffect(() => {
    if (agentId && !agents.some((a) => a.id === agentId)) setAgentId("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brandId]);

  // Media rules are provider-specific, so whenever the provider / media type /
  // orientation changes, snap orientation, height and alignment to what that
  // provider actually offers (and clear the ones it doesn't).
  useEffect(() => {
    if (!provider) return;
    setMedia((m) => {
      const kind = mediaKindSpec(provider, m.mediaType);
      const orients = Object.keys(kind.orientations) as RcsCardOrientation[];
      const orientation = orients.includes(m.orientation) ? m.orientation : orients[0];
      const spec = kind.orientations[orientation];
      const height = spec?.heights?.length
        ? (spec.heights.some((h) => h.key === m.height) ? m.height : spec.heights[0].key)
        : undefined;
      const alignment = spec?.alignments?.length
        ? (spec.alignments.some((a) => a.key === m.alignment) ? m.alignment : spec.alignments[0].key)
        : undefined;
      if (orientation === m.orientation && height === m.height && alignment === m.alignment) return m;
      return { ...m, orientation, height, alignment };
    });
  }, [provider, media.mediaType, media.orientation]);

  const kindSpec = provider ? mediaKindSpec(provider, media.mediaType) : undefined;
  const availOrients = kindSpec ? (Object.keys(kindSpec.orientations) as RcsCardOrientation[]) : [];
  const oSpec = provider ? orientationSpec(provider, media.mediaType, media.orientation) : undefined;

  const draft: Partial<RcsTemplate> = {
    id: initial?.id, name, agentId, type, body,
    title: type === "RICH_CARD" ? title : undefined,
    media: type === "RICH_CARD" ? media : undefined,
    buttons,
  };
  // Media must also pass the provider slot (format, size): the pick-time hard block, re-checked on submit.
  const mediaSlotErrors = type === "RICH_CARD" && provider
    ? mediaValueErrors(rcsSlotFor(provider, media.mediaType, mediaAspectHint(provider, media)), rcsMediaValue(media))
    : [];
  const errorList = [...validateRcsTemplate(draft, existing, initial?.id), ...mediaSlotErrors.map((e) => `Media: ${e}`)];
  const errorFor = (needle: string) => errorList.find((e) => e.toLowerCase().startsWith(needle));
  const errors = {
    name: errorFor("template name"),
    agentId: errorFor("agent"),
    body: errorFor("message body"),
    title: errorFor("card title"),
    media: errorList.find((e) => e.toLowerCase().includes("media")),
  };

  const vars = templatePlaceholders({ body, title });

  const setButton = (i: number, patch: Partial<RcsButton>) =>
    setButtons((prev) => prev.map((b, idx) => (idx === i ? { ...b, ...patch } : b)));
  const addButton = () =>
    setButtons((prev) => (prev.length >= MAX_BUTTONS ? prev : [...prev, { type: "REPLY", text: "" }]));
  const removeButton = (i: number) => setButtons((prev) => prev.filter((_, idx) => idx !== i));

  const submit = () => {
    if (errorList.length > 0) {
      setShowErrors(true);
      toast.error("Please fix the highlighted fields before saving.");
      return;
    }
    // New templates land as Pending (submitted to provider); edits keep status.
    onSave({
      id: initial?.id ?? `rcs_tpl_${Date.now().toString(36)}`,
      name: name.trim(),
      agentId,
      type,
      approvalStatus: initial?.approvalStatus ?? "Pending",
      body: body.trim(),
      title: type === "RICH_CARD" ? title.trim() : undefined,
      media: type === "RICH_CARD" ? media : undefined,
      buttons: buttons.filter((b) => b.text.trim()),
      createdAt: initial?.createdAt ?? todayLabel(),
    });
  };

  const agent = agentById(config, agentId);

  // Approved and in-review templates open read-only ("View Template"), like WhatsApp.
  const readOnly = !!initial && !isCopy && (initial.approvalStatus === "Approved" || initial.approvalStatus === "Pending");
  const testGate = rcsTestGate(initial?.approvalStatus, { isNew: !initial || isCopy });
  const [testOpen, setTestOpen] = useState(false);

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-background">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-background/90 px-3 backdrop-blur-xl">
        <button
          onClick={onCancel}
          className="flex h-8 items-center gap-1 rounded-md px-2 text-[12.5px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          <span className="hidden sm:inline">RCS</span>
        </button>
        <span className="text-muted-foreground/40">/</span>
        <span className="truncate text-[13.5px] font-medium">{readOnly ? "View Template" : initial && !isCopy ? "Edit Template" : "Add RCS Template"}</span>
        {readOnly && initial && <StatusTag status={initial.approvalStatus} />}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-8 py-5">
        <div className="mx-auto grid max-w-6xl gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          {/* Form column (a disabled fieldset makes every control read-only in View) */}
          <fieldset disabled={readOnly} className="min-w-0 space-y-4">
            <div className="flex items-start gap-2 rounded-lg border border-dashed border-border bg-muted/30 px-3 py-2.5 text-[11.5px] text-muted-foreground">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                New templates are submitted to your RCS provider for approval (Netcore reviews; Jio auto-approves).
                Only Approved templates can be used in campaign nodes.
              </span>
            </div>

            <Card title="Brand & agent">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Brand" required hint={provider ? `Provider · ${providerLabel(provider)}` : "Registered under one provider"}>
                  <Select value={brandId} onValueChange={setBrandId}>
                    <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Select Brand" /></SelectTrigger>
                    <SelectContent>
                      {config.brands.map((b) => (
                        <SelectItem key={b.id} value={b.id}>{b.name} · {providerLabel(b.provider)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
                <FormField
                  label="Agent"
                  required
                  hint={brandId
                    ? (agent ? `Type · ${agent.type} · ID · ${agent.id}` : "Agents registered under this brand (duplicate display names are allowed, so pick by ID when unsure)")
                    : "Select a brand first"}
                  error={showErrors ? errors.agentId : undefined}
                >
                  <Select value={agentId} onValueChange={setAgentId} disabled={!brandId}>
                    <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Select Agent" /></SelectTrigger>
                    <SelectContent>
                      {agents.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          <span className="flex items-center gap-2">
                            <span>{a.name} · {a.type}</span>
                            <span className="font-mono text-[11px] text-muted-foreground">{a.id}</span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
                <FormField
                  label="Template Name"
                  required
                  hint="A label to identify this template in Pi Commerce"
                  error={showErrors ? errors.name : undefined}
                >
                  <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="welcome_offer_card" className="h-9" />
                </FormField>
                <FormField label="Template type" required>
                  <div className="grid grid-cols-2 gap-1.5">
                    {RCS_TEMPLATE_TYPES.map((t) => (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() => setType(t.value)}
                        className={cn(
                          "flex h-9 items-center justify-center gap-1.5 rounded-md border text-[12.5px] font-medium transition-colors",
                          type === t.value ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:bg-accent",
                        )}
                      >
                        {t.value === "RICH_CARD" ? <ImageIcon className="h-3.5 w-3.5" /> : <TypeIcon className="h-3.5 w-3.5" />}
                        {t.label}
                      </button>
                    ))}
                  </div>
                </FormField>
              </div>
            </Card>

            {/* Rich card extras */}
            {type === "RICH_CARD" && (
              <Card title="Card">
                <FormField label="Card title" required error={showErrors ? errors.title : undefined}>
                  <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Your order is on its way" className="h-9" />
                </FormField>

                {/* Media */}
                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between">
                    <p className="text-[12px] font-medium text-foreground">Media <span className="text-destructive">*</span></p>
                    {provider && (
                      <span className="text-[10.5px] text-muted-foreground">Rules for {providerLabel(provider)}</span>
                    )}
                  </div>

                  {!provider ? (
                    <p className="rounded-lg border border-dashed border-border bg-muted/30 px-3 py-2.5 text-[11.5px] text-muted-foreground">
                      Select a brand to load its provider's media options.
                    </p>
                  ) : (
                    <>
                      <div className="grid gap-2 sm:grid-cols-3">
                        <FormField label="Media type">
                          <Select value={media.mediaType} onValueChange={(v) => setMedia((m) => ({ ...m, mediaType: v as RcsMediaType }))}>
                            <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="IMAGE">Image</SelectItem>
                              <SelectItem value="VIDEO">Video</SelectItem>
                            </SelectContent>
                          </Select>
                        </FormField>
                        <FormField label="Orientation">
                          <Select value={media.orientation} onValueChange={(v) => setMedia((m) => ({ ...m, orientation: v as RcsCardOrientation }))}>
                            <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {RCS_CARD_ORIENTATIONS.filter((o) => availOrients.includes(o.value)).map((o) => (
                                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </FormField>
                        {oSpec?.heights?.length ? (
                          <FormField label="Height">
                            <Select value={media.height} onValueChange={(v) => setMedia((m) => ({ ...m, height: v as RcsMedia["height"] }))}>
                              <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {oSpec.heights.map((h) => (
                                  <SelectItem key={h.key} value={h.key}>{h.label}{h.aspect ? ` · ${h.aspect}` : ""}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </FormField>
                        ) : oSpec?.alignments?.length ? (
                          <FormField label="Alignment">
                            <Select value={media.alignment} onValueChange={(v) => setMedia((m) => ({ ...m, alignment: v as RcsMedia["alignment"] }))}>
                              <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {oSpec.alignments.map((a) => (
                                  <SelectItem key={a.key} value={a.key}>{a.label}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </FormField>
                        ) : (
                          <div className="flex flex-col justify-end pb-1">
                            <p className="text-[10.5px] text-muted-foreground">No further size options for this orientation.</p>
                          </div>
                        )}
                      </div>

                      {/* Media: Assets / upload / generate / URL, checked against
                          this provider + orientation spec (hard block at pick). */}
                      <div className="mt-2">
                        <MediaSlotField
                          slot={rcsSlotFor(provider, media.mediaType, mediaAspectHint(provider, media))}
                          value={rcsMediaValue(media)}
                          onChange={(v) => setMedia((m) => applyRcsMediaValue(m, v))}
                          invalid={showErrors && !!errors.media}
                        />
                        <p className="mt-1 text-[11px] text-muted-foreground">{mediaHint(provider, media)}</p>
                        {showErrors && errors.media && (
                          <p className="mt-1 flex items-center gap-1 text-[11px] text-destructive"><AlertCircle className="h-3 w-3 shrink-0" /> {errors.media}</p>
                        )}
                      </div>

                      {/* Video thumbnail (poster) — provider-specced */}
                      {media.mediaType === "VIDEO" && (
                        <div className="mt-3 rounded-lg border border-border bg-card/40 p-3">
                          <div className="mb-1.5 flex items-center justify-between">
                            <p className="text-[12px] font-medium text-foreground">Thumbnail</p>
                            <span className="text-[10.5px] text-muted-foreground">Poster shown before the video plays</span>
                          </div>
                          <MediaSlotField
                            slot={rcsThumbnailSlot(provider, thumbnailAspect(provider, media))}
                            value={media.thumbnail?.url ? { source: "url", name: media.thumbnail.fileName ?? media.thumbnail.url.split("/").pop() ?? "thumbnail", url: media.thumbnail.url } : null}
                            onChange={(v) => setMedia((m) => ({ ...m, thumbnail: v ? { source: "url", url: v.url, fileName: v.name } : undefined }))}
                          />
                          <p className="mt-1 text-[11px] text-muted-foreground">{thumbnailHint(provider, media)}</p>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </Card>
            )}

            {/* Message body */}
            <Card title="Message">
              {/* RCS AI Assist: named {{variables}}; for a rich card it drafts the
                  title and the description together, within RBM's limits. */}
              <div className={readOnly ? "hidden" : "mb-3"}>
                <AiCopyAssist
                  channel="rcs"
                  current={body}
                  limit={type === "RICH_CARD" ? RCS_TEXT_RULES.descriptionMax : RCS_TEXT_RULES.plainTextMax}
                  emojiMax={3}
                  placeholder={type === "RICH_CARD" ? "Describe the card, e.g. 'Festive sale card with code and expiry'" : "Describe the message, e.g. 'EMI due reminder'"}
                  draft={({ prompt, tone, brandTone, variant }) => ({
                    title: type === "RICH_CARD" ? draftTitle(prompt) : undefined,
                    body: draftCopy({ prompt, channel: "rcs", tone, brandTone, variant }),
                  })}
                  extraChecks={(b) => {
                    const issues: CopyIssue[] = [];
                    if (type === "RICH_CARD" && linksInText(b).length) issues.push({ level: "warn", text: "Links inside a card description aren't tappable on most devices. Put the link on an Open URL button." });
                    return issues;
                  }}
                  onAccept={(s) => {
                    setBody(s.body);
                    if (type === "RICH_CARD" && s.title) setTitle(s.title.slice(0, RCS_TEXT_RULES.titleMax));
                  }}
                />
              </div>
              <FormField
                label={type === "RICH_CARD" ? "Card description" : "Body"}
                required
                hint="Use {{variable}} for values filled in at send time."
                error={showErrors ? errors.body : undefined}
              >
                <Textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Hi {{name}}, your order {{order_id}} has shipped and arrives by {{eta}}."
                  className="min-h-24 resize-none text-sm"
                />
              </FormField>
              {vars.length > 0 && (
                <div className="mt-3">
                  <p className="mb-1.5 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">Variables · {vars.length}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {vars.map((v) => (
                      <span key={v} className="rounded-md border border-border bg-secondary px-2 py-0.5 font-mono text-[11px] text-muted-foreground">{`{{${v}}}`}</span>
                    ))}
                  </div>
                  <p className="mt-2 text-[11px] text-muted-foreground">These become the mapping rows on the RCS node in the campaign builder.</p>
                </div>
              )}
            </Card>

            {/* Buttons */}
            <Card title="Suggestion buttons">
              <div className="space-y-2">
                {buttons.length === 0 && (
                  <p className="text-[11px] text-muted-foreground">No buttons. Add up to {MAX_BUTTONS} — every button becomes a click branch on the RCS node.</p>
                )}
                {buttons.map((b, i) => (
                  <div key={i} className="rounded-lg border border-border bg-card/40 p-3">
                    <div className="flex items-center gap-2">
                      <Select value={b.type} onValueChange={(v) => setButton(i, { type: v as RcsButtonType })}>
                        <SelectTrigger className="h-8 w-36 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {RCS_BUTTON_TYPES.map((t) => <SelectItem key={t} value={t}>{RCS_BUTTON_LABELS[t]}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Input value={b.text} onChange={(e) => setButton(i, { text: e.target.value })} placeholder="Button label" className="h-8 flex-1 text-xs" />
                      <button onClick={() => removeButton(i)} className="grid h-7 w-7 shrink-0 place-items-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label="Remove button">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {b.type === "URL" && (
                      <Input value={b.url ?? ""} onChange={(e) => setButton(i, { url: e.target.value })} placeholder="https://…" className="mt-2 h-8 font-mono text-[11.5px]" />
                    )}
                    {b.type === "DIALER" && (
                      <Input value={b.phone ?? ""} onChange={(e) => setButton(i, { phone: e.target.value })} placeholder="+91…" className="mt-2 h-8 font-mono text-[11.5px]" />
                    )}
                    <p className="mt-1.5 flex items-center gap-1 text-[10.5px] text-muted-foreground">
                      <Reply className="h-3 w-3" /> Becomes a click branch output on the RCS node.
                    </p>
                  </div>
                ))}
                {buttons.length < MAX_BUTTONS && (
                  <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={addButton}>
                    <Plus className="h-3.5 w-3.5" /> Add button
                  </Button>
                )}
              </div>
            </Card>
          </fieldset>

          {/* Preview column */}
          <div className="lg:sticky lg:top-0 lg:self-start">
            <p className="mb-3 text-center text-[12px] font-medium uppercase tracking-wide text-muted-foreground">Preview</p>
            <RcsPreview
              agentName={agent?.name ?? "RCS Agent"}
              type={type}
              title={title}
              body={body}
              media={media}
              buttons={buttons}
            />
            <LinksPreview
              links={rcsPreviewLinks(fillRcsVariables(body, namedValues(vars)), buttons, namedValues(vars))}
              emptyHint="No links yet. Open URL buttons show here, resolved with sample values."
            />
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border bg-background px-8 py-3">
        {readOnly ? (
          <>
            <p className="mr-auto text-[11.5px] text-muted-foreground">
              {initial?.approvalStatus === "Approved"
                ? "Approved, so it can't be edited. To change it, clone it and submit the copy for approval."
                : "Waiting for approval, so it can't be edited until the provider responds."}
            </p>
            <Button variant="ghost" size="sm" onClick={onCancel} className="h-9 text-xs">Close</Button>
            <SendTestButton gate={testGate} onSend={() => setTestOpen(true)} primary />
          </>
        ) : (
          <>
            {initial && !isCopy && <SendTestButton gate={testGate} onSend={() => setTestOpen(true)} />}
            <Button variant="ghost" size="sm" onClick={onCancel} className="h-9 text-xs">Cancel</Button>
            <Button size="sm" onClick={submit} className="h-9 text-xs">{initial && !isCopy ? "Save changes" : "Submit for approval"}</Button>
          </>
        )}
      </div>
      <RcsSendTestDialog config={config} template={testOpen ? initial : null} onClose={() => setTestOpen(false)} />
    </div>
  );
}

/* ============================== Media + links helpers ============================== */

/** RcsMedia → the shared media field's value (resolving library assets by URL). */
function rcsMediaValue(m: RcsMedia): MediaValue | null {
  if (m.source === "upload" || !m.url?.trim()) return null;
  const lib = getStudioAssets().find((a) => a.url === m.url);
  if (lib) return mediaFromAsset(lib);
  return {
    source: m.source === "asset" ? "asset" : "url",
    assetId: m.assetId,
    name: m.fileName ?? m.url.split("/").pop() ?? "media",
    url: m.url,
    previewUrl: m.previewUrl ?? (m.source === "url" ? m.url : undefined),
    mime: m.mime,
    sizeBytes: m.sizeBytes,
    width: m.pixelWidth,
    height: m.pixelHeight,
  };
}

/** Write the shared media field's value back onto RcsMedia (keeps orientation / height). */
function applyRcsMediaValue(m: RcsMedia, v: MediaValue | null): RcsMedia {
  const cleared = { assetId: undefined, previewUrl: undefined, mime: undefined, sizeBytes: undefined, pixelWidth: undefined, pixelHeight: undefined };
  if (!v) return { ...m, ...cleared, source: "url", url: "", fileName: undefined };
  return {
    ...m,
    source: v.source === "asset" ? "asset" : "url",
    url: v.url,
    fileName: v.name,
    assetId: v.assetId,
    previewUrl: v.previewUrl,
    mime: v.mime,
    sizeBytes: v.sizeBytes,
    pixelWidth: v.width,
    pixelHeight: v.height,
  };
}

/** The thumbnail aspect a provider expects for this video card. */
function thumbnailAspect(provider: RcsProvider, media: RcsMedia): string | undefined {
  const t = mediaKindSpec(provider, "VIDEO").thumbnail;
  if (!t) return undefined;
  return (media.height && t.perHeightAspect?.[media.height]) || t.aspect;
}

/** Every link in an RCS template, resolved with sample values (Links in this message). */
function rcsPreviewLinks(bodyFilled: string, buttons: RcsButton[], samples: Record<string, string>): PreviewLink[] {
  const out: PreviewLink[] = linksInText(bodyFilled).map((url) => ({
    where: "Body",
    url,
    note: "Plain text in the bubble. Use an Open URL button for a tappable link.",
  }));
  for (const b of buttons) {
    if (b.type !== "URL" || !b.url?.trim()) continue;
    const resolved = fillRcsVariables(b.url.trim(), samples);
    const errors: string[] = [];
    if (resolved.length > RCS_TEXT_RULES.urlMax) errors.push(`Longer than ${RCS_TEXT_RULES.urlMax} characters.`);
    if (!/^https?:\/\//i.test(resolved)) errors.push("Open URL actions accept http:// or https:// links only.");
    out.push({
      where: `Button · ${b.text || "Open URL"}`,
      url: resolved,
      template: resolved !== b.url.trim() ? b.url.trim() : undefined,
      note: "Opens in the browser (or a webview where supported). Google Messages no longer shows the address on the button, so the label must say where it goes.",
      errors,
      warnings: b.text.trim().length > RCS_TEXT_RULES.suggestionLabelMax ? [`Label is over ${RCS_TEXT_RULES.suggestionLabelMax} characters.`] : [],
    });
  }
  return out;
}

/** Compose the format / size / aspect / thumbnail hint for a media selection. */
function mediaHint(provider: RcsProvider, media: RcsMedia): string {
  const kind = mediaKindSpec(provider, media.mediaType);
  const parts: string[] = [];
  const aspect = mediaAspectHint(provider, media);
  if (aspect) parts.push(`Aspect ${aspect}`);
  parts.push(mediaFormatsHint(media.mediaType));
  parts.push(`≤ ${kind.maxSizeMb} MB`);
  if (media.mediaType === "VIDEO" && kind.thumbnail) {
    const t = kind.thumbnail;
    const thumbAspect = t.aspect ?? (media.height ? t.perHeightAspect?.[media.height] : undefined);
    parts.push(`thumbnail${thumbAspect ? ` ${thumbAspect}` : ""} ≤ ${t.maxSizeKb} KB`);
  }
  parts.push(`card payload ≤ ${RCS_MAX_CARD_PAYLOAD_KB} KB`);
  return parts.join(" · ");
}

/** Format / aspect / size hint for a video's poster thumbnail. */
function thumbnailHint(provider: RcsProvider, media: RcsMedia): string {
  const t = mediaKindSpec(provider, "VIDEO").thumbnail;
  const parts: string[] = [];
  const aspect = t?.aspect ?? (media.height ? t?.perHeightAspect?.[media.height] : undefined);
  if (aspect) parts.push(`Aspect ${aspect}`);
  parts.push(mediaFormatsHint("IMAGE"));
  if (t) parts.push(`≤ ${t.maxSizeKb} KB`);
  return parts.join(" · ");
}

/** Handset preview of an RCS message: agent header, card/text bubble, suggestion chips. */
function RcsPreview({ agentName, type, title, body, media, buttons, values }: {
  agentName: string; type: RcsTemplateType; title: string; body: string; media: RcsMedia; buttons: RcsButton[];
  /** Values to fill in (Send test); defaults to sample values. */
  values?: Record<string, string>;
}) {
  const sampleVars = { ...namedValues(templatePlaceholders({ body, title })), ...values };
  const filledBody = fillRcsVariables(body, sampleVars);
  const filledTitle = fillRcsVariables(title, sampleVars);
  // For a video, the poster thumbnail is what shows before playback.
  const posterLabel =
    media.mediaType === "VIDEO"
      ? media.thumbnail?.source === "upload" ? media.thumbnail.fileName : media.thumbnail?.url
      : undefined;
  const mediaLabel = posterLabel ?? (media.source === "upload" ? media.fileName : media.fileName ?? media.url);
  // Render the real media when we can: the library preview, or the pasted URL.
  const imageSrc = media.mediaType === "IMAGE" ? rcsMediaValue(media)?.previewUrl : undefined;
  const heightPx =
    media.orientation === "VERTICAL"
      ? 150
      : media.height === "SHORT" ? 84 : media.height === "LARGE" ? 160 : 120;
  // Netcore-VI horizontal cards place the media beside the text; alignment
  // decides which side. Everything else is a top banner over the text.
  const aligned = type === "RICH_CARD" && !!media.alignment;

  const mediaTile = imageSrc ? (
    <img src={imageSrc} alt={mediaLabel ?? "Card media"} className="block h-full min-h-[64px] w-full object-cover" />
  ) : (
    <div className="grid h-full min-h-[64px] w-full place-items-center bg-secondary text-muted-foreground">
      {mediaLabel ? (
        <div className="flex flex-col items-center gap-1 px-2 text-center">
          {media.mediaType === "VIDEO" ? <Video className="h-5 w-5" /> : <ImageIcon className="h-5 w-5" />}
          <span className="line-clamp-1 text-[9px] font-mono">{mediaLabel}</span>
        </div>
      ) : (
        media.mediaType === "VIDEO" ? <Video className="h-5 w-5" /> : <ImageIcon className="h-5 w-5" />
      )}
    </div>
  );

  const textBlock = (
    <div className="px-3 py-2.5">
      {type === "RICH_CARD" && filledTitle && <p className="mb-1 text-[12.5px] font-semibold text-foreground">{filledTitle}</p>}
      <p className="whitespace-pre-wrap break-words text-[12px] leading-relaxed text-foreground">
        {filledBody || "Your message content will appear here."}
      </p>
    </div>
  );

  return (
    <div className="mx-auto w-[300px] overflow-hidden rounded-[2rem] border-[6px] border-foreground/85 bg-background shadow-xl">
      <div className="flex items-center justify-center bg-foreground/85 pb-1.5 pt-0.5">
        <div className="h-1 w-16 rounded-full bg-background/30" />
      </div>
      <div className="border-b border-border bg-card px-3 py-2 text-center">
        <p className="truncate text-[12px] font-semibold text-foreground">{agentName}</p>
        <p className="text-[10px] text-muted-foreground">RCS Business Messaging</p>
      </div>
      <div className="min-h-[340px] bg-muted/30 px-3 py-4">
        <div className="max-w-[88%] overflow-hidden rounded-2xl rounded-tl-sm bg-card shadow-sm">
          {aligned ? (
            <div className={cn("flex items-stretch", media.alignment === "RIGHT" && "flex-row-reverse")}>
              <div className="w-[38%] shrink-0 self-stretch [&>div]:h-full">{mediaTile}</div>
              <div className="flex-1">{textBlock}</div>
            </div>
          ) : (
            <>
              {type === "RICH_CARD" && (
                <div style={{ height: heightPx }}>{mediaTile}</div>
              )}
              {textBlock}
            </>
          )}
        </div>
        {/* Suggestion chips */}
        {buttons.filter((b) => b.text.trim()).length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {buttons.filter((b) => b.text.trim()).map((b, i) => (
              <span key={i} className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground">
                {b.type === "URL" ? <ExternalLink className="h-3 w-3" /> : b.type === "DIALER" ? <Phone className="h-3 w-3" /> : <Reply className="h-3 w-3" />}
                {b.text}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <h3 className="mb-3 text-[14px] font-semibold">{title}</h3>
      {children}
    </div>
  );
}

function FormField({ label, required, hint, error, children }: {
  label: string; required?: boolean; hint?: string; error?: string; children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1 block text-[12px] font-medium text-foreground">
        {label} {required && <span className="text-destructive">*</span>}
      </label>
      {children}
      {error ? (
        <p className="mt-1 flex items-center gap-1 text-[11px] text-destructive"><AlertCircle className="h-3 w-3 shrink-0" /> {error}</p>
      ) : hint ? (
        <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
