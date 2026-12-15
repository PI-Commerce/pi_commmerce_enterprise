import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowLeft, BarChart3, Bot as BotIcon, CalendarClock, ChevronDown, Clock, CornerUpLeft, Database, Delete, Grid3x3, History,
  Languages, ListOrdered, Maximize2, MessageSquare, Mic, Minus, Phone, PhoneForwarded, PhoneOff, Play, Plus, RotateCcw, Trash2, Users, Voicemail, X,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { agentById, capabilities, formatIndianNumber, takesIncoming, voiceAgentOptions } from "@/lib/voice-numbers";
import {
  LANGUAGES, SIM_START, STEP_GROUPS, STEP_META, allSteps, findStep, gotoTargets, makeStep, menuPrompt, setExit, simInput, simulate, stepSummary,
  syncExits, updateStep, validateFlow,
  type CallFlow, type FlowStep, type SimEnv, type SimState, type StepKind,
} from "@/lib/voice-flows";
import { getVoiceConnection, saveFlow, setFlowNumbers, useVoiceNumbers, numbersUsingFlow } from "@/lib/voice-store";
import { CheckRow, Field, ListInput, PhaseSwitch, PhaseTag, Segmented } from "@/components/integrations/VoiceParts";


const ICON: Record<StepKind, React.ComponentType<{ className?: string }>> = {
  play: Play, menu: ListOrdered, language: Languages, collect: Grid3x3, hours: Clock, lookup: Database, goto: CornerUpLeft,
  agent: BotIcon, transfer: PhoneForwarded, queue: Users, message: MessageSquare, voicemail: Voicemail, hangup: PhoneOff,
};

const GROUP_TINT: Record<string, string> = {
  "Say and ask": "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  Decide: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  Connect: "bg-violet-500/10 text-violet-700 dark:text-violet-300",
  End: "bg-secondary text-muted-foreground",
};

const TOOLS = ["Get loan by number", "Get order by phone", "Get customer by phone", "Check EMI due"];
const TEMPLATES_MSG = ["payment_link", "order_status", "callback_confirmation", "branch_address"];
const HOLD_MUSIC = ["Calm piano", "Soft acoustic", "Corporate light", "Silence with updates"];
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "*", "#"];

type Panel = "step" | "try" | "versions" | "issues" | "settings";

/** Rough call counts for each exit of a live flow (demo numbers, stable per exit). */
function exitCount(flow: CallFlow, stepId: string, exitId: string): number {
  let h = 0;
  for (const ch of stepId + exitId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const base = flow.stats?.calls ?? 0;
  return Math.round(base * (0.04 + (h % 60) / 100));
}

/**
 * The call flow builder. The flow is a tree: each step's exits ("Press 1",
 * "Open", "Found", "Can't take the call") lead to the next step. Click a step
 * to edit it in plain words; press + on an exit to add a step there. Try it
 * runs the flow with a keypad before publishing. Live flows keep calls on the
 * published version until changes are published; earlier versions can be
 * restored.
 */
export function CallFlowBuilder({ flow }: { flow: CallFlow }) {
  const numbers = useVoiceNumbers();
  const [selected, setSelected] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>("settings");
  const [counts, setCounts] = useState(false);
  const [sim, setSim] = useState<SimState>(SIM_START);
  const [attachOpen, setAttachOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const canvas = useRef<HTMLDivElement>(null);

  /** Zoom so the whole flow fits the canvas width. */
  const fit = () => {
    const el = canvas.current;
    if (!el) return;
    const natural = el.scrollWidth / zoom;
    const z = Math.max(0.35, Math.min(1, (el.clientWidth - 24) / natural));
    setZoom(Math.round(z * 100) / 100);
  };

  // Open centred on the first step.
  useEffect(() => {
    const el = canvas.current;
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, [flow.id, zoom]);

  const issues = useMemo(() => validateFlow(flow.root), [flow.root]);
  const errors = issues.filter((i) => i.level === "error");
  const attached = numbersUsingFlow(numbers, flow.id);
  const version = flow.versions?.[0]?.version ?? 0;

  const save = (patch: Partial<CallFlow>) => saveFlow({ ...flow, ...patch, updatedOn: "Today", dirty: flow.status === "live" ? true : flow.dirty });
  const setRoot = (root: FlowStep | null) => { if (root) save({ root }); };
  const edit = (id: string, fn: (s: FlowStep) => FlowStep | null) => setRoot(updateStep(flow.root, id, fn));

  const select = (id: string) => { setSelected(id); setPanel("step"); };
  const sel = selected ? findStep(flow.root, selected) : undefined;

  const addAt = (parentId: string, exitId: string, kind: StepKind) => {
    const st = makeStep(kind);
    if (kind === "goto") st.targetId = gotoTargets(flow.root)[0]?.id;
    setRoot(setExit(flow.root, parentId, exitId, st));
    select(st.id);
  };

  const remove = (id: string) => {
    if (id === flow.root.id) { toast.error("The first step can't be deleted", { description: "Change its settings, or add steps after it." }); return; }
    edit(id, () => null);
    setSelected(null);
    setPanel("settings");
  };

  return (
    <div className="flex h-full flex-col">
      {/* Top bar */}
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border px-5 py-3">
        <Link to="/inbound" className="inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" /> Inbound</Link>
        <Input value={flow.name} onChange={(e) => save({ name: e.target.value })} className="h-8 w-64 border-transparent px-1.5 text-[15px] font-semibold hover:border-border" aria-label="Flow name" />
        <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium", flow.status === "live" ? (flow.dirty ? "border-warning/30 bg-warning/10 text-warning" : "border-success/30 bg-success/10 text-success") : "border-border bg-secondary text-muted-foreground")}>
          {flow.status === "live" ? (flow.dirty ? `Live v${version} · unpublished changes` : `Live v${version}`) : "Draft"}
        </span>
        <PhaseTag phase="end" />
        <button type="button" onClick={() => setAttachOpen(true)} className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-[12px] hover:bg-accent">
          <Phone className="h-3.5 w-3.5 text-muted-foreground" />
          {attached.length ? attached.map((n) => n.e164).slice(0, 2).join(", ") + (attached.length > 2 ? ` +${attached.length - 2}` : "") : "No numbers yet"}
          <ChevronDown className="h-3 w-3 text-muted-foreground" />
        </button>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <PhaseSwitch />
          {flow.status === "live" && (
            <button type="button" onClick={() => setCounts(!counts)} className={cn("inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs", counts ? "border-foreground/40 bg-accent" : "border-border text-muted-foreground hover:text-foreground")}>
              <BarChart3 className="h-3.5 w-3.5" /> Call counts
            </button>
          )}
          <Button variant="outline" size="sm" onClick={() => setPanel("issues")} className={cn("h-8 gap-1.5 text-xs", errors.length ? "text-destructive" : "")}>
            <AlertTriangle className="h-3.5 w-3.5" /> {errors.length ? `${errors.length} to fix` : issues.length ? `${issues.length} to check` : "No issues"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setPanel("versions")} className="h-8 gap-1.5 text-xs"><History className="h-3.5 w-3.5" /> Versions</Button>
          <Button variant="outline" size="sm" onClick={() => { setPanel("try"); setSim(SIM_START); }} className="h-8 gap-1.5 text-xs"><Phone className="h-3.5 w-3.5" /> Try it</Button>
          <Button size="sm" onClick={() => { if (errors.length) { setPanel("issues"); toast.error("Fix the issues first", { description: errors[0].message }); return; } setPublishOpen(true); }} className="h-8 text-xs">
            {flow.status === "live" ? "Publish changes" : "Publish"}
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Canvas */}
        <div className="relative min-w-0 flex-1">
        <div className="absolute bottom-3 left-3 z-20 flex items-center gap-1 rounded-lg border border-border bg-background p-1 shadow-sm">
          <button type="button" onClick={() => setZoom((z) => Math.max(0.35, Math.round((z - 0.1) * 100) / 100))} className="grid h-7 w-7 place-items-center rounded hover:bg-accent" aria-label="Zoom out"><Minus className="h-3.5 w-3.5" /></button>
          <span className="w-10 text-center text-[11.5px] tabular-nums">{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={() => setZoom((z) => Math.min(1.2, Math.round((z + 0.1) * 100) / 100))} className="grid h-7 w-7 place-items-center rounded hover:bg-accent" aria-label="Zoom in"><Plus className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={fit} className="flex h-7 items-center gap-1 rounded px-2 text-[11.5px] hover:bg-accent" aria-label="Fit to screen"><Maximize2 className="h-3.5 w-3.5" /> Fit</button>
        </div>
        <div ref={canvas} className="h-full overflow-auto bg-secondary/20" onClick={() => { setSelected(null); setPanel("settings"); }}>
          <div className="min-w-full">
            <div className="mx-auto flex w-max flex-col items-center px-10 py-8" style={{ zoom }}>
              <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 text-[12px] text-muted-foreground">
                <Phone className="h-3.5 w-3.5" /> Incoming call{attached.length ? ` on ${attached.length} number${attached.length === 1 ? "" : "s"}` : ""}
              </div>
              <div className="h-4 w-px bg-border" />
              <StepTree
                step={flow.root} root={flow.root} flow={flow}
                selected={selected} active={sim.stepId}
                issues={issues.map((i) => i.stepId)}
                counts={counts}
                onSelect={select}
                onAdd={addAt}
              />
            </div>
          </div>
        </div>
        </div>

        {/* Right panel */}
        <aside className="flex w-[380px] shrink-0 flex-col border-l border-border bg-background">
          {panel === "step" && sel ? (
            <StepEditor key={sel.id} step={sel} root={flow.root} onChange={(next) => edit(sel.id, () => next)} onDelete={() => remove(sel.id)} onClose={() => { setSelected(null); setPanel("settings"); }} />
          ) : panel === "try" ? (
            <Simulator flow={flow} sim={sim} setSim={setSim} onClose={() => { setPanel("settings"); setSim(SIM_START); }} />
          ) : panel === "versions" ? (
            <Versions flow={flow} onRestore={(root, v) => { save({ root }); toast.success(`Restored version ${v}`, { description: "Publish to put it live." }); }} onClose={() => setPanel("settings")} />
          ) : panel === "issues" ? (
            <Issues issues={issues} root={flow.root} onSelect={select} onClose={() => setPanel("settings")} />
          ) : (
            <FlowSettings flow={flow} onChange={save} onAttach={() => setAttachOpen(true)} />
          )}
        </aside>
      </div>

      {attachOpen && <AttachNumbers flow={flow} onClose={() => setAttachOpen(false)} />}
      {publishOpen && (
        <PublishDialog
          flow={flow}
          warnings={issues.length}
          attached={attached.map((n) => n.e164)}
          onClose={() => setPublishOpen(false)}
          onPublish={(note) => {
            const v = version + 1;
            saveFlow({
              ...flow, status: "live", dirty: false, publishedOn: "Today", updatedOn: "Today",
              versions: [{ version: v, publishedOn: "Today", by: "You", note: note || "Published", root: flow.root }, ...(flow.versions ?? [])],
            });
            setPublishOpen(false);
            toast.success(`Version ${v} is live`, { description: attached.length ? `${attached.length} number${attached.length === 1 ? "" : "s"} now use it.` : "Attach a number so calls use it." });
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tree                                                                */
/* ------------------------------------------------------------------ */

function StepTree({ step, root, flow, selected, active, issues, counts, onSelect, onAdd }: {
  step: FlowStep; root: FlowStep; flow: CallFlow; selected: string | null; active: string | null; issues: string[]; counts: boolean;
  onSelect: (id: string) => void; onAdd: (parentId: string, exitId: string, kind: StepKind) => void;
}) {
  const meta = STEP_META[step.kind];
  const Icon = ICON[step.kind];
  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onSelect(step.id); }}
        className={cn(
          "w-[220px] rounded-xl border bg-card p-3 text-left shadow-sm transition-all hover:border-foreground/30",
          selected === step.id ? "border-foreground ring-2 ring-foreground/15" : "border-border",
          active === step.id && "ring-2 ring-success/60",
        )}
      >
        <div className="flex items-center gap-2">
          <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-md", GROUP_TINT[meta.group])}><Icon className="h-3.5 w-3.5" /></span>
          <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold">{meta.title}</span>
          {issues.includes(step.id) && <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" />}
        </div>
        <p className="mt-1.5 line-clamp-2 text-[11.5px] text-muted-foreground">{stepSummary(step, root)}</p>
      </button>
      {step.exits.length > 0 && (
        <>
          <div className="h-4 w-px bg-border" />
          <div className="flex">
            {step.exits.map((e) => (
              <div
                key={e.id}
                className="relative flex flex-col items-center px-3 pt-4 before:absolute before:left-0 before:right-0 before:top-0 before:h-px before:bg-border first:before:left-1/2 last:before:right-1/2 after:absolute after:left-1/2 after:top-0 after:h-4 after:w-px after:bg-border"
              >
                <span className="z-10 mb-2 inline-flex max-w-[200px] items-center gap-1 truncate rounded-full border border-border bg-background px-2 py-0.5 text-[10.5px] font-medium text-foreground/80">
                  {e.label}
                  {counts && <span className="tabular-nums text-muted-foreground">· {exitCount(flow, step.id, e.id).toLocaleString()}</span>}
                </span>
                {e.step ? (
                  <StepTree step={e.step} root={root} flow={flow} selected={selected} active={active} issues={issues} counts={counts} onSelect={onSelect} onAdd={onAdd} />
                ) : (
                  <AddStep onPick={(k) => onAdd(step.id, e.id, k)} ends={e.id === "resolved"} />
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function AddStep({ onPick, ends }: { onPick: (k: StepKind) => void; ends?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1 rounded-lg border border-dashed border-border bg-background px-2.5 py-1.5 text-[11.5px] text-muted-foreground hover:border-foreground/40 hover:text-foreground"
        >
          <Plus className="h-3.5 w-3.5" /> {ends ? "Call ends · add step" : "Add step"}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-2" onClick={(e) => e.stopPropagation()}>
        {STEP_GROUPS.map((g) => (
          <div key={g} className="mb-1.5">
            <p className="px-2 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">{g}</p>
            {Object.values(STEP_META).filter((m) => m.group === g).map((m) => {
              const Icon = ICON[m.kind];
              return (
                <button key={m.kind} type="button" onClick={() => { onPick(m.kind); setOpen(false); }} className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent">
                  <span className={cn("mt-px grid h-5 w-5 shrink-0 place-items-center rounded", GROUP_TINT[g])}><Icon className="h-3 w-3" /></span>
                  <span className="min-w-0">
                    <span className="block text-[12.5px] font-medium">{m.title}</span>
                    <span className="block text-[11px] text-muted-foreground">{m.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}

/* ------------------------------------------------------------------ */
/* Step editor                                                         */
/* ------------------------------------------------------------------ */

function PanelHead({ title, sub, onClose, icon: Icon }: { title: string; sub?: string; onClose: () => void; icon?: React.ComponentType<{ className?: string }> }) {
  return (
    <div className="flex shrink-0 items-start justify-between gap-2 border-b border-border px-4 py-3">
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-[13.5px] font-semibold">{Icon && <Icon className="h-4 w-4 text-muted-foreground" />}{title}</p>
        {sub && <p className="mt-0.5 text-[11.5px] text-muted-foreground">{sub}</p>}
      </div>
      <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Close panel"><X className="h-4 w-4" /></button>
    </div>
  );
}

function variablesIn(root: FlowStep): string[] {
  const vars = new Set(["caller_number"]);
  for (const st of allSteps(root)) {
    if (st.kind === "language") vars.add("language");
    if (st.kind === "collect" && st.variable) vars.add(st.variable);
    if (st.kind === "lookup") vars.add("emi_due");
  }
  return Array.from(vars);
}

function StepEditor({ step, root, onChange, onDelete, onClose }: {
  step: FlowStep; root: FlowStep; onChange: (s: FlowStep) => void; onDelete: () => void; onClose: () => void;
}) {
  const meta = STEP_META[step.kind];
  const p = (patch: Partial<FlowStep>) => onChange(syncExits({ ...step, ...patch }));
  const hasChildren = step.exits.some((e) => e.step);
  const [confirmDel, setConfirmDel] = useState(false);
  const vars = variablesIn(root);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHead title={meta.title} sub={meta.desc} onClose={onClose} icon={ICON[step.kind]} />
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {step.kind === "play" && (
          <>
            <Segmented<"tts" | "recording"> value={step.audio ?? "tts"} onChange={(audio) => p({ audio })} options={[{ value: "tts", label: "Type it", icon: Mic }, { value: "recording", label: "Upload recording" }]} />
            {(step.audio ?? "tts") === "tts" ? (
              <Field label="What callers hear" hint="Spoken in the caller's language when the flow has more than one."><Textarea value={step.text ?? ""} onChange={(e) => p({ text: e.target.value })} rows={4} className="text-sm" /></Field>
            ) : (
              <Field label="Recording" hint="WAV or MP3, up to 2 minutes.">
                {step.recording ? <p className="text-[12.5px]">{step.recording} <button type="button" onClick={() => p({ recording: undefined })} className="ml-2 text-[11.5px] text-muted-foreground underline">Replace</button></p>
                  : <Button variant="outline" size="sm" onClick={() => p({ recording: "welcome_message.wav" })} className="h-8 text-xs">Upload file</Button>}
              </Field>
            )}
          </>
        )}

        {step.kind === "menu" && (
          <>
            <Field label="Options" hint="Most-used first. Keep it to 5 or fewer.">
              <div className="space-y-2">
                {(step.options ?? []).map((o, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Select value={o.key} onValueChange={(key) => p({ options: step.options!.map((x, j) => (j === i ? { ...x, key } : x)) })}>
                      <SelectTrigger className="h-9 w-16 text-sm"><SelectValue /></SelectTrigger>
                      <SelectContent>{KEYS.map((k) => <SelectItem key={k} value={k} className="text-sm">{k}</SelectItem>)}</SelectContent>
                    </Select>
                    <Input value={o.label} onChange={(e) => p({ options: step.options!.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} placeholder="e.g. Loans" className="h-9 text-sm" />
                    <button type="button" onClick={() => p({ options: step.options!.filter((_, j) => j !== i) })} className="text-muted-foreground hover:text-foreground" aria-label="Remove option"><X className="h-4 w-4" /></button>
                  </div>
                ))}
                <Button variant="ghost" size="sm" onClick={() => { const used = new Set((step.options ?? []).map((o) => o.key)); const key = KEYS.find((k) => !used.has(k)) ?? "9"; p({ options: [...(step.options ?? []), { key, label: "" }] }); }} className="h-8 gap-1 px-2 text-xs"><Plus className="h-3.5 w-3.5" /> Add option</Button>
              </div>
            </Field>
            <Field label="What callers hear">
              <Segmented<"auto" | "custom"> value={step.autoPrompt ? "auto" : "custom"} onChange={(v) => p({ autoPrompt: v === "auto" })} options={[{ value: "auto", label: "From the options" }, { value: "custom", label: "Write my own" }]} />
              {step.autoPrompt ? <p className="mt-2 rounded-md bg-secondary/50 p-2 text-[12px] italic">"{menuPrompt(step)}"</p>
                : <Textarea value={step.prompt ?? ""} onChange={(e) => p({ prompt: e.target.value })} rows={3} className="mt-2 text-sm" />}
            </Field>
            <div className="space-y-2">
              <CheckRow checked={!!step.zeroToPerson} onChange={(zeroToPerson) => p({ zeroToPerson })} title="0 reaches a person" desc="Adds a path for callers who press 0." />
              <CheckRow checked={!!step.starRepeat} onChange={(starRepeat) => p({ starRepeat })} title="* repeats the options" />
              <CheckRow checked={!!step.bargeIn} onChange={(bargeIn) => p({ bargeIn })} title="Callers can press before the prompt ends" />
              <CheckRow checked={!!step.speech} onChange={(speech) => p({ speech })} title='Callers can also say the option ("loans")' />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Wait for a key (seconds)"><Input type="number" min={2} max={30} value={step.timeoutSec ?? 5} onChange={(e) => p({ timeoutSec: e.target.valueAsNumber })} className="h-9 text-sm tabular-nums" /></Field>
              <Field label="Tries before giving up"><Input type="number" min={1} max={5} value={step.retries ?? 2} onChange={(e) => p({ retries: e.target.valueAsNumber })} className="h-9 text-sm tabular-nums" /></Field>
            </div>
            <Field label="Said when a caller gets it wrong" hint="Simpler than the first prompt works best."><Textarea value={step.retryPrompt ?? ""} onChange={(e) => p({ retryPrompt: e.target.value })} rows={2} className="text-sm" /></Field>
          </>
        )}

        {step.kind === "language" && (
          <>
            <Field label="What callers hear"><Textarea value={step.prompt ?? ""} onChange={(e) => p({ prompt: e.target.value })} rows={2} className="text-sm" /></Field>
            <Field label="Languages">
              <div className="space-y-2">
                {(step.options ?? []).map((o, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="grid h-9 w-9 place-items-center rounded-md border border-border font-mono text-sm">{o.key}</span>
                    <Select value={o.lang} onValueChange={(lang) => p({ options: step.options!.map((x, j) => (j === i ? { ...x, lang, label: LANGUAGES[lang] } : x)) })}>
                      <SelectTrigger className="h-9 flex-1 text-sm"><SelectValue /></SelectTrigger>
                      <SelectContent>{Object.entries(LANGUAGES).map(([k, v]) => <SelectItem key={k} value={k} className="text-sm">{v}</SelectItem>)}</SelectContent>
                    </Select>
                    <button type="button" onClick={() => p({ options: step.options!.filter((_, j) => j !== i) })} className="text-muted-foreground hover:text-foreground" aria-label="Remove language"><X className="h-4 w-4" /></button>
                  </div>
                ))}
                <Button variant="ghost" size="sm" onClick={() => p({ options: [...(step.options ?? []), { key: String((step.options ?? []).length + 1), label: "Tamil", lang: "ta-IN" }] })} className="h-8 gap-1 px-2 text-xs"><Plus className="h-3.5 w-3.5" /> Add language</Button>
              </div>
            </Field>
          </>
        )}

        {step.kind === "collect" && (
          <>
            <Field label="What callers hear"><Textarea value={step.prompt ?? ""} onChange={(e) => p({ prompt: e.target.value })} rows={2} className="text-sm" /></Field>
            <Field label="Save the digits as" hint="Later steps and the agent can use it."><Input value={step.variable ?? ""} onChange={(e) => p({ variable: e.target.value })} className="h-9 font-mono text-sm" /></Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Fewest"><Input type="number" min={1} value={step.minDigits ?? 1} onChange={(e) => p({ minDigits: e.target.valueAsNumber })} className="h-9 text-sm tabular-nums" /></Field>
              <Field label="Most"><Input type="number" min={1} value={step.maxDigits ?? 10} onChange={(e) => p({ maxDigits: e.target.valueAsNumber })} className="h-9 text-sm tabular-nums" /></Field>
              <Field label="Finish key"><Select value={step.endKey ?? "#"} onValueChange={(endKey) => p({ endKey })}><SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="#" className="text-sm">#</SelectItem><SelectItem value="*" className="text-sm">*</SelectItem></SelectContent></Select></Field>
            </div>
            <CheckRow checked={!!step.readBack} onChange={(readBack) => p({ readBack })} title="Read the digits back to confirm" desc='"You entered 4 5 6 7. Press 1 to confirm."' />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Wait (seconds)"><Input type="number" min={2} max={30} value={step.timeoutSec ?? 8} onChange={(e) => p({ timeoutSec: e.target.valueAsNumber })} className="h-9 text-sm tabular-nums" /></Field>
              <Field label="Tries"><Input type="number" min={1} max={5} value={step.retries ?? 2} onChange={(e) => p({ retries: e.target.valueAsNumber })} className="h-9 text-sm tabular-nums" /></Field>
            </div>
          </>
        )}

        {step.kind === "hours" && (
          <>
            <Field label="Name"><Input value={step.hoursLabel ?? ""} onChange={(e) => p({ hoursLabel: e.target.value })} className="h-9 text-sm" /></Field>
            <Field label="Days">
              <Select value={step.days ?? "Mon-Sat"} onValueChange={(days) => p({ days })}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>{["Mon-Fri", "Mon-Sat", "Every day"].map((d) => <SelectItem key={d} value={d} className="text-sm">{d}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
              <Input type="time" value={step.open ?? "09:00"} onChange={(e) => p({ open: e.target.value })} className="h-9 w-28 text-sm" aria-label="Opens" /> to
              <Input type="time" value={step.close ?? "19:00"} onChange={(e) => p({ close: e.target.value })} className="h-9 w-28 text-sm" aria-label="Closes" /> IST
            </div>
            <CheckRow checked={!!step.holidays} onChange={(holidays) => p({ holidays })} title="Separate path on holidays" desc="Uses your company holiday list (India national holidays plus your own dates)." />
          </>
        )}

        {step.kind === "lookup" && (
          <>
            <Field label="Look up with" hint="Tools connect to your systems. Add more in Tools.">
              <Select value={step.tool ?? TOOLS[0]} onValueChange={(tool) => p({ tool })}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>{TOOLS.map((t) => <SelectItem key={t} value={t} className="text-sm">{t}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="Using">
              <Select value={step.input ?? "caller_number"} onValueChange={(input) => p({ input })}>
                <SelectTrigger className="h-9 font-mono text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>{vars.map((v) => <SelectItem key={v} value={v} className="font-mono text-sm">{v}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          </>
        )}

        {step.kind === "agent" && (
          <>
            <Field label="Agent">
              <Select value={step.agentId ?? ""} onValueChange={(agentId) => p({ agentId })}>
                <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Pick a voice agent" /></SelectTrigger>
                <SelectContent>{voiceAgentOptions().map((a) => <SelectItem key={a.id} value={a.id} className="text-sm">{a.name}{a.status !== "live" ? ` (${a.status})` : ""}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="Tell the agent" hint="So callers don't repeat what they already entered.">
              <div className="flex flex-wrap gap-1.5">
                {vars.map((v) => {
                  const on = (step.passVars ?? []).includes(v);
                  return (
                    <button key={v} type="button" onClick={() => p({ passVars: on ? step.passVars!.filter((x) => x !== v) : [...(step.passVars ?? []), v] })}
                      className={cn("rounded-full border px-2 py-0.5 font-mono text-[11.5px]", on ? "border-foreground/40 bg-accent" : "border-dashed border-border text-muted-foreground")}>
                      {on ? "✓ " : "+ "}{v}
                    </button>
                  );
                })}
              </div>
            </Field>
            <p className="text-[11.5px] text-muted-foreground">Three outcomes follow: resolved (the call ends), the caller wants a person, or the agent can't take the call (paused or busy).</p>
          </>
        )}

        {step.kind === "transfer" && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Team name"><Input value={step.transferLabel ?? ""} onChange={(e) => p({ transferLabel: e.target.value })} className="h-9 text-sm" /></Field>
              <Field label="Number"><Input value={step.transferTo ?? ""} onChange={(e) => p({ transferTo: e.target.value })} placeholder="+91 22 6140 9000" className="h-9 font-mono text-sm" /></Field>
            </div>
            <Field label="Said to the caller first"><Input value={step.text ?? ""} onChange={(e) => p({ text: e.target.value })} className="h-9 text-sm" /></Field>
            <CheckRow checked={!!step.warm} onChange={(warm) => p({ warm })} title="Brief your team before connecting" desc="Your team hears a short summary of what the caller needs." />
            <Field label="Ring for (seconds)"><Input type="number" min={10} max={60} value={step.ringSec ?? 30} onChange={(e) => p({ ringSec: e.target.valueAsNumber })} className="h-9 w-24 text-sm tabular-nums" /></Field>
          </>
        )}

        {step.kind === "queue" && (
          <>
            <Field label="Queue"><Input value={step.queue ?? ""} onChange={(e) => p({ queue: e.target.value })} className="h-9 text-sm" /></Field>
            <Field label="Hold music">
              <Select value={step.holdMusic ?? HOLD_MUSIC[0]} onValueChange={(holdMusic) => p({ holdMusic })}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>{HOLD_MUSIC.map((m) => <SelectItem key={m} value={m} className="text-sm">{m}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="Longest wait (minutes)"><Input type="number" min={1} max={30} value={Math.round((step.maxWaitSec ?? 120) / 60)} onChange={(e) => p({ maxWaitSec: e.target.valueAsNumber * 60 })} className="h-9 w-24 text-sm tabular-nums" /></Field>
            <CheckRow checked={!!step.announcePosition} onChange={(announcePosition) => p({ announcePosition })} title='Tell callers their place in line ("You are number 3")' />
          </>
        )}

        {step.kind === "voicemail" && (
          <>
            <Field label="Greeting"><Textarea value={step.text ?? ""} onChange={(e) => p({ text: e.target.value })} rows={3} className="text-sm" /></Field>
            <CheckRow checked={!!step.transcribe} onChange={(transcribe) => p({ transcribe })} title="Transcribe the message" />
            <Field label="Send to"><Input value={step.notify ?? ""} onChange={(e) => p({ notify: e.target.value })} placeholder="support@acme.in" className="h-9 text-sm" /></Field>
          </>
        )}

        {step.kind === "message" && (
          <>
            <Segmented<"sms" | "whatsapp"> value={step.channel ?? "whatsapp"} onChange={(channel) => p({ channel })} options={[{ value: "whatsapp", label: "WhatsApp" }, { value: "sms", label: "SMS" }]} />
            <Field label="Template" hint="Approved templates from Templates.">
              <Select value={step.template ?? TEMPLATES_MSG[0]} onValueChange={(template) => p({ template })}>
                <SelectTrigger className="h-9 font-mono text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>{TEMPLATES_MSG.map((t) => <SelectItem key={t} value={t} className="font-mono text-sm">{t}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          </>
        )}

        {step.kind === "goto" && (
          <Field label="Go back to">
            <Select value={step.targetId ?? ""} onValueChange={(targetId) => p({ targetId })}>
              <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Pick a step" /></SelectTrigger>
              <SelectContent>{gotoTargets(root).map((t) => <SelectItem key={t.id} value={t.id} className="text-sm">{STEP_META[t.kind].title}: {stepSummary(t, root).slice(0, 40)}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
        )}

        {step.kind === "hangup" && (
          <Field label="Goodbye message"><Input value={step.text ?? ""} onChange={(e) => p({ text: e.target.value })} className="h-9 text-sm" /></Field>
        )}
      </div>
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border px-4 py-3">
        {confirmDel ? (
          <div className="flex items-center gap-2 text-[12px]">
            <span className="text-muted-foreground">Delete this and every step after it?</span>
            <Button size="sm" variant="destructive" onClick={onDelete} className="h-7 text-xs">Delete</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmDel(false)} className="h-7 text-xs">Keep</Button>
          </div>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => (hasChildren ? setConfirmDel(true) : onDelete())} className="h-8 gap-1.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive">
            <Trash2 className="h-3.5 w-3.5" /> Delete step
          </Button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Try it                                                              */
/* ------------------------------------------------------------------ */

function Simulator({ flow, sim, setSim, onClose }: { flow: CallFlow; sim: SimState; setSim: (s: SimState) => void; onClose: () => void }) {
  const [env, setEnv] = useState<SimEnv>({ open: true, holiday: false, found: true, agentAnswers: true, teamAnswers: false, caller: "+91 98450 12090" });
  const [digits, setDigits] = useState("");
  const [said, setSaid] = useState("");
  const cur = sim.stepId ? findStep(flow.root, sim.stepId) : undefined;
  const collecting = cur?.kind === "collect";
  const started = sim.lines.length > 0;

  const start = () => setSim(simulate(flow.root, flow.root, { ...SIM_START }, env));
  const press = (k: string) => {
    if (!sim.waiting) return;
    if (collecting) {
      if (k === (cur?.endKey ?? "#")) { setSim(simInput(flow.root, sim, digits, env)); setDigits(""); }
      else setDigits(digits + k);
      return;
    }
    setSim(simInput(flow.root, sim, k, env));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHead title="Try it" sub="Runs the current draft, exactly as a caller would hear it." onClose={onClose} icon={Phone} />
      <div className="shrink-0 space-y-2 border-b border-border px-4 py-3">
        <div className="flex flex-wrap gap-1.5">
          {([["open", "Open now"], ["holiday", "Holiday"], ["found", "Lookup finds data"], ["agentAnswers", "Agent free"], ["teamAnswers", "Team picks up"]] as [keyof SimEnv, string][]).map(([k, label]) => (
            <button key={k} type="button" onClick={() => setEnv({ ...env, [k]: !env[k] })}
              className={cn("rounded-full border px-2 py-0.5 text-[11px]", env[k] ? "border-foreground/40 bg-accent font-medium" : "border-border text-muted-foreground")}>
              {env[k] ? "✓ " : ""}{label}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3">
        {!started && <p className="py-8 text-center text-[12px] text-muted-foreground">Set the situation above, then start a call.</p>}
        {sim.lines.map((l, i) => (
          <div key={i} className={cn("flex", l.from === "caller" ? "justify-end" : "justify-start")}>
            {l.from === "note" ? (
              <p className="w-full text-center text-[11px] text-muted-foreground">{l.text}</p>
            ) : (
              <p className={cn("max-w-[85%] rounded-2xl px-3 py-1.5 text-[12.5px]", l.from === "caller" ? "bg-foreground text-background" : "bg-secondary")}>{l.text}</p>
            )}
          </div>
        ))}
        {sim.ended && (
          <div className="rounded-lg border border-border bg-secondary/30 p-2 text-[11.5px]">
            <span className="font-medium">Path:</span> {sim.path.join(" → ") || "Ended"}
          </div>
        )}
      </div>
      <div className="shrink-0 border-t border-border px-4 py-3">
        {!started || sim.ended ? (
          <Button size="sm" onClick={start} className="h-9 w-full gap-1.5 text-xs">{sim.ended ? <><RotateCcw className="h-3.5 w-3.5" /> Call again</> : <><Phone className="h-3.5 w-3.5" /> Start call</>}</Button>
        ) : (
          <div className="space-y-2">
            {collecting && <p className="text-center font-mono text-[15px] tracking-widest">{digits || "—"}</p>}
            <div className="grid grid-cols-3 gap-1.5">
              {KEYS.map((k) => (
                <button key={k} type="button" disabled={!sim.waiting} onClick={() => press(k)} className="h-9 rounded-md border border-border font-mono text-sm hover:bg-accent disabled:opacity-40">{k}</button>
              ))}
            </div>
            <div className="flex gap-1.5">
              {collecting && <Button variant="outline" size="sm" onClick={() => setDigits(digits.slice(0, -1))} className="h-8 px-2" aria-label="Delete digit"><Delete className="h-3.5 w-3.5" /></Button>}
              {cur?.kind === "menu" && cur.speech && (
                <>
                  <Input value={said} onChange={(e) => setSaid(e.target.value)} placeholder='Say it, e.g. "cards"' className="h-8 text-xs" onKeyDown={(e) => { if (e.key === "Enter" && said.trim()) { setSim(simInput(flow.root, sim, said, env)); setSaid(""); } }} />
                </>
              )}
              <Button variant="outline" size="sm" onClick={() => { setSim(simInput(flow.root, sim, "", env)); setDigits(""); }} className="h-8 flex-1 text-xs">Stay silent</Button>
              <Button variant="outline" size="sm" onClick={() => setSim(SIM_START)} className="h-8 text-xs text-destructive">Hang up</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Versions, issues, settings                                          */
/* ------------------------------------------------------------------ */

function Versions({ flow, onRestore, onClose }: { flow: CallFlow; onRestore: (root: FlowStep, v: number) => void; onClose: () => void }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHead title="Versions" sub="Calls use the latest published version. Restore an older one to roll back." onClose={onClose} icon={History} />
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-4">
        <div className="rounded-lg border border-dashed border-border px-3 py-2.5">
          <p className="text-[12.5px] font-medium">Draft</p>
          <p className="text-[11.5px] text-muted-foreground">{flow.status === "live" && !flow.dirty ? "Same as the live version." : `Edited ${flow.updatedOn}. Calls from test numbers run it.`}</p>
        </div>
        {(flow.versions ?? []).length === 0 && <p className="text-[12px] text-muted-foreground">Not published yet.</p>}
        {(flow.versions ?? []).map((v, i) => (
          <div key={v.version} className="flex items-start gap-3 rounded-lg border border-border px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-medium">Version {v.version} {i === 0 && <span className="ml-1 rounded-full bg-success/10 px-1.5 py-0.5 text-[10px] text-success">Live</span>}</p>
              <p className="text-[11.5px] text-muted-foreground">{v.note}</p>
              <p className="text-[11px] text-muted-foreground">{v.publishedOn} · {v.by}</p>
            </div>
            {i > 0 && <Button variant="outline" size="sm" onClick={() => onRestore(v.root, v.version)} className="h-7 text-[11.5px]">Restore</Button>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Issues({ issues, root, onSelect, onClose }: { issues: ReturnType<typeof validateFlow>; root: FlowStep; onSelect: (id: string) => void; onClose: () => void }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHead title="Check the flow" sub="Fix errors before publishing. Warnings are worth a look." onClose={onClose} icon={AlertTriangle} />
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-4">
        {issues.length === 0 && <p className="py-6 text-center text-[12.5px] text-success">Everything looks good.</p>}
        {issues.map((i, n) => {
          const st = findStep(root, i.stepId);
          return (
            <button key={n} type="button" onClick={() => onSelect(i.stepId)} className={cn("w-full rounded-lg border px-3 py-2 text-left text-[12px]", i.level === "error" ? "border-destructive/30 bg-destructive/5" : "border-warning/30 bg-warning/5")}>
              <p className="font-medium">{st ? STEP_META[st.kind].title : "Step"} <span className={i.level === "error" ? "text-destructive" : "text-warning"}>· {i.level === "error" ? "Error" : "Warning"}</span></p>
              <p className="text-muted-foreground">{i.message}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function FlowSettings({ flow, onChange, onAttach }: { flow: CallFlow; onChange: (p: Partial<CallFlow>) => void; onAttach: () => void }) {
  const numbers = useVoiceNumbers();
  const attached = numbersUsingFlow(numbers, flow.id);
  const s = flow.stats;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-border px-4 py-3">
        <p className="text-[13.5px] font-semibold">Flow settings</p>
        <p className="mt-0.5 text-[11.5px] text-muted-foreground">Click any step on the left to edit it, or + to add one.</p>
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {s && (
          <div className="grid grid-cols-2 gap-2">
            <Kpi label="Calls (7d)" value={s.calls.toLocaleString()} />
            <Kpi label="Handled by AI" value={`${Math.round((s.handledByAi / s.calls) * 100)}%`} />
            <Kpi label="To a person" value={`${Math.round((s.toPerson / s.calls) * 100)}%`} />
            <Kpi label="Hung up in the menu" value={`${Math.round((s.abandoned / s.calls) * 100)}%`} />
          </div>
        )}
        <Field label="Description"><Textarea value={flow.description} onChange={(e) => onChange({ description: e.target.value })} rows={2} className="text-sm" /></Field>
        <Field label="Numbers using this flow">
          <div className="space-y-1.5">
            {attached.length === 0 ? <p className="text-[12px] text-muted-foreground">None yet.</p> : attached.map((n) => <p key={n.id} className="font-mono text-[12.5px] tabular-nums">{n.e164} <span className="font-sans text-muted-foreground">· {n.label}</span></p>)}
            <Button variant="outline" size="sm" onClick={onAttach} className="h-8 text-xs">Choose numbers</Button>
          </div>
        </Field>
        <Field label="Languages" hint="Prompts are spoken in the language the caller picks.">
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(LANGUAGES).map(([k, v]) => {
              const on = flow.languages.includes(k);
              return <button key={k} type="button" onClick={() => onChange({ languages: on ? flow.languages.filter((x) => x !== k) : [...flow.languages, k] })} className={cn("rounded-full border px-2 py-0.5 text-[11.5px]", on ? "border-foreground/40 bg-accent font-medium" : "border-dashed border-border text-muted-foreground")}>{v}</button>;
            })}
          </div>
        </Field>
        <Field label="Test callers" hint="Calls from these numbers run the draft, so you can test changes on real phones before publishing.">
          <ListInput values={flow.testNumbers ?? []} onChange={(testNumbers) => onChange({ testNumbers })} placeholder="+91 98450 12090" validate={(v) => !!formatIndianNumber(v)} invalidMessage="Enter an Indian mobile number." />
        </Field>
        <div className="rounded-lg border border-border bg-secondary/20 p-3 text-[11.5px] text-muted-foreground">
          <p className="flex items-center gap-1.5 font-medium text-foreground"><CalendarClock className="h-3.5 w-3.5" /> Good menus</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            <li>Up to 5 options, most-used first, and 3 levels at most.</li>
            <li>Always offer a way to a person, and let callers repeat the options.</li>
            <li>Keep greetings short; ask for language first if callers mix languages.</li>
            <li>Pass what callers entered to the agent so they don't repeat it.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg border border-border px-3 py-2"><p className="text-[11px] text-muted-foreground">{label}</p><p className="text-[15px] font-semibold tabular-nums">{value}</p></div>;
}

/* ------------------------------------------------------------------ */
/* Attach numbers, publish                                             */
/* ------------------------------------------------------------------ */

function AttachNumbers({ flow, onClose }: { flow: CallFlow; onClose: () => void }) {
  const numbers = useVoiceNumbers().filter(takesIncoming);
  const [ids, setIds] = useState<string[]>(numbersUsingFlow(numbers, flow.id).map((n) => n.id));
  const current = (n: (typeof numbers)[number]) => {
    if (n.answer.mode === "flow" && n.answer.flowId === flow.id) return "This flow";
    if (n.answer.mode === "flow") return "Another call flow";
    if (n.answer.mode === "agent") return `Agent: ${agentById(n.answer.agentId)?.name ?? "none"}`;
    if (n.answer.mode === "forward") return "Forwarding";
    return "Nothing yet";
  };
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-lg gap-0 p-0">
        <div className="border-b border-border px-6 pb-4 pt-5">
          <DialogTitle className="pr-8 text-[16px] font-semibold">Numbers using this flow</DialogTitle>
          <DialogDescription className="mt-1 text-[12.5px]">Calls to these numbers go through this flow{flow.status === "draft" ? " once it's published" : ""}.</DialogDescription>
        </div>
        <div className="max-h-[55vh] divide-y divide-border overflow-y-auto">
          {numbers.map((n) => {
            const on = ids.includes(n.id);
            const caps = capabilities(n, getVoiceConnection(n.connectionId));
            const replaces = on && !(n.answer.mode === "flow" && n.answer.flowId === flow.id) && n.answer.mode !== "none";
            return (
              <label key={n.id} className={cn("flex items-start gap-3 px-6 py-2.5", caps.flows ? "cursor-pointer hover:bg-accent/40" : "opacity-50")}>
                <input type="checkbox" disabled={!caps.flows} checked={on} onChange={() => setIds(on ? ids.filter((x) => x !== n.id) : [...ids, n.id])} className="mt-1 h-4 w-4 accent-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block whitespace-nowrap font-mono text-[12.5px] tabular-nums">{n.e164} <span className="font-sans text-muted-foreground">· {n.label}</span></span>
                  <span className={cn("block text-[11px]", replaces ? "text-warning" : "text-muted-foreground")}>{replaces ? `Replaces: ${current(n)}` : `Now: ${current(n)}`}</span>
                </span>
              </label>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-border px-6 py-3">
          <Link to="/channels/voice" className="text-[12px] text-muted-foreground underline-offset-2 hover:underline">Need a number? Get one</Link>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose} className="h-8 text-xs">Cancel</Button>
            <Button size="sm" onClick={() => { setFlowNumbers(flow.id, ids); toast.success("Numbers updated"); onClose(); }} className="h-8 text-xs">Save</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PublishDialog({ flow, warnings, attached, onClose, onPublish }: { flow: CallFlow; warnings: number; attached: string[]; onClose: () => void; onPublish: (note: string) => void }) {
  const [note, setNote] = useState("");
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-md gap-0 p-0">
        <div className="border-b border-border px-6 pb-4 pt-5">
          <DialogTitle className="pr-8 text-[16px] font-semibold">Publish {flow.name}</DialogTitle>
          <DialogDescription className="mt-1 text-[12.5px]">
            {attached.length ? `Calls to ${attached.join(", ")} use it straight away.` : "No numbers use it yet. Attach one after publishing."}
          </DialogDescription>
        </div>
        <div className="space-y-4 px-6 py-5">
          <Field label="What changed" hint="Shown in version history."><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Added Tamil" className="h-9 text-sm" /></Field>
          {warnings > 0 && <p className="text-[12px] text-warning">{warnings} warning{warnings === 1 ? "" : "s"} to check. You can still publish.</p>}
          <p className="text-[11.5px] text-muted-foreground">You can restore the previous version at any time.</p>
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-6 py-3">
          <Button variant="outline" size="sm" onClick={onClose} className="h-8 text-xs">Cancel</Button>
          <Button size="sm" onClick={() => onPublish(note.trim())} className="h-8 text-xs">Publish</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
