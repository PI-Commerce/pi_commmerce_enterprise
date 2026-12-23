import { useState, useEffect, useRef, useMemo, useSyncExternalStore, createContext, useContext } from "react";
import { Link } from "@tanstack/react-router";
import { webhooksOfType, activeCountForType } from "@/lib/webhooks-store";
import { AUTO_INCLUDED_FIELDS } from "@/lib/webhooks-data";
import {
  X, Copy, Trash2, AlertCircle, CheckCircle2, Plus, GripVertical, ChevronDown, ChevronRight, Variable,
  Sparkles, GitBranch, FlaskConical, ArrowUp, ArrowDown, ArrowRight, ArrowLeftRight,
  FileSpreadsheet, Loader2, Clock, Hash, Info, Pencil, Eye, Workflow,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useRegion, localizeCurrency } from "@/lib/region";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem, SelectGroup, SelectLabel,
} from "@/components/ui/select";

import { Label } from "@/components/ui/label";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader,
  AlertDialogFooter, AlertDialogTitle, AlertDialogDescription, AlertDialogAction, AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import type { WorkflowNodeData, NodeKind, PresetConfig, PresetBranch, PresetCondition, PresetVarMap, PresetValueRemap, NodeOutput } from "@/lib/campaign-types";
import { NODE_LABELS, SAMPLE_WORKFLOW_VARIABLES, branchConditions } from "@/lib/campaign-types";
import { SEED_TEMPLATES, templatesForWaba, MEDIA_HINTS, validateMediaUrl, couponCodeError, isMediaFormat, TEMPLATE_LIMITS, type MediaFormat } from "@/lib/waba-templates";
import { LOCATION_FIELDS, locationFieldError, type WaLocation, type WaLocationKey } from "@/lib/wa-location";
import { LocationCard } from "@/components/whatsapp/LocationCard";
import { useSelectedWaba, useWorkspaceSession } from "@/lib/waba-store";
import type { Waba, WorkspaceSession } from "@/lib/waba-onboarding";
import {
  whatsappOutputs, resolveWaTemplate, completedOutput, isBranchableButton,
  WA_TIMEOUT_HOURS, DEFAULT_WA_TIMEOUT_HOURS, waTimeoutLabel,
  smsOutputs, SMS_DLR_WINDOWS, DEFAULT_SMS_DLR_WINDOW,
  rcsOutputs, RCS_DLR_WINDOWS, DEFAULT_RCS_DLR_WINDOW,
  chatOutputs,
  flowButton, couponButton,
} from "@/lib/wa-outputs";
import { flowById, getFlowForms, prefillableFields } from "@/lib/flow-forms-seed";
import {
  getFreeformWorkflows, getFreeformPlaceholders, getFreeformCampaignOutputs,
  subscribeFreeformWorkflows,
  type FreeformPlaceholder, type FreeformNodeRecord,
} from "@/lib/freeform-types";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { FreeformCanvas } from "@/components/workflow/FreeformCanvas";
import { useSmsConfig, useSmsTemplates, resolveSmsTemplate } from "@/lib/sms-store";
import { sendersForCategory } from "@/lib/sms-config";
import {
  SMS_CATEGORIES, smsPlaceholders, templateSegments, type SmsCategory,
} from "@/lib/sms-templates";
import { useRcsConfig, useRcsTemplates, resolveRcsTemplate } from "@/lib/rcs-store";
import { agentsForBrand, agentById, brandForAgent } from "@/lib/rcs-config";
import {
  templatePlaceholders, templateButtons,
} from "@/lib/rcs-templates";
import { getTool, TOOLS, type ToolInput } from "@/lib/tool-registry";
import { flattenBody } from "@/lib/tool-body";
import { resolveAgent, voiceAgents, chatAgents, getVersions, getActiveVersion } from "@/lib/agent-data";
import {
  CUSTOM_AI_ACTION,
  transformError, transformsError,
  sanitizeOutputName, conversationContextVariables,
} from "@/lib/ai-transformations";
import { PromptEditor } from "@/components/workflow/PromptEditor";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const VOICE_AGENTS = voiceAgents();
const CHAT_AGENTS = chatAgents();

/** Per-node outcome variables (e.g. `whatsapp_1.session_expired`) contributed by the
 *  action nodes present in the flow — merged into the Conditional variable picker. */
const ExtraVariablesContext = createContext<{ key: string; source: string }[]>([]);

/** Suppresses the static `contact.*` sample fallback when true. Freeform
 *  workflows have no Audience node, so exposing "sample" audience variables
 *  there would let authors branch on data that never exists at runtime. */
const SuppressSampleVariablesContext = createContext(false);

/** Merge flow-derived variables (from the live nodes) with the static sample set.
 *  Dedupes by key (derived wins). When the Audience node has contributed real
 *  `contact.*` fields from its edited schema, the static `contact.*` samples are
 *  dropped so the picker reflects the actual schema, not the demo defaults. */
function mergeVariables(extra: { key: string; source: string }[], suppressSamples = false) {
  if (suppressSamples) {
    // Still dedupe by key so callers that pass their own duplicates are safe.
    const seen = new Set<string>();
    return extra.filter((v) => (seen.has(v.key) ? false : (seen.add(v.key), true)));
  }
  const hasDerivedContact = extra.some((v) => v.key.startsWith("contact."));
  const sample = hasDerivedContact
    ? SAMPLE_WORKFLOW_VARIABLES.filter((v) => !v.key.startsWith("contact."))
    : SAMPLE_WORKFLOW_VARIABLES;
  const seen = new Set<string>();
  const out: { key: string; source: string }[] = [];
  for (const v of [...extra, ...sample]) {
    if (seen.has(v.key)) continue;
    seen.add(v.key);
    out.push(v);
  }
  return out;
}

/** Two-level grouping for the variable pickers: level 1 = the producing node
 *  (its serial) / data source, level 2 = that node's variables. First-seen order. */
function groupVariablesBySource(vars: { key: string; source: string }[]) {
  const order: string[] = [];
  const bySource = new Map<string, { key: string; source: string }[]>();
  for (const s of vars) {
    if (!bySource.has(s.source)) { bySource.set(s.source, []); order.push(s.source); }
    bySource.get(s.source)!.push(s);
  }
  return order.map((source) => ({ source, items: bySource.get(source)! }));
}

/** Labeled `[Variable | Value]` segmented control — replaces the old icon toggle.
 *  `Variable` maps to an upstream key; `Value` hardcodes a constant literal. */
function VarValueToggle({
  mode, disabled, onPick, size = "h-9",
}: { mode: "variable" | "constant"; disabled?: boolean; onPick: (m: "variable" | "constant") => void; size?: string }) {
  return (
    <div className={cn("inline-flex shrink-0 overflow-hidden rounded-md border border-border", size)}>
      {([["variable", "Variable"], ["constant", "Value"]] as const).map(([key, label]) => (
        <button
          key={key}
          type="button"
          disabled={disabled}
          onClick={() => { if (mode !== key) onPick(key); }}
          className={cn(
            "px-2 text-[11px] font-medium transition-colors",
            mode === key ? "bg-foreground text-background" : "bg-background text-muted-foreground hover:bg-accent",
            disabled && "cursor-not-allowed opacity-50",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

// Collision-free local id generator — Date.now() alone collides on rapid clicks,
// producing duplicate React keys and duplicate canvas handle ids.
let uidCounter = 0;
const uid = (prefix: string) => `${prefix}${Date.now().toString(36)}${(uidCounter++).toString(36)}`;

type Props = {
  node: { id: string; data: WorkflowNodeData } | null;
  readOnly?: boolean;
  onClose: () => void;
  onChange: (patch: Partial<WorkflowNodeData>) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  /** Outcome variables exposed by other action nodes in the flow (for the Conditional picker). */
  extraVariables?: { key: string; source: string }[];
  /** When true, do NOT merge the demo `contact.*` fallback samples into the
   *  variable picker. Used by surfaces (like Freeform Workflows) that have no
   *  Audience node, so those variables never exist at runtime and would be a
   *  footgun for authors to branch on. */
  suppressSampleVariables?: boolean;
  /** Every node currently on the workflow — used by the WhatsApp Template
   *  node to enforce the "one BM + one WABA per workflow" cross-node lock.
   *  The first WA node's WABA pin governs the workflow; sibling WA nodes read
   *  the pin instead of picking freely. */
  allNodes?: { id: string; data: WorkflowNodeData }[];
};

const MIN_PANEL_W = 360;
const MAX_PANEL_W = 760;
// Persist the chosen width across open/close within a session.
let persistedPanelWidth = 420;

/** Right-anchored config panel shell with a left-edge drag handle to resize width. */
function ResizablePanel({ children }: { children: React.ReactNode }) {
  const [width, setWidth] = useState(persistedPanelWidth);
  const dragging = useRef(false);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragging.current) return;
      // Panel hugs the right edge, so width grows as the cursor moves left.
      const w = Math.min(MAX_PANEL_W, Math.max(MIN_PANEL_W, window.innerWidth - e.clientX));
      persistedPanelWidth = w;
      setWidth(w);
    };
    const onUp = () => {
      if (!dragging.current) return;
      dragging.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  const startDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    dragging.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  return (
    <div className="pointer-events-none absolute inset-y-0 right-0 z-30 flex">
      <aside
        style={{ width }}
        className="pointer-events-auto relative flex h-full flex-col border-l border-border bg-background shadow-2xl animate-slide-in-right"
      >
        <div
          onMouseDown={startDrag}
          onDoubleClick={() => { persistedPanelWidth = 420; setWidth(420); }}
          className="group absolute inset-y-0 left-0 z-40 w-1.5 cursor-col-resize"
          role="separator"
          aria-orientation="vertical"
          title="Drag to resize · double-click to reset"
        >
          <span className="absolute inset-y-0 left-0 w-px bg-border transition-all group-hover:left-[-1px] group-hover:w-[3px] group-hover:bg-ai" />
        </div>
        {children}
      </aside>
    </div>
  );
}

// onChange swallowed for preset nodes so the real editor's mount-time effects can't
// republish default outputs/abTest over the hand-authored ports (which would
// silently disconnect the example graph's edges mid-demo).
const NOOP_CHANGE = (_patch: Partial<WorkflowNodeData>) => undefined;

export function ConfigPanel({ node, readOnly, onClose, onChange, onDelete, onDuplicate, extraVariables, suppressSampleVariables, allNodes }: Props) {
  if (!node) return null;
  const { data } = node;
  const valid = data.valid !== false;
  const isSystem = data.kind === "start" || data.kind === "end";
  // Preset/example nodes render the *real* editor for this kind, hydrated from
  // data.config — so it looks fully configured AND its dropdowns/inputs are live
  // (the user can open and explore them). We only neuter onChange so the stateful
  // sub-components can't overwrite the authored outputs/abTest (and disconnect the
  // example graph's edges) — field edits stay local to the panel. Snapshot mode
  // (Version History) still passes readOnly to lock everything down.
  const preset = !!data.preset;
  const ro = readOnly;
  const safeChange = preset ? NOOP_CHANGE : onChange;

  return (
    <ExtraVariablesContext.Provider value={extraVariables ?? []}>
    <SuppressSampleVariablesContext.Provider value={!!suppressSampleVariables}>
    <ResizablePanel>
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
              {NODE_LABELS[data.kind]}
            </p>
            <h2 className="mt-0.5 truncate text-base font-semibold">{data.title}</h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className={cn(
          "flex items-center gap-2 border-b px-5 py-2 text-[11.5px]",
          valid ? "border-success/20 bg-success/5 text-success" : "border-destructive/20 bg-destructive/5 text-destructive",
        )}>
          {valid ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}
          {valid ? "Configuration valid" : (data.error ?? "Required fields missing")}
        </div>

        <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-5 space-y-5">
          <NameField data={data} readOnly={ro} onChange={safeChange} />
          {!isSystem && <DescriptionField data={data} readOnly={ro} onChange={safeChange} />}
          {isSystem ? (
            <div className="flex items-start gap-2.5 rounded-lg bg-muted px-3.5 py-3 text-[13px] text-muted-foreground">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                {data.kind === "start"
                  ? "Entry point of the workflow. The name above is how this node is referenced in Analytics."
                  : "Terminal node of the workflow. The name above is how this node is referenced in Analytics."}
              </p>
            </div>
          ) : (
            <NodeFields data={data} nodeId={node.id} readOnly={ro} onChange={safeChange} allNodes={allNodes} />
          )}
        </div>

        {!isSystem && (
          <div className="flex items-center justify-between border-t border-border px-5 py-3">
            <div className="flex items-center gap-1">
              {!data.locked && !ro && (
                <>
                  <Button variant="ghost" size="sm" onClick={onDuplicate} className="h-8 gap-1 px-2 text-xs">
                    <Copy className="h-3.5 w-3.5" /> Duplicate
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-xs text-destructive hover:text-destructive">
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete this node?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This removes <span className="font-medium text-foreground">{data.title}</span> and disconnects its edges. This action cannot be undone.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={onDelete}
                          className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                          Delete node
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </>
              )}
            </div>
            <Button size="sm" disabled={ro || !valid} className="h-8 text-xs">Save</Button>
          </div>
        )}
    </ResizablePanel>
    </SuppressSampleVariablesContext.Provider>
    </ExtraVariablesContext.Provider>
  );
}

/* --------------------------- Name (all nodes) --------------------------- */

function NameField({
  data, readOnly, onChange,
}: { data: WorkflowNodeData; readOnly?: boolean; onChange: (patch: Partial<WorkflowNodeData>) => void }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        Name <span className="text-destructive">*</span>
      </Label>
      <Input
        value={data.title ?? ""}
        disabled={readOnly}
        placeholder={NODE_LABELS[data.kind]}
        onChange={(e) => {
          const v = e.target.value;
          const trimmed = v.trim();
          if (!trimmed) {
            onChange({ title: v, valid: false, error: "Name required" });
          } else {
            onChange({ title: v });
          }
        }}
        className="h-9 text-sm font-medium"
      />
      <p className="text-[11px] text-muted-foreground">
        Shown on the canvas and used as the reference label in Analytics.
      </p>
    </div>
  );
}

/* --------------------------- Description (serial label) --------------------------- */

const DESCRIPTION_MAX = 12;

function DescriptionField({
  data, readOnly, onChange,
}: { data: WorkflowNodeData; readOnly?: boolean; onChange: (patch: Partial<WorkflowNodeData>) => void }) {
  return (
    <div className="space-y-1.5">
      <Label className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        <span>Description</span>
        {data.serial && <span className="font-mono normal-case tracking-normal text-muted-foreground/80">{data.serial}</span>}
      </Label>
      <Input
        value={data.description ?? ""}
        disabled={readOnly}
        maxLength={DESCRIPTION_MAX}
        placeholder="Short label (≤12 chars)"
        onChange={(e) => onChange({ description: e.target.value.slice(0, DESCRIPTION_MAX) })}
        className="h-9 text-sm"
      />
      <p className="text-[11px] text-muted-foreground">
        Appears under the node as <span className="font-mono">{data.serial ? `${data.serial} • ${data.description || "…"}` : "serial • description"}</span>.
      </p>
    </div>
  );
}

/* --------------------------- Per-kind fields --------------------------- */

function NodeFields({
  data, nodeId, readOnly, onChange, allNodes,
}: {
  data: WorkflowNodeData;
  nodeId?: string;
  readOnly?: boolean;
  onChange: (patch: Partial<WorkflowNodeData>) => void;
  allNodes?: { id: string; data: WorkflowNodeData }[];
}) {
  return (
    <KindFields
      kind={data.kind}
      config={data.config}
      serial={data.serial}
      nodeId={nodeId}
      readOnly={readOnly}
      onChange={onChange}
      allNodes={allNodes}
    />
  );
}

function KindFields({
  kind, config, serial, nodeId, readOnly, onChange, allNodes,
}: {
  kind: NodeKind;
  config?: PresetConfig;
  serial?: string;
  nodeId?: string;
  readOnly?: boolean;
  onChange: (patch: Partial<WorkflowNodeData>) => void;
  allNodes?: { id: string; data: WorkflowNodeData }[];
}) {
  const mark = (valid: boolean, error?: string) => onChange({ valid, error });

  switch (kind) {
    case "start":
    case "end":
      return null;

    case "audience":
      return <AudienceFields config={config} readOnly={readOnly} mark={mark} onChange={onChange} allNodes={allNodes} />;

    case "apiToolCall":
      return <ApiToolCallFields config={config} readOnly={readOnly} mark={mark} onChange={onChange} />;

    case "conditional":
      return <ConditionalFields config={config} readOnly={readOnly} mark={mark} onChange={onChange} />;

    case "abSplit":
      return <AbSplitFields config={config} readOnly={readOnly} mark={mark} onChange={onChange} />;

    case "delay":
      return <DelayFields config={config} readOnly={readOnly} mark={mark} onChange={onChange} />;

    case "aiTransform":
      return <AiTransformFields config={config} readOnly={readOnly} mark={mark} onChange={onChange} />;

    case "voiceCall":
      return <VoiceCallFields config={config} readOnly={readOnly} mark={mark} onChange={onChange} />;

    case "whatsapp":
      return (
        <WhatsAppFields
          config={config}
          readOnly={readOnly}
          mark={mark}
          onChange={onChange}
          currentNodeId={nodeId}
          allNodes={allNodes}
        />
      );

    case "whatsappFreeform":
      return <WhatsAppFreeformFields config={config} serial={serial} readOnly={readOnly} mark={mark} onChange={onChange} />;

    case "aiChat":
      return <AiChatFields config={config} readOnly={readOnly} mark={mark} onChange={onChange} />;

    case "sms":
      return <SmsFields config={config} readOnly={readOnly} mark={mark} onChange={onChange} />;

    case "rcs":
      return <RcsFields config={config} readOnly={readOnly} mark={mark} onChange={onChange} />;

    case "adsCampaign":
      return <AdsCampaignFields readOnly={readOnly} mark={mark} />;

    case "needsReview":
      return <NeedsReviewFields config={config} readOnly={readOnly} mark={mark} onChange={onChange} />;
  }
}

/* --------------------------- Audience --------------------------- */

// Audience node (v1 redesign — scope B1–B6): exactly two configurable sections,
// Schema + Phone Number Selection (the node Name is the panel-top field). The schema
// is derived from a *sample* CSV (column headers + count only — rows are never parsed
// or stored) OR defined manually as typed fields. No source-type modes, primary key,
// duplicate validation, row-level phone validation, filtering, or runtime endpoint —
// runtime data delivery now lives in the Run modal + Data tab.
function AudienceFields({
  config, readOnly, mark, onChange, allNodes,
}: {
  config?: PresetConfig;
  readOnly?: boolean;
  mark: (v: boolean, e?: string) => void;
  onChange?: (patch: Partial<WorkflowNodeData>) => void;
  allNodes?: { id: string; data: WorkflowNodeData }[];
}) {
  // Schema is *always* hand-editable as key → data-type rows. A CSV drop is purely a
  // convenience: it merges its column headers into those same rows (new names appended,
  // existing names left untouched), and the user can keep editing afterward.
  const seededFields: SchemaField[] = config?.fields
    ?? (config?.csvKeys ?? CSV_KEYS).map((k, i) => ({ id: `f${i + 1}`, name: k, type: "String" as const }));

  const [fields, setFields] = useState<SchemaField[]>(seededFields.length ? seededFields : [{ id: "f1", name: "", type: "String" }]);
  const [fileName, setFileName] = useState(config?.fileName ?? "");
  const [importing, setImporting] = useState(false);
  const namedFields = fields.filter((f) => f.name.trim());

  // Phone field selection (accepts legacy phoneCol/phoneField from preset configs).
  const [phoneField, setPhoneField] = useState(config?.phoneField ?? config?.phoneCol ?? "");

  const keys = namedFields.map((f) => f.name);
  const schemaOk = namedFields.length > 0;
  const phoneTypeOk = namedFields.some((f) => f.name === phoneField && f.type === "String");
  const phoneOk = !!phoneField && keys.includes(phoneField) && phoneTypeOk;

  // ---- Sender pin (BM + WABA) — optional by default, required as soon as
  // any WhatsApp Template node is added to the workflow. The workflow's whole
  // send identity lives here so downstream WA nodes only pick a phone.
  const session = useWorkspaceSession();
  const [audienceBmId, setAudienceBmId] = useState<string>(config?.audienceBmId ?? "");
  const [audienceWabaId, setAudienceWabaId] = useState<string>(config?.audienceWabaId ?? "");
  const wabasForBm = session?.wabas.filter((w) => w.bmId === audienceBmId) ?? [];
  const hasWhatsAppNode = (allNodes ?? []).some((n) => n.data.kind === "whatsapp");
  const senderOk = !hasWhatsAppNode || (!!audienceBmId && !!audienceWabaId);

  useEffect(() => {
    const ok = schemaOk && phoneOk && senderOk;
    const err = !schemaOk
      ? "Add at least one schema field"
      : !phoneField ? "Select the phone number field"
      : !keys.includes(phoneField) ? "Phone field is not in the current schema"
      : !phoneTypeOk ? "Phone field must be a String type"
      : !senderOk ? "Add BM and WABA in Sender: this workflow has a WhatsApp node"
      : undefined;
    mark(ok, err);
  }, [schemaOk, phoneOk, phoneField, senderOk]);

  // CSV drop — simulates reading the header row only, then *merges* any new columns into
  // the existing editable rows (never clobbers what's already there).
  const onFile = (name?: string) => {
    if (!name) return;
    setFileName(name);
    setImporting(true);
    setTimeout(() => {
      setFields((prev) => {
        const existing = new Set(prev.filter((f) => f.name.trim()).map((f) => f.name));
        const additions = CSV_KEYS
          .filter((k) => !existing.has(k))
          .map((k) => ({ id: uid("f"), name: k, type: "String" as const }));
        // Drop any leading blank placeholder row if we're adding real columns.
        const base = prev.filter((f) => f.name.trim());
        const merged = [...base, ...additions];
        return merged.length ? merged : prev;
      });
      setImporting(false);
      toast.success("Columns merged", { description: `${CSV_KEYS.length} columns read · row data not stored` });
    }, 900);
  };

  return (
    <>
      {/* Section: Schema — optional CSV merge on top (the input), then the
          always-editable key → type rows it populates (the result). */}
      <Section title="Schema">
        <div className="space-y-3">
          <p className="text-[11px] text-muted-foreground">Define the runtime variables downstream nodes can use. Drop a CSV to populate them, or edit them by hand below.</p>

          {/* Optional CSV merge — sits above the rows it feeds into */}
          {fileName ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2.5 text-[12px]">
              <div className="flex min-w-0 items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 shrink-0 text-chart-2" />
                <span className="truncate font-medium">{fileName}</span>
                <span className="shrink-0 rounded-full border border-border bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground">
                  {importing ? "Reading…" : "Merged"}
                </span>
              </div>
              {!readOnly && !importing && (
                <label className="shrink-0 cursor-pointer text-[11px] text-muted-foreground hover:text-foreground">
                  Replace
                  <input type="file" accept=".csv" className="hidden" disabled={readOnly} onChange={(e) => onFile(e.target.files?.[0]?.name ?? "sample.csv")} />
                </label>
              )}
            </div>
          ) : (
            <label className="flex h-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border bg-muted/30 px-3 text-center text-xs text-muted-foreground hover:bg-muted/60">
              <input type="file" accept=".csv" className="hidden" disabled={readOnly} onChange={(e) => onFile(e.target.files?.[0]?.name ?? "sample.csv")} />
              <FileSpreadsheet className="h-5 w-5 text-chart-2" />
              <span>Drop a CSV to populate columns (optional)</span>
            </label>
          )}

          <div className="border-t border-border/60" />

          <SchemaFieldsEditor fields={fields} setFields={setFields} readOnly={readOnly} />
          <p className="text-[11px] text-muted-foreground">Only column headers are read — row data is never parsed or stored.</p>
        </div>
      </Section>

      {/* Section: Phone Number Selection */}
      <Section title="Phone Number Selection">
        <Field label="Phone number field" required>
          <SelectLike disabled={readOnly} options={keys} placeholder={keys.length ? "Select phone field…" : "Add a schema field first"} defaultValue={phoneField} onPick={setPhoneField} />
        </Field>
        {phoneField && !phoneTypeOk && (
          <StatusBanner ok={false} title="Phone field must be a String type" detail="Change the mapped field’s data type to String." />
        )}
        <p className="text-[11px] text-muted-foreground">Required when the workflow contains Voice or WhatsApp nodes. Must be a String field.</p>
      </Section>

      {/* Section: Sender (collapsible, optional by default; mandatory as soon
          as any WhatsApp node is on the canvas). BM and WABA on the Audience
          node give the whole workflow one sender identity. WhatsApp Template
          nodes then only pick a phone. */}
      <AudienceSenderSection
        session={session}
        audienceBmId={audienceBmId}
        audienceWabaId={audienceWabaId}
        wabasForBm={wabasForBm}
        hasWhatsAppNode={hasWhatsAppNode}
        senderOk={senderOk}
        readOnly={readOnly}
        onBmChange={(v) => {
          setAudienceBmId(v);
          const firstWaba = session?.wabas.find((w) => w.bmId === v);
          const nextWabaId = firstWaba?.id ?? "";
          setAudienceWabaId(nextWabaId);
          onChange?.({ config: { ...config, audienceBmId: v, audienceWabaId: nextWabaId } });
        }}
        onWabaChange={(v) => {
          setAudienceWabaId(v);
          onChange?.({ config: { ...config, audienceBmId, audienceWabaId: v } });
        }}
      />
    </>
  );
}

/**
 * Collapsible Sender block on the Audience node's config panel. Optional
 * until any WhatsApp Template node is added to the workflow, then required.
 * Auto-expands when required-and-unset so the merchant sees the fields
 * without clicking. Otherwise defaults to closed to keep the config panel
 * short for voice-only or SMS-only workflows.
 */
function AudienceSenderSection({
  session, audienceBmId, audienceWabaId, wabasForBm,
  hasWhatsAppNode, senderOk, readOnly,
  onBmChange, onWabaChange,
}: {
  session: WorkspaceSession | null;
  audienceBmId: string;
  audienceWabaId: string;
  wabasForBm: Waba[];
  hasWhatsAppNode: boolean;
  senderOk: boolean;
  readOnly?: boolean;
  onBmChange: (id: string) => void;
  onWabaChange: (id: string) => void;
}) {
  // Open by default when: sender is required and not set, OR any value is
  // already picked (so returning to the node keeps the selection visible).
  const shouldStartOpen = (hasWhatsAppNode && !senderOk) || !!audienceBmId || !!audienceWabaId;
  const [open, setOpen] = useState(shouldStartOpen);
  useEffect(() => {
    if (hasWhatsAppNode && !senderOk) setOpen(true);
  }, [hasWhatsAppNode, senderOk]);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="flex w-full items-center justify-between rounded-md px-1 py-1 text-left hover:bg-accent/40"
        >
          <span className="flex items-center gap-2">
            <span className="text-[13px] font-medium">WhatsApp Sender</span>
            {hasWhatsAppNode ? (
              <span className="inline-flex items-center rounded-full border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[10px] font-medium text-warning">
                Required
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full border border-border bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                Optional
              </span>
            )}
          </span>
          <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-2 space-y-3">
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Pick the Business Manager (BM) and a WhatsApp Business Account (WABA) under it that this workflow will use to send WhatsApp messages from. Mandatory as soon as you add a WhatsApp Template node. Each WhatsApp node in the workflow then lets you pick which phone number under this WABA to send from.
        </p>
        <Field label="Business Manager" required={hasWhatsAppNode}>
          <Select value={audienceBmId || undefined} disabled={readOnly} onValueChange={onBmChange}>
            <SelectTrigger className="h-9 text-sm">
              <SelectValue placeholder="Select Business Manager…" />
            </SelectTrigger>
            <SelectContent>
              {(session?.businessManagers ?? []).map((b) => (
                <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="WhatsApp Business Account" required={hasWhatsAppNode}>
          <Select
            value={audienceWabaId || undefined}
            disabled={readOnly || !audienceBmId}
            onValueChange={onWabaChange}
          >
            <SelectTrigger className="h-9 text-sm">
              <SelectValue placeholder="Select WABA…" />
            </SelectTrigger>
            <SelectContent>
              {wabasForBm.map((w) => (
                <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </CollapsibleContent>
    </Collapsible>
  );
}

/* Fallback column keys for the sample-CSV demo (only the header row is read). */
const CSV_KEYS = ["customer_id", "phone", "first_name", "last_name", "city", "tier", "loan_amount"];

function StatusBanner({ ok, title, detail }: { ok: boolean; title: string; detail?: string }) {
  return (
    <div className={cn(
      "flex items-start gap-2 rounded-md border px-2.5 py-2 text-[11.5px]",
      ok ? "border-success/30 bg-success/5 text-success" : "border-destructive/30 bg-destructive/5 text-destructive",
    )}>
      {ok ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        {detail && <p className={cn("text-[11px]", ok ? "text-success/80" : "text-destructive/80")}>{detail}</p>}
      </div>
    </div>
  );
}

/* --------------------------- Manual schema fields --------------------------- */

type SchemaField = { id: string; name: string; type: "String" | "Number" | "Boolean" };

function SchemaFieldsEditor({
  fields, setFields, readOnly,
}: { fields: SchemaField[]; setFields: React.Dispatch<React.SetStateAction<SchemaField[]>>; readOnly?: boolean }) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[1fr_120px_auto] gap-1.5 px-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
        <span>Field name</span><span>Data type</span><span />
      </div>
      {fields.map((f) => (
        <div key={f.id} className="grid grid-cols-[1fr_120px_auto] items-center gap-1.5">
          <Input value={f.name} disabled={readOnly} placeholder="field_name" onChange={(e) => setFields((xs) => xs.map((x) => x.id === f.id ? { ...x, name: e.target.value } : x))} className="h-9 font-mono text-[12px]" />
          <SelectLike disabled={readOnly} options={["String", "Number", "Boolean"]} defaultValue={f.type} onPick={(v) => setFields((xs) => xs.map((x) => x.id === f.id ? { ...x, type: v as SchemaField["type"] } : x))} />
          <button disabled={readOnly || fields.length <= 1} onClick={() => setFields((xs) => xs.filter((x) => x.id !== f.id))} className="text-muted-foreground hover:text-destructive disabled:opacity-30" aria-label="Remove field">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
      <Button size="sm" variant="outline" disabled={readOnly} onClick={() => setFields((xs) => [...xs, { id: uid("f"), name: "", type: "String" }])} className="h-8 w-full text-xs">
        <Plus className="mr-1 h-3 w-3" /> Add field
      </Button>
    </div>
  );
}

/* --------------------------- Conditional --------------------------- */

const COMPARISON_OPERATORS = [
  "equals", "not equals", "greater than", "less than",
  "greater than or equal to", "less than or equal to",
  "between", "not between",
  "contains", "does not contain", "exists", "does not exist",
];
const VALUELESS_OPERATORS = new Set(["exists", "does not exist"]);
const RANGE_OPERATORS = new Set(["between", "not between"]);

function ConditionalFields({ config, readOnly, mark, onChange }: { config?: PresetConfig; readOnly?: boolean; mark: (v: boolean, e?: string) => void; onChange: (patch: Partial<WorkflowNodeData>) => void }) {
  const { symbol } = useRegion();
  // Normalize every branch (new or legacy flat shape) to `{ conditions[], logic }`.
  const [branches, setBranches] = useState<PresetBranch[]>(() =>
    (config?.branches ?? [
      { id: "bA", label: "High value", conditions: [{ variable: "contact.tier", op: "equals", value: "gold" }] },
      { id: "bB", label: "Engaged", conditions: [{ variable: "wa.delivery_state", op: "equals", value: "read" }] },
    ]).map((b) => ({
      id: b.id,
      label: localizeCurrency(b.label, symbol),
      logic: b.logic ?? "AND",
      conditions: branchConditions(b),
    })),
  );
  const update = (i: number, patch: Partial<PresetBranch>) => {
    setBranches((b) => b.map((x, idx) => idx === i ? { ...x, ...patch } : x));
    mark(true);
  };
  // Update a single condition within branch `i`.
  const updateCond = (i: number, ci: number, patch: Partial<PresetCondition>) => {
    setBranches((b) => b.map((x, idx) => idx === i
      ? { ...x, conditions: (x.conditions ?? []).map((c, cidx) => cidx === ci ? { ...c, ...patch } : c) }
      : x));
    mark(true);
  };
  const addCond = (i: number) => update(i, { conditions: [...(branches[i].conditions ?? []), { variable: "", op: "equals", value: "" }] });
  const removeCond = (i: number, ci: number) => update(i, { conditions: (branches[i].conditions ?? []).filter((_, cidx) => cidx !== ci) });

  // Publish each branch (+ an always-on default/else) as a labeled output handle, and
  // persist the branch config so edits survive reopen.
  useEffect(() => {
    onChange({
      config: { ...config, branches },
      outputs: [
        ...branches.map((b, i) => ({ id: b.id, label: b.label || `Branch ${i + 1}`, kind: "branch" as const })),
        { id: "default", label: "Default / else", kind: "default" as const },
      ],
    });
  }, [branches]);

  return (
    <Section title="Branches (evaluated top → bottom)">
      <div className="space-y-2">
        {branches.map((b, i) => {
          const conds = b.conditions ?? [];
          return (
          <div key={b.id} className="rounded-lg border border-border bg-card p-2.5 space-y-2">
            <div className="flex items-center gap-1.5">
              <GripVertical className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-[11px] font-medium text-muted-foreground">#{i + 1}</span>
              <Input value={b.label} disabled={readOnly} onChange={(e) => update(i, { label: e.target.value })} className="h-7 text-xs" placeholder="Branch label" />
              <button disabled={readOnly} onClick={() => setBranches((bs) => bs.filter((_, idx) => idx !== i))} className="text-muted-foreground hover:text-destructive">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-1.5">
              {conds.map((c, ci) => (
                <div key={ci} className="space-y-1.5">
                  {ci > 0 && (
                    // AND/OR joiner — a single logic applies to the whole branch.
                    <div className="flex items-center gap-1.5 py-0.5">
                      <div className="h-px flex-1 bg-border" />
                      <div className="inline-flex overflow-hidden rounded-md border border-border">
                        {(["AND", "OR"] as const).map((op) => (
                          <button
                            key={op}
                            type="button"
                            disabled={readOnly}
                            onClick={() => update(i, { logic: op })}
                            className={cn(
                              "px-2 py-0.5 text-[10.5px] font-semibold transition-colors",
                              (b.logic ?? "AND") === op ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-accent",
                            )}
                          >
                            {op}
                          </button>
                        ))}
                      </div>
                      <div className="h-px flex-1 bg-border" />
                    </div>
                  )}
                  <div className="flex items-start gap-1.5">
                    <div className="flex-1 space-y-1.5">
                      <VariablePicker value={c.variable} disabled={readOnly} onChange={(v) => updateCond(i, ci, { variable: v })} />
                      <div className="grid grid-cols-2 gap-1.5">
                        <SelectLike disabled={readOnly} options={COMPARISON_OPERATORS} defaultValue={c.op} onPick={(v) => updateCond(i, ci, { op: v })} />
                        {RANGE_OPERATORS.has(c.op) ? (
                          // Range operators take two inclusive bounds — "[min] and [max]".
                          <div className="flex items-center gap-1">
                            <Input value={c.value} disabled={readOnly} onChange={(e) => updateCond(i, ci, { value: e.target.value })} className="h-9 text-sm" placeholder="Min" />
                            <span className="px-0.5 text-[11px] text-muted-foreground">and</span>
                            <Input value={c.value2 ?? ""} disabled={readOnly} onChange={(e) => updateCond(i, ci, { value2: e.target.value })} className="h-9 text-sm" placeholder="Max" />
                          </div>
                        ) : (
                          <Input value={c.value} disabled={readOnly || VALUELESS_OPERATORS.has(c.op)} onChange={(e) => updateCond(i, ci, { value: e.target.value })} className="h-9 text-sm" placeholder={VALUELESS_OPERATORS.has(c.op) ? "—" : "Value"} />
                        )}
                      </div>
                    </div>
                    {conds.length > 1 && (
                      <button disabled={readOnly} onClick={() => removeCond(i, ci)} title="Remove condition" className="mt-1.5 text-muted-foreground hover:text-destructive">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              <button disabled={readOnly} onClick={() => addCond(i)} className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline disabled:opacity-50">
                <Plus className="h-3 w-3" /> Add condition
              </button>
            </div>
          </div>
          );
        })}
        <Button size="sm" variant="outline" disabled={readOnly} onClick={() => setBranches((b) => [...b, { id: uid("b"), label: `Branch ${b.length + 1}`, logic: "AND", conditions: [{ variable: "", op: "equals", value: "" }] }])} className="h-8 w-full text-xs">
          <Plus className="mr-1 h-3 w-3" /> Add branch
        </Button>
        <div className="flex items-start gap-2 rounded-md border border-dashed border-border bg-muted/30 px-2.5 py-2 text-[11px] text-muted-foreground">
          <GitBranch className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Each branch is a separate output on the canvas. Combine conditions with <span className="font-medium text-foreground">AND/OR</span>. Leads matching no branch leave through the always-present <span className="font-medium text-foreground">Default / else</span> output.</span>
        </div>
      </div>
    </Section>
  );
}

/* --------------------------- A/B Split --------------------------- */

function AbSplitFields({ config, readOnly, mark, onChange }: { config?: PresetConfig; readOnly?: boolean; mark: (v: boolean, e?: string) => void; onChange: (patch: Partial<WorkflowNodeData>) => void }) {
  const [variants, setVariants] = useState(config?.splitVariants ?? [
    { id: "vA", label: "A", pct: 50 },
    { id: "vB", label: "B", pct: 50 },
  ]);
  const total = variants.reduce((s, v) => s + (Number(v.pct) || 0), 0);
  const ok = total === 100;
  useEffect(() => { mark(ok, ok ? undefined : `Traffic must total 100% (currently ${total}%)`); }, [ok, total]);

  // Publish variants as labeled output handles on the canvas node.
  useEffect(() => {
    onChange({
      outputs: variants.map((v, i) => ({
        id: v.id,
        label: `${v.label || String.fromCharCode(65 + i)} · ${v.pct}%`,
        kind: "variant" as const,
      })),
    });
  }, [variants]);

  return (
    <Section title="Variants">
      <div className="space-y-2">
        {variants.map((v, i) => (
          <div key={v.id} className="grid grid-cols-[1fr_100px_auto] gap-1.5 items-center">
            <Input value={v.label} disabled={readOnly} onChange={(e) => setVariants((vs) => vs.map((x, idx) => idx === i ? { ...x, label: e.target.value } : x))} className="h-9 text-sm" placeholder="Variant label" />
            <div className="relative">
              <Input type="number" min={0} max={100} value={v.pct} disabled={readOnly} onChange={(e) => setVariants((vs) => vs.map((x, idx) => idx === i ? { ...x, pct: Number(e.target.value) } : x))} className="h-9 pr-6 text-sm" />
              <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">%</span>
            </div>
            <button disabled={readOnly || variants.length <= 2} onClick={() => setVariants((vs) => vs.filter((_, idx) => idx !== i))} className="text-muted-foreground hover:text-destructive disabled:opacity-30">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
        <Button size="sm" variant="outline" disabled={readOnly || variants.length >= 4} onClick={() => setVariants((v) => [...v, { id: uid("v"), label: String.fromCharCode(65 + v.length), pct: 0 }])} className="h-8 w-full text-xs">
          <Plus className="mr-1 h-3 w-3" /> Add variant
        </Button>
        <div className={cn("flex items-center justify-between rounded-md border px-2.5 py-1.5 text-[11.5px]", ok ? "border-success/30 bg-success/5 text-success" : "border-destructive/30 bg-destructive/5 text-destructive")}>
          <span>Total traffic</span><span className="font-mono font-medium">{total}%</span>
        </div>
        <p className="text-[11px] text-muted-foreground">Each variant is a separate output on the canvas — draw an edge from each to its own downstream path.</p>
      </div>
    </Section>
  );
}

/* --------------------------- API Tool Call --------------------------- */

// Direct API call inside a workflow — distinct from a Voice Agent calling a tool.
// Pick a registered tool, map its non-constant request params to upstream variables,
// and its response fields are exposed downstream as `<node>.<field>`. Validation
// rules (e.g. requiring every input mapped) are intentionally deferred to a later pass.
function ApiToolCallFields({
  config, readOnly, mark, onChange,
}: { config?: PresetConfig; readOnly?: boolean; mark: (v: boolean, e?: string) => void; onChange: (patch: Partial<WorkflowNodeData>) => void }) {
  const [handle, setHandle] = useState<string>(config?.apiTool ?? "");
  const tool = getTool(handle);
  const selected = !!tool;
  const inputMap = config?.apiInputMap ?? [];
  // Merge flat inputs + body-tree leaves into a single flat list so the mapper
  // shows one row per campaign-bound field, regardless of whether the tool was
  // authored with the legacy `inputs[]` shape or the new nested body tree.
  const allInputs: ToolInput[] = useMemo(() => {
    if (!tool) return [];
    const nonBody = tool.inputs.filter((i) => i.in !== "body");
    const legacyBody = tool.body ? [] : tool.inputs.filter((i) => i.in === "body");
    const bodyLeaves: ToolInput[] = tool.body
      ? flattenBody(tool.body).map(({ path, node }) => ({
          key: path || node.key || "field",
          dataType: node.dataType,
          in: "body" as const,
          source: node.source ?? "constant",
          value: node.value ?? "",
          description: node.description ?? "",
        }))
      : [];
    return [...nonBody, ...legacyBody, ...bodyLeaves];
  }, [tool]);
  const mappable = allInputs.filter((i) => i.source !== "constant");
  const constants = allInputs.filter((i) => i.source === "constant");

  // Persist the chosen tool + input map to node config so the node restores on
  // reopen AND downstream nodes can resolve its outputs (see deriveNodeOutcomeVariables).
  const pickTool = (h: string) => {
    setHandle(h);
    const t = getTool(h);
    onChange({ config: { ...config, apiTool: h, apiInputMap: [] } });
    // Valid once a tool is picked; if it has mappable inputs the user still maps them,
    // but for this UI-first demo selecting the tool is enough to flip the node valid.
    mark(!!t, t ? undefined : "Select an API tool");
  };
  const setMapping = (key: string, def: string, mode?: "variable" | "constant") => {
    const existing = inputMap.find((m) => m.v === key);
    const next = inputMap.filter((m) => m.v !== key);
    // Preserve any value-remap when the source variable changes; constants don't remap.
    if (def) next.push({ v: key, def, mode, remap: mode === "constant" ? undefined : existing?.remap });
    onChange({ config: { ...config, apiTool: handle, apiInputMap: next } });
  };
  const setRemap = (key: string, remap: PresetValueRemap[]) => {
    const existing = inputMap.find((m) => m.v === key);
    const next = inputMap.filter((m) => m.v !== key);
    next.push({ v: key, def: existing?.def ?? "", mode: existing?.mode, remap: remap.length ? remap : undefined });
    onChange({ config: { ...config, apiTool: handle, apiInputMap: next } });
  };
  const outputsVisible = selected && !!tool && tool.outputs.length > 0;
  return (
    <Section title="Tool">
      <div className="rounded-xl border border-border bg-card/50 p-4 space-y-4">
        {/* Step 1: pick the tool. Endpoint + description live inside the same
            numbered block so the layout stays compact. */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <StepChip n={1} done={selected} />
            <Label className="flex items-center gap-1 text-[12px] font-medium text-foreground">
              Tool <span className="text-destructive">*</span>
            </Label>
          </div>
          <SelectLike
            disabled={readOnly}
            options={TOOLS.map((t) => t.handle)}
            defaultValue={config?.apiTool}
            onPick={pickTool}
            placeholder="Select a tool…"
          />
          {tool && (
            <div className="space-y-1">
              <p className="font-mono text-[11.5px] text-foreground">
                <span className="text-muted-foreground">{tool.method ?? tool.type.toUpperCase()}</span>{" "}
                {tool.url}
              </p>
              <p className="text-[11.5px] text-muted-foreground leading-snug">{tool.description}</p>
            </div>
          )}
        </div>

          <div className="border-t border-border/60" />

          {/* Step 2: map request params to upstream variables */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <StepChip n={2} muted={!selected} />
              <Label className="text-[12px] font-medium text-foreground">Input mapping</Label>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Map each request parameter to an upstream workflow variable (e.g. a CSV column).
            </p>
            {selected ? (
            mappable.length > 0 ? (
              <div className="space-y-2 pt-1">
                {mappable.map((inp) => {
                  const row = inputMap.find((m) => m.v === inp.key);
                  const def = row?.def
                    ?? (inp.source === "campaign" ? `contact.${inp.value ?? inp.key}` : "");
                  // A value-remap only makes sense for a variable source (you remap the
                  // resolved value); a hardcoded constant is already the final value.
                  const isVarMapped = (row?.mode ?? "variable") === "variable" && !!def;
                  return (
                    <div key={inp.key} className="space-y-1.5">
                      <div className="grid grid-cols-[130px_1fr] items-center gap-2">
                        <span className="truncate font-mono text-[11.5px] text-muted-foreground" title={inp.description}>
                          {inp.key}
                        </span>
                        <VariablePicker
                          defaultValue={def}
                          disabled={readOnly}
                          allowConstant
                          mode={row?.mode}
                          onChange={(v, mode) => setMapping(inp.key, v, mode)}
                        />
                      </div>
                      {isVarMapped && (
                        <div className="pl-[138px]">
                          <ValueRemapEditor
                            value={row?.remap ?? []}
                            disabled={readOnly}
                            onChange={(rm) => setRemap(inp.key, rm)}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-md border border-dashed border-border bg-muted/30 px-3 py-3 text-[11.5px] text-muted-foreground">
                All parameters are fixed at the tool — no mapping needed.
              </div>
            )
          ) : (
            <div className="rounded-md border border-dashed border-border bg-muted/30 px-3 py-3 text-[11.5px] text-muted-foreground">
              Select a tool above to map its inputs.
            </div>
          )}
        </div>

        {selected && constants.length > 0 && (
          <>
            <div className="border-t border-border/60" />
            <div className="space-y-1.5">
              <Label className="text-[12px] font-medium text-foreground">Fixed parameters</Label>
              {constants.map((c) => (
                <div key={c.key} className="flex items-center justify-between gap-3 text-[11.5px]">
                  <span className="font-mono text-muted-foreground">{c.key}</span>
                  <span className="truncate font-mono text-foreground" title={c.value}>{c.value}</span>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Step 3 — outputs (read-only, informational only) */}
        {outputsVisible && (
          <>
            <div className="border-t border-border/60" />
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <StepChip n={3} muted={!selected} />
                <Label className="text-[12px] font-medium text-foreground">Outputs</Label>
              </div>
              <div className="overflow-hidden rounded-md border border-border">
                <table className="w-full text-[11.5px]">
                  <thead>
                    <tr className="border-b border-border bg-secondary/40 text-[10px] uppercase tracking-wider text-muted-foreground">
                      <th className="px-3 py-1.5 text-left font-medium">Name</th>
                      <th className="px-3 py-1.5 text-left font-medium">Type</th>
                      <th className="px-3 py-1.5 text-left font-medium">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {tool.outputs.map((o) => (
                      <tr key={o.varName}>
                        <td className="px-3 py-1.5 font-mono text-ai">{o.varName}</td>
                        <td className="px-3 py-1.5">
                          <span className="rounded-sm border border-border bg-secondary/40 px-1 py-0.5 text-[10px]">{o.dataType ?? "String"}</span>
                        </td>
                        <td className="px-3 py-1.5 text-muted-foreground">{o.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </Section>
  );
}

/**
 * Optional per-input value-remap (Model B): rewrites the resolved variable value
 * before the request is sent — e.g. a WhatsApp button label `Delhi` → API code
 * `ind_delhi`. Human labels still flow untouched through conditionals; the
 * transform is confined to the consuming API node. Unlisted values pass through.
 */
function ValueRemapEditor({
  value, disabled, onChange,
}: { value: PresetValueRemap[]; disabled?: boolean; onChange: (v: PresetValueRemap[]) => void }) {
  const [open, setOpen] = useState(value.length > 0);
  const rows = value;
  const update = (i: number, patch: Partial<PresetValueRemap>) =>
    onChange(rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const add = () => { onChange([...rows, { from: "", to: "" }]); setOpen(true); };
  const remove = (i: number) => onChange(rows.filter((_, idx) => idx !== i));

  if (!open && rows.length === 0) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={add}
        className="inline-flex items-center gap-1 text-[10.5px] font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
      >
        <ArrowLeftRight className="h-3 w-3" /> Remap values
      </button>
    );
  }
  return (
    <div className="space-y-1.5 rounded-md border border-dashed border-border bg-muted/20 p-2">
      <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        <ArrowLeftRight className="h-3 w-3" /> Remap values
      </div>
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <Input value={r.from} disabled={disabled} onChange={(e) => update(i, { from: e.target.value })} placeholder="Incoming label" className="h-7 text-[11px]" />
          <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" />
          <Input value={r.to} disabled={disabled} onChange={(e) => update(i, { to: e.target.value })} placeholder="Sent value" className="h-7 font-mono text-[11px]" />
          {!disabled && (
            <button type="button" onClick={() => remove(i)} title="Remove" className="shrink-0 text-muted-foreground hover:text-destructive">
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      ))}
      {!disabled && (
        <button type="button" onClick={add} className="inline-flex items-center gap-1 text-[10.5px] font-medium text-primary hover:underline">
          <Plus className="h-3 w-3" /> Add row
        </button>
      )}
      <p className="text-[10px] text-muted-foreground">Values not listed pass through unchanged.</p>
    </div>
  );
}

/* --------------------------- Voice Call --------------------------- */

function VoiceCallFields({ config, readOnly, mark, onChange }: { config?: PresetConfig; readOnly?: boolean; mark: (v: boolean, e?: string) => void; onChange: (patch: Partial<WorkflowNodeData>) => void }) {
  return (
    <ActionNodeShell kind="voiceCall" config={config} readOnly={readOnly} mark={mark} onChange={onChange}
      renderCore={(coreMark) => <VoiceCallCore config={config} readOnly={readOnly} mark={coreMark} onChange={onChange} />} />
  );
}

function VoiceCallCore({ config, readOnly, mark, onChange }: { config?: PresetConfig; readOnly?: boolean; mark: (v: boolean, e?: string) => void; onChange: (patch: Partial<WorkflowNodeData>) => void }) {
  const { tzLabel } = useRegion();
  const [agent, setAgent] = useState<string>(config?.agent ?? "");
  const agentSelected = !!agent;
  const varMap = config?.voiceVarMap ?? [
    { v: "{{name}}", def: "contact.first_name" },
    { v: "{{phone}}", def: "contact.phone" },
  ];
  // Tools come from the selected agent (configured in the agent builder). At the
  // node we only map each tool's inputs to a variable for this campaign.
  const agentRecord = resolveAgent(agent);
  const agentTools = (agentRecord?.tools ?? []).map(getTool).filter((t): t is NonNullable<typeof t> => !!t);
  const toolMap = config?.toolInputMap ?? [];

  // Persist the agent var-map / tool input-map so mappings (and their constant/variable
  // mode) survive reopen and downstream nodes resolve them. Both write into node config.
  const setVoiceMapping = (key: string, def: string, mode?: "variable" | "constant") => {
    const base = config?.voiceVarMap ?? varMap;
    const next = base.filter((m) => m.v !== key);
    next.push({ v: key, def, mode });
    onChange({ config: { ...config, voiceVarMap: next } });
  };
  const setToolMapping = (key: string, def: string, mode?: "variable" | "constant") => {
    const next = toolMap.filter((m) => m.v !== key);
    next.push({ v: key, def, mode });
    onChange({ config: { ...config, toolInputMap: next } });
  };
  return (
    <>
      <Section title="Agent">
        <div className="rounded-xl border border-border bg-card/50 p-4 space-y-4">
          {/* Step 1: pick voice agent */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <StepChip n={1} done={agentSelected} />
              <Label className="flex items-center gap-1 text-[12px] font-medium text-foreground">
                Voice agent <span className="text-destructive">*</span>
              </Label>
            </div>
            <SelectLike
              disabled={readOnly}
              options={VOICE_AGENTS.map((a) => a.name)}
              defaultValue={config?.agent}
              onPick={(v) => { setAgent(v); mark(true); }}
              placeholder="Select agent…"
            />
            {agentSelected && agentRecord && (
              <AgentVersionPicker
                agentId={agentRecord.id}
                disabled={readOnly}
                value={config?.agentVersion}
                onChange={(v) => onChange({ config: { ...config, agentVersion: v } })}
              />
            )}
          </div>

          <div className="border-t border-border/60" />

          {/* Step 2: variable mapping — gated on agent selection */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <StepChip n={2} muted={!agentSelected} />
              <Label className="text-[12px] font-medium text-foreground">Variable mapping</Label>
            </div>
            <p className="text-[11px] text-muted-foreground">Map agent variables to upstream workflow variables.</p>
            {agentSelected ? (
              <div className="space-y-2 pt-1">
                {varMap.map((row) => {
                  const saved = config?.voiceVarMap?.find((m) => m.v === row.v) ?? row;
                  return (
                    <div key={row.v} className="grid grid-cols-[110px_1fr] items-center gap-2">
                      <span className="font-mono text-[11.5px] text-muted-foreground">{row.v}</span>
                      <VariablePicker
                        defaultValue={saved.def}
                        disabled={readOnly}
                        allowConstant
                        mode={saved.mode}
                        onChange={(v, mode) => setVoiceMapping(row.v, v, mode)}
                      />
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-md border border-dashed border-border bg-muted/30 px-3 py-3 text-[11.5px] text-muted-foreground">
                Select a voice agent above to map its variables.
              </div>
            )}
          </div>
        </div>
      </Section>

      {/* Tool configuration — the selected agent's tools; map each input to a variable */}
      {agentSelected && agentTools.length > 0 && (
        <Section title="Tool configuration">
          <div className="rounded-xl border border-border bg-card/50 p-4 space-y-3">
            <p className="text-[11px] text-muted-foreground">
              <span className="font-mono text-foreground">{agent}</span> brings {agentTools.length} tool{agentTools.length === 1 ? "" : "s"}. Map each input to a CSV or upstream variable.
            </p>
            {agentTools.map((tool) => {
              const mappable = tool.inputs.filter((i) => i.source !== "constant");
              return (
                <div key={tool.handle} className="rounded-lg border border-border bg-background/60 p-3 space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-[12px] font-medium text-ai">@{tool.handle}</span>
                    <span className="truncate text-[10.5px] text-muted-foreground">{tool.description}</span>
                  </div>
                  {mappable.length > 0 ? mappable.map((inp) => {
                    const v = `${tool.handle}.${inp.key}`;
                    const saved = toolMap.find((m) => m.v === v);
                    const fallback = inp.source === "campaign" ? `contact.${inp.value ?? inp.key}` : "";
                    const def = saved?.def ?? fallback;
                    return (
                      <div key={v} className="grid grid-cols-[130px_1fr] items-center gap-2">
                        <span className="truncate font-mono text-[11.5px] text-muted-foreground" title={inp.description}>{inp.key}</span>
                        <VariablePicker
                          defaultValue={def}
                          disabled={readOnly}
                          allowConstant
                          mode={saved?.mode}
                          onChange={(val, mode) => setToolMapping(v, val, mode)}
                        />
                      </div>
                    );
                  }) : (
                    <p className="text-[11px] text-muted-foreground">All inputs are fixed at the tool.</p>
                  )}
                </div>
              );
            })}
          </div>
        </Section>
      )}

      <Section title="Call window">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Start time"><Input disabled={readOnly} type="time" defaultValue={config?.callStart ?? "09:00"} className="h-9" /></Field>
          <Field label="End time"><Input disabled={readOnly} type="time" defaultValue={config?.callEnd ?? "20:00"} className="h-9" /></Field>
        </div>
        <Field label="Timezone">
          <SelectLike disabled={readOnly} options={["Asia/Kolkata (IST)", "Asia/Dubai (GST)", "America/New_York (EST)", "Europe/London (GMT)"]} onPick={() => undefined} defaultValue={tzLabel} />
        </Field>
      </Section>
      <Section title="Retry">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Max attempts"><Input disabled={readOnly} type="number" defaultValue={config?.maxAttempts ?? 3} className="h-9" /></Field>
          <Field label="Retry interval">
            <SelectLike disabled={readOnly} options={["15 mins", "30 mins", "1 hour", "4 hours", "24 hours"]} defaultValue={config?.retryInterval ?? "15 mins"} onPick={() => undefined} />
          </Field>
        </div>
      </Section>
      <ActionAdvanceBanner kind="voiceCall" />
    </>
  );
}

/**
 * Pins which agent version this node runs. "Latest" (default) always resolves
 * to whatever is active at execution time. Picking a specific version pins the
 * run to that snapshot — the DSL snapshot captures the chosen version so an
 * in-flight run keeps its pinned version even if the agent is republished.
 */
function AgentVersionPicker({
  agentId, value, disabled, onChange,
}: { agentId: string; value?: number | "latest"; disabled?: boolean; onChange: (v: number | "latest") => void }) {
  const versions = getVersions(agentId);
  const active = getActiveVersion(agentId);
  if (versions.length === 0) return null;
  const current: number | "latest" = value ?? "latest";
  return (
    <div className="flex items-center gap-2 pt-1">
      <Label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Version</Label>
      <Select
        disabled={disabled}
        value={String(current)}
        onValueChange={(v) => onChange(v === "latest" ? "latest" : Number(v))}
      >
        <SelectTrigger className="h-7 w-auto gap-1.5 px-2 text-[11.5px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="latest" className="text-xs">
            Latest {active ? <span className="text-muted-foreground">(v{active.version})</span> : null}
          </SelectItem>
          {[...versions].reverse().map((v) => (
            <SelectItem key={v.version} value={String(v.version)} className="text-xs">
              v{v.version} <span className="text-muted-foreground capitalize">· {v.state}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function StepChip({ n, done, muted }: { n: number; done?: boolean; muted?: boolean }) {
  return (
    <span
      className={cn(
        "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10.5px] font-semibold tabular-nums",
        done
          ? "border-success/40 bg-success/10 text-success"
          : muted
            ? "border-border bg-background text-muted-foreground/70"
            : "border-border bg-background text-foreground",
      )}
    >
      {n}
    </span>
  );
}

/* --------------------------- WhatsApp --------------------------- */

function WhatsAppFields({
  config, readOnly, mark, onChange, currentNodeId, allNodes,
}: {
  config?: PresetConfig;
  readOnly?: boolean;
  mark: (v: boolean, e?: string) => void;
  onChange: (patch: Partial<WorkflowNodeData>) => void;
  currentNodeId?: string;
  allNodes?: { id: string; data: WorkflowNodeData }[];
}) {
  return (
    <ActionNodeShell kind="whatsapp" config={config} readOnly={readOnly} mark={mark} onChange={onChange}
      renderCore={(coreMark) => (
        <WhatsAppCore
          config={config}
          readOnly={readOnly}
          mark={coreMark}
          onChange={onChange}
          currentNodeId={currentNodeId}
          allNodes={allNodes}
        />
      )} />
  );
}

/**
 * Fallback template pool used when there is no selected WABA yet (e.g. the
 * disconnected demo state, or read-only preset previews). Global-approved
 * templates keep the picker useful; the picker is still WABA-scoped when a
 * session is live.
 */
const APPROVED_TEMPLATES_FALLBACK = SEED_TEMPLATES.filter((t) => t.status === "Approved");

function WhatsAppCore({
  config, readOnly, mark, onChange, currentNodeId, allNodes,
}: {
  config?: PresetConfig;
  readOnly?: boolean;
  mark: (v: boolean, e?: string) => void;
  onChange: (patch: Partial<WorkflowNodeData>) => void;
  currentNodeId?: string;
  allNodes?: { id: string; data: WorkflowNodeData }[];
}) {
  // WhatsApp Template node is scoped by the workflow's Audience node. BM and
  // WABA live on the Audience node's Sender section (one pick per workflow);
  // this node only picks a phone. Templates and the phone list filter to the
  // Audience node's WABA. If no Audience node exists (or it hasn't been
  // configured yet), fall back to the workspace's currently-selected sender
  // so the picker isn't empty in preview / disconnected states.
  const session = useWorkspaceSession();
  const selectedWaba = useSelectedWaba();
  const audienceNode = (allNodes ?? []).find((n) => n.data.kind === "audience");
  const audienceBmId = audienceNode?.data.config?.audienceBmId ?? "";
  const audienceWabaId = audienceNode?.data.config?.audienceWabaId ?? "";
  const workflowHasSenderPin = !!audienceBmId && !!audienceWabaId;

  const effectiveWabaId = audienceWabaId || selectedWaba?.id || "";
  const nodeWaba = session?.wabas.find((w) => w.id === effectiveWabaId) ?? selectedWaba ?? null;
  const nodePhoneId = config?.waPhoneNumberId ?? nodeWaba?.phones[0]?.id ?? "";
  const nodePhone = nodeWaba?.phones.find((p) => p.id === nodePhoneId) ?? nodeWaba?.phones[0] ?? null;

  const approvedTemplates = effectiveWabaId
    ? templatesForWaba(effectiveWabaId).filter((t) => t.status === "Approved")
    : APPROVED_TEMPLATES_FALLBACK;

  const setSender = (patch: {
    waPhoneNumberId?: string;
    /** Human-readable "display · display name" for the picked number. */
    waNumber?: string;
    waTemplate?: string;
  }) => {
    onChange({ config: { ...config, ...patch } });
  };

  // WA template node is template-only — freeform now lives on the standalone
  // WhatsApp Freeform Workflow node kind. Kept as a constant to leave the rest
  // of the render tree unchanged.
  const mode = "template" as const;
  // Seeded/library configs store the template NAME ("cart_link_v1") while the
  // picker's options are keyed by template ID. resolveWaTemplate accepts both,
  // so the preview rendered fine but the Select matched no option and fell back
  // to its placeholder — a configured node that looked unconfigured. Normalize
  // to the canonical id up front; the persist effect then writes the id back.
  const [templateId, setTemplateId] = useState(
    () => resolveWaTemplate(config?.waTemplate)?.id ?? config?.waTemplate ?? "",
  );
  const [numberSelected, setNumberSelected] = useState(!!nodePhoneId);
  const [contentReady, setContentReady] = useState(!!config?.waTemplate || !!config?.waBody);
  const [timeoutHours, setTimeoutHours] = useState(config?.waTimeoutHours ?? DEFAULT_WA_TIMEOUT_HOURS);
  const template = resolveWaTemplate(templateId);
  const templateSelected = !!template;
  // Media-header templates (IMAGE / VIDEO / DOCUMENT) need one URL per lead, on top
  // of the usual text-variable mapping. Meta accepts either a public URL or an
  // uploaded media ID — we support the URL path only for now.
  const mediaFormat: MediaFormat | null = isMediaFormat(template?.format) ? template.format : null;
  const waMediaUrl: PresetVarMap = config?.waMediaUrl ?? { v: "media_url", def: "", mode: "variable" };
  const mediaConstantError =
    mediaFormat && waMediaUrl.mode === "constant" && waMediaUrl.def.trim()
      ? validateMediaUrl(waMediaUrl.def, mediaFormat)
      : null;
  const mediaMapped = !!waMediaUrl.def.trim() && !mediaConstantError;
  const setWaMediaUrl = (def: string, m?: "variable" | "constant") => {
    onChange({ config: { ...config, waMediaUrl: { v: "media_url", def, mode: m ?? waMediaUrl.mode ?? "variable" } } });
  };

  // A Flow button opens a Flow Form. Its first screen can be seeded from
  // campaign variables via Meta's `flow_action_payload.data`, so when the
  // selected template has one we offer a prefill step.
  const flowBtn = flowButton(template);
  const flowForm = flowById(getFlowForms(), flowBtn?.flowId);
  const flowPrefillFields = flowForm ? prefillableFields(flowForm) : [];
  const waFlowPrefill: PresetVarMap[] = config?.waFlowPrefill ?? [];
  const setFlowPrefill = (key: string, def: string, m?: "variable" | "constant") => {
    const next = waFlowPrefill.filter((x) => x.v !== key);
    next.push({ v: key, def, mode: m });
    onChange({ config: { ...config, waFlowPrefill: next } });
  };

  // A Copy Code button needs the actual code at send time: Meta requires the
  // `coupon_code` parameter, so unlike Flow prefill this step gates the node.
  const couponBtn = couponButton(template);
  const waCouponCode: PresetVarMap = config?.waCouponCode ?? { v: "coupon_code", def: "", mode: "constant" };
  const couponConstantError =
    couponBtn && waCouponCode.mode === "constant" && waCouponCode.def.trim()
      ? couponCodeError(waCouponCode.def)
      : null;
  const couponMapped = !!waCouponCode.def.trim() && !couponConstantError;
  const setWaCouponCode = (def: string, m?: "variable" | "constant") => {
    onChange({ config: { ...config, waCouponCode: { v: "coupon_code", def, mode: m ?? waCouponCode.mode } } });
  };

  // A location header has no saved place, so the node has to supply all four
  // fields. Like the coupon code, this gates the node.
  const hasLocation = template?.format === "LOCATION";
  const waLocation = config?.waLocation ?? {};
  const locationRow = (key: WaLocationKey): PresetVarMap =>
    waLocation[key] ?? { v: key, def: "", mode: "constant" };
  const locationConstantError = (key: WaLocationKey) => {
    const row = locationRow(key);
    return row.mode === "constant" && row.def.trim() ? locationFieldError(key, row.def) : null;
  };
  const locationMapped = LOCATION_FIELDS.every(
    (f) => !!locationRow(f.key).def.trim() && !locationConstantError(f.key),
  );
  const setWaLocation = (key: WaLocationKey, def: string, m?: "variable" | "constant") => {
    onChange({
      config: { ...config, waLocation: { ...waLocation, [key]: { v: key, def, mode: m ?? locationRow(key).mode } } },
    });
  };
  // Fixed values show as typed; variables show as {{key}}.
  const locationPreview: Partial<WaLocation> = Object.fromEntries(
    LOCATION_FIELDS.map((f) => {
      const row = locationRow(f.key);
      return [f.key, row.def && row.mode !== "constant" ? `{{${row.def}}}` : row.def];
    }),
  );

  // Steps inside the Message card are conditional — the media-header step only
  // exists for IMAGE/VIDEO/DOCUMENT templates, the location step only for
  // LOCATION templates, the coupon step only with a Copy
  // Code button and the Flow prefill step only with a Flow button. Number them by position rather
  // than hand-numbering literals, so adding or reordering a step is one edit.
  type WaStep = "template" | "media" | "location" | "coupon" | "prefill" | "vars";
  const stepOrder: WaStep[] = [
    "template",
    ...(mediaFormat ? (["media"] as const) : []),
    ...(hasLocation ? (["location"] as const) : []),
    ...(couponBtn ? (["coupon"] as const) : []),
    ...(flowBtn ? (["prefill"] as const) : []),
    "vars",
  ];
  const stepNo = (s: WaStep) => stepOrder.indexOf(s) + 1;
  // "Branchable" buttons produce a trackable handle (Quick Reply / tracked URL).
  // Phone numbers and untracked URLs are NOT branchable — those taps route through
  // the always-on "Timeout" path.
  const hasButtons = !!template
    && (template.buttons ?? []).some(isBranchableButton);
  const isType1 = !hasButtons;

  // Mirror the WA template-creation page: Header and Body each carry their OWN variable
  // numbering — a template can reference {{1}} in the header AND {{1}} in the body, and
  // they're independent placeholders mapped separately. Derive each set from the selected
  // template's text, then hydrate from any saved mapping so edits persist.
  const placeholders = (text?: string) =>
    Array.from(new Set((text?.match(/\{\{\s*\d+\s*\}\}/g) ?? []).map((s) => s.replace(/\s+/g, ""))));
  const bodyVars = placeholders(template?.body);
  const headerVars = placeholders(template?.header);
  const hydrate = (vars: string[], saved?: PresetVarMap[]): PresetVarMap[] =>
    vars.map((v) => saved?.find((m) => m.v === v) ?? { v, def: "" });
  const waVarMap: PresetVarMap[] = hydrate(bodyVars, config?.waVarMap);
  const waHeaderVarMap: PresetVarMap[] = hydrate(headerVars, config?.waHeaderVarMap);

  // Persist body / header variable maps (with constant-vs-variable mode) into config.
  const setWaMapping = (scope: "body" | "header", key: string, def: string, mode?: "variable" | "constant") => {
    const field = scope === "header" ? "waHeaderVarMap" : "waVarMap";
    const base = scope === "header" ? waHeaderVarMap : waVarMap;
    const next = base.filter((m) => m.v !== key);
    next.push({ v: key, def, mode });
    onChange({ config: { ...config, [field]: next } });
  };

  useEffect(() => {
    const mediaOk = !mediaFormat || mediaMapped;
    const couponOk = !couponBtn || couponMapped;
    const locationOk = !hasLocation || locationMapped;
    const err = !numberSelected
      ? "Select a connected WhatsApp number"
      : mediaFormat && !mediaMapped
        ? `Map the ${mediaFormat.toLowerCase()} URL for this template's header`
        : !locationOk
          ? "Set the location for this template's header"
          : !couponOk
            ? "Set the coupon code for this template's Copy code button"
            : undefined;
    mark(numberSelected && contentReady && mediaOk && locationOk && couponOk, err);
  }, [numberSelected, contentReady, mediaFormat, mediaMapped, hasLocation, locationMapped, couponBtn, couponMapped]);

  // Publish the canvas handles (derived from template buttons) AND persist the
  // config so the node restores correctly when reopened.
  useEffect(() => {
    onChange({
      outputs: whatsappOutputs(template),
      config: { ...config, waMode: mode, waTemplate: templateId, waTimeoutHours: timeoutHours },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templateId, timeoutHours]);

  return (
    <>
      <Section title="Sender">
        {/* BM and WABA live on the Audience node (workflow-level Sender
            section). This node only picks a phone. The phone list filters to
            phones under the Audience node's WABA; template list further
            below filters to templates on the same WABA. */}
        <Field label="Phone number" required>
          <Select
            value={nodePhoneId || undefined}
            disabled={readOnly || !nodeWaba}
            onValueChange={(v) => {
              const p = nodeWaba?.phones.find((x) => x.id === v);
              setNumberSelected(true);
              setSender({
                waPhoneNumberId: v,
                waNumber: p ? `${p.display} · ${p.displayName}` : undefined,
              });
            }}
          >
            <SelectTrigger className="h-9 text-sm">
              <SelectValue placeholder="Select number…" />
            </SelectTrigger>
            <SelectContent>
              {(nodeWaba?.phones ?? []).map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.display} · {p.displayName}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {workflowHasSenderPin && nodeWaba ? (
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Sending from {nodeWaba.name}. The workflow's BM and WABA are set on the Audience node (WhatsApp Sender section) and apply to every WhatsApp node here. Pick a phone number under this WABA above.
          </p>
        ) : (
          <p className="text-[11px] leading-relaxed text-warning">
            This workflow has no WhatsApp sender yet. Open the Audience node's WhatsApp Sender section to pick a BM and WABA. Phones and templates on this node will scope to that WABA.
          </p>
        )}
      </Section>

      {/* Freeform is its own workspace-scoped construct (WhatsApp Freeform
          Workflows under Channels > WhatsApp). The WhatsApp Template node is
          template-only — the toggle was retired. */}

      {mode === "template" ? (
        <Section title="Message">
          <div className="rounded-xl border border-border bg-card/50 p-4 space-y-4">
            {/* Step 1: pick template */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <StepChip n={stepNo("template")} done={templateSelected} />
                <Label className="flex items-center gap-1 text-[12px] font-medium text-foreground">
                  Approved template <span className="text-destructive">*</span>
                </Label>
              </div>
              <Select
                value={templateId || undefined}
                disabled={readOnly}
                onValueChange={(id) => {
                  // A code or a place belongs to one message: never carry it to
                  // another template.
                  if (id !== templateId && (config?.waCouponCode || config?.waLocation)) {
                    onChange({ config: { ...config, waCouponCode: undefined, waLocation: undefined } });
                  }
                  setTemplateId(id);
                  setContentReady(true);
                }}
              >
                <SelectTrigger className="h-9 text-sm">
                  <SelectValue placeholder="Choose template…" />
                </SelectTrigger>
                <SelectContent>
                  {/* Preset/legacy configs may reference a template name not in the
                      registry — surface it so the node still reads as configured. */}
                  {templateId && !template && (
                    <SelectItem value={templateId}>{templateId} · legacy</SelectItem>
                  )}
                  {approvedTemplates.map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.name} · {t.category}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {template && (
                <div className="rounded-lg border border-border bg-muted/30 p-3 text-[12px]">
                  <p className="mb-1 text-[10.5px] uppercase tracking-wider text-muted-foreground">Preview</p>
                  {hasLocation && (
                    <LocationCard
                      location={locationPreview}
                      namePlaceholder="Place name"
                      addressPlaceholder="Address"
                      className="mb-2 rounded-md border border-border bg-background text-foreground"
                    />
                  )}
                  {template.header && <p className="mb-1 font-semibold text-foreground">{template.header}</p>}
                  <p className="text-foreground">{template.body}</p>
                  {template.buttons && template.buttons.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {template.buttons.map((b, i) => {
                        const trackedUrl = b.type === "URL" && b.clickTracking !== false;
                        return (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-1 text-[11px]"
                            title={trackedUrl ? "Clicks are tracked. Shows up as a branch handle below." : undefined}
                          >
                            {b.text}
                            {trackedUrl && (
                              <span className="rounded-sm bg-emerald-50 px-1 py-0.5 text-[9.5px] font-medium text-emerald-700">tracked</span>
                            )}
                            {b.type === "URL" && b.clickTracking === false && (
                              <span className="rounded-sm bg-muted px-1 py-0.5 text-[9.5px] font-medium text-muted-foreground">not tracked</span>
                            )}
                            {b.type === "Link Flow" && (
                              <span className="rounded-sm bg-ai/10 px-1 py-0.5 text-[9.5px] font-medium text-ai">flow</span>
                            )}
                            {b.type === "Copy Code" && (
                              <span className="rounded-sm bg-ai/10 px-1 py-0.5 text-[9.5px] font-medium text-ai">coupon</span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Step 2: media URL — only for templates whose header is a media file.
                Meta accepts either a public URL or an uploaded media ID; we support
                the URL path for now. Runtime asks Meta to fetch the URL, so file-
                level checks (size, dimensions, MIME) surface at send time. */}
            {mediaFormat && (
              <>
                <div className="border-t border-border/60" />
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <StepChip n={stepNo("media")} done={mediaMapped} muted={!templateSelected} />
                    <Label className="flex items-center gap-1 text-[12px] font-medium text-foreground">
                      {mediaFormat === "IMAGE" ? "Image URL" : mediaFormat === "VIDEO" ? "Video URL" : "Document URL"}
                      <span className="text-destructive">*</span>
                    </Label>
                  </div>
                  <div className="space-y-1">
                    <VariablePicker
                      value={waMediaUrl.def}
                      disabled={readOnly}
                      allowConstant
                      mode={waMediaUrl.mode}
                      onChange={(v, m) => setWaMediaUrl(v, m)}
                    />
                    {mediaConstantError ? (
                      <p className="text-[11px] text-destructive">{mediaConstantError}</p>
                    ) : (
                      <p className="text-[10.5px] text-muted-foreground">
                        Meta accepts: {MEDIA_HINTS[mediaFormat].accept}. Must be a public HTTPS URL.
                        Files that exceed the size or format limit are rejected by Meta at send time.
                      </p>
                    )}
                  </div>
                </div>
              </>
            )}

            {/* Location: only for templates with a location header. */}
            {hasLocation && (
              <>
                <div className="border-t border-border/60" />
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <StepChip n={stepNo("location")} done={locationMapped} muted={!templateSelected} />
                    <Label className="flex items-center gap-1 text-[12px] font-medium text-foreground">
                      Location <span className="text-destructive">*</span>
                    </Label>
                  </div>
                  <p className="text-[10.5px] text-muted-foreground">
                    Enter one place for everyone, or switch fields to variables to send each customer their own.
                    Taps on the map aren't reported, so they can't be used as a branch.
                  </p>
                  {LOCATION_FIELDS.map((f) => {
                    const row = locationRow(f.key);
                    const error = locationConstantError(f.key);
                    return (
                      <div key={`${templateId}-${f.key}`} className="space-y-1">
                        <span className="text-[11px] text-muted-foreground">{f.label}</span>
                        <VariablePicker
                          value={row.def}
                          disabled={readOnly}
                          allowConstant
                          mode={row.mode}
                          onChange={(v, m) => setWaLocation(f.key, v, m)}
                        />
                        {error && <p className="text-[11px] text-destructive">{error}</p>}
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {/* Coupon code — only for templates with a Copy Code button. */}
            {couponBtn && (
              <>
                <div className="border-t border-border/60" />
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <StepChip n={stepNo("coupon")} done={couponMapped} muted={!templateSelected} />
                    <Label className="flex items-center gap-1 text-[12px] font-medium text-foreground">
                      Coupon code <span className="text-destructive">*</span>
                    </Label>
                  </div>
                  <div className="space-y-1">
                    <VariablePicker
                      key={templateId}
                      value={waCouponCode.def}
                      disabled={readOnly}
                      allowConstant
                      mode={waCouponCode.mode}
                      onChange={(v, m) => setWaCouponCode(v, m)}
                    />
                    {couponConstantError ? (
                      <p className="text-[11px] text-destructive">{couponConstantError}</p>
                    ) : (
                      <p className="text-[10.5px] text-muted-foreground">
                        Enter one code for everyone, or switch to a variable to send each customer their own.
                        Up to {TEMPLATE_LIMITS.couponCodeMax} characters. Copy taps aren't reported, so they can't be used as a branch.
                      </p>
                    )}
                  </div>
                </div>
              </>
            )}

            {/* Flow Form prefill. Optional by design: `flow_action_payload` is
               optional in Meta's model, so a Flow with nothing prefilled is a
               valid send. Gating node validity on it would flip every existing
               node invalid the moment someone adds a Flow button to a template
               that's already in use. */}
            {flowBtn && (
              <>
                <div className="border-t border-border/60" />
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <StepChip n={stepNo("prefill")} muted={!templateSelected} />
                    <Label className="text-[12px] font-medium text-foreground">Flow Form prefill</Label>
                    <span className="text-[10.5px] text-muted-foreground">Optional</span>
                  </div>
                  {!flowForm ? (
                    <div className="rounded-md border border-dashed border-border bg-muted/30 px-3 py-3 text-[11.5px] text-muted-foreground">
                      This template's Flow Form is no longer in the synced library. Re-sync from{" "}
                      <Link to="/flow-forms" className="underline hover:text-foreground">Flow Forms</Link>.
                    </div>
                  ) : (
                    <div className="space-y-3 pt-1">
                      <p className="text-[11px] text-muted-foreground">
                        Opens <span className="font-medium text-foreground">{flowForm.name}</span> on{" "}
                        <span className="font-mono">{flowBtn.flowActionScreen ?? flowForm.entryScreenId}</span>.
                        {flowPrefillFields.length > 0
                          ? " Seed its fields so the customer doesn't retype what you already know."
                          : " None of its fields are marked prefillable."}
                      </p>
                      {flowPrefillFields.map((f) => {
                        const saved = waFlowPrefill.find((m) => m.v === f.name);
                        return (
                          <div key={f.name} className="space-y-1.5">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="font-mono text-[12px] text-foreground">{f.name}</span>
                              <span className="text-[10.5px] text-muted-foreground">{f.label}</span>
                            </div>
                            <VariablePicker
                              defaultValue={saved?.def}
                              disabled={readOnly}
                              allowConstant
                              mode={saved?.mode}
                              onChange={(val, m) => setFlowPrefill(f.name, val, m)}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}

            <div className="border-t border-border/60" />

            {/* Variable mapping — always last; its number depends on which
               optional steps rendered above it (see stepOrder). */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <StepChip n={stepNo("vars")} muted={!templateSelected} />
                <Label className="text-[12px] font-medium text-foreground">Variable mapping</Label>
              </div>
              {templateSelected ? (
                (waHeaderVarMap.length > 0 || waVarMap.length > 0) ? (
                  <div className="space-y-4 pt-1">
                    <p className="text-[11px] text-muted-foreground">
                      Header and Body number their variables independently — map what goes into each
                      <span className="font-mono"> {"{{1}}"}</span> separately.
                    </p>
                    {/* Header variable samples */}
                    {waHeaderVarMap.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[10.5px] font-medium uppercase tracking-wider text-muted-foreground">Header sample{waHeaderVarMap.length > 1 ? "s" : ""}</p>
                        {waHeaderVarMap.map((row) => (
                          <div key={row.v} className="space-y-1">
                            <span className="font-mono text-[11px] text-muted-foreground">Header {row.v}</span>
                            <VariablePicker
                              defaultValue={row.def}
                              disabled={readOnly}
                              allowConstant
                              mode={row.mode}
                              onChange={(v, mode) => setWaMapping("header", row.v, v, mode)}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                    {/* Body variable samples */}
                    {waVarMap.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[10.5px] font-medium uppercase tracking-wider text-muted-foreground">Body sample{waVarMap.length > 1 ? "s" : ""}</p>
                        {waVarMap.map((row) => (
                          <div key={row.v} className="space-y-1">
                            <span className="font-mono text-[11px] text-muted-foreground">Body {row.v}</span>
                            <VariablePicker
                              defaultValue={row.def}
                              disabled={readOnly}
                              allowConstant
                              mode={row.mode}
                              onChange={(v, mode) => setWaMapping("body", row.v, v, mode)}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-md border border-dashed border-border bg-muted/30 px-3 py-3 text-[11.5px] text-muted-foreground">
                    This template has no variables to map.
                  </div>
                )
              ) : (
                <div className="rounded-md border border-dashed border-border bg-muted/30 px-3 py-3 text-[11.5px] text-muted-foreground">
                  Choose a template above to map its variables.
                </div>
              )}
            </div>
          </div>
        </Section>
      ) : (
        <Section title="Freeform message">
          <Field label="Message body" required>
            <Textarea disabled={readOnly} defaultValue={config?.waBody} placeholder="Type your message. Use @ to insert a variable." className="min-h-28 resize-none text-sm" onChange={(e) => setContentReady(!!e.target.value.trim())} />
          </Field>
          <Field label="Attachment preview">
            <SelectLike disabled={readOnly} options={["None", "Image", "Video", "Document"]} onPick={() => undefined} defaultValue="None" />
          </Field>
        </Section>
      )}

      <Section title="Response window">
        <Field label="Wait for a response" required>
          <Select value={String(timeoutHours)} disabled={readOnly} onValueChange={(v) => setTimeoutHours(Number(v))}>
            <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {WA_TIMEOUT_HOURS.map((h) => (
                <SelectItem key={h} value={String(h)}>
                  {waTimeoutLabel(h)}{h === DEFAULT_WA_TIMEOUT_HOURS ? " · WhatsApp session limit" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="mt-1 text-[10.5px] text-muted-foreground">
            How long a lead waits here with no reply before taking the “Timeout” path. WhatsApp closes the
            session at 24 hours, so that is the maximum.
          </p>
        </Field>
      </Section>

      {/* A WhatsApp node always exposes "Text Reply Received" + "Timeout" (and one
          handle per trackable button). Untrackable taps — phone numbers,
          untracked URLs — route through "Timeout", so call it out when the
          template carries any. */}
      <ActionAdvanceBanner kind="whatsapp" type1={isType1} timeoutHours={timeoutHours} />
    </>
  );
}

/* --------------------------- WhatsApp Freeform Workflow --------------------------- */

/**
 * WhatsApp Freeform Workflow. The campaign-side node that embeds a reusable
 * freeform flow inside the 24-hour service window. Config is small and opinionated:
 *
 *   1) Pick a workflow (Ready-state only, from Channels → WhatsApp → Freeform
 *      Workflows). Eye button opens a static preview modal (pan + zoom only).
 *   2) Map each `{{var}}` the workflow references — grouped by variable name,
 *      with all locations (which node / which part of that node) listed under
 *      the picker so the author knows exactly where each mapping lands.
 *   3) Session-close: `absolute` (from freeform-entry) OR `inactivity` (from
 *      last lead interaction), whichever fires (or the lead reaching End)
 *      first. Duration capped at 1440 min (Meta's 24-hour window).
 *
 * Outputs — Completed / Timed out / Failed — are seeded once at add time and
 * never change based on config, so authors can pre-wire them.
 */
const FF_TIMER_MIN = 1;
const FF_TIMER_MAX = 1440; // 24 hours

function WhatsAppFreeformFields({
  config, serial, readOnly, mark, onChange,
}: {
  config?: PresetConfig;
  /** This node's per-kind serial (e.g. `ffw_1`). Used to render the output
   *  variables list with the real namespace, not a `<this-node>` placeholder. */
  serial?: string;
  readOnly?: boolean;
  mark: (v: boolean, e?: string) => void;
  onChange: (patch: Partial<WorkflowNodeData>) => void;
}) {
  // Subscribe to the freeform store so a Ready state flipping (e.g. author fixes
  // an invalid workflow in the builder) live-updates the dropdown here.
  const workflows = useSyncExternalStore(subscribeFreeformWorkflows, getFreeformWorkflows, getFreeformWorkflows);
  const readyWorkflows = useMemo(() => workflows.filter((w) => w.status === "ready"), [workflows]);

  const selectedId = config?.ffWorkflowId ?? "";
  const selected = useMemo(() => workflows.find((w) => w.id === selectedId), [workflows, selectedId]);

  const placeholders = useMemo<FreeformPlaceholder[]>(
    () => (selected ? getFreeformPlaceholders(selected.nodes) : []),
    [selected],
  );

  const timerMode = config?.ffTimerMode ?? "absolute";
  const timerMinutes = config?.ffTimerMinutes ?? 60;
  // Stable references so the validity useEffect below doesn't loop — a fresh
  // `[]` fallback would re-trigger the effect (which calls `mark`, which
  // updates the node, which re-renders us) every tick.
  const varMap = useMemo(() => config?.ffVarMap ?? [], [config?.ffVarMap]);

  const [previewOpen, setPreviewOpen] = useState(false);

  // Publish current validity + persist a completed varMap shape as the user
  // fills the fields. `mark` is unstable (recreated each render by KindFields)
  // so we store it in a ref and gate the actual call on real result changes —
  // otherwise the effect loops indefinitely.
  const markRef = useRef(mark);
  markRef.current = mark;
  const prevResultRef = useRef<{ valid: boolean; error?: string }>({ valid: false, error: "Pick a workflow" });
  useEffect(() => {
    let result: { valid: boolean; error?: string };
    if (!selected) result = { valid: false, error: "Pick a workflow" };
    else if (selected.status !== "ready") result = { valid: false, error: "Selected workflow is not Ready" };
    else if (timerMinutes < FF_TIMER_MIN || timerMinutes > FF_TIMER_MAX) result = { valid: false, error: `Session timer must be between ${FF_TIMER_MIN} and ${FF_TIMER_MAX} minutes` };
    else {
      const missing = placeholders.find((p) => !varMap.find((m) => m.v === `{{${p.key}}}` && m.def?.trim()));
      if (missing) result = { valid: false, error: `Map variable {{${missing.key}}}` };
      else result = { valid: true };
    }
    const prev = prevResultRef.current;
    if (prev.valid === result.valid && prev.error === result.error) return;
    prevResultRef.current = result;
    markRef.current(result.valid, result.error);
  }, [selected, placeholders, timerMinutes, varMap]);

  const patchConfig = (p: Partial<PresetConfig>) => onChange({ config: { ...config, ...p } });

  const setMapping = (key: string, def: string, mode?: "variable" | "constant") => {
    const v = `{{${key}}}`;
    const next = (config?.ffVarMap ?? []).filter((m) => m.v !== v);
    next.push({ v, def, mode });
    patchConfig({ ffVarMap: next });
  };

  return (
    <>
      <Section title="Workflow">
        <div className="rounded-xl border border-border bg-card/50 p-4 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <StepChip n={1} done={!!selected} />
              <Label className="flex items-center gap-1 text-[12px] font-medium text-foreground">
                Freeform workflow <span className="text-destructive">*</span>
              </Label>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="min-w-0 flex-1">
                <SelectLike
                  disabled={readOnly}
                  options={readyWorkflows.map((w) => w.id)}
                  optionLabel={(id) => readyWorkflows.find((w) => w.id === id)?.name ?? id}
                  defaultValue={selectedId || undefined}
                  onPick={(v) => patchConfig({ ffWorkflowId: v, ffVarMap: [] })}
                  placeholder={readyWorkflows.length ? "Select a workflow…" : "No Ready workflows yet"}
                />
              </div>
              <button
                type="button"
                onClick={() => selected && setPreviewOpen(true)}
                disabled={!selected}
                className={cn(
                  "grid h-9 w-9 shrink-0 place-items-center rounded-md border border-border text-muted-foreground transition-colors",
                  selected ? "hover:bg-accent hover:text-foreground" : "cursor-not-allowed opacity-40",
                )}
                title={selected ? "Preview workflow" : "Pick a workflow to preview"}
              >
                <Eye className="h-3.5 w-3.5" />
              </button>
            </div>
            {readyWorkflows.length === 0 && (
              <p className="text-[11px] text-muted-foreground">
                Author + set to Ready first from{" "}
                <Link to="/whatsapp-flows" className="underline hover:text-foreground">
                  WhatsApp Flows
                </Link>
                .
              </p>
            )}
          </div>

          <div className="border-t border-border/60" />

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <StepChip n={2} muted={!selected} done={selected && placeholders.every((p) => varMap.find((m) => m.v === `{{${p.key}}}` && m.def?.trim())) ? true : undefined} />
              <Label className="text-[12px] font-medium text-foreground">Variable mapping</Label>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Map each <span className="font-mono">{"{{var}}"}</span> placeholder found in the workflow to an upstream variable or literal.
            </p>
            {!selected ? (
              <div className="rounded-md border border-dashed border-border bg-muted/30 px-3 py-3 text-[11.5px] text-muted-foreground">
                Pick a workflow above to see its variables.
              </div>
            ) : placeholders.length === 0 ? (
              <div className="rounded-md border border-dashed border-border bg-muted/30 px-3 py-3 text-[11.5px] text-muted-foreground">
                This workflow has no <span className="font-mono">{"{{var}}"}</span> placeholders.
              </div>
            ) : (
              <div className="space-y-3 pt-1">
                {placeholders.map((p) => {
                  const v = `{{${p.key}}}`;
                  const saved = varMap.find((m) => m.v === v);
                  return (
                    <div key={p.key} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-mono text-[12px] text-foreground">{v}</span>
                        <span className="text-[10.5px] text-muted-foreground">{p.locations.length} location{p.locations.length === 1 ? "" : "s"}</span>
                      </div>
                      <VariablePicker
                        defaultValue={saved?.def}
                        disabled={readOnly}
                        allowConstant
                        mode={saved?.mode}
                        onChange={(val, mode) => setMapping(p.key, val, mode)}
                      />
                      <ul className="space-y-0.5 pl-1">
                        {p.locations.map((loc, i) => (
                          <li key={i} className="text-[10.5px] leading-tight text-muted-foreground">
                            <span className="font-mono text-foreground/70">{loc.nodeSerial}</span>
                            <span className="text-muted-foreground/70"> · {loc.part}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </Section>

      <Section title="Session closure">
        <div className="rounded-xl border border-border bg-card/50 p-4 space-y-4">
          <p className="text-[11px] text-muted-foreground">
            The lead exits the WhatsApp Freeform workflow when they reach its End node <span className="italic">or</span> when the timer below fires, whichever comes first.
          </p>
          <div className="space-y-2">
            <Label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Timer <span className="text-destructive">*</span>
            </Label>
            <div className="grid grid-cols-2 gap-1.5">
              <TimerTile
                active={timerMode === "absolute"}
                onClick={() => patchConfig({ ffTimerMode: "absolute" })}
                label="Total Session Time"
                hint="From workflow entry"
                disabled={readOnly}
              />
              <TimerTile
                active={timerMode === "inactivity"}
                onClick={() => patchConfig({ ffTimerMode: "inactivity" })}
                label="User Inactivity Time"
                hint="From last lead action"
                disabled={readOnly}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Duration <span className="text-destructive">*</span>
            </Label>
            <TimerDurationPicker
              minutes={timerMinutes}
              disabled={readOnly}
              onChange={(m) => patchConfig({ ffTimerMinutes: m })}
            />
            <p className="text-[11px] text-muted-foreground">
              Max 24 hours. Meta closes the customer-service window automatically after that.
            </p>
          </div>
        </div>
      </Section>

      {selected && (
        <FreeformOutputVarsSection
          serial={serial ?? "ffw"}
          selectedNodes={selected.nodes}
        />
      )}

      {/* Preview modal. Read-only FreeformCanvas (pan + zoom only). */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>{selected?.name ?? "Workflow preview"}</DialogTitle>
            <DialogDescription>
              Read-only view. Pan and zoom to inspect; nothing here is editable.
            </DialogDescription>
          </DialogHeader>
          <div className="h-[70vh] overflow-hidden rounded-lg border border-border bg-background">
            {selected && (
              <FreeformCanvas
                initialNodes={selected.nodes}
                initialEdges={selected.edges}
                previewOnly
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function TimerTile({
  active, onClick, label, hint, disabled,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  hint: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex flex-col items-start gap-0.5 rounded-md border px-2.5 py-2 text-left transition-colors",
        active ? "border-foreground bg-accent/40" : "border-border hover:bg-accent/30",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <span className="text-[12px] font-medium">{label}</span>
      <span className="text-[10.5px] text-muted-foreground">{hint}</span>
    </button>
  );
}

function fmtMinutes(m: number): string {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m - h * 60;
  if (r === 0) return `${h}h`;
  return `${h}h ${r}m`;
}

/**
 * Value + unit picker for the freeform session timer. Value is a number input,
 * unit is a dropdown (Minutes / Hours). Value is stored on the config as
 * minutes; the picker converts on read + write. Clamp lives at the number-input
 * level so the underlying `ffTimerMinutes` never exceeds Meta's 24-hour window.
 */
function TimerDurationPicker({
  minutes, disabled, onChange,
}: {
  minutes: number;
  disabled?: boolean;
  onChange: (m: number) => void;
}) {
  // Prefer Hours when the current value is a whole-hour multiple; otherwise
  // fall back to Minutes so the author isn't tricked by rounding.
  const [unit, setUnit] = useState<"m" | "h">(
    minutes % 60 === 0 && minutes >= 60 ? "h" : "m",
  );
  const displayValue = unit === "h" ? Math.round(minutes / 60) : minutes;
  const stepMax = unit === "h" ? Math.floor(FF_TIMER_MAX / 60) : FF_TIMER_MAX;
  return (
    <div className="flex items-center gap-2">
      <Input
        type="number"
        min={1}
        max={stepMax}
        value={displayValue}
        disabled={disabled}
        onChange={(e) => {
          const raw = Number(e.target.value);
          if (Number.isNaN(raw)) return;
          const asMinutes = unit === "h" ? raw * 60 : raw;
          const clamped = Math.max(FF_TIMER_MIN, Math.min(FF_TIMER_MAX, Math.round(asMinutes)));
          onChange(clamped);
        }}
        className="h-9 w-24 text-sm"
      />
      <Select
        value={unit}
        disabled={disabled}
        onValueChange={(next) => {
          const u = next as "m" | "h";
          setUnit(u);
          // Re-clamp when switching units so we never exceed the window.
          if (u === "h" && minutes > 24 * 60) onChange(24 * 60);
        }}
      >
        <SelectTrigger className="h-9 w-[110px] text-sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="m">Minutes</SelectItem>
          <SelectItem value="h">Hours</SelectItem>
        </SelectContent>
      </Select>
      <span className="text-[12px] text-muted-foreground">({fmtMinutes(minutes)})</span>
    </div>
  );
}

/**
 * Collapsible "Available output variables" section for the freeform campaign
 * node. Hidden by default per v1 spec (uncommon field, adds noise). Each var
 * key is namespaced by the node's real serial (e.g. `ffw_1.status`,
 * `ffw_1.list_1.selected`) so downstream authors know the exact key to copy.
 */
function FreeformOutputVarsSection({
  serial,
  selectedNodes,
}: {
  serial: string;
  selectedNodes: FreeformNodeRecord[];
}) {
  const [open, setOpen] = useState(false);
  const outputs = useMemo(
    () => getFreeformCampaignOutputs(serial, selectedNodes),
    [serial, selectedNodes],
  );
  return (
    <Section title="Available output variables">
      <div className="rounded-xl border border-border bg-card/50">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center justify-between px-4 py-3 text-left text-[11.5px] text-muted-foreground hover:bg-accent/30"
        >
          <span>{outputs.length} variable{outputs.length === 1 ? "" : "s"} downstream nodes can branch on</span>
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </button>
        {open && (
          <div className="border-t border-border px-4 py-3">
            <ul className="space-y-1">
              {outputs.map((v) => (
                <li key={v.key} className="font-mono text-[11.5px] text-foreground/80">{v.key}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Section>
  );
}

/* --------------------------- AI Chat --------------------------- */

function AiChatFields({ config, readOnly, mark, onChange }: { config?: PresetConfig; readOnly?: boolean; mark: (v: boolean, e?: string) => void; onChange: (patch: Partial<WorkflowNodeData>) => void }) {
  return (
    <ActionNodeShell kind="aiChat" config={config} readOnly={readOnly} mark={mark} onChange={onChange}
      renderCore={(coreMark) => <AiChatCore config={config} readOnly={readOnly} mark={coreMark} onChange={onChange} />} />
  );
}

function AiChatCore({ config, readOnly, mark, onChange }: { config?: PresetConfig; readOnly?: boolean; mark: (v: boolean, e?: string) => void; onChange: (patch: Partial<WorkflowNodeData>) => void }) {
  const [agent, setAgent] = useState<string>(config?.chatAgent ?? "");
  const agentSelected = !!agent;

  const varMap = config?.chatVarMap ?? [
    { v: "{{name}}", def: "contact.first_name" },
    { v: "{{phone}}", def: "contact.phone" },
  ];
  const agentRecord = resolveAgent(agent);
  const dispositions = agentRecord?.dispositions ?? [];
  // Chat agents, like voice agents, can bring tools (configured in the agent
  // builder). At the node we only map each tool's inputs to a variable for
  // this campaign — identical to {@link VoiceCallCore}'s Tool configuration.
  const agentTools = (agentRecord?.tools ?? []).map(getTool).filter((t): t is NonNullable<typeof t> => !!t);
  const toolMap = config?.toolInputMap ?? [];

  const setChatMapping = (key: string, def: string, mode?: "variable" | "constant") => {
    const base = config?.chatVarMap ?? varMap;
    const next = base.filter((m) => m.v !== key);
    next.push({ v: key, def, mode });
    onChange({ config: { ...config, chatVarMap: next } });
  };
  const setToolMapping = (key: string, def: string, mode?: "variable" | "constant") => {
    const next = toolMap.filter((m) => m.v !== key);
    next.push({ v: key, def, mode });
    onChange({ config: { ...config, toolInputMap: next } });
  };

  // A row is "unmapped" when its resolved target is blank. Mirrors the SMS /
  // template variable-mapping guard.
  const resolvedVarMap = varMap.map((row) => config?.chatVarMap?.find((m) => m.v === row.v) ?? row);
  const unmapped = resolvedVarMap.filter((m) => !m.def?.trim()).length;

  // Validity: (a) a chat agent is selected AND (b) every agent variable is mapped.
  // The AI Chat node has no WABA of its own — it takes over the conversation
  // already running on the upstream WhatsApp node's sender number (that's why it
  // can only be wired off `reply_received`). Missing mappings block save, exactly
  // like the AI Call / SMS nodes.
  useEffect(() => {
    if (!agentSelected) mark(false, "Select a chat agent");
    else if (unmapped > 0) mark(false, `Map ${unmapped} agent variable${unmapped === 1 ? "" : "s"}`);
    else mark(true);
  }, [agentSelected, unmapped]);

  // Two fixed handles (Success / Failure); persist config so the node restores
  // on reopen. Idle timeout is owned by the Agentic chat runtime, not the
  // campaign — a clean idle-close exits via Success with `closure_reason =
  // idle_timeout`.
  useEffect(() => {
    onChange({
      outputs: chatOutputs(),
      config: { ...config, chatAgent: agent },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agent]);

  return (
    <>
      <Section title="Chat agent">
        <div className="rounded-xl border border-border bg-card/50 p-4 space-y-4">
          {/* Step 1: pick chat agent */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <StepChip n={1} done={agentSelected} />
              <Label className="flex items-center gap-1 text-[12px] font-medium text-foreground">
                Chat agent <span className="text-destructive">*</span>
              </Label>
            </div>
            <SelectLike
              disabled={readOnly}
              options={CHAT_AGENTS.map((a) => a.name)}
              defaultValue={config?.chatAgent}
              onPick={(v) => setAgent(v)}
              placeholder="Select agent…"
            />
            {agentSelected && dispositions.length > 0 && (
              <p className="text-[11px] text-muted-foreground">
                Closes conversations with {dispositions.length} disposition{dispositions.length === 1 ? "" : "s"}, available downstream as <span className="font-mono text-foreground">wa_ai_chat_N.disposition</span> — branch on it with a Conditional.
              </p>
            )}
          </div>

          <div className="border-t border-border/60" />

          {/* Step 2: variable mapping — gated on agent selection */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <StepChip n={2} muted={!agentSelected} done={agentSelected && unmapped === 0} />
              <Label className="text-[12px] font-medium text-foreground">Variable mapping</Label>
            </div>
            <p className="text-[11px] text-muted-foreground">Map agent variables to upstream workflow variables.</p>
            {agentSelected ? (
              <div className="space-y-2 pt-1">
                {varMap.map((row) => {
                  const saved = config?.chatVarMap?.find((m) => m.v === row.v) ?? row;
                  return (
                    <div key={row.v} className="grid grid-cols-[110px_1fr] items-center gap-2">
                      <span className="font-mono text-[11.5px] text-muted-foreground">{row.v}</span>
                      <VariablePicker
                        defaultValue={saved.def}
                        disabled={readOnly}
                        allowConstant
                        mode={saved.mode}
                        onChange={(v, mode) => setChatMapping(row.v, v, mode)}
                      />
                    </div>
                  );
                })}
                {unmapped > 0 && (
                  <StatusBanner
                    ok={false}
                    title={`Map ${unmapped} agent variable${unmapped === 1 ? "" : "s"}`}
                    detail="Every agent variable must be mapped before the node can be saved."
                  />
                )}
              </div>
            ) : (
              <div className="rounded-md border border-dashed border-border bg-muted/30 px-3 py-3 text-[11.5px] text-muted-foreground">
                Select a chat agent above to map its variables.
              </div>
            )}
          </div>
        </div>
      </Section>

      {/* Tool configuration — the selected chat agent's tools; map each input
          to a CSV / upstream variable or a constant. Uses the plain
          VariablePicker (same as the Variable mapping section above) so chat
          configuration stays consistent across its two mapping surfaces. */}
      {agentSelected && agentTools.length > 0 && (
        <Section title="Tool configuration">
          <div className="rounded-xl border border-border bg-card/50 p-4 space-y-3">
            <p className="text-[11px] text-muted-foreground">
              <span className="font-mono text-foreground">{agent}</span> brings {agentTools.length} tool{agentTools.length === 1 ? "" : "s"}. Map each input to a CSV or upstream variable.
            </p>
            {agentTools.map((tool) => {
              const mappable = tool.inputs.filter((i) => i.source !== "constant");
              return (
                <div key={tool.handle} className="rounded-lg border border-border bg-background/60 p-3 space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-[12px] font-medium text-ai">@{tool.handle}</span>
                    <span className="truncate text-[10.5px] text-muted-foreground">{tool.description}</span>
                  </div>
                  {mappable.length > 0 ? mappable.map((inp) => {
                    const v = `${tool.handle}.${inp.key}`;
                    const saved = toolMap.find((m) => m.v === v);
                    const fallback = inp.source === "campaign" ? `contact.${inp.value ?? inp.key}` : "";
                    const def = saved?.def ?? fallback;
                    return (
                      <div key={v} className="grid grid-cols-[130px_1fr] items-center gap-2">
                        <span className="truncate font-mono text-[11.5px] text-muted-foreground" title={inp.description}>{inp.key}</span>
                        <VariablePicker
                          defaultValue={def}
                          disabled={readOnly}
                          allowConstant
                          mode={saved?.mode}
                          onChange={(val, mode) => setToolMapping(v, val, mode)}
                        />
                      </div>
                    );
                  }) : (
                    <p className="text-[11px] text-muted-foreground">All inputs are fixed at the tool.</p>
                  )}
                </div>
              );
            })}
          </div>
        </Section>
      )}

      <ActionAdvanceBanner kind="aiChat" />
    </>
  );
}
/* --------------------------- SMS --------------------------- */

function SmsFields({ config, readOnly, mark, onChange }: { config?: PresetConfig; readOnly?: boolean; mark: (v: boolean, e?: string) => void; onChange: (patch: Partial<WorkflowNodeData>) => void }) {
  return (
    <ActionNodeShell kind="sms" config={config} readOnly={readOnly} mark={mark} onChange={onChange}
      renderCore={(coreMark) => <SmsCore config={config} readOnly={readOnly} mark={coreMark} onChange={onChange} />} />
  );
}

/**
 * SMS node core — template-driven, mirroring the WhatsApp cascade.
 *
 * Under DLT the message body is fixed by the approved template, so nothing here
 * edits copy: the client picks Campaign type → Sender ID → Template from the
 * registry (Channels → SMS), and the only editable part is what gets substituted
 * into each `{{var}}` and how long to wait for a DLR. Body text is shown
 * read-only — a single altered character makes the operator reject the message.
 */
function SmsCore({ config, readOnly, mark, onChange }: {
  config?: PresetConfig; readOnly?: boolean; mark: (v: boolean, e?: string) => void;
  onChange: (patch: Partial<WorkflowNodeData>) => void;
}) {
  const smsConfig = useSmsConfig();
  const templates = useSmsTemplates();
  const [category, setCategory] = useState<SmsCategory | "">(
    (config?.smsCategory as SmsCategory) ?? "",
  );
  const [senderId, setSenderId] = useState(config?.senderId ?? "");
  const [templateId, setTemplateId] = useState(config?.smsTemplateId ?? "");
  const [dlrWindow, setDlrWindow] = useState(config?.smsDlrWindow ?? DEFAULT_SMS_DLR_WINDOW);

  const template = resolveSmsTemplate(templateId);

  // Cascade: category narrows senders (a header is approved per category), and
  // the two together narrow the templates. A selection that falls outside the
  // narrowed set is cleared rather than left dangling.
  const senders = category ? sendersForCategory(smsConfig, category) : [];
  const matching = templates.filter(
    (t) => (!category || t.category === category) && (!senderId || t.senderId === senderId),
  );
  useEffect(() => {
    if (senderId && !senders.some((s) => s.id === senderId)) setSenderId("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);
  useEffect(() => {
    if (templateId && !matching.some((t) => t.id === templateId)) setTemplateId("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, senderId]);

  // Mapping rows are derived from the template's own placeholders, hydrated from
  // any saved mapping so edits survive reopening the node.
  const placeholders = smsPlaceholders(template?.content);
  const varMap: PresetVarMap[] = placeholders.map(
    (v) => config?.smsVarMap?.find((m) => m.v === v) ?? { v, def: "" },
  );
  const unmapped = varMap.filter((m) => !m.def?.trim()).length;

  const setMapping = (key: string, def: string, mode?: "variable" | "constant") => {
    const next = varMap.filter((m) => m.v !== key);
    next.push({ v: key, def, mode });
    onChange({ config: { ...config, smsVarMap: next } });
  };

  // Publish handles + persist the selection so the node restores when reopened.
  // SMS always exposes the same three delivery outcomes (Delivered / Failed /
  // Timeout), so the handles are fixed; they still need publishing on first config.
  useEffect(() => {
    onChange({
      outputs: smsOutputs(),
      config: {
        ...config,
        smsTemplateId: templateId,
        smsDlrWindow: dlrWindow,
        smsCategory: category || undefined,
        senderId: senderId || undefined,
        peId: template?.peId ?? smsConfig.principalEntities[0]?.id,
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templateId, dlrWindow, category, senderId]);

  useEffect(() => {
    if (!template) mark(false, "Select a DLT template");
    else if (unmapped > 0) mark(false, `Map ${unmapped} template variable${unmapped === 1 ? "" : "s"}`);
    else mark(true);
  }, [templateId, unmapped]);

  return (
    <>
      <Section title="DLT template">
        <div className="rounded-xl border border-border bg-card/50 p-4 space-y-4">
          {/* Step 1: narrow by category + sender, then pick the template */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <StepChip n={1} done={!!template} />
              <Label className="flex items-center gap-1 text-[12px] font-medium text-foreground">
                Approved template <span className="text-destructive">*</span>
              </Label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Category" required>
                <Select value={category || undefined} disabled={readOnly} onValueChange={(v) => setCategory(v as SmsCategory)}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Select…" /></SelectTrigger>
                  <SelectContent>
                    {SMS_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Sender ID" required>
                <Select value={senderId || undefined} disabled={readOnly || !category} onValueChange={setSenderId}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Select…" /></SelectTrigger>
                  <SelectContent>
                    {senders.map((s) => <SelectItem key={s.id} value={s.id}>{s.id}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <Select value={templateId || undefined} disabled={readOnly || !senderId} onValueChange={setTemplateId}>
              <SelectTrigger className="h-9 text-sm">
                <SelectValue placeholder={senderId ? "Choose template…" : "Pick a category and sender first"} />
              </SelectTrigger>
              <SelectContent>
                {/* Legacy preset configs may name a template that predates the
                    registry — surface it so the node still reads as configured. */}
                {templateId && !template && (
                  <SelectItem value={templateId}>{templateId} · legacy</SelectItem>
                )}
                {matching.map((t) => (
                  <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {senderId && matching.length === 0 && (
              <p className="text-[11px] text-muted-foreground">
                No templates registered for {category} · {senderId}. Add one under Channels → SMS → Templates.
              </p>
            )}
            {template && (
              <div className="rounded-lg border border-border bg-muted/30 p-3 text-[12px]">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground">Registered content</p>
                  <span className="font-mono text-[10.5px] text-muted-foreground">{templateSegments(template).segments} SMS</span>
                </div>
                <p className="whitespace-pre-wrap text-foreground">{template.content}</p>
                <p className="mt-2 font-mono text-[10.5px] text-muted-foreground">
                  ID {template.id} · PE {template.peId}
                </p>
              </div>
            )}
          </div>

          <div className="border-t border-border/60" />

          {/* Step 2: variable mapping */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <StepChip n={2} muted={!template} done={!!template && unmapped === 0} />
              <Label className="text-[12px] font-medium text-foreground">Variable mapping</Label>
            </div>
            {!template ? (
              <p className="text-[11px] text-muted-foreground">Select a template to map its variables.</p>
            ) : varMap.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">This template has no variables — nothing to map.</p>
            ) : (
              <div className="space-y-2 pt-1">
                <p className="text-[11px] text-muted-foreground">
                  Fill each placeholder with an upstream variable, or switch to a constant for a fixed value.
                </p>
                {varMap.map((row) => (
                  <div key={row.v} className="space-y-1">
                    <span className="font-mono text-[11px] text-muted-foreground">{`{{${row.v}}}`}</span>
                    <VariablePicker
                      defaultValue={row.def}
                      disabled={readOnly}
                      allowConstant
                      mode={row.mode}
                      onChange={(v, mode) => setMapping(row.v, v, mode)}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Section>

      <Section title="Delivery">
        <Field label="Wait for DLR" required>
          <Select value={dlrWindow} disabled={readOnly} onValueChange={setDlrWindow}>
            <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {SMS_DLR_WINDOWS.map((w) => <SelectItem key={w} value={w}>{w}</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="mt-1 text-[10.5px] text-muted-foreground">
            How long the lead waits here for a delivery receipt before taking the “Timeout” path.
          </p>
        </Field>
      </Section>

      <ActionAdvanceBanner kind="sms" />
    </>
  );
}

/* --------------------------- RCS --------------------------- */

function RcsFields({ config, readOnly, mark, onChange }: { config?: PresetConfig; readOnly?: boolean; mark: (v: boolean, e?: string) => void; onChange: (patch: Partial<WorkflowNodeData>) => void }) {
  return (
    <ActionNodeShell kind="rcs" config={config} readOnly={readOnly} mark={mark} onChange={onChange}
      renderCore={(coreMark) => <RcsCore config={config} readOnly={readOnly} mark={coreMark} onChange={onChange} />} />
  );
}

/**
 * RCS node core — template-driven like SMS/WhatsApp, but its outputs are a hybrid:
 * the client picks Brand → Agent → an **Approved** template from the registry
 * (Channels → RCS), maps its `{{var}}`s, and sets a DLR wait window. The node then
 * exposes one branch per button in the template PLUS the fixed delivery outcomes
 * (Delivered / Failed / Timeout) — published here since the button handles vary
 * with the chosen template.
 */
function RcsCore({ config, readOnly, mark, onChange }: {
  config?: PresetConfig; readOnly?: boolean; mark: (v: boolean, e?: string) => void;
  onChange: (patch: Partial<WorkflowNodeData>) => void;
}) {
  const rcsConfig = useRcsConfig();
  const templates = useRcsTemplates();
  // Prefill the brand when the workspace has only one; otherwise derive it from
  // a persisted agent, else leave the user to pick.
  const soleBrandId = rcsConfig.brands.length === 1 ? rcsConfig.brands[0].id : "";
  const [brandId, setBrandId] = useState(
    () => config?.rcsAgentId ? brandForAgent(rcsConfig, config.rcsAgentId)?.id ?? soleBrandId : soleBrandId,
  );
  const [agentId, setAgentId] = useState(config?.rcsAgentId ?? "");
  const [templateId, setTemplateId] = useState(config?.rcsTemplateId ?? "");
  const [dlrWindow, setDlrWindow] = useState(config?.rcsDlrWindow ?? DEFAULT_RCS_DLR_WINDOW);

  const template = resolveRcsTemplate(templateId);

  // Cascade: brand narrows agents, and brand+agent narrow templates. Only
  // Approved templates can be sent, so the picker hides Pending/Rejected ones.
  const agents = brandId ? agentsForBrand(rcsConfig, brandId) : [];
  const agentIdsInBrand = new Set(agents.map((a) => a.id));
  const matching = templates.filter(
    (t) => t.approvalStatus === "Approved"
      && (!brandId || agentIdsInBrand.has(t.agentId))
      && (!agentId || t.agentId === agentId),
  );
  useEffect(() => {
    if (agentId && !agentIdsInBrand.has(agentId)) setAgentId("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brandId]);
  useEffect(() => {
    if (templateId && !matching.some((t) => t.id === templateId)) setTemplateId("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brandId, agentId]);

  const placeholders = template ? templatePlaceholders(template) : [];
  const varMap: PresetVarMap[] = placeholders.map(
    (v) => config?.rcsVarMap?.find((m) => m.v === v) ?? { v, def: "" },
  );
  const unmapped = varMap.filter((m) => !m.def?.trim()).length;
  const buttons = template ? templateButtons(template) : [];
  const agent = agentById(rcsConfig, template?.agentId ?? agentId);

  const setMapping = (key: string, def: string, mode?: "variable" | "constant") => {
    const next = varMap.filter((m) => m.v !== key);
    next.push({ v: key, def, mode });
    onChange({ config: { ...config, rcsVarMap: next } });
  };

  // Publish handles (one per button + delivery defaults) + persist selection.
  useEffect(() => {
    onChange({
      outputs: rcsOutputs(template),
      config: {
        ...config,
        rcsTemplateId: templateId,
        rcsDlrWindow: dlrWindow,
        rcsAgentId: template?.agentId ?? agentId ?? undefined,
        rcsAgentType: agentById(rcsConfig, template?.agentId ?? agentId)?.type,
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templateId, dlrWindow, brandId, agentId]);

  useEffect(() => {
    if (!template) mark(false, "Select a template");
    else if (unmapped > 0) mark(false, `Map ${unmapped} template variable${unmapped === 1 ? "" : "s"}`);
    else mark(true);
  }, [templateId, unmapped]);

  return (
    <>
      <Section title="RCS template">
        <div className="rounded-xl border border-border bg-card/50 p-4 space-y-4">
          {/* Step 1: narrow by category + bot, then pick the template */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <StepChip n={1} done={!!template} />
              <Label className="flex items-center gap-1 text-[12px] font-medium text-foreground">
                Approved template <span className="text-destructive">*</span>
              </Label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Brand" required>
                <Select value={brandId || undefined} disabled={readOnly} onValueChange={setBrandId}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Select…" /></SelectTrigger>
                  <SelectContent>
                    {rcsConfig.brands.map((b) => (
                      <SelectItem key={b.id} value={b.id}>{b.name} · {b.provider}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Agent" required>
                <Select value={agentId || undefined} disabled={readOnly || !brandId} onValueChange={setAgentId}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Select…" /></SelectTrigger>
                  <SelectContent>
                    {agents.map((a) => (
                      <SelectItem key={a.id} value={a.id}>{a.name} · {a.type}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <Select value={templateId || undefined} disabled={readOnly || !agentId} onValueChange={setTemplateId}>
              <SelectTrigger className="h-9 text-sm">
                <SelectValue placeholder={agentId ? "Choose template…" : "Pick a brand and agent first"} />
              </SelectTrigger>
              <SelectContent>
                {templateId && !template && (
                  <SelectItem value={templateId}>{templateId} · legacy</SelectItem>
                )}
                {matching.map((t) => (
                  <SelectItem key={t.id} value={t.id}>{t.name} · {t.type === "TEXT" ? "Text" : "Rich card"}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {agentId && matching.length === 0 && (
              <p className="text-[11px] text-muted-foreground">
                No approved templates for {agent?.name ?? agentId}. Add one under Channels → RCS → Templates.
              </p>
            )}
            {template && (
              <div className="rounded-lg border border-border bg-muted/30 p-3 text-[12px]">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground">Template content</p>
                  <span className="font-mono text-[10.5px] text-muted-foreground">{template.type === "TEXT" ? "Text" : "Rich card"}</span>
                </div>
                {template.title && <p className="mb-1 font-semibold text-foreground">{template.title}</p>}
                <p className="whitespace-pre-wrap text-foreground">{template.body}</p>
                {buttons.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {buttons.map((b, i) => (
                      <span key={i} className="rounded-full border border-border bg-background px-2 py-0.5 text-[11px]">{b.text}</span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="border-t border-border/60" />

          {/* Step 2: variable mapping */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <StepChip n={2} muted={!template} done={!!template && unmapped === 0} />
              <Label className="text-[12px] font-medium text-foreground">Variable mapping</Label>
            </div>
            {!template ? (
              <p className="text-[11px] text-muted-foreground">Select a template to map its variables.</p>
            ) : varMap.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">This template has no variables — nothing to map.</p>
            ) : (
              <div className="space-y-2 pt-1">
                <p className="text-[11px] text-muted-foreground">
                  Fill each placeholder with an upstream variable, or switch to a constant for a fixed value.
                </p>
                {varMap.map((row) => (
                  <div key={row.v} className="space-y-1">
                    <span className="font-mono text-[11px] text-muted-foreground">{`{{${row.v}}}`}</span>
                    <VariablePicker
                      defaultValue={row.def}
                      disabled={readOnly}
                      allowConstant
                      mode={row.mode}
                      onChange={(v, mode) => setMapping(row.v, v, mode)}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Section>

      <Section title="Delivery">
        <Field label="Wait for DLR" required>
          <Select value={dlrWindow} disabled={readOnly} onValueChange={setDlrWindow}>
            <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {RCS_DLR_WINDOWS.map((w) => <SelectItem key={w} value={w}>{w}</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="mt-1 text-[10.5px] text-muted-foreground">
            How long the lead waits here for a delivery receipt before taking the “Timeout” path.
          </p>
        </Field>
      </Section>

      <ActionAdvanceBanner kind="rcs" />
    </>
  );
}


/* --------------------------- Ads Campaign --------------------------- */

function AdsCampaignFields({ readOnly, mark }: { readOnly?: boolean; mark: (v: boolean, e?: string) => void }) {
  const [audienceMode, setAudienceMode] = useState<"meta" | "upload">("meta");
  const { symbol } = useRegion();
  return (
    <>
      <Section title="Platform">
        <div className="grid grid-cols-4 gap-1.5">
          <PlatformChip active>WhatsApp CTWA</PlatformChip>
          <PlatformChip disabled>FB Ads</PlatformChip>
          <PlatformChip disabled>Instagram</PlatformChip>
          <PlatformChip disabled>Google</PlatformChip>
        </div>
        <p className="text-[11px] text-muted-foreground">Currently supports WhatsApp Click-to-WhatsApp Ads. More platforms coming soon.</p>
      </Section>

      <Section title="Account & Objective">
        <Field label="Meta ad account" required>
          <SelectLike disabled={readOnly} options={["act_12345 · Pi Commerce Main", "act_67890 · Pi Commerce Test"]} onPick={() => mark(true)} placeholder="Select account…" />
        </Field>
        <Field label="Campaign objective" required>
          <SelectLike disabled={readOnly} options={["Engagement", "Leads", "Messages", "Sales"]} onPick={() => mark(true)} defaultValue="Messages" />
        </Field>
      </Section>

      <Section title="Audience">
        <div className="grid grid-cols-2 gap-2">
          <SegmentBtn active={audienceMode === "meta"} onClick={() => setAudienceMode("meta")} disabled={readOnly}>Meta audience filters</SegmentBtn>
          <SegmentBtn active={audienceMode === "upload"} onClick={() => setAudienceMode("upload")} disabled={readOnly}>Customer upload</SegmentBtn>
        </div>
        {audienceMode === "meta" ? (
          <>
            <Field label="Locations"><Input disabled={readOnly} placeholder="India, UAE" className="h-9" /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Age min"><Input disabled={readOnly} type="number" defaultValue={25} className="h-9" /></Field>
              <Field label="Age max"><Input disabled={readOnly} type="number" defaultValue={55} className="h-9" /></Field>
            </div>
            <Field label="Interests"><Input disabled={readOnly} placeholder="Investing, stocks, mutual funds" className="h-9" /></Field>
          </>
        ) : (
          <>
            <Field label="Upload customer CSV" required>
              <label className="flex h-16 cursor-pointer items-center justify-center rounded-lg border border-dashed border-border bg-muted/30 text-xs text-muted-foreground hover:bg-muted/60">
                <input type="file" accept=".csv" className="hidden" disabled={readOnly} />
                Upload customer list (phone/email hashed)
              </label>
            </Field>
            <Field label="Audience type">
              <SelectLike disabled={readOnly} options={["Custom audience", "Lookalike audience"]} onPick={() => undefined} defaultValue="Custom audience" />
            </Field>
          </>
        )}
      </Section>

      <Section title="Budget & Schedule">
        <div className="grid grid-cols-2 gap-2">
          <Field label={`Daily budget (${symbol.trim()})`} required><Input disabled={readOnly} type="number" placeholder="5000" className="h-9" onChange={() => mark(true)} /></Field>
          <Field label="Bid strategy"><SelectLike disabled={readOnly} options={["Lowest cost", "Cost cap", "Bid cap"]} onPick={() => undefined} defaultValue="Lowest cost" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Start"><Input disabled={readOnly} type="date" className="h-9" /></Field>
          <Field label="End"><Input disabled={readOnly} type="date" className="h-9" /></Field>
        </div>
      </Section>

      <Section title="Creative">
        <Field label="Creative source" required>
          <SelectLike disabled={readOnly} options={["Upload new creative", "Select from Asset Library"]} onPick={() => mark(true)} />
        </Field>
        <div className="grid grid-cols-3 gap-1.5">
          {["Creative A", "Creative B", "Creative C"].map((c) => (
            <div key={c} className="aspect-square rounded-md border border-border bg-muted/40 p-1.5 text-[10px] text-muted-foreground">
              <div className="flex h-full w-full items-end rounded bg-gradient-to-br from-muted to-muted-foreground/20 p-1">{c}</div>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">Only approved creatives are selectable.</p>
      </Section>

      <Section title="WhatsApp behaviour">
        <Field label="Click-to-WhatsApp template">
          <SelectLike disabled={readOnly} options={["welcome_intro_v1", "lead_qualify_v2"]} onPick={() => undefined} />
        </Field>
        <Field label="Welcome message">
          <Textarea disabled={readOnly} placeholder="Hey! Thanks for reaching out. How can we help you today?" className="min-h-16 resize-none text-sm" />
        </Field>
      </Section>
    </>
  );
}

/* --------------------------- Human Escalation --------------------------- */

/**
 * Human Escalation (needsReview) node config.
 *
 * Terminal node. Auto-wires an edge to End on drop. Reaching this node
 * flags the lead as Human Escalation (shown in Leads + Analytics).
 *
 * The "Notify Client System" section attaches zero or more Human Escalation
 * webhooks (registered under Settings → Developer). Each selected
 * webhook receives the same JSON body: the platform's base fields plus any
 * upstream workflow variables the author adds under "Payload extras".
 */
function NeedsReviewFields({
  config, readOnly, mark, onChange,
}: { config?: PresetConfig; readOnly?: boolean; mark: (v: boolean, e?: string) => void; onChange: (patch: Partial<WorkflowNodeData>) => void }) {
  useEffect(() => { mark(true); }, []);
  const selectedIds = config?.notifyWebhookIds ?? [];
  const payloadExtras = config?.notifyPayloadExtras ?? [];
  const availableHooks = webhooksOfType("human_escalation");
  const registeredCount = activeCountForType("human_escalation");
  const patch = (next: Partial<PresetConfig>) => {
    if (readOnly) return;
    onChange({ config: { ...(config ?? {}), ...next } });
  };
  const setSelectedIds = (next: string[]) => patch({ notifyWebhookIds: next });
  const setExtras = (next: string[]) => patch({ notifyPayloadExtras: next });

  return (
    <>
      <Section title="Flag Lead">
        <div className="rounded-xl border border-border bg-card/50 p-4">
          <div className="flex items-start gap-2 text-[12px]">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
            <p className="leading-snug text-foreground">
              This node flags the lead as <span className="font-medium">Human Escalation</span> in Leads and Analytics, then exits to End.
            </p>
          </div>
        </div>
      </Section>

      <Section title="Notify Client System">
        <div className="space-y-3 rounded-xl border border-border bg-card/50 p-4">
          <div className="space-y-1.5">
            <p className="text-[11.5px] font-medium">Webhooks</p>
            <WebhookMultiSelect
              options={availableHooks}
              selectedIds={selectedIds}
              onChange={setSelectedIds}
              readOnly={readOnly}
            />
            <p className="text-[10.5px] text-muted-foreground">
              Registered under <Link to="/settings" className="text-foreground underline underline-offset-2 hover:text-ai">Settings → Developer</Link>.
            </p>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11.5px] font-medium">Payload</p>
            <div className="rounded-md border border-border bg-background/40 p-2">
              <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground">Base fields</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {AUTO_INCLUDED_FIELDS.human_escalation.map((f) => (
                  <span key={f} className="rounded-md border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground">{f}</span>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[11px] font-medium">Payload extras</p>
              <p className="text-[10.5px] text-muted-foreground">Optional upstream variables to add to the body.</p>
            </div>
            <PayloadExtrasPicker
              fields={payloadExtras}
              readOnly={readOnly}
              onChange={setExtras}
            />
          </div>

          {registeredCount === 0 && availableHooks.length === 0 && (
            <p className="text-[11px] text-warning">
              No Human Escalation webhooks registered. Add one under <Link to="/settings" className="text-warning underline underline-offset-2">Settings → Developer</Link>.
            </p>
          )}
        </div>
      </Section>
    </>
  );
}

/**
 * Multi-select "dropdown" of webhooks. Popover trigger shows current
 * selection ("2 webhooks" / "Select webhooks…") with a chevron. Inside is a
 * checkbox list. Selected items also render as removable chips above the
 * trigger, so the value is visible without opening the popover.
 */
function WebhookMultiSelect({
  options, selectedIds, onChange, readOnly,
}: {
  options: { id: string; name: string; endpointUrl: string; status: "active" | "paused" }[];
  selectedIds: string[];
  onChange: (next: string[]) => void;
  readOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const toggle = (id: string) => {
    if (readOnly) return;
    const next = selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id];
    onChange(next);
  };
  const selected = options.filter((o) => selectedIds.includes(o.id));
  const label = selected.length === 0
    ? "Select webhooks…"
    : `${selected.length} webhook${selected.length === 1 ? "" : "s"} selected`;

  return (
    <div className="space-y-1.5">
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {selected.map((s) => (
            <span key={s.id} className="inline-flex items-center gap-1 rounded-md border border-ai/25 bg-ai/10 px-1.5 py-0.5 text-[10.5px] text-ai">
              {s.name}
              {!readOnly && (
                <button type="button" onClick={() => toggle(s.id)} className="text-ai/70 hover:text-destructive" title="Remove">
                  <X className="h-2.5 w-2.5" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={readOnly || options.length === 0}
            className={cn(
              "flex w-full items-center justify-between rounded-md border border-border bg-background px-2 py-1.5 text-left text-[12px]",
              options.length === 0 ? "cursor-not-allowed text-muted-foreground" : "hover:bg-accent/40",
            )}
          >
            <span className={selected.length === 0 ? "text-muted-foreground" : ""}>{label}</span>
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[--radix-popover-trigger-width] p-1">
          {options.length === 0 ? (
            <p className="px-2 py-3 text-center text-[11.5px] text-muted-foreground">
              No Human Escalation webhooks registered.
            </p>
          ) : (
            <div className="max-h-60 overflow-y-auto">
              {options.map((wh) => {
                const checked = selectedIds.includes(wh.id);
                return (
                  <label
                    key={wh.id}
                    className={cn(
                      "flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 hover:bg-accent",
                      checked && "bg-accent/60",
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(wh.id)}
                      className="mt-0.5 h-3.5 w-3.5 cursor-pointer accent-foreground"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-[12px] font-medium">{wh.name}</p>
                        {wh.status === "paused" && (
                          <span className="rounded-full border border-border bg-secondary px-1.5 py-0.5 text-[9.5px] uppercase tracking-wide text-muted-foreground">Paused</span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[10.5px] text-muted-foreground" title={wh.endpointUrl}>{wh.endpointUrl}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

/**
 * Payload extras picker. Multi-select of upstream workflow variables shown
 * grouped by their producing node — same variable pool consumed by
 * {@link VariablePicker} elsewhere in the config panel.
 */
function PayloadExtrasPicker({
  fields, readOnly, onChange,
}: { fields: string[]; readOnly?: boolean; onChange: (f: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const extraVariables = useContext(ExtraVariablesContext);
  const suppressSamples = useContext(SuppressSampleVariablesContext);
  const allVariables = useMemo(() => mergeVariables(extraVariables, suppressSamples), [extraVariables, suppressSamples]);
  const grouped = useMemo(() => groupVariablesBySource(allVariables), [allVariables]);

  const toggle = (key: string) => {
    if (readOnly) return;
    const next = fields.includes(key) ? fields.filter((f) => f !== key) : [...fields, key];
    onChange(next);
  };
  const remove = (key: string) => {
    if (readOnly) return;
    onChange(fields.filter((f) => f !== key));
  };

  const label = fields.length === 0 ? "Add fields…" : `${fields.length} field${fields.length === 1 ? "" : "s"} added`;

  return (
    <div className="space-y-1.5">
      {fields.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {fields.map((f) => (
            <span key={f} className="inline-flex items-center gap-1 rounded-md border border-ai/25 bg-ai/10 px-1.5 py-0.5 font-mono text-[10.5px] text-ai">
              {f}
              {!readOnly && (
                <button type="button" onClick={() => remove(f)} className="text-ai/70 hover:text-destructive">
                  <X className="h-2.5 w-2.5" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={readOnly}
            className="flex w-full items-center justify-between rounded-md border border-border bg-background px-2 py-1.5 text-left text-[12px] hover:bg-accent/40"
          >
            <span className={fields.length === 0 ? "text-muted-foreground" : ""}>{label}</span>
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[--radix-popover-trigger-width] max-h-72 overflow-y-auto p-1">
          {grouped.length === 0 ? (
            <p className="px-2 py-3 text-center text-[11.5px] text-muted-foreground">
              No upstream variables available.
            </p>
          ) : (
            grouped.map((g) => (
              <div key={g.source} className="mb-1 last:mb-0">
                <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">{g.source}</p>
                {g.items.map((v) => {
                  const checked = fields.includes(v.key);
                  return (
                    <label
                      key={v.key}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-[11.5px] hover:bg-accent",
                        checked && "bg-accent/60",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(v.key)}
                        className="h-3.5 w-3.5 cursor-pointer accent-foreground"
                      />
                      <span className="font-mono">{v.key}</span>
                    </label>
                  );
                })}
              </div>
            ))
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

/* --------------------------- Primitives --------------------------- */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-6 space-y-3 last:mb-0">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
      {children}
    </div>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="flex items-center gap-1 text-[11.5px] font-medium text-foreground">
        {label}
        {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
    </div>
  );
}

function SelectLike({
  options, placeholder, defaultValue, disabled, onPick, optionLabel,
}: {
  options: string[];
  placeholder?: string;
  defaultValue?: string;
  disabled?: boolean;
  onPick: (v: string) => void;
  /** When the option `value` and display label differ (e.g. option is an id but
   *  the user reads a human name), return the display label here. */
  optionLabel?: (v: string) => string;
}) {
  const [value, setValue] = useState(defaultValue ?? "");
  return (
    <Select value={value || undefined} disabled={disabled} onValueChange={(v) => { setValue(v); onPick(v); }}>
      <SelectTrigger className="h-9 text-sm">
        {value ? (
          <span className="truncate">{optionLabel ? optionLabel(value) : value}</span>
        ) : (
          <SelectValue placeholder={placeholder ?? "Select…"} />
        )}
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o} value={o}>{optionLabel ? optionLabel(o) : o}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function VariablePicker({
  value, defaultValue, disabled, onChange, allowConstant, mode = "variable",
}: {
  value?: string; defaultValue?: string; disabled?: boolean;
  /** Emits the value and (when `allowConstant`) whether it's a variable key or a literal. */
  onChange: (v: string, mode?: "variable" | "constant") => void;
  /** When true, a toggle lets the user enter a hardcoded constant instead of a variable. */
  allowConstant?: boolean;
  mode?: "variable" | "constant";
}) {
  const [v, setV] = useState(value ?? defaultValue ?? "");
  const [m, setM] = useState<"variable" | "constant">(mode);
  useEffect(() => { if (value !== undefined) setV(value); }, [value]);
  useEffect(() => { setM(mode); }, [mode]);
  // Outcome variables from other action nodes in the flow (e.g. `whatsapp_1.button`).
  const extraVariables = useContext(ExtraVariablesContext);
  const suppressSamples = useContext(SuppressSampleVariablesContext);
  const allVariables = mergeVariables(extraVariables, suppressSamples);
  // Preset/upstream variables (e.g. lifetime_order_value, call_disposition) aren't in
  // the sample list — surface the current value as its own option so it still renders.
  const isCustom = !!v && !allVariables.some((s) => s.key === v);
  const grouped = groupVariablesBySource(allVariables);

  // Switch between mapping to a variable and hardcoding a constant. Clearing the value
  // on switch avoids a variable key lingering as a "constant" (and vice versa).
  const pickMode = (next: "variable" | "constant") => {
    setM(next);
    setV("");
    onChange("", next);
  };
  const toggleBtn = allowConstant ? (
    <VarValueToggle mode={m} disabled={disabled} onPick={pickMode} size="h-9" />
  ) : null;

  if (allowConstant && m === "constant") {
    return (
      <div className="flex min-w-0 items-center gap-1">
        <div className="relative min-w-0 flex-1">
          <Hash className="pointer-events-none absolute left-2.5 top-1/2 z-10 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={v}
            disabled={disabled}
            onChange={(e) => { setV(e.target.value); onChange(e.target.value, "constant"); }}
            placeholder="Constant value…"
            className="h-9 min-w-0 pl-7 font-mono text-[12px]"
          />
        </div>
        {toggleBtn}
      </div>
    );
  }
  return (
    <div className="flex min-w-0 items-center gap-1">
      <div className="relative min-w-0 flex-1">
        <Variable className="pointer-events-none absolute left-2.5 top-1/2 z-10 h-3 w-3 -translate-y-1/2 text-ai" />
        <Select value={v || undefined} disabled={disabled} onValueChange={(val) => { setV(val); onChange(val, "variable"); }}>
          <SelectTrigger className="h-9 min-w-0 pl-7 font-mono text-[12px] [&>span]:truncate">
            <SelectValue placeholder="Select variable…" />
          </SelectTrigger>
          <SelectContent>
            {isCustom && (
              <SelectItem value={v} className="font-mono text-[12px]">
                {v} <span className="text-muted-foreground">· upstream</span>
              </SelectItem>
            )}
            {grouped.map((g) => (
              <SelectGroup key={g.source}>
                <SelectLabel className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {g.source}
                </SelectLabel>
                {g.items.map((s) => (
                  // Full key kept as the item text so the trigger echoes `whatsapp_1.button`
                  // (v1 consistency); the serial header above provides the level-1 grouping.
                  <SelectItem key={s.key} value={s.key} className="pl-7 font-mono text-[12px]">
                    {s.key}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </div>
      {toggleBtn}
    </div>
  );
}

function SegmentBtn({ active, onClick, disabled, title, children }: { active?: boolean; onClick?: () => void; disabled?: boolean; title?: string; children: React.ReactNode }) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      title={title}
      className={cn(
        "h-9 rounded-md border px-2 text-[12.5px] font-medium transition-colors",
        active ? "border-foreground bg-foreground text-background" : "border-border bg-background text-muted-foreground hover:bg-accent",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      {children}
    </button>
  );
}

function PlatformChip({ active, disabled, children }: { active?: boolean; disabled?: boolean; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "rounded-md border px-2 py-1.5 text-center text-[11px] font-medium",
        active && "border-foreground bg-foreground text-background",
        !active && !disabled && "border-border bg-background",
        disabled && "border-dashed border-border bg-muted/30 text-muted-foreground",
      )}
    >
      {children}
    </div>
  );
}

/* ====================================================================== */
/* Action-node shell: Core + A/B Experiments + AI Transformations + Exits */
/* ====================================================================== */

type ActionKind = "voiceCall" | "whatsapp" | "aiChat" | "sms" | "rcs";

/**
 * In-memory shape used by the config panel. Superset of {@link PresetTransform}
 * — adds `open` for collapsible UI state. Persisted subset (strip `open`) is
 * written back to node config as {@link PresetTransform}.
 */
type AiTransform = {
  id: string;
  type: string;
  input: string;
  output: string;
  open: boolean;
  label?: string;
  inputLang?: string;
  outputLang?: string;
  outputCurrency?: string;
  phoneFormat?: "E164" | "domestic";
  dateFormat?: string;
  prompt?: string;
  outputType?: "Boolean" | "String" | "Multi-select" | "Date & Time";
  multiSelectOptions?: string;
};
type Variant = { id: string; label: string; pct: number; open: boolean };

function ActionNodeShell({
  kind, config, readOnly, mark, onChange, renderCore,
}: {
  kind: ActionKind;
  config?: PresetConfig;
  readOnly?: boolean;
  mark: (v: boolean, e?: string) => void;
  onChange: (patch: Partial<WorkflowNodeData>) => void;
  renderCore: (mark: (v: boolean, e?: string) => void) => React.ReactNode;
}) {
  const [transforms, setTransforms] = useState<AiTransform[]>(
    () => (config?.transforms ?? []).map((t) => ({ ...t, open: false })),
  );

  // A/B experiment is the top-level mode switch: off → one config; on → per-variant config only.
  const [abEnabled, setAbEnabled] = useState(config?.abEnabled ?? false);
  const [variants, setVariants] = useState<Variant[]>(
    () => (config?.abVariants ?? [
      { id: "vA", label: "A", pct: 50 },
      { id: "vB", label: "B", pct: 50 },
    ]).map((v, i) => ({ ...v, open: i === 0 })),
  );
  const total = variants.reduce((s, v) => s + (Number(v.pct) || 0), 0);
  const abOk = total === 100;

  // When running as an experiment, validity is governed by the traffic split.
  useEffect(() => {
    if (abEnabled) mark(abOk, abOk ? undefined : `Variant traffic must total 100% (currently ${total}%)`);
  }, [abEnabled, abOk, total]);

  // Voice advances through a single "Completed" output. WhatsApp outputs derive
  // from the selected template's buttons (published by WhatsAppCore) and SMS
  // publishes its three delivery outcomes from SmsCore, so neither is set here.
  useEffect(() => {
    if (kind === "voiceCall") onChange({ outputs: completedOutput() });
  }, [kind]);

  // Surface the A/B experiment on the canvas node as a badge.
  useEffect(() => {
    onChange({
      abTest: abEnabled
        ? { variants: variants.map((v) => ({ label: v.label, pct: Number(v.pct) || 0 })) }
        : undefined,
    });
  }, [abEnabled, variants]);

  return (
    <>
      {/* A/B experiment summary — shown whenever a node has A/B enabled (example
          campaigns author it). Clean nodes (abEnabled false) never render a toggle. */}
      {abEnabled && (
      <div className="mb-5 rounded-xl border border-border bg-card/40 p-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-chart-1/10 text-chart-1">
            <FlaskConical className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] font-medium">A/B Split Experiment</p>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-muted-foreground">{abEnabled ? "On" : "Off"}</span>
                <Switch checked={abEnabled} onCheckedChange={setAbEnabled} disabled={readOnly} />
              </div>
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {abEnabled
                ? "Each variant has its own configuration below. Traffic is split before execution."
                : "Off — this node runs one configuration. Toggle on to test up to 2 variants."}
            </p>
          </div>
        </div>
      </div>
      )}

      {!readOnly || !abEnabled ? (
        <Section title="Configuration">{renderCore(mark)}</Section>
      ) : (
        <div className="mb-6 space-y-3">
          <div className={cn(
            "flex items-center justify-between rounded-md border px-2.5 py-1.5 text-[11.5px]",
            abOk ? "border-success/30 bg-success/5 text-success" : "border-destructive/30 bg-destructive/5 text-destructive",
          )}>
            <span>Total traffic allocation</span>
            <span className="font-mono font-medium">{total}%</span>
          </div>

          {variants.map((v) => (
            <Collapsible
              key={v.id}
              open={v.open}
              onOpenChange={(o) => setVariants((vs) => vs.map((x) => x.id === v.id ? { ...x, open: o } : x))}
            >
              <div className="rounded-lg border border-border bg-background">
                <div className="flex items-center gap-2 px-2.5 py-2">
                  <CollapsibleTrigger asChild>
                    <button disabled={readOnly} className="flex flex-1 items-center gap-2 text-left">
                      <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform", !v.open && "-rotate-90")} />
                      <span className="rounded-full bg-foreground/90 px-1.5 py-0.5 text-[10px] font-semibold text-background">Variant {v.label}</span>
                    </button>
                  </CollapsibleTrigger>
                  <div className="relative w-[88px]">
                    <Input
                      type="number" min={0} max={100} value={v.pct} disabled={readOnly}
                      onChange={(e) => setVariants((vs) => vs.map((x) => x.id === v.id ? { ...x, pct: Number(e.target.value) } : x))}
                      className="h-8 pr-6 text-[12px]"
                    />
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">%</span>
                  </div>
                  <button
                    disabled={readOnly || variants.length <= 2}
                    onClick={() => setVariants((vs) => vs.filter((x) => x.id !== v.id))}
                    className="text-muted-foreground hover:text-destructive disabled:opacity-30"
                    aria-label="Remove variant"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <CollapsibleContent className="border-t border-border p-3">
                  {renderCore(() => undefined)}
                </CollapsibleContent>
              </div>
            </Collapsible>
          ))}

          <Button
            size="sm" variant="outline"
            disabled={readOnly || variants.length >= 2}
            onClick={() => setVariants((vs) => [...vs, {
              id: uid("v"), label: String.fromCharCode(65 + vs.length), pct: 0, open: true,
            }])}
            className="h-8 w-full text-xs"
          >
            <Plus className="mr-1 h-3 w-3" /> Add variant
          </Button>
          <p className="text-[11px] text-muted-foreground">
            Maximum 2 variants (A/B only). Variant is assigned before execution; the node advances once the assigned variant completes.
          </p>
        </div>
      )}

      {/* AI Transformations are OOS for v1 (scope A5) — the editable builder no longer
          exposes them. Only shown read-only when an example campaign actually authored
          transforms (none do in v1), so clean preset nodes never render an empty section. */}
      {readOnly && transforms.length > 0 && (
        <AiTransformationsSection
          readOnly={readOnly}
          transforms={transforms}
          setTransforms={setTransforms}
        />
      )}
    </>
  );
}

/* --------------------------- Advance banner --------------------------- */

/** Static, non-editable explainer of when a lead advances off an action node.
 *  Replaces the old (editable) Exit Conditions section — branching is now done
 *  with a downstream Conditional node. */
function ActionAdvanceBanner({ kind, type1, timeoutHours }: { kind: ActionKind; type1?: boolean; timeoutHours?: number }) {
  const window = waTimeoutLabel(timeoutHours ?? DEFAULT_WA_TIMEOUT_HOURS);
  const text =
    kind === "voiceCall"
      ? "Leads advance when the call concludes or retries are exhausted. Branch on the outcome with a Conditional node downstream."
      : kind === "aiChat"
        ? "The lead exits this node through two branches, Success and Failure. Success is when the agent closed the chat with a disposition, or the Agentic chat runtime closed the session after its inactivity window. Failure is when the handover or the platform errored. Branch on the disposition downstream with a Conditional."
      : kind === "sms"
        ? "Always three outputs: “Delivered”, “Failed” and “Timeout” (no receipt within the wait window). Wire all three."
        : kind === "rcs"
          ? "One output per button (RCS reports clicks for reply, URL and dialer buttons alike), plus fixed “Delivered”, “Failed” and “Timeout”. “Failed” includes handsets that aren't RCS-capable — wire an SMS fallback off it."
        : type1
          ? `Always two outputs: “Text Reply Received” and “Timeout” (no reply within ${window} + any untrackable tap). Wire both.`
          : `Each trackable button is its own output, plus “Text Reply Received” and “Timeout” (no reply within ${window}). Phone numbers, copy code buttons and untracked URLs aren’t trackable — those taps route through “Timeout”. Wire every output.`;
  return (
    <div className="mt-4 flex items-start gap-2 rounded-md border border-dashed border-border bg-muted/30 px-2.5 py-2 text-[11px] text-muted-foreground">
      <GitBranch className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>{text}</span>
    </div>
  );
}

/* --------------------------- CollapsibleSection helper --------------------------- */

function CollapsibleSection({
  title, icon: Icon, defaultOpen, badge, headerRight, children,
}: {
  title: string;
  icon?: React.ComponentType<{ className?: string }>;
  defaultOpen?: boolean;
  badge?: string | number;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <div className="mb-6 rounded-xl border border-border bg-card/40 last:mb-0">
      <div className="flex items-center gap-2 px-3 py-2.5">
        <button
          onClick={() => setOpen((v) => !v)}
          className="flex flex-1 items-center gap-2 text-left"
        >
          <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform", !open && "-rotate-90")} />
          {Icon && <Icon className="h-3.5 w-3.5 text-muted-foreground" />}
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</span>
          {badge !== undefined && badge !== "" && (
            <span className="rounded-full border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {badge}
            </span>
          )}
        </button>
        {headerRight}
      </div>
      {open && <div className="border-t border-border/70 p-3">{children}</div>}
    </div>
  );
}

/* --------------------------- AI Transformations --------------------------- */

function AiTransformationsSection({
  readOnly, transforms, setTransforms, standalone,
}: {
  readOnly?: boolean;
  transforms: AiTransform[];
  setTransforms: React.Dispatch<React.SetStateAction<AiTransform[]>>;
  /** When true, renders the list directly (no outer collapsible, no title bar).
   *  Used by the standalone AI Transformation node — the config panel already
   *  labels the node, so a nested collapse is redundant. */
  standalone?: boolean;
}) {
  const move = (id: string, dir: -1 | 1) => {
    setTransforms((xs) => {
      const i = xs.findIndex((x) => x.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= xs.length) return xs;
      const copy = [...xs];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
  };
  const add = () => setTransforms((xs) => [...xs, {
    // v1 has one transformation type — Custom AI Action. `input` is unused but
    // kept for shape-compat with PresetTransform / legacy preset data.
    id: uid("t"), type: CUSTOM_AI_ACTION, input: "", output: "", prompt: "", open: true,
  }]);
  const patch = (id: string, p: Partial<AiTransform>) =>
    setTransforms((xs) => xs.map((x) => x.id === id ? { ...x, ...p } : x));

  const body = (
    <>
      {transforms.length === 0 ? (
        <div className="rounded-md border border-dashed border-border bg-muted/30 px-3 py-4 text-center text-[11.5px] text-muted-foreground">
          No transformations yet. Add one to define an AI-generated variable that downstream nodes can use.
        </div>
      ) : (
        <div className="space-y-2">
          {transforms.map((a, i) => (
            <TransformRow
              key={a.id}
              transform={a}
              index={i}
              total={transforms.length}
              readOnly={readOnly}
              onOpenChange={(o) => patch(a.id, { open: o })}
              onPatch={(p) => patch(a.id, p)}
              onMoveUp={() => move(a.id, -1)}
              onMoveDown={() => move(a.id, 1)}
              onRemove={() => setTransforms((xs) => xs.filter((x) => x.id !== a.id))}
            />
          ))}
        </div>
      )}
    </>
  );

  if (standalone) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-ai" />
            <span className="text-[12px] font-medium">Transformations</span>
            {transforms.length > 0 && (
              <span className="rounded-full border border-ai/25 bg-ai/10 px-1.5 py-0.5 text-[10.5px] font-semibold text-ai">
                {transforms.length}
              </span>
            )}
          </div>
          <Button size="sm" variant="ghost" disabled={readOnly} onClick={add} className="h-7 gap-1 px-2 text-[11px]">
            <Plus className="h-3 w-3" /> Add
          </Button>
        </div>
        {body}
      </div>
    );
  }

  return (
    <CollapsibleSection
      title="AI Transformations"
      icon={Sparkles}
      defaultOpen={transforms.length > 0}
      badge={transforms.length || undefined}
      headerRight={
        <Button size="sm" variant="ghost" disabled={readOnly} onClick={(e) => { e.stopPropagation(); add(); }} className="h-7 gap-1 px-2 text-[11px]">
          <Plus className="h-3 w-3" /> Add
        </Button>
      }
    >
      {body}
    </CollapsibleSection>
  );
}

/** Standalone AI Transformation node config — the previously-inline
 *  AiTransformationsSection lifted out of Action nodes into its own node kind.
 *  Manages the transform list locally, persists on every change, and revalidates
 *  the node on every mutation (Custom AI Action needs input + prompt; every
 *  other transform needs at least an input + output name). */
function AiTransformFields({
  config, readOnly, mark, onChange,
}: { config?: PresetConfig; readOnly?: boolean; mark: (v: boolean, e?: string) => void; onChange: (patch: Partial<WorkflowNodeData>) => void }) {
  const [transforms, setTransforms] = useState<AiTransform[]>(
    () => (config?.transforms ?? []).map((t) => ({ ...t, open: false })),
  );
  // Ref so the effect below can read the latest config/onChange without
  // re-firing every time the parent re-renders and hands us new closures.
  const parentRef = useRef({ config, onChange, mark });
  parentRef.current = { config, onChange, mark };
  const first = useRef(true);
  useEffect(() => {
    const persisted = transforms.map(({ open: _o, ...rest }) => rest);
    const err = transformsError(persisted);
    parentRef.current.mark(!err, err);
    // Skip the initial run — nothing has changed vs what's already on config.
    if (first.current) { first.current = false; return; }
    parentRef.current.onChange({
      config: { ...(parentRef.current.config ?? {}), transforms: persisted },
    });
  }, [transforms]);
  return <AiTransformationsSection readOnly={readOnly} transforms={transforms} setTransforms={setTransforms} standalone />;
}

/* ------------------------------------------------------------------------ *
 *  TransformRow — one row inside AiTransformationsSection.
 *
 *  v1 shape: no type picker (Custom AI Action is the only type), no input
 *  variable field (the prompt's `{{voice_N}}` / `{{whatsapp_N}}` chips imply
 *  which upstream node's conversation context to feed in), no output-type
 *  dropdown. Just prompt + output name.
 * ------------------------------------------------------------------------ */

function TransformRow({
  transform: a, index: i, total, readOnly, onOpenChange, onPatch, onMoveUp, onMoveDown, onRemove,
}: {
  transform: AiTransform;
  index: number;
  total: number;
  readOnly?: boolean;
  onOpenChange: (o: boolean) => void;
  onPatch: (p: Partial<AiTransform>) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
}) {
  const err = transformError({ ...a });
  const rename = a.label?.trim() || "AI Action";
  const [editingName, setEditingName] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (editingName) inputRef.current?.focus(); }, [editingName]);

  // Prompt picker only surfaces upstream Voice / WhatsApp node handles — no
  // contact fields, no per-field variables. Chip inserts as `{{voice_1}}`
  // meaning "this node's full conversation context + eval outputs."
  const allVars = useContext(ExtraVariablesContext);
  const promptVars = useMemo(() => conversationContextVariables(allVars), [allVars]);

  return (
    <Collapsible open={a.open} onOpenChange={onOpenChange}>
      <div className={cn(
        "rounded-lg border bg-background",
        err ? "border-destructive/40" : "border-border",
      )}>
        <div className="flex items-center gap-1.5 px-2.5 py-2">
          <div className="flex flex-col">
            <button disabled={readOnly || i === 0} onClick={onMoveUp} className="text-muted-foreground hover:text-foreground disabled:opacity-30"><ArrowUp className="h-3 w-3" /></button>
            <button disabled={readOnly || i === total - 1} onClick={onMoveDown} className="text-muted-foreground hover:text-foreground disabled:opacity-30"><ArrowDown className="h-3 w-3" /></button>
          </div>
          <GripVertical className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-[11px] font-medium text-muted-foreground">#{i + 1}</span>
          {editingName ? (
            <Input
              ref={inputRef}
              defaultValue={a.label ?? ""}
              placeholder="AI Action"
              onBlur={(e) => { onPatch({ label: e.target.value.trim() || undefined }); setEditingName(false); }}
              onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEditingName(false); }}
              className="h-6 flex-1 text-[12.5px]"
              disabled={readOnly}
            />
          ) : (
            <button
              type="button"
              disabled={readOnly}
              onClick={(e) => { e.stopPropagation(); setEditingName(true); }}
              className="group flex items-center gap-1 text-left text-[12.5px] font-medium hover:text-foreground"
              title="Click to rename"
            >
              <span>{rename}</span>
              <Pencil className="h-3 w-3 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
            </button>
          )}
          <CollapsibleTrigger asChild>
            <button disabled={readOnly} className="ml-auto flex items-center gap-2 text-left">
              <span className="flex items-center gap-1 font-mono text-[11px] text-ai">
                <Variable className="h-3 w-3" />{a.output || "output"}
              </span>
              {err && !a.open && (
                <span title={err} className="rounded-full border border-destructive/40 bg-destructive/10 px-1.5 py-0.5 text-[10px] text-destructive">Incomplete</span>
              )}
              <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform", a.open && "rotate-180")} />
            </button>
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent className="space-y-2.5 border-t border-border p-2.5">
          {/* Prompt */}
          <div className="space-y-1.5">
            <Label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Prompt <span className="text-destructive">*</span>
            </Label>
            <PromptEditor
              value={a.prompt ?? ""}
              disabled={readOnly}
              placeholder="e.g. Summarize the customer's stated interest in savings products based on {{voice_1}} and {{whatsapp_2}}."
              variables={promptVars}
              onChange={(next) => onPatch({ prompt: next })}
            />
            <p className="text-[10.5px] text-muted-foreground">
              Type <span className="font-mono">{"{{"}</span> to reference an upstream Voice or WhatsApp node — its transcript / chat history + eval outputs will be sent as context.
            </p>
          </div>

          {/* Output variable name — sanitized to [a-z0-9_] on every keystroke */}
          <Field label="Output variable name" required>
            <Input
              disabled={readOnly}
              value={a.output}
              onChange={(e) => onPatch({ output: sanitizeOutputName(e.target.value) })}
              placeholder="e.g. product_interest"
              className="h-9 font-mono text-[12px]"
            />
            <p className="mt-1 text-[10.5px] text-muted-foreground">Lowercase letters, digits, underscores only. No spaces.</p>
          </Field>

          {err && (
            <div className="flex items-start gap-1.5 rounded-md border border-destructive/30 bg-destructive/5 px-2 py-1.5 text-[11px] text-destructive">
              <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
              <span>{err}</span>
            </div>
          )}

          <div className="flex justify-end">
            <Button size="sm" variant="ghost" disabled={readOnly} onClick={onRemove} className="h-7 gap-1 text-[11px] text-destructive hover:text-destructive">
              <Trash2 className="h-3 w-3" /> Remove
            </Button>
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}

/* --------------------------- Delay (v2) --------------------------- *
 *  Two modes, surfaced in the UI as "Static delay" (fixed value + unit) and
 *  "Dynamic delay" (wait UNTIL a datetime carried in an upstream variable).
 *  Node advances when the current time reaches the resolved value.
 */

/** Preset datetime formats for a Dynamic delay's incoming variable. `value`
 *  is the parseable format token persisted on the node; `label` is the shape
 *  shown to the user (token + concrete example in brackets). Fixed list —
 *  the engine only parses these five shapes, so exposing a free-form pattern
 *  would be misleading. */
const DELAY_VAR_FORMATS: Array<{ value: string; label: string }> = [
  { value: "ISO 8601",           label: "ISO 8601 (2026-07-24T10:30:00Z)" },
  { value: "YYYY-MM-DD HH:mm",   label: "YYYY-MM-DD HH:mm (2026-07-24 10:30)" },
  { value: "DD/MM/YYYY HH:mm",   label: "DD/MM/YYYY HH:mm (24/07/2026 10:30)" },
  { value: "MM/DD/YYYY HH:mm",   label: "MM/DD/YYYY HH:mm (07/24/2026 10:30)" },
  { value: "DD MMM YYYY, HH:mm", label: "DD MMM YYYY, HH:mm (24 Jul 2026, 10:30)" },
];

function DelayFields({
  config, readOnly, mark, onChange,
}: { config?: PresetConfig; readOnly?: boolean; mark: (v: boolean, e?: string) => void; onChange: (patch: Partial<WorkflowNodeData>) => void }) {
  const [mode, setMode] = useState<"fixed" | "variable">(config?.delayMode ?? "fixed");
  // Consolidated validation — required fields depend on the current mode.
  // Dynamic mode also requires a fallback duration so the node still advances
  // when the picked variable is missing/unparseable at runtime.
  const validate = (c: PresetConfig) => {
    if (c.delayMode !== "variable") return mark(true);
    if (!c.delayVariable) return mark(false, "Pick a datetime variable");
    if (!c.delayVariableFormat?.trim()) return mark(false, "Pick a datetime format");
    if (c.delayFallbackValue == null || c.delayFallbackValue <= 0) return mark(false, "Set a fallback duration");
    if (!c.delayFallbackUnit) return mark(false, "Set a fallback unit");
    return mark(true);
  };
  const patch = (p: Partial<PresetConfig>) => {
    const next = { ...(config ?? {}), ...p };
    onChange({ config: next });
    validate(next);
  };
  const setDelayMode = (m: "fixed" | "variable") => {
    setMode(m);
    // When switching INTO Dynamic mode, seed a sensible fallback default so
    // the node isn't immediately invalid — the tech-team spec ships a
    // 24-hour default so an unparseable datetime never blocks the run.
    if (m === "variable") {
      patch({
        delayMode: m,
        delayFallbackValue: config?.delayFallbackValue ?? 24,
        delayFallbackUnit: config?.delayFallbackUnit ?? "Hours",
      });
    } else {
      patch({ delayMode: m });
    }
  };
  // Empty → placeholder shown; matched preset → its label. No custom pattern
  // support — the engine only parses the fixed preset list.
  const currentFormat = config?.delayVariableFormat ?? "";
  const pickerLabel = DELAY_VAR_FORMATS.find((f) => f.value === currentFormat)?.label ?? "";
  return (
    <Section title="Wait mode">
      {/* Mode picker — two radio-style tiles so both options are equally discoverable */}
      <div className="mb-3 grid grid-cols-2 gap-2">
        <ModeTile
          selected={mode === "fixed"}
          onClick={() => !readOnly && setDelayMode("fixed")}
          icon={<Clock className="h-3.5 w-3.5" />}
          title="Static delay"
          subtitle="Wait a fixed duration"
          disabled={readOnly}
        />
        <ModeTile
          selected={mode === "variable"}
          onClick={() => !readOnly && setDelayMode("variable")}
          icon={<Variable className="h-3.5 w-3.5" />}
          title="Dynamic delay"
          subtitle="Wait until a variable's datetime"
          disabled={readOnly}
        />
      </div>
      {mode === "fixed" ? (
        <Field label="Duration" required>
          <div className="grid grid-cols-2 gap-2">
            <Input disabled={readOnly} type="number" defaultValue={config?.delayValue ?? 24} className="h-9" onChange={() => mark(true)} />
            <SelectLike disabled={readOnly} options={["Minutes", "Hours", "Days"]} onPick={() => mark(true)} defaultValue={config?.delayUnit ?? "Hours"} />
          </div>
        </Field>
      ) : (
        <>
          <Field label="Wait until (datetime variable)" required>
            <VariablePicker
              defaultValue={config?.delayVariable ?? ""}
              disabled={readOnly}
              onChange={(v) => patch({ delayMode: "variable", delayVariable: v })}
            />
          </Field>
          {/* Format dropdown is always visible in Dynamic mode — it's part of
              the node's contract, not a follow-up question. Shown before the
              user picks a variable so they see the full config surface upfront. */}
          <Field label="Incoming Date-time Format" required>
            <SelectLike
              disabled={readOnly}
              options={DELAY_VAR_FORMATS.map((f) => f.label)}
              defaultValue={pickerLabel}
              placeholder="Select format"
              onPick={(label) => {
                const match = DELAY_VAR_FORMATS.find((f) => f.label === label);
                if (!match) return;
                patch({ delayMode: "variable", delayVariableFormat: match.value });
              }}
            />
          </Field>
          {/* Fallback — required in Dynamic mode. Fires as a fixed wait when
              the picked variable is missing/empty/unparseable at runtime, so
              the node always advances instead of stranding the lead. */}
          <Field label="Fallback duration" required>
            <div className="grid grid-cols-2 gap-2">
              <Input
                disabled={readOnly}
                type="number"
                min={1}
                value={config?.delayFallbackValue ?? ""}
                placeholder="24"
                className="h-9"
                onChange={(e) => {
                  const raw = e.target.value;
                  const n = raw === "" ? undefined : Number(raw);
                  patch({
                    delayMode: "variable",
                    delayFallbackValue: n,
                    delayFallbackUnit: config?.delayFallbackUnit ?? "Hours",
                  });
                }}
              />
              <SelectLike
                disabled={readOnly}
                options={["Minutes", "Hours", "Days"]}
                defaultValue={config?.delayFallbackUnit ?? "Hours"}
                onPick={(u) => patch({
                  delayMode: "variable",
                  delayFallbackUnit: u as "Minutes" | "Hours" | "Days",
                  delayFallbackValue: config?.delayFallbackValue ?? 24,
                })}
              />
            </div>
            <p className="mt-1 text-[10.5px] text-muted-foreground">
              Used when the datetime variable is missing, empty, or doesn't match the incoming format.
            </p>
          </Field>
          <div className="mt-2 flex items-start gap-2 rounded-md border border-dashed border-border bg-muted/30 px-2.5 py-2 text-[11px] text-muted-foreground">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Node advances when the current time reaches the value in the picked variable — typically an upstream node's output like
              <span className="font-mono text-foreground"> voice_1.callback_time</span> or a scheduled follow-up datetime. If the datetime is in the past when the lead arrives, the node advances immediately. If the datetime can't be parsed, the fallback duration above kicks in instead.
            </span>
          </div>
        </>
      )}
    </Section>
  );
}

function ModeTile({ selected, onClick, icon, title, subtitle, disabled }: { selected: boolean; onClick: () => void; icon: React.ReactNode; title: string; subtitle: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex flex-col items-start gap-1 rounded-lg border px-2.5 py-2 text-left transition-colors",
        selected ? "border-ai/50 bg-ai/5" : "border-border bg-card hover:bg-accent/40",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <div className={cn("flex items-center gap-1.5", selected ? "text-ai" : "text-muted-foreground")}>
        {icon}
        <span className="text-[12px] font-medium">{title}</span>
      </div>
      <span className="text-[10.5px] text-muted-foreground">{subtitle}</span>
    </button>
  );
}
