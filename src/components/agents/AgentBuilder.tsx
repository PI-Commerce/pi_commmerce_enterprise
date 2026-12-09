import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import {
  ChevronLeft, ChevronDown, Save, Plus, X, Trash2, Eye, Pencil, Phone, MessageCircle, Wrench, Braces,
  FileText, SlidersHorizontal, Play, Globe, PhoneCall, Check, Sparkles, Send, Bot, RotateCcw,
  Mic, MicOff, PhoneOff, Loader2, User, ToggleRight, CalendarClock, Search, AlertTriangle, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { TOOLS } from "@/lib/tool-registry";
import { ToolEditorForm } from "@/routes/agents.tools.new";
import { renderMarkdown } from "@/lib/markdown";
import type {
  AgentType, AgentRecord, PostCallVar, InputVar, VarDataType, AgentSettings, SpeechRate, Interruption, ReplyLength,
  VoicePipeline, VoiceMode, CascadeKind, TurnDetector, SttConfig, SpeechDetectionConfig, VoiceLlmConfig, RealtimeConfig, TtsConfig,
  PipelineKind, PipelinePreset, Pronunciation,
} from "@/lib/agent-data";
import { saveDraftVersion, publishVersion, getActiveVersion, getVersions, getEditableVersion } from "@/lib/agent-data";
import { VersionSwitcher, VersionStatePill } from "@/components/agents/version-chip";
import { useVoiceNumbers, outgoingCapable } from "@/lib/voice-store";
import {
  LANGUAGES, TTS_PROVIDERS, PROVIDER_LABELS,
  voicesForLang, type TtsProvider,
  STT_PROVIDERS, STT_MODELS, STT_MODES, sttModeLabel, VAD_MODELS, HIGH_SENSITIVITY, S2R_PROVIDERS, S2R_MODELS,
  REALTIME_PROVIDERS, REALTIME_MODELS, REALTIME_VOICES, LLM_MODELS, TTS_MODELS, BACKGROUND_SOUNDS,
  PIPELINE_PRESETS, estimatePipeline, type PipelineEstimate,
  pipelineProviderLabel, VOICES,
} from "@/lib/voice-data";

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9_]/g, "_");
let seq = 0;
const uid = () => `pcv_${++seq}_${Date.now().toString(36)}`;

/**
 * Variable data-type catalogue. These mirror the types offered by the upstream
 * variable registry (the system that actually owns creation) — here we only
 * reference the keys. Grouped for the picker; each carries a short glyph (or
 * icon) and a tile colour used on the chip and in the menu.
 */
type VarTypeMeta = {
  value: VarDataType;
  label: string;
  glyph?: string;
  icon?: LucideIcon;
  tile: string;
  group: "Primitive" | "Complex";
};
const VAR_TYPES: VarTypeMeta[] = [
  { value: "String",         label: "String",          glyph: "Abc",  tile: "bg-blue-100 text-blue-700",       group: "Primitive" },
  { value: "Long",           label: "Long",            glyph: "123",  tile: "bg-violet-100 text-violet-700",   group: "Primitive" },
  { value: "Double",         label: "Double",          glyph: "1.2",  tile: "bg-pink-100 text-pink-700",       group: "Primitive" },
  { value: "Boolean",        label: "Boolean",         icon: ToggleRight,  tile: "bg-lime-100 text-lime-700",  group: "Primitive" },
  { value: "DateTime",       label: "DateTime",        icon: CalendarClock, tile: "bg-amber-100 text-amber-700", group: "Primitive" },
  { value: "Object",         label: "Object",          glyph: "{..}", tile: "bg-emerald-100 text-emerald-700", group: "Complex" },
  { value: "Array<String>",  label: "Array ‹String›",  glyph: "[Ab]", tile: "bg-blue-100 text-blue-700",     group: "Complex" },
  { value: "Array<Long>",    label: "Array ‹Long›",    glyph: "[12]", tile: "bg-violet-100 text-violet-700", group: "Complex" },
  { value: "Array<Double>",  label: "Array ‹Double›",  glyph: "[.1]", tile: "bg-pink-100 text-pink-700",     group: "Complex" },
  { value: "Array<Boolean>", label: "Array ‹Boolean›", icon: ToggleRight, tile: "bg-lime-100 text-lime-700", group: "Complex" },
  { value: "Array<Object>",  label: "Array ‹Object›",  glyph: "[{}]", tile: "bg-emerald-100 text-emerald-700", group: "Complex" },
];
const varTypeMeta = (v?: VarDataType): VarTypeMeta => VAR_TYPES.find((t) => t.value === v) ?? VAR_TYPES[0];

/** The small coloured type tile shown on variable chips and in the type picker. */
function VarTile({ meta, size = "md" }: { meta: VarTypeMeta; size?: "sm" | "md" }) {
  const box = size === "sm" ? "h-5 w-5 text-[8.5px]" : "h-8 w-8 text-[11px]";
  const icon = size === "sm" ? "h-3 w-3" : "h-4 w-4";
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-md font-mono font-semibold leading-none", box, meta.tile)}>
      {meta.icon ? <meta.icon className={icon} /> : meta.glyph}
    </span>
  );
}

export function AgentBuilder({ mode, type, record }: { mode: "create" | "edit"; type: AgentType; record?: AgentRecord }) {
  const navigate = useNavigate();
  const [name, setName] = useState(record?.name ?? "");
  const [tools, setTools] = useState<string[]>(record?.tools ?? []);
  const [inputVars, setInputVars] = useState<InputVar[]>(record?.inputVars ?? []);
  const [masterPrompt, setMasterPrompt] = useState(record?.masterPrompt ?? "");
  const [knowledgeBase, setKnowledgeBase] = useState(record?.knowledgeBase ?? "");
  const [postCall, setPostCall] = useState<PostCallVar[]>(record?.postCall ?? []);

  // Settings (voice agents): speech + telephony config.
  const [settings, setSettings] = useState<AgentSettings>(record?.settings ?? { primaryLang: "en-IN" });
  const patchSettings = (p: Partial<AgentSettings>) => setSettings((s) => ({ ...s, ...p }));

  // Which left-nav section is showing.
  const [section, setSection] = useState<"details" | "settings">("details");
  // Test-agent modal.
  const [testOpen, setTestOpen] = useState(false);

  // Names available as {{ }} mentions in the prompt (voice-only input variables).
  const varNames = inputVars.map((v) => v.name).filter(Boolean);
  // Tool handles offered in the @ picker: everything in the registry plus any
  // already attached to this agent (e.g. tools created in this session).
  const toolHandles = Array.from(new Set([...TOOLS.map((t) => t.handle), ...tools]));
  // Attach a tool to the agent when it's referenced from the prompt.
  const useTool = (h: string) => setTools((ts) => (ts.includes(h) ? ts : [...ts, h]));

  const close = () => navigate({ to: "/agents" });
  // After editing, land on the read-only view so the new version is visible.
  const goView = () => { if (record?.id) navigate({ to: "/agents/$id", params: { id: record.id } }); else close(); };

  const status = mode === "edit" ? record?.status ?? "draft" : "draft";

  // Version history for the header switcher (edit mode only). Editing always
  // operates on the editable version (the draft if one exists, else active);
  // picking any other version opens its read-only view.
  const editVersions = mode === "edit" && record?.id ? getVersions(record.id) : [];
  const editable = mode === "edit" && record?.id ? getEditableVersion(record.id) : undefined;
  const pickVersion = (v: number) => {
    if (!record?.id || (editable && v === editable.version)) return;
    navigate({ to: "/agents/$id", params: { id: record.id }, search: { v } });
  };

  // Assemble the current working state into an AgentRecord snapshot.
  const buildRecord = (): AgentRecord => ({
    // In edit mode keep the existing id; when creating (even from a template)
    // derive a fresh id from the name so a template's id is never reused.
    id: (mode === "edit" ? record?.id : undefined) ?? (slug(name) || "agent"),
    name: name.trim(),
    type,
    status,
    tools,
    inputVars,
    masterPrompt,
    knowledgeBase,
    postCall,
    settings,
    dispositions: record?.dispositions,
  });

  const createAgent = () => {
    toast.success(`${name.trim() || "Agent"} created`, {
      description: `${type === "voice" ? "Voice" : "Chat"} agent with ${tools.length} tool${tools.length === 1 ? "" : "s"}. Starts at v1 draft.`,
    });
    // After a successful create, surface the test-call flow (voice only) instead of leaving.
    if (type === "voice") setTestOpen(true);
    else close();
  };

  // "Save as draft": in edit mode this stacks a new draft version while the
  // active version keeps serving; in create mode it just creates v1.
  const saveDraft = () => {
    if (mode === "create" || !record?.id) { createAgent(); return; }
    const v = saveDraftVersion(record.id, buildRecord());
    const active = getActiveVersion(record.id);
    toast.success(`Saved v${v.version} as draft`, {
      description: active && active.version !== v.version
        ? `v${active.version} stays live until you publish.`
        : "Publish it when you're ready to go live.",
    });
    goView();
  };

  // "Publish": promote the working copy to the active (live) version.
  const publish = () => {
    if (mode === "create" || !record?.id) { createAgent(); return; }
    const v = publishVersion(record.id, buildRecord());
    toast.success(`Published v${v.version}`, { description: "This version is now live." });
    goView();
  };

  // Closing the test modal after a create returns the user to the agents list.
  const closeTest = () => { setTestOpen(false); if (mode === "create") close(); };

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground">
      {/* Header */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-background/90 px-3 backdrop-blur-xl">
        <div className="flex min-w-0 items-center gap-2">
          <Link to="/agents" className="flex h-8 items-center gap-1 rounded-md px-2 text-[12.5px] text-muted-foreground hover:bg-accent hover:text-foreground">
            <ChevronLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Agents</span>
          </Link>
          <span className="text-muted-foreground/40">/</span>
          <span className="truncate font-mono text-[13.5px] font-medium">{name.trim() || (mode === "edit" ? record?.name : "New agent")}</span>
          {mode === "edit" && editable ? (
            <>
              <VersionSwitcher versions={editVersions} selected={editable} onPick={pickVersion} />
              <VersionStatePill state={editable.state} />
            </>
          ) : (
            <span className={cn(
              "ml-2 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize",
              status === "live" ? "border-success/30 bg-success/10 text-success"
                : status === "paused" ? "border-muted-foreground/30 bg-muted text-muted-foreground"
                : "border-warning/30 bg-warning/10 text-warning",
            )}>
              <span className={cn("h-1.5 w-1.5 rounded-full", status === "live" ? "bg-success" : status === "paused" ? "bg-muted-foreground" : "bg-warning")} />
              {status}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={close}>Cancel</Button>
          <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={saveDraft}>
            <Save className="h-3.5 w-3.5" /> Save as draft
          </Button>
        </div>
      </header>

      {/* Body: left nav + content */}
      <div className="flex min-h-0 flex-1">
        <nav className="w-52 shrink-0 border-r border-border px-2 py-3 space-y-0.5">
          <BuilderNavItem icon={FileText} label="Agent Details" active={section === "details"} onClick={() => setSection("details")} />
          <BuilderNavItem icon={SlidersHorizontal} label="Settings" active={section === "settings"} onClick={() => setSection("settings")} />
        </nav>

        <section className="flex min-h-0 flex-1 flex-col overflow-y-auto px-8 py-8">
          <div className="mx-auto w-full max-w-3xl space-y-5">
            {section === "settings" ? (
              <SettingsPane type={type} settings={settings} onChange={patchSettings} />
            ) : (
             <>

          {/* Agent details */}
          <Card title="Agent details" desc="Identify the agent. The name is how it's referenced across campaigns.">
            <Field label="Agent name" required>
              <Input value={name} onChange={(e) => setName(slug(e.target.value))} placeholder="e.g. pi_concierge" className="h-9 font-mono text-sm" />
              <p className="text-[11px] text-muted-foreground">Lowercase, no spaces.</p>
            </Field>
            <Field label="Type">
              <span className="inline-flex items-center gap-2 rounded-lg border border-border bg-secondary/40 px-3 py-2 text-[13px]">
                {type === "voice" ? <Phone className="h-3.5 w-3.5 text-ai" /> : <MessageCircle className="h-3.5 w-3.5 text-success" />}
                {type === "voice" ? "Voice agent" : "Chat agent"}
              </span>
            </Field>
          </Card>

          {/* Master Prompt + Knowledge Base — connected by a vertical line */}
          <div>
            <MarkdownBox
              label="Master prompt"
              desc="The agent's core instructions. Type @ for a tool, {{ for an input variable."
              value={masterPrompt}
              onChange={setMasterPrompt}
              tools={toolHandles}
              vars={varNames}
              mentions
              onAddVariable={(v) => setInputVars((vs) => [...vs, v])}
              onUseTool={useTool}
              placeholder="# Role&#10;You are…"
            />
            <div className="flex justify-center" aria-hidden>
              <span className="h-6 w-0.5 bg-border" />
            </div>
            <MarkdownBox
              label="Knowledge base"
              desc="Reference material the agent can draw on. Type @ for a tool, {{ for an input variable."
              value={knowledgeBase}
              onChange={setKnowledgeBase}
              tools={toolHandles}
              vars={varNames}
              mentions
              onAddVariable={(v) => setInputVars((vs) => [...vs, v])}
              onUseTool={useTool}
              placeholder="## Policies&#10;…"
            />
          </div>

          {/* Post-call analysis variables */}
          <Card title="Post-call analysis variables" desc="Values extracted from the call/chat transcript after it ends.">
            {postCall.length > 0 && (
              <div className="space-y-2">
                {postCall.map((v) => (
                  <div key={v.id} className="rounded-lg border border-border bg-background/60 p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <Input
                        value={v.name}
                        onChange={(e) => setPostCall((xs) => xs.map((x) => x.id === v.id ? { ...x, name: slug(e.target.value) } : x))}
                        placeholder="variable_name"
                        className="h-8 flex-1 font-mono text-xs"
                      />
                      <button onClick={() => setPostCall((xs) => xs.filter((x) => x.id !== v.id))} className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" title="Remove"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                    <Textarea
                      value={v.prompt}
                      onChange={(e) => setPostCall((xs) => xs.map((x) => x.id === v.id ? { ...x, prompt: e.target.value } : x))}
                      placeholder="Prompt the LLM uses to capture this from the transcript…"
                      className="min-h-[52px] text-xs"
                    />
                    <PostCallValues
                      values={v.values ?? []}
                      onChange={(vals) => setPostCall((xs) => xs.map((x) => x.id === v.id ? { ...x, values: vals } : x))}
                    />
                  </div>
                ))}
              </div>
            )}
            <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setPostCall((xs) => [...xs, { id: uid(), name: "", prompt: "" }])}>
              <Plus className="h-3.5 w-3.5" /> Add variable
            </Button>
          </Card>
             </>
            )}
          </div>
        </section>
      </div>

      {/* Footer — Ask Pi centered, actions right */}
      <footer className="relative flex h-14 shrink-0 items-center justify-end gap-3 border-t border-border px-4">
        <Button variant="outline" size="sm" className="h-8 px-4 text-xs" onClick={close}>Cancel</Button>
        {mode === "edit" ? (
          <Button size="sm" className="h-8 gap-1.5 px-4 text-xs" disabled={name.trim().length < 2} onClick={publish}>
            <Check className="h-3.5 w-3.5" /> Publish
          </Button>
        ) : (
          <Button size="sm" className="h-8 gap-1.5 px-4 text-xs" disabled={name.trim().length < 2} onClick={createAgent}>
            <Plus className="h-3.5 w-3.5" /> Create agent
          </Button>
        )}
      </footer>

      {testOpen && (
        <TestAgentModal
          agentName={name.trim() || record?.name || "agent"}
          type={type}
          inputVars={inputVars}
          settings={settings}
          onClose={closeTest}
        />
      )}

    </div>
  );
}

/* --------------------------------------------------------- */
/* New-variable modal                                        */
/* --------------------------------------------------------- */

function NewVariableModal({
  existing, onClose, onCreate, initialName = "",
}: { existing: string[]; onClose: () => void; onCreate: (v: InputVar) => void; initialName?: string }) {
  const [name, setName] = useState(initialName);
  const [dataType, setDataType] = useState<VarDataType>("String");
  const [description, setDescription] = useState("");
  const [pii, setPii] = useState(false);

  const key = slug(name);
  const duplicate = key.length > 0 && existing.includes(key);
  const canAdd = key.length > 0 && !duplicate;

  const submit = () => {
    if (!canAdd) return;
    onCreate({ id: uid(), name: key, dataType, description: description.trim() || undefined, pii: pii || undefined });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4" onClick={onClose}>
      <div
        className="flex w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-6 pt-6">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-ai/15 text-ai">
              <Plus className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-semibold leading-tight">New Variable</h2>
              <p className="text-[13px] text-muted-foreground">Define a new variable key for this agent</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-full p-1.5 text-muted-foreground hover:bg-accent" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>

        {/* Body */}
        <div className="space-y-5 px-6 py-5">
          {/* Variable name */}
          <div className="space-y-1.5">
            <Label className="text-[13px] font-semibold">Variable Name <span className="text-destructive">*</span></Label>
            <Input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") submit(); }}
              placeholder="e.g. transaction_amount"
              className="h-11 font-mono text-sm"
            />
            {duplicate
              ? <p className="text-[12px] text-destructive">A variable named “{key}” already exists.</p>
              : <p className="text-[12px] text-muted-foreground">Unique key used across flows, agents, and nodes. It cannot be updated later.</p>}
          </div>

          {/* Data type */}
          <div className="space-y-1.5">
            <Label className="text-[13px] font-semibold">Data Type <span className="text-destructive">*</span></Label>
            <Select value={dataType} onValueChange={(v) => setDataType(v as VarDataType)}>
              <SelectTrigger className="h-11 text-sm [&>span]:flex [&>span]:items-center [&>span]:gap-2.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectLabel className="text-[10.5px] uppercase tracking-wider text-muted-foreground">Primitive</SelectLabel>
                  {VAR_TYPES.filter((t) => t.group === "Primitive").map((t) => (
                    <SelectItem key={t.value} value={t.value} className="text-sm">
                      <span className="flex items-center gap-2.5"><VarTile meta={t} size="sm" /> {t.label}</span>
                    </SelectItem>
                  ))}
                </SelectGroup>
                <SelectGroup>
                  <SelectLabel className="text-[10.5px] uppercase tracking-wider text-muted-foreground">Complex</SelectLabel>
                  {VAR_TYPES.filter((t) => t.group === "Complex").map((t) => (
                    <SelectItem key={t.value} value={t.value} className="text-sm">
                      <span className="flex items-center gap-2.5"><VarTile meta={t} size="sm" /> {t.label}</span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <Label className="text-[13px] font-semibold">Description</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what this variable represents…"
              className="min-h-[88px] text-sm"
            />
          </div>

          {/* PII */}
          <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
            <div>
              <p className="text-[13px] font-semibold">Contains PII</p>
              <p className="text-[12px] text-muted-foreground">Mark if this variable holds personally identifiable information</p>
            </div>
            <Switch checked={pii} onCheckedChange={setPii} />
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-border px-6 py-4">
          <Button variant="outline" size="sm" className="h-9 px-5 text-sm" onClick={onClose}>Cancel</Button>
          <Button size="sm" className="h-9 gap-1.5 px-5 text-sm" disabled={!canAdd} onClick={submit}>
            <Plus className="h-4 w-4" /> Add Variable
          </Button>
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------- */
/* Left-nav item                                             */
/* --------------------------------------------------------- */

function BuilderNavItem({
  icon: Icon, label, active, onClick,
}: { icon: React.ComponentType<{ className?: string }>; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] transition-colors",
        active ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
      )}
    >
      <Icon className={cn("h-4 w-4 shrink-0", active ? "text-foreground" : "text-muted-foreground")} />
      {label}
    </button>
  );
}

/* --------------------------------------------------------- */
/* Worded radio-option list (speech rate, interruption, …)   */
/* --------------------------------------------------------- */

function OptionList<T extends string>({
  options, value, onChange,
}: {
  options: { id: T; title: string; desc: string }[];
  value?: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="space-y-2.5 rounded-xl bg-secondary/40 p-3">
      {options.map((o) => {
        const selected = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => onChange(o.id)}
            className={cn(
              "flex w-full items-start justify-between gap-3 rounded-lg border bg-background px-3.5 py-3 text-left transition-colors",
              selected ? "border-foreground" : "border-transparent hover:border-border",
            )}
          >
            <div>
              <div className="text-[14px] font-semibold">{o.title}</div>
              <div className="mt-0.5 text-[12.5px] text-muted-foreground">{o.desc}</div>
            </div>
            <span className={cn(
              "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors",
              selected ? "border-foreground bg-foreground text-background" : "border-muted-foreground/40",
            )}>
              {selected && <Check className="h-3.5 w-3.5" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* --------------------------------------------------------- */
/* Voice pipeline: architecture + per-stage model config     */
/* --------------------------------------------------------- */

/** A pill-headed section card, e.g. "SPEECH TO TEXT". */
function PipeSection({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="border-b border-border bg-secondary/30 px-4 py-2.5">
        <span className="rounded-md bg-secondary px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
      </div>
      <div className="space-y-5 p-4">{children}</div>
    </div>
  );
}

/** A labelled control with an optional hint (or error) line beneath it. */
function PipeField({
  label, required, hint, error, children,
}: { label: string; required?: boolean; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-[13px] font-medium text-foreground">
        {label}{required && <span className="text-destructive"> *</span>}
      </Label>
      {children}
      {error ? (
        <p className="text-[11.5px] text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-[11.5px] leading-relaxed text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

/** A plain string <Select>. */
function PipeSelect({
  value, onChange, options, labelFn, placeholder, disabled, invalid,
}: {
  value?: string;
  onChange: (v: string) => void;
  options: string[];
  labelFn?: (v: string) => string;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
}) {
  return (
    <Select value={value ?? ""} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger className={cn("h-10 text-sm", invalid && "border-destructive")}>
        <SelectValue placeholder={placeholder ?? "Select…"} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o} value={o} className="text-sm">{labelFn ? labelFn(o) : o}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** On / Off select, backed by a boolean. */
function BoolSelect({ value, onChange, disabled }: { value?: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <Select value={value ? "on" : "off"} onValueChange={(v) => onChange(v === "on")} disabled={disabled}>
      <SelectTrigger className="h-10 text-sm"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="on" className="text-sm">On</SelectItem>
        <SelectItem value="off" className="text-sm">Off</SelectItem>
      </SelectContent>
    </Select>
  );
}

/** A number input that writes back a number | undefined. */
function NumInput({
  value, onChange, placeholder, disabled,
}: { value?: number; onChange: (v: number | undefined) => void; placeholder?: string; disabled?: boolean }) {
  return (
    <Input
      type="number"
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))}
      placeholder={placeholder}
      disabled={disabled}
      className="h-10 text-sm"
    />
  );
}

/** A slider paired with a read-only numeric box. */
function PipeSlider({
  value, onChange, min, max, step,
}: { value: number; onChange: (v: number) => void; min: number; max: number; step: number }) {
  return (
    <div className="flex items-center gap-3">
      <Slider value={[value]} min={min} max={max} step={step} onValueChange={([v]) => onChange(v)} className="flex-1" />
      <div className="flex h-10 w-16 shrink-0 items-center justify-center rounded-md border border-border text-sm tabular-nums">{value}</div>
    </div>
  );
}

/** Big radio cards laid out two-up, used for the architecture choices. */
function ChoiceCards<T extends string>({
  value, onChange, options,
}: { value: T; onChange: (v: T) => void; options: { id: T; title: string; desc: string }[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {options.map((o) => {
        const selected = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => onChange(o.id)}
            className={cn(
              "flex items-start gap-3 rounded-xl border px-4 py-3.5 text-left transition-colors",
              selected ? "border-foreground bg-secondary/40" : "border-border hover:border-muted-foreground/40",
            )}
          >
            <span className={cn(
              "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
              selected ? "border-foreground" : "border-muted-foreground/40",
            )}>
              {selected && <span className="h-2 w-2 rounded-full bg-foreground" />}
            </span>
            <div>
              <div className="text-[14px] font-semibold">{o.title}</div>
              <div className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">{o.desc}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

/** Vertical radio rows, used for "Who detects the caller speaking?". */
function RadioRows<T extends string>({
  value, onChange, options,
}: { value: T; onChange: (v: T) => void; options: { id: T; title: string; desc: string }[] }) {
  return (
    <div className="space-y-2.5">
      {options.map((o) => {
        const selected = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => onChange(o.id)}
            className="flex w-full items-start gap-3 text-left"
          >
            <span className={cn(
              "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
              selected ? "border-foreground" : "border-muted-foreground/40",
            )}>
              {selected && <span className="h-2 w-2 rounded-full bg-foreground" />}
            </span>
            <div>
              <div className="text-[13.5px] font-medium text-foreground">{o.title}</div>
              <div className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">{o.desc}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

/** Cascade voice-activity detection: Custom VAD (smart turn) vs the STT's own frame-based VAD. */
function SpeechDetection({
  det, setDet,
}: { det: SpeechDetectionConfig; setDet: (p: Partial<SpeechDetectionConfig>) => void }) {
  const detector: TurnDetector = det.detector ?? "backend";
  const smart = det.smartTurn ?? false;
  const customVad = detector === "backend";
  return (
    <div className="space-y-5 border-t border-border pt-5">
      <div>
        <div className="text-[14px] font-semibold">Voice Activity Detection (VAD)</div>
        <p className="mt-1 text-[12.5px] text-muted-foreground">Who detects the caller speaking?</p>
      </div>

      <RadioRows
        value={detector}
        onChange={(v) => setDet({ detector: v })}
        options={[
          { id: "backend", title: "Custom VAD", desc: "The backend detects speech and ends the turn, with smart turn if you switch it on." },
          { id: "stt", title: "STT's Built-In VAD", desc: "The STT's own VAD detects speech and ends the turn. Smart turn does not run with it." },
        ]}
      />

      {customVad ? (
        <>
          <PipeField label="VAD model">
            <PipeSelect value={det.vadModel ?? "Silero"} onChange={(v) => setDet({ vadModel: v })} options={VAD_MODELS} />
          </PipeField>
          <div className="grid gap-4 sm:grid-cols-2">
            <PipeField label="Stop" hint="Silence needed before the caller counts as stopped. · Range 0.1 - 3 s · Default 0.5 s">
              <NumInput value={det.stop ?? 0.5} onChange={(v) => setDet({ stop: v })} />
            </PipeField>
            <PipeField label="Confidence" hint="Speech probability a frame needs to count as speech. · Range 0 - 1 · Default 0.7">
              <NumInput value={det.confidence ?? 0.7} onChange={(v) => setDet({ confidence: v })} />
            </PipeField>
            <PipeField label="Minimum volume" hint="Audio quieter than this never counts as speech. · Range 0 - 1 · Default 0.6">
              <NumInput value={det.minVolume ?? 0.6} onChange={(v) => setDet({ minVolume: v })} />
            </PipeField>
            <PipeField label="Start" hint="Speech needed before the caller counts as speaking; sets barge-in sensitivity. · Range 0.05 - 1 s · Default 0.2 s">
              <NumInput value={det.start ?? 0.2} onChange={(v) => setDet({ start: v })} />
            </PipeField>
          </div>

          <div className="border-t border-border pt-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[14px] font-semibold">Smart turn</div>
                <p className="mt-0.5 text-[12px] text-muted-foreground">A model checks each pause and ends the turn only when the caller has finished.</p>
              </div>
              <Switch checked={smart} onCheckedChange={(v) => setDet({ smartTurn: v })} />
            </div>
            {smart && (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <PipeField label="Stop" hint="Longest silence before the turn ends even when the model says the caller is not done. · Range 0.5 - 10 s · Default 3 s">
                  <NumInput value={det.smartStop ?? 3} onChange={(v) => setDet({ smartStop: v })} />
                </PipeField>
                <PipeField label="Pre-speech audio" hint="Audio from before speech start that the model hears. · Range 0 - 1000 ms · Default 500 ms">
                  <NumInput value={det.preSpeechAudio ?? 500} onChange={(v) => setDet({ preSpeechAudio: v })} />
                </PipeField>
                <PipeField label="Maximum duration" hint="Longest stretch of audio the model analyses. · Range 1 - 16 s · Default 8 s">
                  <NumInput value={det.maxDuration ?? 8} onChange={(v) => setDet({ maxDuration: v })} />
                </PipeField>
              </div>
            )}
          </div>
        </>
      ) : (
        <SttBuiltInVad det={det} setDet={setDet} />
      )}
    </div>
  );
}

/** Sarvam's built-in (frame-based) VAD parameters, shown for "STT's Built-In VAD". */
function SttBuiltInVad({ det, setDet }: { det: SpeechDetectionConfig; setDet: (p: Partial<SpeechDetectionConfig>) => void }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <PipeField label="Start frames" hint="Speech frames in a row, about 32 ms each, before the caller counts as speaking. · Range 1 - 32 frames · Default 4 frames">
        <NumInput value={det.startFrames ?? 4} onChange={(v) => setDet({ startFrames: v })} />
      </PipeField>
      <PipeField label="High sensitivity" hint="Sarvam's preset for ending speech sooner. It can split one utterance into several turns, and any setting below overrides it.">
        <PipeSelect value={det.highSensitivity ?? "Default"} onChange={(v) => setDet({ highSensitivity: v })} options={HIGH_SENSITIVITY} />
      </PipeField>
      <PipeField label="Silence frames" hint="Silence frames within the window that end the caller's speech: the main lever on how soon a turn ends. At most the window. · Range 1 - 64 frames · Default 28 frames">
        <NumInput value={det.silenceFrames ?? 28} onChange={(v) => setDet({ silenceFrames: v })} />
      </PipeField>
      <PipeField label="Pre-speech audio" hint="Frames kept from before the detected start of speech. · Range 0 - 32 frames · Default 9 frames">
        <NumInput value={det.preSpeechFrames ?? 9} onChange={(v) => setDet({ preSpeechFrames: v })} />
      </PipeField>
      <PipeField label="Silence window" hint="Sliding window, in frames, the silence frames are counted over. · Range 1 - 64 frames · Default 32 frames">
        <NumInput value={det.silenceWindow ?? 32} onChange={(v) => setDet({ silenceWindow: v })} />
      </PipeField>
      <PipeField label="Silence threshold" hint="Speech probability below which a frame counts as silence; higher lets background noise end a pause sooner. · Range 0 - 1 · Default 0.52">
        <NumInput value={det.silenceThreshold ?? 0.52} onChange={(v) => setDet({ silenceThreshold: v })} />
      </PipeField>
      <PipeField label="Speech threshold" hint="Speech probability above which a frame counts as speech. · Range 0 - 1 · Default 0.7">
        <NumInput value={det.speechThreshold ?? 0.7} onChange={(v) => setDet({ speechThreshold: v })} />
      </PipeField>
      <PipeField label="Ignored opening frames" hint="Frames ignored at the start of the connection. · Range 0 - 64 frames · Default 0 frames">
        <NumInput value={det.ignoredOpeningFrames ?? 0} onChange={(v) => setDet({ ignoredOpeningFrames: v })} />
      </PipeField>
      <PipeField label="Barge-in frames" hint="Speech frames that register the caller talking over the bot. · Range 1 - 32 frames · Default 2 frames">
        <NumInput value={det.bargeInFrames ?? 2} onChange={(v) => setDet({ bargeInFrames: v })} />
      </PipeField>
      <PipeField label="First-turn start frames" hint="The same, for the caller's first turn of the call. · Range 1 - 64 frames · Default 8 frames">
        <NumInput value={det.firstTurnStartFrames ?? 8} onChange={(v) => setDet({ firstTurnStartFrames: v })} />
      </PipeField>
      <PipeField label="Volume floor" hint="Audio quieter than this never counts as speech, so line noise does not. · Range -100 - 0 dB · Default -40 dB">
        <NumInput value={det.volumeFloor ?? -40} onChange={(v) => setDet({ volumeFloor: v })} />
      </PipeField>
    </div>
  );
}

/** Built-in VAD for the S2S realtime model (threshold / padding / durations). */
function RealtimeVad({
  det, setDet,
}: { det: SpeechDetectionConfig; setDet: (p: Partial<SpeechDetectionConfig>) => void }) {
  return (
    <div className="space-y-4 border-t border-border pt-5">
      <div>
        <div className="text-[14px] font-semibold">Voice Activity Detection (VAD)</div>
        <p className="mt-1 text-[12.5px] text-muted-foreground">Built-in VAD: the realtime model detects the caller speaking.</p>
        <p className="mt-1 text-[12px] text-muted-foreground">Detection type: azure_semantic_vad_multilingual</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <PipeField label="Threshold" hint="How sure the server must be that audio is speech. · Range 0 - 1 · Default 0.6">
          <NumInput value={det.threshold ?? 0.6} onChange={(v) => setDet({ threshold: v })} />
        </PipeField>
        <PipeField label="Prefix padding" hint="Audio kept from before speech start. · Range 0 - 2000 ms · Default 500 ms">
          <NumInput value={det.prefixPadding ?? 500} onChange={(v) => setDet({ prefixPadding: v })} />
        </PipeField>
        <PipeField label="Speech duration" hint="Speech needed before the caller counts as speaking. · Range 0 - 2000 ms · Default 200 ms">
          <NumInput value={det.speechDuration ?? 200} onChange={(v) => setDet({ speechDuration: v })} />
        </PipeField>
        <PipeField label="Silence duration" hint="Silence before the caller's turn ends. · Range 100 - 5000 ms · Default 750 ms">
          <NumInput value={det.silenceDuration ?? 750} onChange={(v) => setDet({ silenceDuration: v })} />
        </PipeField>
      </div>
    </div>
  );
}

/** A play button that "previews" the selected voice (mock: toast only). */
function VoicePreviewButton({ voiceId }: { voiceId?: string }) {
  const voice = VOICES.find((v) => v.id === voiceId);
  return (
    <button
      type="button"
      disabled={!voice}
      onClick={() => {
        if (!voice) return;
        toast.info(`Previewing ${voice.name}`, {
          description: `${PROVIDER_LABELS[voice.provider] ?? voice.provider} · ${voice.tone}`,
        });
      }}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-background text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
      aria-label="Preview voice"
      title={voice ? `Hear ${voice.name}` : "Pick a voice to preview"}
    >
      <Play className="h-3.5 w-3.5" />
    </button>
  );
}

/** Text-to-speech stage. Voices are filtered to the picked TTS provider. */
function TextToSpeech({ tts, setTts }: { tts: TtsConfig; setTts: (p: Partial<TtsConfig>) => void }) {
  const provider = (tts.provider ?? "") as TtsProvider | "";
  const models = provider ? (TTS_MODELS[provider as TtsProvider] ?? []) : [];
  const voices = provider ? VOICES.filter((v) => v.provider === provider) : [];
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <PipeField label="Provider" required error={!tts.provider ? "Choose a text-to-speech provider." : undefined}>
          <PipeSelect
            value={tts.provider}
            onChange={(v) => setTts({ provider: v, model: undefined, voice: undefined })}
            options={TTS_PROVIDERS}
            labelFn={(p) => PROVIDER_LABELS[p as TtsProvider] ?? p}
            invalid={!tts.provider}
          />
        </PipeField>
        <PipeField label="Model" required error={!tts.model ? "Choose a text-to-speech model." : undefined}>
          <PipeSelect
            value={tts.model}
            onChange={(v) => setTts({ model: v })}
            options={models}
            disabled={!provider}
            placeholder={provider ? "Select…" : "Choose a provider first."}
            invalid={!tts.model}
          />
        </PipeField>
        <PipeField label="Language">
          <PipeSelect
            value={tts.language}
            onChange={(v) => setTts({ language: v })}
            options={LANGUAGES.map((l) => l.code)}
            labelFn={(c) => LANGUAGES.find((l) => l.code === c)?.label ?? c}
            disabled={!provider}
            placeholder={provider ? "Select…" : "Choose a model first."}
          />
        </PipeField>
        <PipeField label="Voice" required error={!tts.voice ? "Choose a voice." : undefined}>
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <PipeSelect
                value={tts.voice}
                onChange={(v) => setTts({ voice: v })}
                options={voices.map((v) => v.id)}
                labelFn={(id) => voices.find((v) => v.id === id)?.name ?? id}
                disabled={!provider}
                placeholder={provider ? "Select…" : "Choose a model first."}
                invalid={!tts.voice}
              />
            </div>
            <VoicePreviewButton voiceId={tts.voice} />
          </div>
        </PipeField>
      </div>
      <PipeField label="Speaking rate" hint="Range: 0.5 - 2 · Default 1">
        <PipeSlider value={tts.speakingRate ?? 1} onChange={(v) => setTts({ speakingRate: v })} min={0.5} max={2} step={0.1} />
      </PipeField>
    </div>
  );
}

/* ----- Voice-config: flat Pipeline choice + tabbed stage editor ----- */

/** The three pipelines shown as radio cards. */
const PIPELINE_KINDS: { id: PipelineKind; label: string }[] = [
  { id: "stt_llm_tts", label: "STT + LLM + TTS" },
  { id: "s2r_tts", label: "S2R + TTS" },
  { id: "s2s", label: "S2S" },
];

/** Per-stage indicative latency/cost badge shown on the Overview (mock). */
const STAGE_EST: Record<string, { lat: number; cost: number }> = {
  stt: { lat: 0.3, cost: 0.005 },
  llm: { lat: 0.4, cost: 0.03 },
  tts: { lat: 0.32, cost: 0.01 },
  s2r: { lat: 0.6, cost: 0.02 },
  s2s: { lat: 0.5, cost: 0.06 },
};

type StageTab = { id: string; label: string; sub?: string; comingSoon?: boolean; missing?: number };

/** Lead-in line atop each tab body. */
function StageIntro({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="mb-5">
      <p className="text-[13.5px] text-foreground">{title}</p>
      <p className="mt-0.5 text-[12px] text-muted-foreground">{sub}</p>
    </div>
  );
}

/** The "Replies in about X seconds ..." estimate line plus platform note. */
function EstimateLine({ est }: { est: PipelineEstimate }) {
  return (
    <div>
      <p className="text-[13px] font-medium text-foreground">
        Replies in about {est.latency.toFixed(1)} seconds &middot; costs about ${est.cost.toFixed(2)} per minute
      </p>
      <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
        The total includes about 0.3 s and $0.05 per minute for the calling platform itself. Estimates are indicative only and vary with traffic, region, and catalogue pricing.
      </p>
    </div>
  );
}

/** Underline stage-tab bar with per-tab missing-count / complete / coming-soon markers. */
function StageTabs({ tabs, active, onSelect }: { tabs: StageTab[]; active: string; onSelect: (id: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-border">
      {tabs.map((t) => {
        const on = t.id === active;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onSelect(t.id)}
            className={cn(
              "-mb-px flex items-center gap-1.5 border-b-2 pb-2.5 pt-1 text-[14px] transition-colors",
              on ? "border-foreground font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            <span>{t.label}</span>
            {t.sub && <span className="text-[12px] font-normal text-muted-foreground">({t.sub})</span>}
            {t.comingSoon ? (
              <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">Coming soon</span>
            ) : typeof t.missing === "number" && t.missing > 0 ? (
              <span className="flex h-5 min-w-[20px] items-center justify-center rounded border border-amber-400 bg-amber-50 px-1 text-[11px] font-semibold text-amber-700">{t.missing}</span>
            ) : t.missing === 0 ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Back / Next footer that moves between stage tabs. */
function TabFooter({ back, next, onBack, onNext }: { back?: string; next?: string; onBack?: () => void; onNext?: () => void }) {
  return (
    <div className="mt-6 flex items-center justify-between border-t border-border pt-4">
      {back ? (
        <button type="button" onClick={onBack} className="text-[14px] font-semibold text-foreground hover:underline">Back to {back}</button>
      ) : <span />}
      {next ? (
        <button type="button" onClick={onNext} className="rounded-md border border-border px-3.5 py-2 text-[14px] font-medium text-foreground transition-colors hover:bg-accent">Next: {next}</button>
      ) : <span />}
    </div>
  );
}

/** Background ambience + pronunciation dictionary (shared by the Speaking / S2S tabs). */
function AdditionalSpeech({
  bg, pron, onBg, onPron,
}: { bg?: string; pron: Pronunciation[]; onBg: (v: string) => void; onPron: (v: Pronunciation[]) => void }) {
  const add = () => onPron([...(pron ?? []), { term: "", say: "" }]);
  const setRow = (i: number, patch: Partial<Pronunciation>) => onPron(pron.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const removeRow = (i: number) => onPron(pron.filter((_, idx) => idx !== i));
  return (
    <div className="space-y-5 border-t border-border pt-5">
      <div>
        <div className="flex items-center gap-2">
          <div className="text-[14px] font-semibold">Additional speech settings</div>
          <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">Coming soon</span>
        </div>
        <p className="mt-1 text-[12.5px] text-muted-foreground">Add background ambience, and teach the agent how to say names and terms.</p>
      </div>
      <PipeField label="Background sound">
        <PipeSelect value={bg ?? "None"} onChange={onBg} options={BACKGROUND_SOUNDS} />
      </PipeField>
      <div className="border-t border-border pt-5">
        <div className="text-[14px] font-semibold">Pronunciation dictionary</div>
        <p className="mt-1 text-[12.5px] text-muted-foreground">If the agent says a name or term wrongly, write how it should sound.</p>
        {pron.length > 0 && (
          <div className="mt-3 space-y-2">
            {pron.map((row, i) => (
              <div key={i} className="flex items-center gap-2">
                <Input value={row.term} onChange={(e) => setRow(i, { term: e.target.value })} placeholder="Term (e.g. Paytm)" className="h-9 text-sm" />
                <Input value={row.say} onChange={(e) => setRow(i, { say: e.target.value })} placeholder="Say it like…" className="h-9 text-sm" />
                <button type="button" onClick={() => removeRow(i)} className="text-muted-foreground hover:text-destructive" aria-label="Remove entry"><X className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
        )}
        <button type="button" onClick={add} className="mt-3 rounded-md bg-secondary px-3 py-2 text-[13px] font-medium text-foreground transition-colors hover:bg-accent">Add entry</button>
      </div>
    </div>
  );
}

function VoicePipelinePane({ pipeline, onChange }: { pipeline?: VoicePipeline; onChange: (p: VoicePipeline) => void }) {
  const p = pipeline ?? {};

  const kind: PipelineKind = p.mode === "s2s" ? "s2s" : p.cascade === "s2r_tts" ? "s2r_tts" : "stt_llm_tts";
  const preset: PipelinePreset = p.preset ?? "custom";

  const set = (patch: Partial<VoicePipeline>) => onChange({ ...p, ...patch });
  // Editing a stage under a named preset drops the pipeline to "Custom".
  const touch = kind === "stt_llm_tts" && preset !== "custom" ? { preset: "custom" as PipelinePreset } : {};
  const setStt = (patch: Partial<SttConfig>) => set({ ...touch, stt: { ...p.stt, ...patch } });
  const setDet = (patch: Partial<SpeechDetectionConfig>) => set({ detection: { ...p.detection, ...patch } });
  const setLlm = (patch: Partial<VoiceLlmConfig>) => set({ ...touch, llm: { ...p.llm, ...patch } });
  const setRt = (patch: Partial<RealtimeConfig>) => set({ realtime: { ...p.realtime, ...patch } });
  const setTts = (patch: Partial<TtsConfig>) => set({ ...touch, tts: { ...p.tts, ...patch } });

  const setKind = (k: PipelineKind) => {
    if (k === kind) return;
    if (k === "s2s") set({ mode: "s2s" });
    else if (k === "s2r_tts") set({ mode: "cascade", cascade: "s2r_tts" });
    else set({ mode: "cascade", cascade: "vad_stt_llm_tts" });
  };

  const applyPreset = (id: PipelinePreset) => {
    if (id === "custom") { set({ preset: "custom" }); return; }
    const def = PIPELINE_PRESETS.find((x) => x.id === id);
    if (!def) { set({ preset: id }); return; }
    set({
      preset: id,
      stt: { ...p.stt, provider: def.stt.provider, model: def.stt.model },
      llm: { ...p.llm, model: def.llm.model },
      tts: { ...p.tts, provider: def.tts.provider, model: def.tts.model },
    });
  };

  const stt = p.stt ?? {};
  const det = p.detection ?? {};
  const llm = p.llm ?? {};
  const rt = p.realtime ?? {};
  const tts = p.tts ?? {};

  const [activeTab, setActiveTab] = useState("");

  const rtProviders = kind === "s2s" ? REALTIME_PROVIDERS : S2R_PROVIDERS;
  const rtModelsMap = kind === "s2s" ? REALTIME_MODELS : S2R_MODELS;
  const rtModels = rt.provider ? (rtModelsMap[rt.provider] ?? []) : [];

  // Required-field counts per stage (drives tab badges and the Overview).
  const sttMissing = stt.language ? 0 : 1;
  const llmMissing = llm.model ? 0 : 1;
  const ttsMissing = (tts.provider ? 0 : 1) + (tts.model ? 0 : 1) + (tts.voice ? 0 : 1);
  const s2rMissing = (rt.provider ? 0 : 1) + (rt.model ? 0 : 1);
  const s2sMissing = (rt.provider ? 0 : 1) + (rt.model ? 0 : 1) + (rt.voice ? 0 : 1);

  const est = estimatePipeline(kind, preset);

  const tabs: StageTab[] =
    kind === "stt_llm_tts"
      ? [
          { id: "stt", label: "STT + VAD", sub: "Listening", missing: sttMissing },
          { id: "llm", label: "LLM", sub: "Thinking", missing: llmMissing },
          { id: "tts", label: "TTS", sub: "Speaking", missing: ttsMissing },
          { id: "voicemail", label: "Voicemail", comingSoon: true },
          { id: "overview", label: "Overview" },
        ]
      : kind === "s2r_tts"
      ? [
          { id: "s2r", label: "S2R", sub: "Listening & thinking", missing: s2rMissing },
          { id: "tts", label: "TTS", sub: "Speaking", missing: ttsMissing },
          { id: "voicemail", label: "Voicemail", comingSoon: true },
          { id: "overview", label: "Overview" },
        ]
      : [
          { id: "s2s", label: "S2S", sub: "Voice model", missing: s2sMissing },
          { id: "voicemail", label: "Voicemail", comingSoon: true },
          { id: "overview", label: "Overview" },
        ];

  const current = tabs.some((t) => t.id === activeTab) ? activeTab : tabs[0].id;
  const go = (id: string) => setActiveTab(id);

  const langLabel = (c?: string) => LANGUAGES.find((l) => l.code === c)?.label ?? c ?? "";
  const sttSummary = stt.language ? [pipelineProviderLabel(stt.provider), stt.model, langLabel(stt.language)].filter(Boolean).join(" · ") : "Not chosen yet";
  const llmSummary = llm.model ? `${llm.model} · temp ${llm.temperature ?? 0.3}` : "Not chosen yet";
  const ttsSummary = tts.model || tts.provider ? ([tts.model, langLabel(tts.language)].filter(Boolean).join(" · ") || pipelineProviderLabel(tts.provider)) : "Not chosen yet";
  const s2rSummary = rt.provider || rt.model ? [pipelineProviderLabel(rt.provider), rt.model, langLabel(rt.language)].filter(Boolean).join(" · ") : "Not chosen yet";
  const voiceName = REALTIME_VOICES.find((v) => v.id === rt.voice)?.name;
  const s2sSummary = rt.voice || rt.model ? [voiceName, rt.model].filter(Boolean).join(" · ") : "Not chosen yet";

  type Row = { key: string; label: string; value: string; sub?: string; est?: { lat: number; cost: number }; status?: "ready" | "needs"; complete?: boolean; edit: string };
  const voicemailRow: Row = { key: "voicemail", label: "Voicemail", value: p.voicemailDetection ? "On" : "Off", edit: "voicemail" };
  const rows: Row[] =
    kind === "stt_llm_tts"
      ? [
          { key: "stt", label: "Listening", value: sttSummary, est: STAGE_EST.stt, status: sttMissing ? "needs" : "ready", complete: !sttMissing, edit: "stt" },
          { key: "llm", label: "Thinking", value: llmSummary, est: STAGE_EST.llm, status: llmMissing ? "needs" : "ready", complete: !llmMissing, edit: "llm" },
          { key: "tts", label: "Speaking", value: ttsSummary, sub: "Additional speech settings: No background sound", est: STAGE_EST.tts, status: ttsMissing ? "needs" : "ready", complete: !ttsMissing, edit: "tts" },
          voicemailRow,
        ]
      : kind === "s2r_tts"
      ? [
          { key: "s2r", label: "Listening & thinking", value: s2rSummary, est: STAGE_EST.s2r, status: s2rMissing ? "needs" : "ready", complete: !s2rMissing, edit: "s2r" },
          { key: "tts", label: "Speaking", value: ttsSummary, sub: "Additional speech settings: No background sound", est: STAGE_EST.tts, status: ttsMissing ? "needs" : "ready", complete: !ttsMissing, edit: "tts" },
          voicemailRow,
        ]
      : [
          { key: "s2s", label: "Voice model", value: s2sSummary, sub: "Additional speech settings: No background sound", est: STAGE_EST.s2s, status: s2sMissing ? "needs" : "ready", complete: !s2sMissing, edit: "s2s" },
          voicemailRow,
        ];
  const anyMissing = rows.some((r) => r.status === "needs");

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      {/* Voice Configuration header */}
      <div className="flex items-center gap-3 border-b border-border bg-secondary/40 px-4 py-3">
        <SlidersHorizontal className="h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="flex-1">
          <div className="text-[14px] font-semibold">Voice Configuration</div>
          <div className="text-[12px] text-muted-foreground">How this agent runs on a call.</div>
        </div>
      </div>

      <div className="space-y-5 p-4">
          {/* Pipeline selector */}
          <div className="space-y-2">
            <Label className="text-[13px] font-medium text-foreground">Pipeline</Label>
            <div className="grid gap-3 sm:grid-cols-3">
              {PIPELINE_KINDS.map((pk) => {
                const on = kind === pk.id;
                return (
                  <button
                    key={pk.id}
                    type="button"
                    onClick={() => setKind(pk.id)}
                    className={cn(
                      "flex items-center gap-3 rounded-xl border px-4 py-3.5 text-left transition-colors",
                      on ? "border-foreground bg-secondary/40" : "border-border hover:border-muted-foreground/40",
                    )}
                  >
                    <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded-full border", on ? "border-foreground" : "border-muted-foreground/40")}>
                      {on && <span className="h-2 w-2 rounded-full bg-foreground" />}
                    </span>
                    <span className="text-[14px] font-medium">{pk.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Presets (STT + LLM + TTS only) + top estimate */}
          {kind === "stt_llm_tts" && (
            <>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-border">
                {[...PIPELINE_PRESETS.map((x) => ({ id: x.id as PipelinePreset, label: x.label })), { id: "custom" as PipelinePreset, label: "Custom" }].map((pr) => {
                  const on = preset === pr.id;
                  return (
                    <button
                      key={pr.id}
                      type="button"
                      onClick={() => applyPreset(pr.id)}
                      className={cn("-mb-px border-b-2 pb-2.5 pt-1 text-[14px] transition-colors", on ? "border-foreground font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
                    >
                      {pr.label}
                    </button>
                  );
                })}
              </div>
              {preset === "custom" ? (
                <p className="text-[12.5px] text-muted-foreground">Your own choice of models. Change any step below.</p>
              ) : (
                <div className="space-y-1">
                  <p className="text-[13.5px] text-foreground">{PIPELINE_PRESETS.find((x) => x.id === preset)?.desc}</p>
                  <p className="text-[12px] text-muted-foreground">Changing anything in the steps below switches this to Custom and keeps the rest of your choices.</p>
                </div>
              )}
              <EstimateLine est={est} />
            </>
          )}

          {/* Stage tabs + body */}
          <div className="rounded-xl border border-border p-4">
            <StageTabs tabs={tabs} active={current} onSelect={go} />
            <div className="pt-5">
              {current === "stt" && (
                <div className="space-y-5">
                  <StageIntro title="How the agent hears the caller and turns what they say into text." sub="Speech to text (STT) and voice activity detection (VAD)" />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <PipeField label="Provider">
                      <PipeSelect value={stt.provider} onChange={(v) => setStt({ provider: v, model: undefined })} options={STT_PROVIDERS} labelFn={pipelineProviderLabel} />
                    </PipeField>
                    <PipeField label="Model">
                      <PipeSelect value={stt.model} onChange={(v) => setStt({ model: v })} options={stt.provider ? (STT_MODELS[stt.provider] ?? []) : []} disabled={!stt.provider} placeholder={stt.provider ? "Select…" : "Choose a provider first."} />
                    </PipeField>
                    <PipeField label="Language" required error={!stt.language ? "Choose a speech-to-text language." : undefined}>
                      <PipeSelect value={stt.language} onChange={(v) => setStt({ language: v })} options={LANGUAGES.map((l) => l.code)} labelFn={(c) => LANGUAGES.find((l) => l.code === c)?.label ?? c} invalid={!stt.language} />
                    </PipeField>
                    <PipeField label="Mode" hint="What the STT returns: a transcript, an English translation, a verbatim transcript, a transliteration or code-mixed text. · Default transcribe">
                      <PipeSelect value={stt.mode ?? "transcribe"} onChange={(v) => setStt({ mode: v })} options={STT_MODES} labelFn={sttModeLabel} />
                    </PipeField>
                  </div>
                  <SpeechDetection det={det} setDet={setDet} />
                  <TabFooter next="Thinking" onNext={() => go("llm")} />
                </div>
              )}

              {current === "llm" && (
                <div className="space-y-5">
                  <StageIntro title="The AI model that understands the caller and decides what to say." sub="Language model (LLM)" />
                  <PipeField label="Model" required error={!llm.model ? "Choose a language model." : undefined}>
                    <PipeSelect value={llm.model} onChange={(v) => setLlm({ model: v })} options={LLM_MODELS} invalid={!llm.model} placeholder="Select…" />
                  </PipeField>
                  <PipeField label="Temperature" hint="Range: 0 - 2 · Default 0.3">
                    <PipeSlider value={llm.temperature ?? 0.3} onChange={(v) => setLlm({ temperature: v })} min={0} max={2} step={0.1} />
                  </PipeField>
                  <div className="space-y-3 border-t border-border pt-5">
                    <div>
                      <div className="text-[14px] font-semibold">Conversation compaction</div>
                      <p className="mt-1 text-[12.5px] text-muted-foreground">Compress older turns automatically so long calls stay within the model context window (Pipecat context summarization).</p>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-[14px] font-medium">Enable summarization</div>
                      <Switch checked={llm.enableSummarization ?? false} onCheckedChange={(v) => setLlm({ enableSummarization: v })} />
                    </div>
                  </div>
                  <TabFooter back="Listening" next="Speaking" onBack={() => go("stt")} onNext={() => go("tts")} />
                </div>
              )}

              {current === "tts" && (
                <div className="space-y-5">
                  <StageIntro title="The voice the caller hears, and how fast it talks." sub="Text to speech (TTS)" />
                  <TextToSpeech tts={tts} setTts={setTts} />
                  <AdditionalSpeech bg={p.backgroundSound} pron={p.pronunciations ?? []} onBg={(v) => set({ backgroundSound: v })} onPron={(v) => set({ pronunciations: v })} />
                  <TabFooter
                    back={kind === "stt_llm_tts" ? "Thinking" : "Listening & thinking"}
                    next="Voicemail"
                    onBack={() => go(kind === "stt_llm_tts" ? "llm" : "s2r")}
                    onNext={() => go("voicemail")}
                  />
                </div>
              )}

              {current === "s2r" && (
                <div className="space-y-5">
                  <StageIntro title="One model hears the caller and works out the reply." sub="Speech to reasoning model (S2R)" />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <PipeField label="Provider" required error={!rt.provider ? "Choose a realtime provider." : undefined}>
                      <PipeSelect value={rt.provider} onChange={(v) => setRt({ provider: v, model: undefined })} options={rtProviders} labelFn={pipelineProviderLabel} invalid={!rt.provider} />
                    </PipeField>
                    <PipeField label="Model" required error={!rt.model ? "Choose a realtime model." : undefined}>
                      <PipeSelect value={rt.model} onChange={(v) => setRt({ model: v })} options={rtModels} disabled={!rt.provider} placeholder={rt.provider ? "Select…" : "Choose a provider first."} invalid={!rt.model} />
                    </PipeField>
                  </div>
                  <PipeField label="Language">
                    <PipeSelect value={rt.language} onChange={(v) => setRt({ language: v })} options={LANGUAGES.map((l) => l.code)} labelFn={(c) => LANGUAGES.find((l) => l.code === c)?.label ?? c} disabled={!rt.model} placeholder={rt.model ? "Select…" : "Choose a model first."} />
                  </PipeField>
                  <div className="space-y-1 border-t border-border pt-5">
                    <div className="text-[14px] font-semibold">Voice Activity Detection (VAD)</div>
                    <p className="text-[12.5px] text-muted-foreground">Built-in VAD: the realtime model detects the caller speaking.</p>
                    <p className="text-[12px] text-muted-foreground">Choose the realtime model first.</p>
                  </div>
                  <TabFooter next="Speaking" onNext={() => go("tts")} />
                </div>
              )}

              {current === "s2s" && (
                <div className="space-y-5">
                  <StageIntro title="One model hears the caller and answers in its own voice." sub="Speech to speech (realtime model)" />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <PipeField label="Provider" required error={!rt.provider ? "Choose a realtime provider." : undefined}>
                      <PipeSelect value={rt.provider} onChange={(v) => setRt({ provider: v, model: undefined, voice: undefined })} options={rtProviders} labelFn={pipelineProviderLabel} invalid={!rt.provider} />
                    </PipeField>
                    <PipeField label="Model" required error={!rt.model ? "Choose a realtime model." : undefined}>
                      <PipeSelect value={rt.model} onChange={(v) => setRt({ model: v })} options={rtModels} disabled={!rt.provider} placeholder={rt.provider ? "Select…" : "Choose a provider first."} invalid={!rt.model} />
                    </PipeField>
                    <PipeField label="Language" hint={rt.model ? "This model is not language-specific." : undefined}>
                      <PipeSelect value={rt.language} onChange={(v) => setRt({ language: v })} options={LANGUAGES.map((l) => l.code)} labelFn={(c) => LANGUAGES.find((l) => l.code === c)?.label ?? c} disabled={!rt.model} placeholder={rt.model ? "Select…" : "Choose a model first."} />
                    </PipeField>
                    <PipeField label="Voice" required error={!rt.voice ? "Choose a native voice." : undefined}>
                      <div className="flex items-center gap-2">
                        <div className="flex-1">
                          <PipeSelect value={rt.voice} onChange={(v) => setRt({ voice: v })} options={REALTIME_VOICES.map((v) => v.id)} labelFn={(id) => REALTIME_VOICES.find((v) => v.id === id)?.name ?? id} disabled={!rt.model} placeholder={rt.model ? "Select…" : "Choose a model first."} invalid={!rt.voice} />
                        </div>
                        <VoicePreviewButton voiceId={rt.voice} />
                      </div>
                    </PipeField>
                  </div>
                  <RealtimeVad det={det} setDet={setDet} />
                  <AdditionalSpeech bg={p.backgroundSound} pron={p.pronunciations ?? []} onBg={(v) => set({ backgroundSound: v })} onPron={(v) => set({ pronunciations: v })} />
                  <TabFooter next="Voicemail" onNext={() => go("voicemail")} />
                </div>
              )}

              {current === "voicemail" && (
                <div className="space-y-5">
                  <StageIntro title="What the agent does when an answering machine picks up instead of a person." sub="Voicemail detection" />
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[14px] font-semibold">Voicemail detection</div>
                      <p className="mt-0.5 text-[12.5px] text-muted-foreground">Detect answering machines and hang up or leave a scripted message.</p>
                    </div>
                    <Switch checked={p.voicemailDetection ?? false} onCheckedChange={(v) => set({ voicemailDetection: v })} />
                  </div>
                  <TabFooter
                    back={kind === "s2s" ? "Voice model" : "Speaking"}
                    next="Overview"
                    onBack={() => go(kind === "s2s" ? "s2s" : "tts")}
                    onNext={() => go("overview")}
                  />
                </div>
              )}

              {current === "overview" && (
                <div className="space-y-5">
                  <p className="text-[13px] text-muted-foreground">A review of everything this agent uses on a call. Select Edit on any line to change it.</p>
                  {anyMissing && (
                    <div className="flex gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3.5">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <div>
                        <div className="text-[13.5px] font-semibold text-amber-800">A few choices are still missing</div>
                        <p className="mt-0.5 text-[12.5px] text-amber-700">Lines marked "Needs a choice" must be filled in before you can save this agent.</p>
                      </div>
                    </div>
                  )}
                  <div>
                    <div className="mb-2 text-[13px] font-semibold">Your setup</div>
                    <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                      {rows.map((r) => (
                        <div key={r.key} className="flex items-center gap-3 px-4 py-3.5">
                          <div className="w-36 shrink-0 text-[14px] font-semibold">{r.label}</div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13.5px] text-foreground">{r.value}</div>
                            {r.sub && <div className="mt-0.5 truncate text-[12px] text-muted-foreground">{r.sub}</div>}
                          </div>
                          {r.complete && r.est && (
                            <div className="hidden shrink-0 text-[12px] text-muted-foreground sm:block">~{r.est.lat} s · ${r.est.cost.toFixed(3)}/min</div>
                          )}
                          {r.status === "ready" && <span className="shrink-0 rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11.5px] font-medium text-emerald-700">Ready</span>}
                          {r.status === "needs" && <span className="shrink-0 rounded border border-amber-400 bg-amber-50 px-2 py-0.5 text-[11.5px] font-medium text-amber-700">Needs a choice</span>}
                          <button type="button" onClick={() => go(r.edit)} className="shrink-0 text-[14px] font-medium text-foreground hover:underline">Edit</button>
                        </div>
                      ))}
                    </div>
                  </div>
                  <EstimateLine est={est} />
                  <TabFooter back="Voicemail" onBack={() => go("voicemail")} />
                </div>
              )}
            </div>
          </div>
        </div>
    </div>
  );
}

/* --------------------------------------------------------- */
/* Settings pane: language + voice + telephony               */
/* --------------------------------------------------------- */

function SettingsPane({ type, settings, onChange }: { type: AgentType; settings: AgentSettings; onChange: (p: Partial<AgentSettings>) => void }) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const isVoice = type === "voice";

  return (
    <>
      {/* Language (chat only; voice languages are set per stage in the pipeline) */}
      {!isVoice && (
        <Card title="Language" desc="Set the primary language the assistant replies in.">
          <Field label="Primary language" required>
            <Select value={settings.primaryLang ?? "en-IN"} onValueChange={(v) => onChange({ primaryLang: v })}>
              <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                {LANGUAGES.map((l) => <SelectItem key={l.code} value={l.code} className="text-sm">{l.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
        </Card>
      )}

      {isVoice && (
        <VoicePipelinePane
          pipeline={settings.voicePipeline}
          onChange={(vp) => onChange({ voicePipeline: vp })}
        />
      )}

      {/* Advanced configuration (chat only; voice tuning lives in the pipeline above) */}
      {!isVoice && (
        <div className="rounded-xl border border-border">
          <button
            type="button"
            onClick={() => setAdvancedOpen((o) => !o)}
            className="flex w-full items-center gap-2.5 px-4 py-3 text-left"
            aria-expanded={advancedOpen}
          >
            <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
            <div className="flex-1">
              <div className="text-[14px] font-semibold">Advanced configuration</div>
              <div className="text-[12px] text-muted-foreground">Fine-tune how long the assistant's replies run.</div>
            </div>
            <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", advancedOpen && "rotate-180")} />
          </button>

          {advancedOpen && (
            <div className="space-y-5 border-t border-border p-4">
              {/* Reply length (chat) */}
              <div>
                <div className="text-[14px] font-semibold">Reply length</div>
                <div className="mb-2.5 text-[12.5px] text-muted-foreground">How long the assistant's written replies run.</div>
                <OptionList<ReplyLength>
                  value={settings.replyLength}
                  onChange={(v) => onChange({ replyLength: v })}
                  options={[
                    { id: "concise",  title: "Concise",  desc: "Short, to-the-point replies. Best for quick WhatsApp back-and-forth." },
                    { id: "balanced", title: "Balanced", desc: "A sentence or two with just enough detail. A good default." },
                    { id: "detailed", title: "Detailed", desc: "Fuller replies that explain steps and context. Best for how-to help." },
                  ]}
                />
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}

/* --------------------------------------------------------- */
/* Post-call variable: predefined values (enum) editor       */
/* --------------------------------------------------------- */

function PostCallValues({ values, onChange }: { values: string[]; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    // Split on commas/newlines so a whole list can be added at once.
    const parts = draft.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
    setDraft("");
    if (parts.length === 0) return;
    const next = [...values];
    for (const p of parts) if (!next.includes(p)) next.push(p);
    onChange(next);
  };
  return (
    <div className="space-y-1.5">
      <span className="text-[11px] font-medium text-muted-foreground">Values <span className="font-normal text-muted-foreground/70">(optional)</span></span>
      {values.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {values.map((val) => (
            <span key={val} className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary px-2 py-0.5 font-mono text-xs">
              {val}
              <button
                type="button"
                onClick={() => onChange(values.filter((x) => x !== val))}
                className="text-muted-foreground hover:text-destructive"
                title="Remove value"
              ><X className="h-3 w-3" /></button>
            </span>
          ))}
        </div>
      )}
      <Input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
        onBlur={add}
        placeholder="Add values, comma-separated, then press Enter…"
        className="h-8 text-xs"
      />
      <p className="text-[11px] text-muted-foreground">Leave empty for free-form extraction, or add a list of allowed values to constrain the output.</p>
    </div>
  );
}

/* --------------------------------------------------------- */
/* Test-agent modal                                          */
/* --------------------------------------------------------- */

type TestTab = "phone" | "web";

export function TestAgentModal({
  agentName, type, inputVars, settings, onClose,
}: { agentName: string; type: AgentType; inputVars: InputVar[]; settings: AgentSettings; onClose: () => void }) {
  if (type === "chat") return <ChatTestModal agentName={agentName} inputVars={inputVars} onClose={onClose} />;
  return <VoiceTestModal agentName={agentName} inputVars={inputVars} settings={settings} onClose={onClose} />;
}

function VoiceTestModal({
  agentName, inputVars, settings, onClose,
}: { agentName: string; inputVars: InputVar[]; settings: AgentSettings; onClose: () => void }) {
  const [tab, setTab] = useState<TestTab>("phone");
  const callerIds = outgoingCapable(useVoiceNumbers());
  const [fromId, setFromId] = useState(
    callerIds.find((p) => p.id === settings.phoneNumberId)?.id ?? callerIds[0]?.id ?? "",
  );
  const [callee, setCallee] = useState("");
  const [vars, setVars] = useState<Record<string, string>>({});

  const named = inputVars.filter((v) => v.name);

  const start = () => {
    if (tab === "phone" && !callee.trim()) { toast.error("Enter a callee number to test."); return; }
    toast.success(`Test ${tab === "phone" ? "call" : "web call"} started`, {
      description: tab === "phone" ? `Calling ${callee} as ${agentName}.` : `Launching ${agentName}.`,
    });
    onClose();
  };

  const tabs: { id: TestTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: "phone", label: "Phone call", icon: Phone },
    { id: "web", label: "Web call", icon: Globe },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4" onClick={onClose}>
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-border bg-background shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5">
          <div>
            <h2 className="text-[16px] font-semibold">Test {agentName}</h2>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">Run a live test before you go to production.</p>
          </div>
          <button onClick={onClose} className="rounded-full p-1.5 text-muted-foreground hover:bg-accent" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>

        <div className="px-5 pt-4">
          <div className="flex items-center gap-1 rounded-full bg-secondary/60 p-1">
            {tabs.map((t) => {
              const TIcon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={cn(
                    "flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] transition-colors",
                    tab === t.id ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <TIcon className="h-3.5 w-3.5" /> {t.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="max-h-[52vh] space-y-4 overflow-y-auto px-5 py-4">
          {tab === "phone" && (
            <>
              <Field label="Choose a number">
                <Select value={fromId} onValueChange={setFromId}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {callerIds.map((p) => (
                      <SelectItem key={p.id} value={p.id} className="text-sm">
                        <span className="font-mono">{p.e164}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">The number the assistant will call from.</p>
              </Field>
              <Field label="Callee number">
                <Input value={callee} onChange={(e) => setCallee(e.target.value)} placeholder="+91 98765 43210" className="h-9 font-mono text-sm" />
                <p className="text-[11px] text-muted-foreground">Use a number you control for testing. Do not use customer numbers.</p>
              </Field>
            </>
          )}

          {tab === "web" && (
            <p className="rounded-lg border border-border bg-secondary/30 px-3 py-2.5 text-[12.5px] text-muted-foreground">
              Launch a browser-based voice session in a new tab.
            </p>
          )}

          {named.length > 0 && (
            <div className="space-y-3 border-t border-border pt-3">
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Input variables</p>
              {named.map((v) => (
                <Field key={v.id} label={v.name}>
                  <Input
                    value={vars[v.name] ?? ""}
                    onChange={(e) => setVars((s) => ({ ...s, [v.name]: e.target.value }))}
                    placeholder={`Value for ${v.name}`}
                    className="h-9 text-sm"
                  />
                </Field>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
          <Button size="sm" className="h-8 gap-1.5 px-4 text-xs" onClick={start}>
            <PhoneCall className="h-3.5 w-3.5" /> Start
          </Button>
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------- */
/* Chat test — simulated conversation window                 */
/* --------------------------------------------------------- */

type ChatMsg = { id: string; role: "agent" | "user"; text: string };

const CHAT_STARTERS = ["Where is my order?", "How do refunds work?", "Help me finish KYC"];

/** Canned, clearly-illustrative responses keyed off the user's message. */
function simulateReply(input: string): string {
  const q = input.toLowerCase();
  if (/refund|money back|cancel|charge/.test(q))
    return "Refunds go back to your original payment method in 5 to 7 business days. Share your order ID and I can check where yours is.";
  if (/order|deliver|track|parcel|shipment|where is/.test(q))
    return "Let me take a look. Metro cities usually deliver in 2 to 3 days and other regions in 4 to 6 days. What is your order ID?";
  if (/kyc|pan|aadhaar|aadhar|verif/.test(q))
    return "Happy to help with KYC. Which step are you on right now: PAN, Aadhaar e-KYC, or video KYC?";
  if (/price|plan|cost|pricing|charge|fee/.test(q))
    return "I can walk you through pricing. Are you looking at the Basic, Pro, or Enterprise plan?";
  if (/^(hi|hello|hey|namaste)\b/.test(q))
    return "Hi there! I can help with orders, refunds, KYC, and account questions. What can I do for you?";
  return "Got it. I can help with orders, refunds, KYC, and account questions. Could you tell me a little more about what you need?";
}

function ChatTestModal({ agentName, inputVars, onClose }: { agentName: string; inputVars: InputVar[]; onClose: () => void }) {
  const greeting: ChatMsg = { id: "m0", role: "agent", text: `Hi! I'm ${agentName}. How can I help you today?` };
  const [msgs, setMsgs] = useState<ChatMsg[]>([greeting]);
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState(false);
  const [vars, setVars] = useState<Record<string, string>>({});
  const [varsOpen, setVarsOpen] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const named = inputVars.filter((v) => v.name);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, typing]);

  // Clear any pending reply timers on unmount.
  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);

  const send = (text: string) => {
    const body = text.trim();
    if (!body || typing) return;
    setDraft("");
    setMsgs((m) => [...m, { id: uid(), role: "user", text: body }]);
    setTyping(true);
    const t = setTimeout(() => {
      setTyping(false);
      setMsgs((m) => [...m, { id: uid(), role: "agent", text: simulateReply(body) }]);
    }, 650);
    timers.current.push(t);
  };

  const reset = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setTyping(false);
    setMsgs([greeting]);
    setDraft("");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4" onClick={onClose}>
      <div
        className="flex h-[70vh] max-h-[640px] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-success/10 text-success">
              <MessageCircle className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold leading-tight">Test {agentName}</h2>
              <p className="text-[11.5px] text-muted-foreground">Simulated chat. Replies are illustrative, not from the live model.</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={reset} className="rounded-full p-1.5 text-muted-foreground hover:bg-accent" title="Reset conversation" aria-label="Reset conversation"><RotateCcw className="h-4 w-4" /></button>
            <button onClick={onClose} className="rounded-full p-1.5 text-muted-foreground hover:bg-accent" aria-label="Close"><X className="h-4 w-4" /></button>
          </div>
        </div>

        {/* Input variables — set the per-run context before chatting */}
        {named.length > 0 && (
          <div className="border-b border-border bg-background">
            <button
              type="button"
              onClick={() => setVarsOpen((o) => !o)}
              className="flex w-full items-center gap-2 px-4 py-2 text-left"
              aria-expanded={varsOpen}
            >
              <Braces className="h-3.5 w-3.5 text-ai" />
              <span className="text-[12px] font-medium">Input variables</span>
              <span className="text-[11px] text-muted-foreground">{named.length} bound per run</span>
              <ChevronDown className={cn("ml-auto h-3.5 w-3.5 text-muted-foreground transition-transform", varsOpen && "rotate-180")} />
            </button>
            {varsOpen && (
              <div className="grid grid-cols-2 gap-2 px-4 pb-3">
                {named.map((v) => (
                  <div key={v.id} className="space-y-1">
                    <label className="block font-mono text-[10.5px] text-muted-foreground">{v.name}</label>
                    <Input
                      value={vars[v.name] ?? ""}
                      onChange={(e) => setVars((s) => ({ ...s, [v.name]: e.target.value }))}
                      placeholder={`{{${v.name}}}`}
                      className="h-8 text-xs"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Transcript */}
        <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-secondary/20 px-4 py-4">
          {msgs.map((m) => (
            <div key={m.id} className={cn("flex items-end gap-2", m.role === "user" ? "justify-end" : "justify-start")}>
              {m.role === "agent" && (
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-success/10 text-success">
                  <Bot className="h-3.5 w-3.5" />
                </span>
              )}
              <div className={cn(
                "max-w-[78%] rounded-2xl px-3.5 py-2 text-[13px] leading-relaxed",
                m.role === "user"
                  ? "rounded-br-sm bg-foreground text-background"
                  : "rounded-bl-sm border border-border bg-background text-foreground",
              )}>
                {m.text}
              </div>
            </div>
          ))}
          {typing && (
            <div className="flex items-end gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-success/10 text-success">
                <Bot className="h-3.5 w-3.5" />
              </span>
              <div className="flex items-center gap-1 rounded-2xl rounded-bl-sm border border-border bg-background px-3.5 py-2.5">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:-0.2s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:-0.1s]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60" />
              </div>
            </div>
          )}
        </div>

        {/* Starters (only before the first user turn) */}
        {msgs.length === 1 && (
          <div className="flex flex-wrap gap-1.5 border-t border-border px-4 py-2.5">
            {CHAT_STARTERS.map((s) => (
              <button
                key={s}
                onClick={() => send(s)}
                className="rounded-full border border-border bg-background px-2.5 py-1 text-[12px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {/* Composer */}
        <div className="flex items-center gap-2 border-t border-border px-4 py-3">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); send(draft); } }}
            placeholder={`Message ${agentName}…`}
            className="h-9 flex-1 text-sm"
          />
          <Button size="sm" className="h-9 gap-1.5 px-3.5 text-xs" disabled={!draft.trim() || typing} onClick={() => send(draft)}>
            <Send className="h-3.5 w-3.5" /> Send
          </Button>
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------- */
/* Test-agent panel — docked right-side transcript (web call) */
/* --------------------------------------------------------- */

/** A scripted web-call exchange, streamed line-by-line to mimic a live call.
 *  Replies are illustrative, not from the live model. */
const VOICE_SCRIPT: { role: "agent" | "user"; text: string }[] = [
  { role: "agent", text: "Hi, this is {name} calling from Pi Commerce. Am I speaking with the account holder?" },
  { role: "user", text: "Yes, speaking." },
  { role: "agent", text: "Thanks for confirming. I'm reaching out about your account. Is now a good time to talk?" },
  { role: "user", text: "Sure, go ahead." },
  { role: "agent", text: "I can see a couple of options available to you today. Would you like me to walk you through them?" },
  { role: "user", text: "Yes, please." },
  { role: "agent", text: "Done. I've also sent the details to your WhatsApp so you have them handy. Anything else I can help with?" },
  { role: "user", text: "No, that's everything. Thank you." },
  { role: "agent", text: "You're welcome. Have a great day!" },
];

type CallPhase = "idle" | "connecting" | "active" | "ended";

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function TestAgentPanel({
  agentName, type, inputVars, settings, onClose,
}: { agentName: string; type: AgentType; inputVars: InputVar[]; settings: AgentSettings; onClose: () => void }) {
  if (type === "chat") return <ChatTestPanel agentName={agentName} inputVars={inputVars} onClose={onClose} />;
  return <VoiceCallPanel agentName={agentName} inputVars={inputVars} settings={settings} onClose={onClose} />;
}

type PhonePhase = "form" | "ringing" | "ongoing";

function VoiceCallPanel({
  agentName, inputVars, settings, onClose,
}: { agentName: string; inputVars: InputVar[]; settings: AgentSettings; onClose: () => void }) {
  const [mode, setMode] = useState<"web" | "phone">("web");

  // Web-call state.
  const [phase, setPhase] = useState<CallPhase>("idle");
  const [lines, setLines] = useState<{ id: string; role: "agent" | "user"; text: string }[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [muted, setMuted] = useState(false);

  // Phone-call state.
  const [phonePhase, setPhonePhase] = useState<PhonePhase>("form");
  const callerIds = outgoingCapable(useVoiceNumbers());
  const [fromId, setFromId] = useState(
    callerIds.find((p) => p.id === settings.phoneNumberId)?.id ?? callerIds[0]?.id ?? "",
  );
  const [callee, setCallee] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);

  // Shared across both modes.
  const [vars, setVars] = useState<Record<string, string>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);

  const named = inputVars.filter((v) => v.name);
  const fromNumber = callerIds.find((p) => p.id === fromId)?.e164 ?? "";
  const boundVars = named.filter((v) => vars[v.name]?.trim());

  // The current mode is in its pre-call state (so tabs + input vars are editable).
  const preCall = mode === "web" ? phase === "idle" : phonePhase === "form";

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (tick.current) { clearInterval(tick.current); tick.current = null; }
  };
  useEffect(() => () => clearTimers(), []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [lines, phase]);

  const startCall = () => {
    clearTimers();
    setLines([]);
    setElapsed(0);
    setMuted(false);
    setPhase("connecting");
    const connectAt = setTimeout(() => {
      setPhase("active");
      tick.current = setInterval(() => setElapsed((e) => e + 1), 1000);
      // Stream the scripted transcript, staggered to feel like a live call.
      let delay = 400;
      VOICE_SCRIPT.forEach((l, i) => {
        delay += l.role === "agent" ? 1700 : 1100;
        const t = setTimeout(() => {
          setLines((prev) => [...prev, { id: `${i}`, role: l.role, text: l.text.replace("{name}", agentName) }]);
          if (i === VOICE_SCRIPT.length - 1) {
            const endAt = setTimeout(() => endCall(), 1400);
            timers.current.push(endAt);
          }
        }, delay);
        timers.current.push(t);
      });
    }, 1100);
    timers.current.push(connectAt);
  };

  const endCall = () => {
    clearTimers();
    if (tick.current) { clearInterval(tick.current); tick.current = null; }
    setPhase("ended");
  };

  const startPhoneCall = () => {
    if (!callee.trim()) { toast.error("Enter a callee number to test."); return; }
    clearTimers();
    setPhonePhase("ringing");
    const t = setTimeout(() => setPhonePhase("ongoing"), 1800);
    timers.current.push(t);
  };

  return (
    <aside className="flex h-full w-[384px] shrink-0 flex-col border-l border-border bg-background">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ai/10 text-ai">
            {mode === "web" ? <Globe className="h-3.5 w-3.5" /> : <Phone className="h-3.5 w-3.5" />}
          </span>
          <div>
            <h2 className="text-[13.5px] font-semibold leading-tight">Test agent</h2>
            <p className="text-[11px] text-muted-foreground">{agentName}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {mode === "web" && <CallStatusPill phase={phase} elapsed={elapsed} />}
          <button onClick={onClose} className="rounded-full p-1.5 text-muted-foreground hover:bg-accent" aria-label="Close test panel"><X className="h-4 w-4" /></button>
        </div>
      </div>

      {/* Mode switch — only while neither mode has a call in progress */}
      {preCall && (
        <div className="border-b border-border px-4 py-3">
          <div className="flex items-center gap-1 rounded-full bg-secondary/60 p-1">
            {([["web", "Web call", Globe], ["phone", "Phone call", Phone]] as const).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setMode(id)}
                className={cn(
                  "flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] transition-colors",
                  mode === id ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Phone-call form fields */}
      {mode === "phone" && phonePhase === "form" && (
        <div className="space-y-3 border-b border-border px-4 py-3">
          <div className="space-y-1">
            <label className="block text-[12px] font-medium">Choose a number</label>
            <Select value={fromId} onValueChange={setFromId}>
              <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                {callerIds.map((p) => (
                  <SelectItem key={p.id} value={p.id} className="text-sm"><span className="font-mono">{p.e164}</span></SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">The number the assistant will call from.</p>
          </div>
          <div className="space-y-1">
            <label className="block text-[12px] font-medium">Callee number</label>
            <Input value={callee} onChange={(e) => setCallee(e.target.value)} placeholder="+91 98765 43210" className="h-9 font-mono text-sm" />
            <p className="text-[11px] text-muted-foreground">Use a number you control for testing. Do not use customer numbers.</p>
          </div>
        </div>
      )}

      {/* Input variables — editable before the call starts (both modes) */}
      {named.length > 0 && preCall && (
        <div className="space-y-2 border-b border-border px-4 py-3">
          <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            <Braces className="h-3 w-3 text-ai" /> Input variables
          </p>
          {named.map((v) => (
            <div key={v.id} className="space-y-1">
              <label className="block font-mono text-[10.5px] text-muted-foreground">{v.name}</label>
              <Input
                value={vars[v.name] ?? ""}
                onChange={(e) => setVars((s) => ({ ...s, [v.name]: e.target.value }))}
                placeholder={`{{${v.name}}}`}
                className="h-8 text-xs"
              />
            </div>
          ))}
        </div>
      )}

      {/* Stage — web transcript, or phone call screen */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto bg-secondary/20 px-4 py-4">
        {mode === "web" ? (
          phase === "idle" ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-ai/10 text-ai">
                <PhoneCall className="h-7 w-7" />
              </span>
              <p className="mt-4 text-[13px] font-medium">Start a browser voice session</p>
            </div>
          ) : phase === "connecting" ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin text-ai" />
              <p className="mt-3 text-[12.5px]">Connecting to {agentName}…</p>
            </div>
          ) : (
            <div className="space-y-3">
              {lines.map((m) => (
                <div key={m.id} className={cn("flex items-end gap-2", m.role === "user" ? "justify-end" : "justify-start")}>
                  {m.role === "agent" && (
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ai/10 text-ai">
                      <Bot className="h-3.5 w-3.5" />
                    </span>
                  )}
                  <div className={cn(
                    "max-w-[80%] rounded-2xl px-3.5 py-2 text-[13px] leading-relaxed",
                    m.role === "user"
                      ? "rounded-br-sm bg-foreground text-background"
                      : "rounded-bl-sm border border-border bg-background text-foreground",
                  )}>
                    {m.text}
                  </div>
                  {m.role === "user" && (
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                      <User className="h-3.5 w-3.5" />
                    </span>
                  )}
                </div>
              ))}
              {phase === "ended" && (
                <div className="pt-1 text-center text-[11.5px] text-muted-foreground">Call ended · {mmss(elapsed)}</div>
              )}
            </div>
          )
        ) : phonePhase === "form" ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-ai/10 text-ai">
              <Phone className="h-7 w-7" />
            </span>
            <p className="mt-4 text-[13px] font-medium">Place a test phone call</p>
          </div>
        ) : (
          /* Ringing / Ongoing call screen */
          <div className="flex h-full flex-col items-center justify-center text-center">
            <span className="flex h-20 w-20 items-center justify-center rounded-full bg-secondary text-muted-foreground">
              <User className="h-8 w-8" />
            </span>
            <span className={cn(
              "mt-4 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-medium",
              phonePhase === "ringing"
                ? "border border-ai/30 bg-ai/10 text-ai"
                : "border border-warning/30 bg-warning/10 text-warning",
            )}>
              {phonePhase === "ringing" && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ai" />}
              {phonePhase === "ringing" ? "Ringing" : "Ongoing"}
            </span>
            <p className="mt-3 font-mono text-[20px] font-semibold tracking-tight">{callee}</p>
            <p className="mt-1 text-[12.5px] text-muted-foreground">{agentName} from {fromNumber}</p>

            <button
              type="button"
              onClick={() => setDetailsOpen((o) => !o)}
              className="mt-4 inline-flex items-center gap-1 text-[12.5px] text-muted-foreground hover:text-foreground"
              aria-expanded={detailsOpen}
            >
              Call details <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", detailsOpen && "rotate-180")} />
            </button>
            {detailsOpen && (
              <dl className="mt-3 w-full max-w-[18rem] space-y-1.5 rounded-lg border border-border bg-background/70 p-3 text-left text-[12px]">
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">From</dt><dd className="font-mono">{fromNumber}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">To</dt><dd className="font-mono">{callee}</dd></div>
                {boundVars.map((v) => (
                  <div key={v.id} className="flex justify-between gap-3">
                    <dt className="font-mono text-muted-foreground">{v.name}</dt>
                    <dd className="truncate">{vars[v.name]}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="border-t border-border px-4 py-3">
        {mode === "web" ? (
          <>
            {phase === "idle" && (
              <Button size="sm" className="h-9 w-full gap-1.5 text-xs" onClick={startCall}>
                <PhoneCall className="h-3.5 w-3.5" /> Start web call
              </Button>
            )}
            {phase === "connecting" && (
              <Button size="sm" variant="outline" className="h-9 w-full gap-1.5 text-xs" onClick={endCall}>
                <PhoneOff className="h-3.5 w-3.5" /> Cancel
              </Button>
            )}
            {phase === "active" && (
              <div className="flex items-center gap-2">
                <Button
                  size="sm" variant="outline"
                  className={cn("h-9 flex-1 gap-1.5 text-xs", muted && "border-warning/40 bg-warning/10 text-warning")}
                  onClick={() => setMuted((m) => !m)}
                >
                  {muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  {muted ? "Unmute" : "Mute"}
                </Button>
                <Button size="sm" className="h-9 flex-1 gap-1.5 bg-destructive text-xs text-destructive-foreground hover:bg-destructive/90" onClick={endCall}>
                  <PhoneOff className="h-3.5 w-3.5" /> End call
                </Button>
              </div>
            )}
            {phase === "ended" && (
              <Button size="sm" variant="outline" className="h-9 w-full gap-1.5 text-xs" onClick={startCall}>
                <RotateCcw className="h-3.5 w-3.5" /> Call again
              </Button>
            )}
          </>
        ) : phonePhase === "form" ? (
          <Button size="sm" className="h-9 w-full gap-1.5 text-xs" onClick={startPhoneCall}>
            <PhoneCall className="h-3.5 w-3.5" /> Start call
          </Button>
        ) : (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" className="h-9 flex-1 gap-1.5 text-xs" onClick={startPhoneCall}>
              <RotateCcw className="h-3.5 w-3.5" /> Redial
            </Button>
            <Button size="sm" className="h-9 flex-1 gap-1.5 bg-destructive text-xs text-destructive-foreground hover:bg-destructive/90" onClick={() => { clearTimers(); setPhonePhase("form"); }}>
              <PhoneOff className="h-3.5 w-3.5" /> End call
            </Button>
          </div>
        )}
      </div>
    </aside>
  );
}

function CallStatusPill({ phase, elapsed }: { phase: CallPhase; elapsed: number }) {
  if (phase === "active")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-success" /> {mmss(elapsed)}
      </span>
    );
  if (phase === "connecting")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-ai/30 bg-ai/10 px-2 py-0.5 text-[11px] font-medium text-ai">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ai" /> Connecting
      </span>
    );
  if (phase === "ended")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-muted-foreground/30 bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
        Ended
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
      Idle
    </span>
  );
}

/* --------------------------------------------------------- */
/* Chat test panel — docked right-side conversation          */
/* --------------------------------------------------------- */

function ChatTestPanel({ agentName, inputVars, onClose }: { agentName: string; inputVars: InputVar[]; onClose: () => void }) {
  const greeting: ChatMsg = { id: "m0", role: "agent", text: `Hi! I'm ${agentName}. How can I help you today?` };
  const [msgs, setMsgs] = useState<ChatMsg[]>([greeting]);
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, typing]);
  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);

  const send = (text: string) => {
    const body = text.trim();
    if (!body || typing) return;
    setDraft("");
    setMsgs((m) => [...m, { id: uid(), role: "user", text: body }]);
    setTyping(true);
    const t = setTimeout(() => {
      setTyping(false);
      setMsgs((m) => [...m, { id: uid(), role: "agent", text: simulateReply(body) }]);
    }, 650);
    timers.current.push(t);
  };

  const reset = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setTyping(false);
    setMsgs([greeting]);
    setDraft("");
  };

  return (
    <aside className="flex h-full w-[384px] shrink-0 flex-col border-l border-border bg-background">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-success/10 text-success">
            <MessageCircle className="h-3.5 w-3.5" />
          </span>
          <div>
            <h2 className="text-[13.5px] font-semibold leading-tight">Test chat</h2>
            <p className="text-[11px] text-muted-foreground">Simulated · {agentName}</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={reset} className="rounded-full p-1.5 text-muted-foreground hover:bg-accent" title="Reset conversation" aria-label="Reset conversation"><RotateCcw className="h-4 w-4" /></button>
          <button onClick={onClose} className="rounded-full p-1.5 text-muted-foreground hover:bg-accent" aria-label="Close test panel"><X className="h-4 w-4" /></button>
        </div>
      </div>

      {/* Transcript */}
      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-secondary/20 px-4 py-4">
        {msgs.map((m) => (
          <div key={m.id} className={cn("flex items-end gap-2", m.role === "user" ? "justify-end" : "justify-start")}>
            {m.role === "agent" && (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-success/10 text-success">
                <Bot className="h-3.5 w-3.5" />
              </span>
            )}
            <div className={cn(
              "max-w-[80%] rounded-2xl px-3.5 py-2 text-[13px] leading-relaxed",
              m.role === "user"
                ? "rounded-br-sm bg-foreground text-background"
                : "rounded-bl-sm border border-border bg-background text-foreground",
            )}>
              {m.text}
            </div>
          </div>
        ))}
        {typing && (
          <div className="flex items-end gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-success/10 text-success">
              <Bot className="h-3.5 w-3.5" />
            </span>
            <div className="flex items-center gap-1 rounded-2xl rounded-bl-sm border border-border bg-background px-3.5 py-2.5">
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:-0.2s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:-0.1s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60" />
            </div>
          </div>
        )}
      </div>

      {/* Starters */}
      {msgs.length === 1 && (
        <div className="flex flex-wrap gap-1.5 border-t border-border px-4 py-2.5">
          {CHAT_STARTERS.map((s) => (
            <button
              key={s}
              onClick={() => send(s)}
              className="rounded-full border border-border bg-background px-2.5 py-1 text-[12px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Composer */}
      <div className="flex items-center gap-2 border-t border-border px-4 py-3">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); send(draft); } }}
          placeholder={`Message ${agentName}…`}
          className="h-9 flex-1 text-sm"
        />
        <Button size="sm" className="h-9 gap-1.5 px-3.5 text-xs" disabled={!draft.trim() || typing} onClick={() => send(draft)}>
          <Send className="h-3.5 w-3.5" /> Send
        </Button>
      </div>
    </aside>
  );
}

/* --------------------------------------------------------- */
/* Markdown box (preview / edit) + mention editor            */
/* --------------------------------------------------------- */

function MarkdownBox({
  label, desc, value, onChange, tools, vars, mentions, onAddVariable, onUseTool, placeholder,
}: {
  label: string; desc?: string; value: string; onChange: (v: string) => void;
  tools: string[]; vars?: string[]; mentions?: boolean;
  onAddVariable?: (v: InputVar) => void; onUseTool?: (handle: string) => void; placeholder?: string;
}) {
  const [preview, setPreview] = useState(false);
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
        <div className="min-w-0">
          <h3 className="text-[13.5px] font-semibold">{label}</h3>
          {desc && <p className="truncate text-[11px] text-muted-foreground">{desc}</p>}
        </div>
        <Button
          variant="outline" size="sm" className="h-7 shrink-0 gap-1.5 text-[11px]"
          onClick={() => setPreview((p) => !p)}
        >
          {preview ? <><Pencil className="h-3 w-3" /> Edit</> : <><Eye className="h-3 w-3" /> Preview</>}
        </Button>
      </div>
      {preview ? (
        <div className="px-4 py-3 text-[13px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(value) }} />
      ) : mentions ? (
        <MentionEditor value={value} tools={tools} vars={vars ?? []} onChange={onChange} onAddVariable={onAddVariable} onUseTool={onUseTool} placeholder={placeholder} />
      ) : (
        <Textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="min-h-[140px] rounded-none border-0 font-mono text-[12.5px] focus-visible:ring-0"
        />
      )}
    </div>
  );
}

const CHIP_CLASS = "agent-tool-chip mx-0.5 inline-flex items-center rounded-md border border-ai/30 bg-ai/10 px-1.5 py-0.5 align-baseline font-mono text-[0.85em] text-ai";
const VAR_CHIP_CLASS = "agent-var-chip mx-0.5 inline-flex items-center rounded-md border border-success/30 bg-success/10 px-1.5 py-0.5 align-baseline font-mono text-[0.85em] text-success";

const toolChipHtml = (h: string) => `<span class="${CHIP_CLASS}" contenteditable="false" data-tool="${h}">@${h}</span>`;
const varChipHtml = (n: string) => `<span class="${VAR_CHIP_CLASS}" contenteditable="false" data-var="${n}">{{${n}}}</span>`;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Tools serialize to @handle (blue chip); input variables serialize to {{name}}
// (green chip). Backward compat: a legacy {{handle}} naming a known tool still
// renders as a tool chip.
function valueToHtml(value: string, tools: string[]): string {
  const toolSet = new Set(tools);
  let out = value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  if (tools.length) {
    const re = new RegExp(`@(${tools.map(escapeRe).join("|")})\\b`, "g");
    out = out.replace(re, (_m, h) => toolChipHtml(h));
  }
  out = out.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi,
    (_m, n) => (toolSet.has(n) ? toolChipHtml(n) : varChipHtml(n)));
  return out.replace(/\n/g, "<br>");
}

function htmlToValue(root: HTMLElement): string {
  let out = "";
  const walk = (node: ChildNode) => {
    if (node.nodeType === Node.TEXT_NODE) { out += node.textContent ?? ""; return; }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      const tool = el.getAttribute("data-tool");
      if (tool) { out += `@${tool}`; return; }
      const varName = el.getAttribute("data-var");
      if (varName) { out += `{{${varName}}}`; return; }
      if (el.tagName === "BR") { out += "\n"; return; }
      if (el.tagName === "DIV" && out && !out.endsWith("\n")) out += "\n";
      el.childNodes.forEach(walk);
    }
  };
  root.childNodes.forEach(walk);
  return out.replace(/ /g, " ");
}

type MentionKind = "tool" | "var";

function MentionEditor({
  value, tools, vars, onChange, onAddVariable, onUseTool, placeholder,
}: { value: string; tools: string[]; vars: string[]; onChange: (v: string) => void; onAddVariable?: (v: InputVar) => void; onUseTool?: (handle: string) => void; placeholder?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ left: number; top: number; query: string; kind: MentionKind } | null>(null);
  // New-variable modal (opened from the {{ picker). Carries the partial name
  // the user had typed after {{ so the modal can prefill it.
  const [varModal, setVarModal] = useState<{ initialName: string } | null>(null);
  // New-tool modal (opened from the @ picker), mirroring the variable flow.
  // Carries the partial handle the user had typed after @ so the tool-editor
  // form can prefill the handle.
  const [toolModal, setToolModal] = useState<{ initialName: string } | null>(null);
  // The caret position captured whenever the picker is open, so a mention can be
  // inserted back where the user was typing even after focus drifts into the
  // dropdown's own search box or a modal.
  const savedRange = useRef<Range | null>(null);
  // The dropdown element, so blurring the editor into it (e.g. clicking the
  // search box) doesn't dismiss the picker.
  const menuRef = useRef<HTMLDivElement>(null);

  // Initialize content once on mount (uncontrolled thereafter to preserve caret).
  useEffect(() => {
    if (ref.current) ref.current.innerHTML = valueToHtml(value, tools);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const emit = () => { if (ref.current) onChange(htmlToValue(ref.current)); };

  const checkMention = () => {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) { setMenu(null); return; }
    const range = sel.getRangeAt(0);
    const node = range.startContainer;
    if (node.nodeType !== Node.TEXT_NODE) { setMenu(null); return; }
    const before = (node.textContent ?? "").slice(0, range.startOffset);
    // {{ opens the input-variable picker; a bare @ opens the tool picker.
    const vm = before.match(/\{\{([a-z0-9_]*)$/i);
    const tm = before.match(/(?:^|[^a-z0-9_@])@([a-z0-9_]*)$/i);
    const kind: MentionKind | null = vm ? "var" : tm ? "tool" : null;
    const m = vm ?? tm;
    if (!m || !kind) { setMenu(null); return; }
    const rect = range.getClientRects()[0] ?? ref.current?.getBoundingClientRect();
    if (!rect) { setMenu(null); return; }
    // Remember the editor caret so a click in the dropdown's search box (which
    // steals focus) can still insert the mention at the right spot.
    savedRange.current = range.cloneRange();
    setMenu((prev) => (prev && prev.kind === kind
      ? { ...prev, left: rect.left, top: rect.bottom + 4, query: m[1].toLowerCase() }
      : { left: rect.left, top: rect.bottom + 4, query: m[1].toLowerCase(), kind }));
  };

  const insertMention = (kind: MentionKind, nameRaw: string) => {
    const name = nameRaw.trim();
    if (!name) return;
    // If focus drifted into the dropdown search box, put the caret back in the
    // editor at the spot we saved when the picker opened.
    if (ref.current && savedRange.current && document.activeElement !== ref.current) {
      ref.current.focus();
      const s = window.getSelection();
      s?.removeAllRanges();
      s?.addRange(savedRange.current);
    }
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    const node = range.startContainer;
    if (node.nodeType !== Node.TEXT_NODE) return;
    const text = node.textContent ?? "";
    const trigger = kind === "var" ? "{{" : "@";
    const idx = text.slice(0, range.startOffset).lastIndexOf(trigger);
    if (idx < 0) return;
    const del = document.createRange();
    del.setStart(node, idx);
    del.setEnd(node, range.startOffset);
    del.deleteContents();

    const chip = document.createElement("span");
    if (kind === "var") {
      chip.className = VAR_CHIP_CLASS;
      chip.setAttribute("data-var", name);
      chip.textContent = `{{${name}}}`;
    } else {
      chip.className = CHIP_CLASS;
      chip.setAttribute("data-tool", name);
      chip.textContent = `@${name}`;
    }
    chip.setAttribute("contenteditable", "false");
    const space = document.createTextNode(" ");
    del.insertNode(space);
    del.insertNode(chip);

    const after = document.createRange();
    after.setStartAfter(space);
    after.collapse(true);
    sel.removeAllRanges();
    sel.addRange(after);

    if (kind === "tool") onUseTool?.(name);
    setMenu(null);
    emit();
  };

  // Open the New Variable modal from the {{ picker, remembering where the caret
  // was so we can drop the created variable in once it's defined.
  const openNewVariable = () => {
    // Only recapture the caret if the editor still owns focus; otherwise the
    // range saved when the picker opened (checkMention) is the correct one.
    if (ref.current && document.activeElement === ref.current) {
      const sel = window.getSelection();
      savedRange.current = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    }
    setVarModal({ initialName: menu?.query ?? "" });
    setMenu(null);
  };

  // After the modal creates a variable: register it upstream, then insert its
  // mention at the saved caret (replacing the {{ the user had typed).
  const handleVarCreated = (v: InputVar) => {
    onAddVariable?.(v);
    setVarModal(null);
    const range = savedRange.current;
    if (range && ref.current) {
      ref.current.focus();
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      insertMention("var", v.name);
    }
    savedRange.current = null;
  };

  // Open the Tool editor (same flow as the Tools section) from the @ picker,
  // remembering the caret so the created tool's mention lands where the user was.
  const openNewTool = () => {
    if (ref.current && document.activeElement === ref.current) {
      const sel = window.getSelection();
      savedRange.current = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    }
    setToolModal({ initialName: menu?.query ?? "" });
    setMenu(null);
  };

  // After the tool editor saves: register the tool on the agent, then insert its
  // @mention at the saved caret (replacing the @ the user had typed).
  const handleToolCreated = (handle: string) => {
    onUseTool?.(handle);
    setToolModal(null);
    const range = savedRange.current;
    if (range && ref.current) {
      ref.current.focus();
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      insertMention("tool", handle);
    }
    savedRange.current = null;
  };

  const pool = menu?.kind === "var" ? vars : tools;
  const matches = pool.filter((h) => h.includes(menu?.query ?? ""));
  const isVar = menu?.kind === "var";
  const canAddNew = isVar ? !!onAddVariable : !!onUseTool;
  const triggerAdd = () => (isVar ? openNewVariable() : openNewTool());

  return (
    <div className="relative">
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label={placeholder}
        onInput={() => { emit(); checkMention(); }}
        onKeyUp={checkMention}
        onMouseUp={checkMention}
        onKeyDown={(e) => { if (e.key === "Escape") setMenu(null); }}
        onBlur={(e) => {
          // Keep the picker open when focus moves into its own dropdown
          // (e.g. the inline search box).
          if (menuRef.current && e.relatedTarget && menuRef.current.contains(e.relatedTarget as Node)) return;
          setTimeout(() => setMenu(null), 120);
        }}
        data-placeholder={placeholder}
        className="agent-mention-input min-h-[160px] w-full px-4 py-3 font-mono text-[12.5px] leading-relaxed outline-none [&[data-empty=true]]:text-muted-foreground empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]"
      />
      {menu && (
        <div
          ref={menuRef}
          className="fixed z-50 w-60 overflow-hidden rounded-lg border border-border bg-popover shadow-md"
          style={{ left: menu.left, top: menu.top }}
        >
          <div className="flex items-center gap-1.5 border-b border-border p-1.5">
            <div className="flex flex-1 items-center gap-1.5 rounded-md bg-muted px-2 py-1">
              <Search className="h-3 w-3 shrink-0 text-muted-foreground" />
              <input
                value={menu.query}
                onChange={(e) => setMenu((m) => (m ? { ...m, query: e.target.value.toLowerCase() } : m))}
                onBlur={(e) => {
                  if (menuRef.current && e.relatedTarget && menuRef.current.contains(e.relatedTarget as Node)) return;
                  if (e.relatedTarget === ref.current) return;
                  setTimeout(() => setMenu(null), 120);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") { e.preventDefault(); setMenu(null); ref.current?.focus(); }
                  else if (e.key === "Enter") {
                    e.preventDefault();
                    if (matches.length) insertMention(menu.kind, matches[0]);
                    else if (canAddNew) triggerAdd();
                  }
                }}
                placeholder={isVar ? "Search variables" : "Search tools"}
                className="w-full bg-transparent text-[12px] outline-none placeholder:text-muted-foreground"
              />
            </div>
            {canAddNew && (
              <button
                onMouseDown={(e) => { e.preventDefault(); triggerAdd(); }}
                title={isVar ? "Add new variable" : "Add new tool"}
                aria-label={isVar ? "Add new variable" : "Add new tool"}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-ai/10 text-ai hover:bg-ai/20"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="max-h-56 overflow-y-auto">
            {matches.length === 0 ? (
              <p className="px-2.5 py-2 text-[12px] text-muted-foreground">
                {pool.length === 0
                  ? (isVar ? "No variables yet. Add one with +." : "No tools yet. Add one with +.")
                  : "No match."}
              </p>
            ) : (
              matches.map((h) => (
                <button
                  key={h}
                  onMouseDown={(e) => { e.preventDefault(); insertMention(menu.kind, h); }}
                  className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left font-mono text-[12px] hover:bg-accent"
                >
                  {isVar ? <Braces className="h-3 w-3 text-success" /> : <Wrench className="h-3 w-3 text-ai" />} {h}
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {varModal && (
        <NewVariableModal
          initialName={varModal.initialName}
          existing={vars}
          onClose={() => { setVarModal(null); savedRange.current = null; }}
          onCreate={handleVarCreated}
        />
      )}

      {toolModal && (
        <ToolEditorForm
          variant="modal"
          initialName={toolModal.initialName}
          onClose={() => { setToolModal(null); savedRange.current = null; }}
          onSaved={handleToolCreated}
        />
      )}
    </div>
  );
}

/* --------------------------------------------------------- */
/* Small shared pieces                                       */
/* --------------------------------------------------------- */

function Card({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div>
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {desc && <p className="mt-0.5 text-[12.5px] text-muted-foreground">{desc}</p>}
      </div>
      {children}
    </div>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
    </div>
  );
}
