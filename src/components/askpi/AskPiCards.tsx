/**
 * Ask Pi's interactive cards. Each is a proposal the merchant acts on in the
 * chat: pick a sender, a template, an agent, map variables, review a draft,
 * fix a branch. Cards read the live journey from {@link useAskPi}, so options
 * always reflect the account as it is now. Once acted on, a card collapses to
 * its outcome.
 */
import { useEffect, useMemo, useState } from "react";
import {
  Check, ChevronRight, FileText, Undo2, Settings2, Sparkles, Upload, Database, Webhook,
  Loader2, CircleDashed, CircleCheck, Rocket, ListChecks, ArrowRight, AlertTriangle, Copy,
  MessageCircle, MessageSquare, MessageSquareText, Phone, Bot, Users, GitBranch, Clock, Split,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PresetConfig, PresetVarMap, PresetSchemaField, WorkflowNodeData } from "@/lib/campaign-types";
import { CHANNEL_LABEL } from "@/lib/journey-brief";
import type { PiCard } from "@/lib/ask-pi/thread";
import {
  rankWaTemplates, rankSmsTemplates, rankRcsTemplates, rankAgents, suggestMapping, placeholdersFor,
  waPatch, smsPatch, rcsPatch, voicePatch, chatPatch, senderPatch, type Ranked,
} from "@/lib/ask-pi/recommend";
import { useWaTemplates, resolveWaTemplate } from "@/lib/waba-templates-store";
import { resolveSmsTemplate, useSmsConfig } from "@/lib/sms-store";
import { resolveRcsTemplate, useRcsTemplates, useRcsConfig } from "@/lib/rcs-store";
import { useWorkspaceSession } from "@/lib/waba-store";
import { CSV_LIBRARY } from "@/lib/data-library";
import { copyGuardrails, improveCopy, type AiTone } from "@/lib/studio-ai";
import { fillVariables, type WaTemplate } from "@/lib/waba-templates";
import type { SmsTemplate } from "@/lib/sms-templates";
import type { RcsTemplate } from "@/lib/rcs-templates";
import { isBranchableButton } from "@/lib/wa-outputs";
import { sendersForCategory } from "@/lib/sms-config";
import { providerForAgent, allAgents } from "@/lib/rcs-config";
import type { AgentRecord } from "@/lib/agent-data";
import { BriefBody, ChannelChips } from "./BriefSections";
import { useAskPi } from "./askpi-context";

/* -------------------------------- Text ---------------------------------- */

/** `**bold**` and `code` inside short Ask Pi messages. */
export function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (p.startsWith("**") && p.endsWith("**")) return <strong key={i} className="font-semibold text-foreground">{p.slice(2, -2)}</strong>;
        if (p.startsWith("`") && p.endsWith("`")) return <code key={i} className="rounded bg-accent px-1 font-mono text-[11.5px]">{p.slice(1, -1)}</code>;
        return <span key={i}>{p}</span>;
      })}
    </>
  );
}

/* -------------------------------- Shell ---------------------------------- */

const KIND_ICON: Partial<Record<WorkflowNodeData["kind"], React.ComponentType<{ className?: string }>>> = {
  whatsapp: MessageCircle, sms: MessageSquare, rcs: MessageSquareText, voiceCall: Phone, aiChat: Bot,
  audience: Users, conditional: GitBranch, delay: Clock, abSplit: Split,
};

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("overflow-hidden rounded-xl border border-border bg-card text-[12px]", className)}>{children}</div>;
}

function CardHead({ nodeId, label }: { nodeId?: string; label?: string }) {
  const { stepLabel, node, actions } = useAskPi();
  const n = nodeId ? node(nodeId) : undefined;
  const Icon = (n && KIND_ICON[n.data.kind]) ?? Sparkles;
  return (
    <button
      onClick={() => nodeId && actions.focus(nodeId)}
      className="flex w-full items-center gap-2 border-b border-border bg-secondary/40 px-3 py-1.5 text-left text-[11px] font-medium text-muted-foreground hover:text-foreground"
      title={nodeId ? "Show on canvas" : undefined}
    >
      <Icon className="h-3.5 w-3.5" />
      <span className="truncate">{label ?? (nodeId ? stepLabel(nodeId) : "")}</span>
    </button>
  );
}

function Resolved({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-1.5 border-t border-border bg-success/5 px-3 py-1.5 text-[11px] font-medium text-success">
      <Check className="h-3 w-3" /> {label}
    </div>
  );
}

type CardProps = { msgId: string; index: number; resolved?: string };

export function PiCardView({ card, ...p }: { card: PiCard } & CardProps) {
  switch (card.type) {
    case "brief": return <BriefCard />;
    case "plan": return <PlanCard />;
    case "sender": return <SenderCard nodeId={card.nodeId} {...p} />;
    case "audience-data": return <AudienceDataCard nodeId={card.nodeId} {...p} />;
    case "wa-options": return <WaOptionsCard nodeId={card.nodeId} {...p} />;
    case "sms-options": return <SmsOptionsCard nodeId={card.nodeId} {...p} />;
    case "rcs-options": return <RcsOptionsCard nodeId={card.nodeId} {...p} />;
    case "agent-options": return <AgentOptionsCard nodeId={card.nodeId} agentType={card.agentType} {...p} />;
    case "draft": return <DraftCard nodeId={card.nodeId} draftId={card.draftId} {...p} />;
    case "var-map": return <VarMapCard nodeId={card.nodeId} {...p} />;
    case "data-gap": return <DataGapCard nodeId={card.nodeId} variable={card.variable} {...p} />;
    case "wiring": return <WiringCard nodeId={card.nodeId} {...p} />;
    case "settings": return <SettingsCard nodeId={card.nodeId} {...p} />;
    case "pending": return <PendingCard nodeId={card.nodeId} templateId={card.templateId} channel={card.channel} />;
    case "applied": return <AppliedCard title={card.title} lines={card.lines} undoId={card.undoId} />;
    case "explain": return <ExplainCard nodeId={card.nodeId} />;
    case "ready": return <ReadyCard />;
    default: return null;
  }
}

/* -------------------------------- Brief ---------------------------------- */

function BriefCard() {
  const { brief } = useAskPi();
  const [open, setOpen] = useState(false);
  return (
    <Card className="bg-background">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left">
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
          <FileText className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12.5px] font-semibold text-foreground">Journey brief · {brief.name}</span>
          <span className="block text-[11px] text-muted-foreground">
            {brief.counts.nodes} steps · {brief.setup.length} setup items · {brief.audience.fields.length} attributes
          </span>
        </span>
        <ChevronRight className={cn("mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
      </button>
      {!open && brief.channels.length > 0 && (
        <div className="px-3 pb-2.5"><ChannelChips channels={brief.channels} /></div>
      )}
      {open && (
        <div className="max-h-[420px] overflow-y-auto border-t border-border px-3 py-3">
          {brief.description && <p className="mb-4 text-[12px] leading-relaxed text-muted-foreground">{brief.description}</p>}
          <BriefBody brief={brief} />
        </div>
      )}
    </Card>
  );
}

/* --------------------------------- Plan ---------------------------------- */

const GROUPS: { id: string; label: string; match: (kind: string, type: string) => boolean }[] = [
  { id: "aud", label: "Audience and sender", match: (k, t) => k === "audience" && t !== "data-gap" },
  { id: "msg", label: "Messages", match: (k) => k === "whatsapp" || k === "sms" || k === "rcs" || k === "whatsappFreeform" },
  { id: "agent", label: "Agents", match: (k) => k === "voiceCall" || k === "aiChat" },
  { id: "other", label: "Data and logic", match: () => true },
];

function PlanCard() {
  const { thread, issues, node, actions } = useAskPi();
  const open = new Map(issues.map((i) => [i.id, i] as const));
  const items = [...new Set(thread.planIds)].map((id) => {
    const live = open.get(id);
    const nodeId = live?.nodeId ?? id.split(":")[0];
    const n = node(nodeId);
    return {
      id, nodeId,
      kind: n?.data.kind ?? "config",
      type: live?.type ?? (id.includes(":gap:") ? "data-gap" : "config"),
      title: n?.data.title ?? id,
      message: live?.message,
      state: !live ? "done" : live.type === "pending" ? "pending" : thread.skipped.includes(id) ? "skipped" : "open",
    };
  });
  const done = items.filter((i) => i.state === "done").length;
  const used = new Set<string>();
  return (
    <Card>
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          <ListChecks className="h-3.5 w-3.5" /> Setup before launch
        </span>
        <span className="text-[11px] tabular-nums text-muted-foreground">{done}/{items.length}</span>
      </div>
      <div className="h-1 bg-secondary">
        <div className="h-full bg-success transition-all" style={{ width: `${items.length ? (done / items.length) * 100 : 100}%` }} />
      </div>
      <div className="space-y-2.5 px-3 py-2.5">
        {GROUPS.map((g) => {
          const rows = items.filter((i) => !used.has(i.id) && g.match(i.kind, i.type));
          rows.forEach((r) => used.add(r.id));
          if (!rows.length) return null;
          return (
            <div key={g.id} className="space-y-1">
              <p className="text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground/80">{g.label}</p>
              {rows.map((r) => (
                <button key={r.id} onClick={() => actions.focus(r.nodeId)} className="flex w-full items-start gap-2 rounded-md px-1 py-0.5 text-left hover:bg-accent">
                  {r.state === "done" ? <CircleCheck className="mt-px h-3.5 w-3.5 shrink-0 text-success" />
                    : r.state === "pending" ? <Loader2 className="mt-px h-3.5 w-3.5 shrink-0 animate-spin text-warning" />
                    : <CircleDashed className={cn("mt-px h-3.5 w-3.5 shrink-0", r.state === "skipped" ? "text-muted-foreground/50" : "text-muted-foreground")} />}
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-[12px]", r.state === "done" ? "text-muted-foreground line-through" : "text-foreground")}>{r.title}</span>
                    {r.state !== "done" && r.message && (
                      <span className={cn("block truncate text-[11px]", r.type === "data-gap" ? "text-warning" : "text-muted-foreground")}>
                        {r.state === "skipped" ? "Skipped · " : ""}{r.message}
                      </span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/* -------------------------------- Sender --------------------------------- */

function SenderCard({ nodeId, msgId, index, resolved }: { nodeId: string } & CardProps) {
  const { node, nodes, actions, example } = useAskPi();
  const session = useWorkspaceSession();
  const templates = useWaTemplates();
  const waNodes = nodes.filter((n) => n.data.kind === "whatsapp");
  const rows = useMemo(() => (session?.wabas ?? []).map((w) => {
    const approved = templates.filter((t) => t.wabaId === w.id && t.status === "Approved").length;
    const fits = waNodes.filter((n) => {
      const wired = (n.data.outputs ?? []).filter((o) => o.id.startsWith("btn_")).length;
      // A good fit shares the message's intent, not just its category and buttons.
      return (rankWaTemplates({ example: example(n.id), wabaId: w.id, wiredButtons: wired })[0]?.score ?? 0) >= 8;
    }).length;
    const bm = session?.businessManagers.find((b) => b.id === w.bmId);
    return { w, bm, approved, fits };
  }).sort((a, b) => b.fits - a.fits || b.approved - a.approved), [session, templates, waNodes, example]);

  const pick = (r: (typeof rows)[number]) => {
    const n = node(nodeId);
    actions.apply({
      nodeId,
      patch: senderPatch(n?.data.config as PresetConfig | undefined, r.w.bmId, r.w.id),
      title: `Sender set to ${r.w.name}`,
      lines: [`Business Manager: ${r.bm?.name ?? r.w.bmId}`, `${r.w.phones.length} phone number${r.w.phones.length === 1 ? "" : "s"}; every WhatsApp step picks from these`],
      from: { msgId, index, label: `Sending from ${r.w.name}` },
    });
  };

  return (
    <Card>
      <CardHead nodeId={nodeId} label="WhatsApp sender" />
      <div className="divide-y divide-border">
        {rows.map((r, i) => (
          <div key={r.w.id} className="flex items-center gap-3 px-3 py-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[12.5px] font-medium text-foreground">{r.w.name}</span>
                {i === 0 && r.fits > 0 && <BestTag />}
              </div>
              <p className="text-[11px] text-muted-foreground">
                {r.bm?.name} · {r.w.phones.length} numbers · {r.approved} approved templates
              </p>
              {waNodes.length > 0 && (
                <p className={cn("text-[11px]", r.fits === waNodes.length ? "text-success" : r.fits ? "text-foreground" : "text-muted-foreground")}>
                  Good template match for {r.fits} of {waNodes.length} WhatsApp steps
                </p>
              )}
            </div>
            {!resolved && (
              <Button size="sm" variant={i === 0 ? "default" : "outline"} className="h-7 shrink-0 text-[11.5px]" onClick={() => pick(r)}>Use</Button>
            )}
          </div>
        ))}
      </div>
      {resolved && <Resolved label={resolved} />}
    </Card>
  );
}

function BestTag() {
  return <span className="rounded-full bg-ai/10 px-1.5 py-px text-[9.5px] font-semibold uppercase tracking-wide text-ai">Best fit</span>;
}

/* ----------------------------- Audience data ----------------------------- */

type Source = { kind: "file"; name: string; columns: string[] } | { kind: "api" };

function AudienceDataCard({ nodeId, msgId, index, resolved }: { nodeId: string } & CardProps) {
  const { brief, node, actions, schema } = useAskPi();
  const required = schema.length ? schema : brief.audience.fields.map((f) => f.name);
  const phone = brief.audience.phoneField ?? "phone";
  const [source, setSource] = useState<Source | null>(null);
  const [map, setMap] = useState<Record<string, string>>({});

  const files = useMemo(() => CSV_LIBRARY
    .map((f) => ({ f, hits: required.filter((c) => f.columns.includes(c)).length }))
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 2), [required]);

  const choose = (s: Source) => {
    setSource(s);
    if (s.kind === "file") {
      const m: Record<string, string> = {};
      required.forEach((c) => { m[c] = s.columns.includes(c) ? c : ""; });
      setMap(m);
    }
  };

  const onUpload = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const header = String(reader.result ?? "").split(/\r?\n/)[0] ?? "";
      const cols = header.split(",").map((c) => c.trim().replace(/^"|"$/g, "")).filter(Boolean);
      choose({ kind: "file", name: file.name, columns: cols });
    };
    reader.readAsText(file.slice(0, 4096));
  };

  const confirm = () => {
    if (!source) return;
    const n = node(nodeId);
    const cfg = (n?.data.config ?? {}) as PresetConfig;
    if (source.kind === "api") {
      actions.audienceDone(
        { msgId, index, label: "Customers arrive by API" },
        { config: { ...cfg, audienceMode: "api", payloadType: "single" } },
      );
      return;
    }
    const renames = Object.entries(map).filter(([req, col]) => col && col !== req) as [string, string][];
    const missing = Object.entries(map).filter(([, col]) => !col).map(([req]) => req);
    const fields: PresetSchemaField[] = required.map((name, i) => {
      const to = map[name] || name;
      const old = cfg.fields?.find((f) => f.name === name);
      return { id: old?.id ?? `f${i + 1}`, name: to, type: old?.type ?? "String" };
    });
    const phoneTo = map[phone] || phone;
    actions.audienceDone(
      { msgId, index, label: `Using ${source.name}${missing.length ? ` (${missing.length} column${missing.length === 1 ? "" : "s"} to add)` : ""}` },
      { config: { ...cfg, audienceMode: "csv", fileName: source.name, fields, csvKeys: fields.map((f) => f.name), phoneField: phoneTo, phoneCol: phoneTo } },
      renames,
    );
  };

  if (resolved) return <Card><CardHead nodeId={nodeId} label="Audience source" /><Resolved label={resolved} /></Card>;

  const fileCols = source?.kind === "file" ? source.columns : [];
  const unmatched = fileCols.filter((c) => !Object.values(map).includes(c));

  return (
    <Card>
      <CardHead nodeId={nodeId} label="Audience source" />
      {!source && (
        <div className="space-y-1.5 p-2.5">
          {files.map(({ f, hits }) => (
            <button key={f.id} onClick={() => choose({ kind: "file", name: f.name, columns: f.columns })}
              className="flex w-full items-center gap-2.5 rounded-lg border border-border px-2.5 py-2 text-left hover:border-ai/40 hover:bg-ai/[0.03]">
              <Database className="h-4 w-4 shrink-0 text-chart-2" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-medium text-foreground">{f.name}</span>
                <span className="block text-[11px] text-muted-foreground">Saved file · {f.rowCount.toLocaleString("en-IN")} rows · {hits}/{required.length} columns match</span>
              </span>
            </button>
          ))}
          <label className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg border border-dashed border-border px-2.5 py-2 hover:border-ai/40 hover:bg-ai/[0.03]">
            <Upload className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <span className="block text-[12px] font-medium text-foreground">Upload a CSV</span>
              <span className="block text-[11px] text-muted-foreground">Only the header row is read</span>
            </span>
            <input type="file" accept=".csv" className="hidden" onChange={(e) => onUpload(e.target.files?.[0])} />
          </label>
          <button onClick={() => choose({ kind: "api" })}
            className="flex w-full items-center gap-2.5 rounded-lg border border-border px-2.5 py-2 text-left hover:border-ai/40 hover:bg-ai/[0.03]">
            <Webhook className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <span className="block text-[12px] font-medium text-foreground">Send customers by API</span>
              <span className="block text-[11px] text-muted-foreground">Your system pushes each customer when they qualify</span>
            </span>
          </button>
        </div>
      )}

      {source?.kind === "api" && (
        <div className="space-y-2 p-3">
          <p className="text-[11.5px] text-muted-foreground">Each run gets its own trigger endpoint. Send one customer per call with these fields:</p>
          <pre className="overflow-x-auto rounded-md border border-border bg-secondary/40 p-2 font-mono text-[10.5px] leading-relaxed text-foreground">{JSON.stringify(Object.fromEntries(required.map((c) => [c, c === phone ? "+919810012345" : `<${c}>`])), null, 2)}</pre>
          <div className="flex justify-end gap-1.5">
            <Button variant="ghost" size="sm" className="h-7 text-[11.5px]" onClick={() => setSource(null)}>Back</Button>
            <Button size="sm" className="h-7 text-[11.5px]" onClick={confirm}>Use API</Button>
          </div>
        </div>
      )}

      {source?.kind === "file" && (
        <div className="space-y-2 p-3">
          <p className="text-[11.5px] text-muted-foreground">
            <span className="font-medium text-foreground">{source.name}</span>: match each attribute this journey needs to a column in your file.
          </p>
          <div className="divide-y divide-border rounded-lg border border-border">
            {required.map((req) => {
              const col = map[req];
              return (
                <div key={req} className="flex items-center gap-2 px-2.5 py-1.5">
                  <span className="w-[42%] truncate font-mono text-[11.5px] text-foreground">{req}</span>
                  <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <select
                    value={col}
                    onChange={(e) => setMap((m) => ({ ...m, [req]: e.target.value }))}
                    className={cn("h-7 min-w-0 flex-1 rounded-md border bg-background px-1.5 font-mono text-[11px]", col ? "border-border" : "border-warning/60 text-warning")}
                  >
                    <option value="">Not in file</option>
                    {[...(col ? [col] : []), ...unmatched].map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  {col ? <Check className="h-3.5 w-3.5 shrink-0 text-success" /> : <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" />}
                </div>
              );
            })}
          </div>
          {Object.values(map).some((c) => !c) && (
            <p className="text-[11px] text-warning">Columns marked "Not in file" stay in the schema; add them to the file before your first run.</p>
          )}
          <div className="flex justify-end gap-1.5">
            <Button variant="ghost" size="sm" className="h-7 text-[11.5px]" onClick={() => setSource(null)}>Back</Button>
            <Button size="sm" className="h-7 text-[11.5px]" onClick={confirm}>Use this file</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

/* ------------------------------ Template options -------------------------- */

function OptionRow<T>({ r, title, sub, preview, chips, onUse, disabled }: {
  r: Ranked<T>;
  title: string;
  sub?: string;
  preview?: string;
  chips?: { text: string; hit?: boolean }[];
  onUse: () => void;
  disabled?: boolean;
}) {
  return (
    <div className={cn("space-y-1.5 px-3 py-2.5", r.best && "bg-ai/[0.035]")}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate font-mono text-[12px] font-medium text-foreground">{title}</span>
            {r.best && <BestTag />}
          </div>
          {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
        </div>
        {!disabled && (
          <Button size="sm" variant={r.best ? "default" : "outline"} className="h-7 shrink-0 text-[11.5px]" onClick={onUse}>Use</Button>
        )}
      </div>
      {preview && <p className="line-clamp-3 rounded-md bg-secondary/50 px-2 py-1.5 text-[11.5px] leading-relaxed text-foreground">{preview}</p>}
      {chips && chips.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {chips.map((c, i) => (
            <span key={i} className={cn("inline-flex items-center gap-1 rounded border px-1.5 py-px text-[10.5px]", c.hit ? "border-success/30 bg-success/5 text-success" : "border-border text-muted-foreground")}>
              {c.hit && <Check className="h-2.5 w-2.5" />}{c.text}
            </span>
          ))}
        </div>
      )}
      {r.reasons.length > 0 && <p className="text-[11px] text-muted-foreground">{r.reasons.join(" · ")}</p>}
      {r.warning && <p className="flex items-start gap-1 text-[11px] text-warning"><AlertTriangle className="mt-px h-3 w-3 shrink-0" />{r.warning}</p>}
    </div>
  );
}

function OptionsFooter({ nodeId, msgId, index, empty }: { nodeId: string; msgId: string; index: number; empty?: string }) {
  const { actions } = useAskPi();
  return (
    <div className="space-y-1.5 border-t border-border px-3 py-2">
      {empty && <p className="text-[11.5px] text-muted-foreground">{empty}</p>}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant="outline" className="h-7 gap-1 text-[11.5px]" onClick={() => actions.startDraft(nodeId, { msgId, index })}>
          <Sparkles className="h-3 w-3 text-ai" /> Draft a new one
        </Button>
        <Button size="sm" variant="ghost" className="h-7 gap-1 text-[11.5px]" onClick={() => actions.openSettings(nodeId)}>
          <Settings2 className="h-3 w-3" /> Pick in settings
        </Button>
      </div>
    </div>
  );
}

/** Map variables, apply, and ask for any that have no column. */
function useBind(nodeId: string, msgId: string, index: number) {
  const ctx = useAskPi();
  return (channel: "whatsapp" | "sms" | "rcs", t: WaTemplate | SmsTemplate | RcsTemplate) => {
    const n = ctx.node(nodeId);
    const cfg = n?.data.config as PresetConfig | undefined;
    const body = channel === "whatsapp" ? (t as WaTemplate).body : channel === "sms" ? (t as SmsTemplate).content : (t as RcsTemplate).body;
    const map = suggestMapping({ placeholders: placeholdersFor(channel, t), body, example: ctx.example(nodeId), schema: ctx.schema });
    const unmapped = map.filter((m) => !m.ok);
    const patch = channel === "whatsapp" ? waPatch(cfg, t as WaTemplate, map, ctx.wabaId)
      : channel === "sms" ? smsPatch(cfg, t as SmsTemplate, map)
      : rcsPatch(cfg, t as RcsTemplate, map);
    const phoneLine = channel === "whatsapp" && (patch.config as PresetConfig | undefined)?.waNumber
      ? [`Sends from ${(patch.config as PresetConfig).waNumber}`] : [];
    ctx.actions.apply({
      nodeId,
      patch,
      title: `${t.name} bound to ${ctx.stepLabel(nodeId)}`,
      lines: [...phoneLine, ...map.filter((m) => m.ok).map((m) => `${m.v} <- ${m.def.replace(/^contact\./, "")}`)],
      from: { msgId, index, label: `Using ${t.name}` },
      stay: unmapped.length > 0,
    });
    if (unmapped.length) ctx.actions.varMap(nodeId, `**${t.name}** has ${unmapped.length} variable${unmapped.length === 1 ? "" : "s"} your data has no column for${unmapped[0].hint ? ` (${unmapped.map((u) => u.hint ?? u.v).join(", ")})` : ""}:`);
  };
}

function WaOptionsCard({ nodeId, msgId, index, resolved }: { nodeId: string } & CardProps) {
  const { example, node, wabaId, edges } = useAskPi();
  useWaTemplates();
  const n = node(nodeId);
  const wired = (n?.data.outputs ?? []).filter((o) => o.id.startsWith("btn_") && edges.some((e) => e.source === nodeId && e.sourceHandle === o.id)).length;
  const ex = example(nodeId);
  const opts = rankWaTemplates({ example: ex, wabaId, wiredButtons: wired });
  const bind = useBind(nodeId, msgId, index);
  const ctx = useAskPi();
  const afterBind = (t: WaTemplate) => bind("whatsapp", t);
  const exBranches = (ex?.branchButtons ?? []).map((b) => b.toLowerCase());
  return (
    <Card>
      <CardHead nodeId={nodeId} label={`${ctx.stepLabel(nodeId)} · WhatsApp`} />
      {!resolved && (
        <div className="divide-y divide-border">
          {opts.map((r) => (
            <OptionRow
              key={r.item.id}
              r={r}
              title={r.item.name}
              sub={`${r.item.category} · ${r.item.language}${r.item.format !== "TEXT" ? ` · ${r.item.format.toLowerCase()} header` : ""}`}
              preview={fillVariables(r.item.body, ["Riya", "10", "Sunday", "₹1,499"])}
              chips={(r.item.buttons ?? []).map((b) => ({ text: b.text, hit: isBranchableButton(b) && exBranches.includes(b.text.toLowerCase()) }))}
              onUse={() => afterBind(r.item)}
            />
          ))}
        </div>
      )}
      {!resolved && <OptionsFooter nodeId={nodeId} msgId={msgId} index={index} empty={opts.length ? undefined : "None of your approved templates on this WABA fit this step. I can draft one modelled on the original."} />}
      {resolved && <Resolved label={resolved} />}
    </Card>
  );
}

function SmsOptionsCard({ nodeId, msgId, index, resolved }: { nodeId: string } & CardProps) {
  const { example, stepLabel } = useAskPi();
  useSmsConfig();
  const opts = rankSmsTemplates(example(nodeId));
  const bind = useBind(nodeId, msgId, index);
  return (
    <Card>
      <CardHead nodeId={nodeId} label={`${stepLabel(nodeId)} · SMS`} />
      {!resolved && (
        <div className="divide-y divide-border">
          {opts.map((r) => (
            <OptionRow key={r.item.id} r={r} title={r.item.name} sub={`DLT ${r.item.id} · ${r.item.category}`} preview={r.item.content} onUse={() => bind("sms", r.item)} />
          ))}
        </div>
      )}
      {!resolved && <OptionsFooter nodeId={nodeId} msgId={msgId} index={index} empty={opts.length ? undefined : "None of your registered SMS templates fit this step."} />}
      {resolved && <Resolved label={resolved} />}
    </Card>
  );
}

function RcsOptionsCard({ nodeId, msgId, index, resolved }: { nodeId: string } & CardProps) {
  const { example, node, stepLabel } = useAskPi();
  useRcsTemplates();
  const cfg = useRcsConfig();
  const n = node(nodeId);
  const wired = (n?.data.outputs ?? []).filter((o) => o.id.startsWith("btn_")).length;
  const opts = rankRcsTemplates(example(nodeId), wired);
  const bind = useBind(nodeId, msgId, index);
  return (
    <Card>
      <CardHead nodeId={nodeId} label={`${stepLabel(nodeId)} · RCS`} />
      {!resolved && (
        <div className="divide-y divide-border">
          {opts.map((r) => (
            <OptionRow
              key={r.item.id}
              r={r}
              title={r.item.name}
              sub={`${r.item.type === "RICH_CARD" ? "Rich card" : "Text"} · ${providerForAgent(cfg, r.item.agentId) ?? ""}`}
              preview={r.item.title ? `${r.item.title}\n${r.item.body}` : r.item.body}
              chips={r.item.buttons.map((b) => ({ text: b.text }))}
              onUse={() => bind("rcs", r.item)}
            />
          ))}
        </div>
      )}
      {!resolved && <OptionsFooter nodeId={nodeId} msgId={msgId} index={index} empty={opts.length ? undefined : "None of your approved RCS templates fit this step."} />}
      {resolved && <Resolved label={resolved} />}
    </Card>
  );
}

/* --------------------------------- Agents -------------------------------- */

function AgentOptionsCard({ nodeId, agentType, msgId, index, resolved }: { nodeId: string; agentType: "voice" | "chat" } & CardProps) {
  const { example, node, actions, stepLabel, briefStep } = useAskPi();
  // Without an Explore example, rank on what the step itself says it does.
  const opts = rankAgents(agentType, example(nodeId) ?? { agentPurpose: `${node(nodeId)?.data.subtitle ?? ""} ${briefStep(nodeId)?.title ?? ""}` });
  const use = (a: AgentRecord) => {
    const cfg = node(nodeId)?.data.config as PresetConfig | undefined;
    actions.apply({
      nodeId,
      patch: agentType === "voice" ? voicePatch(cfg, a) : chatPatch(cfg, a),
      title: `${a.name} assigned to ${stepLabel(nodeId)}`,
      lines: ["{{name}} <- first_name", "{{phone}} <- phone", ...(agentType === "voice" && cfg?.callStart ? [`Calls ${cfg.callStart} to ${cfg.callEnd}, up to ${cfg.maxAttempts ?? 1} attempt${(cfg.maxAttempts ?? 1) === 1 ? "" : "s"}`] : [])],
      from: { msgId, index, label: `Using ${a.name}` },
    });
  };
  return (
    <Card>
      <CardHead nodeId={nodeId} label={`${stepLabel(nodeId)} · ${agentType === "voice" ? "Voice agent" : "Chat agent"}`} />
      {!resolved && (
        <div className="divide-y divide-border">
          {opts.map((r) => (
            <OptionRow
              key={r.item.id}
              r={r}
              title={r.item.name}
              sub={r.item.status === "live" ? "Live" : r.item.status}
              preview={r.item.masterPrompt.replace(/[#*]/g, "").replace(/\s+/g, " ").slice(0, 160)}
              chips={r.item.tools.map((t) => ({ text: t }))}
              onUse={() => use(r.item)}
            />
          ))}
        </div>
      )}
      {!resolved && (
        <div className="border-t border-border px-3 py-2">
          <Button size="sm" variant="ghost" className="h-7 gap-1 text-[11.5px]" onClick={() => actions.openSettings(nodeId)}>
            <Settings2 className="h-3 w-3" /> Pick in settings
          </Button>
        </div>
      )}
      {resolved && <Resolved label={resolved} />}
    </Card>
  );
}

/* --------------------------------- Draft --------------------------------- */

const REWRITES: { chip: string; tone?: AiTone; op: "tone" | "shorter" | "rephrase" }[] = [
  { chip: "Rephrase", op: "rephrase" },
  { chip: "Make it shorter", op: "shorter" },
  { chip: "Add warmth", tone: "Empathetic", op: "tone" },
  { chip: "More professional", tone: "Professional", op: "tone" },
];

function DraftCard({ nodeId, draftId, msgId, index, resolved }: { nodeId: string; draftId: string } & CardProps) {
  const { thread, actions, stepLabel } = useAskPi();
  const d = thread.drafts[draftId];
  const smsCfg = useSmsConfig();
  const rcsCfg = useRcsConfig();
  const [flash, setFlash] = useState(false);
  const [variant, setVariant] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [dltId, setDltId] = useState("");
  const [copied, setCopied] = useState(false);
  const channel = d?.channel;
  const body = d?.wa?.body ?? d?.sms?.content ?? d?.rcs?.body ?? "";
  const name = d?.wa?.name ?? d?.sms?.name ?? d?.rcs?.name ?? "";

  const setBody = (text: string) => {
    if (!d) return;
    if (d.wa) actions.updateDraft(draftId, { wa: { ...d.wa, body: text } });
    if (d.sms) actions.updateDraft(draftId, { sms: { ...d.sms, content: text } });
    if (d.rcs) actions.updateDraft(draftId, { rcs: { ...d.rcs, body: text } });
  };
  const setName = (v: string) => {
    if (!d) return;
    const clean = v.toLowerCase().replace(/[^a-z0-9_]/g, "_");
    if (d.wa) actions.updateDraft(draftId, { wa: { ...d.wa, name: clean } });
    if (d.sms) actions.updateDraft(draftId, { sms: { ...d.sms, name: clean } });
    if (d.rcs) actions.updateDraft(draftId, { rcs: { ...d.rcs, name: clean } });
  };
  const rewrite = (chip: string) => {
    const r = REWRITES.find((x) => x.chip.toLowerCase() === chip.toLowerCase());
    if (!r || !channel) return;
    const next = improveCopy({ text: body, op: r.op, tone: r.tone, channel, variant });
    setVariant((v) => v + 1);
    if (next === body) { setNote(`It already reads that way; nothing to change.`); return; }
    setNote(null);
    setBody(next);
    setFlash(true);
    window.setTimeout(() => setFlash(false), 900);
  };

  // Rewrite chips under the message route here.
  useEffect(() => {
    const on = (e: Event) => {
      const det = (e as CustomEvent<{ draftId: string; chip: string }>).detail;
      if (det.draftId === draftId) rewrite(det.chip);
    };
    window.addEventListener("askpi:rewrite", on);
    return () => window.removeEventListener("askpi:rewrite", on);
  });

  if (!d) return null;
  if (resolved || d.status !== "editing") {
    return (
      <Card>
        <CardHead nodeId={nodeId} label={`Draft · ${name}`} />
        <p className="whitespace-pre-wrap px-3 py-2 text-[11.5px] text-muted-foreground">{body}</p>
        {resolved && <Resolved label={resolved} />}
      </Card>
    );
  }

  const limit = channel === "whatsapp" ? 1024 : channel === "rcs" ? (d.rcs?.type === "RICH_CARD" ? 2000 : 3072) : 2000;
  const checks = copyGuardrails({ channel: channel!, text: body, limit, category: d.wa?.category });
  const blocking = checks.some((c) => c.level === "error") || !name || (channel === "sms" && (!/^\d{19}$/.test(dltId) || !d.sms?.senderId));
  const buttons = d.wa?.buttons ?? d.rcs?.buttons ?? [];
  const smsSenders = d.sms ? sendersForCategory(smsCfg, d.sms.category) : [];
  const rcsAgents = allAgents(rcsCfg);

  const submit = () => {
    if (channel === "sms" && d.sms) actions.updateDraft(draftId, { sms: { ...d.sms, id: dltId } });
    // Let the id land in the thread before submitting.
    window.setTimeout(() => actions.submitDraft(draftId, { msgId, index }), 0);
  };

  return (
    <Card>
      <CardHead nodeId={nodeId} label={`New ${CHANNEL_LABEL[channel === "whatsapp" ? "whatsapp" : channel === "rcs" ? "rcs" : "sms"]} template for ${stepLabel(nodeId)}`} />
      <div className="space-y-2.5 p-3">
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} className="h-8 font-mono text-[11.5px]" aria-label="Template name" />
          {d.wa && (
            <select value={d.wa.category} onChange={(e) => actions.updateDraft(draftId, { wa: { ...d.wa!, category: e.target.value as WaTemplate["category"] } })}
              className="h-8 rounded-md border border-border bg-background px-2 text-[11.5px]">
              {["Marketing", "Utility"].map((c) => <option key={c}>{c}</option>)}
            </select>
          )}
          {d.sms && (
            <select value={d.sms.category} onChange={(e) => actions.updateDraft(draftId, { sms: { ...d.sms!, category: e.target.value as SmsTemplate["category"], senderId: sendersForCategory(smsCfg, e.target.value as SmsTemplate["category"])[0]?.id ?? "" } })}
              className="h-8 rounded-md border border-border bg-background px-2 text-[11.5px]">
              {["Transactional", "Promotional"].map((c) => <option key={c}>{c}</option>)}
            </select>
          )}
          {d.rcs && (
            <select value={d.rcs.agentId} onChange={(e) => actions.updateDraft(draftId, { rcs: { ...d.rcs!, agentId: e.target.value } })}
              className="h-8 max-w-[150px] rounded-md border border-border bg-background px-2 text-[11.5px]">
              {rcsAgents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          )}
        </div>
        {d.wa?.header && <p className="text-[11.5px] font-semibold text-foreground">{d.wa.header}</p>}
        {d.rcs?.title && <p className="text-[11.5px] font-semibold text-foreground">{d.rcs.title}</p>}
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={4}
          className={cn("w-full resize-y rounded-md border border-border bg-background px-2.5 py-2 text-[12px] leading-relaxed transition-colors focus:outline-none focus:ring-2 focus:ring-ai/20", flash && "border-ai/50 bg-ai/[0.04]")}
        />
        <div className="flex items-center justify-between text-[10.5px] text-muted-foreground">
          <span>{d.wa?.footer ?? ""}</span>
          <span className="tabular-nums">{body.length}/{limit}</span>
        </div>
        {buttons.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {buttons.map((b, i) => (
              <span key={i} className="rounded border border-sky-500/30 bg-sky-500/5 px-1.5 py-px text-[10.5px] text-sky-700 dark:text-sky-300">{b.text}</span>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-1">
          {REWRITES.map((r) => (
            <button key={r.chip} onClick={() => rewrite(r.chip)} className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[10.5px] text-muted-foreground hover:border-ai/40 hover:text-foreground">
              <Sparkles className="h-2.5 w-2.5 text-ai" /> {r.chip}
            </button>
          ))}
        </div>
        {note && <p className="text-[11px] text-muted-foreground">{note}</p>}
        {checks.length > 0 && (
          <ul className="space-y-0.5">
            {checks.map((c) => (
              <li key={c.text} className={cn("flex items-start gap-1 text-[11px]", c.level === "error" ? "text-destructive" : "text-warning")}>
                <AlertTriangle className="mt-px h-3 w-3 shrink-0" /> {c.text}
              </li>
            ))}
          </ul>
        )}
        {d.sms && (
          <div className="space-y-1.5 rounded-lg border border-border bg-secondary/30 p-2">
            <p className="text-[11px] text-muted-foreground">Register this on your DLT portal under sender <span className="font-medium text-foreground">{d.sms.senderId || "?"}</span>, then paste the template ID it gives you.</p>
            <div className="flex gap-1.5">
              <select value={d.sms.senderId} onChange={(e) => actions.updateDraft(draftId, { sms: { ...d.sms!, senderId: e.target.value } })}
                className="h-7 rounded-md border border-border bg-background px-1.5 text-[11px]">
                {smsSenders.map((s) => <option key={s.id}>{s.id}</option>)}
              </select>
              <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={() => { navigator.clipboard?.writeText(body); setCopied(true); }}>
                <Copy className="h-3 w-3" /> {copied ? "Copied" : "Copy text"}
              </Button>
            </div>
            <Input value={dltId} onChange={(e) => setDltId(e.target.value.replace(/\D/g, "").slice(0, 19))} placeholder="DLT template ID (19 digits)" className="h-7 font-mono text-[11px]" />
          </div>
        )}
        <div className="flex items-center justify-end gap-1.5 pt-0.5">
          <Button variant="ghost" size="sm" className="h-7 text-[11.5px]" onClick={() => actions.cancelDraft(draftId, { msgId, index })}>Discard</Button>
          <Button size="sm" className="h-7 text-[11.5px]" disabled={blocking} onClick={submit}>
            {channel === "whatsapp" ? "Submit to Meta" : channel === "rcs" ? `Submit to ${providerForAgent(rcsCfg, d.rcs?.agentId) === "JIO" ? "JIO" : "Netcore-VI"}` : "Register and use"}
          </Button>
        </div>
      </div>
    </Card>
  );
}

/* ------------------------------ Variable map ------------------------------ */

function VarMapCard({ nodeId, msgId, index, resolved }: { nodeId: string } & CardProps) {
  const { node, schema, actions, stepLabel, example } = useAskPi();
  const n = node(nodeId);
  const cfg = (n?.data.config ?? {}) as PresetConfig;
  const kind = n?.data.kind;
  const channel = kind === "sms" ? "sms" : kind === "rcs" ? "rcs" : "whatsapp";
  const tpl = channel === "whatsapp" ? resolveWaTemplate(cfg.waTemplate) : channel === "sms" ? resolveSmsTemplate(cfg.smsTemplateId) : resolveRcsTemplate(cfg.rcsTemplateId);
  const saved: PresetVarMap[] = (channel === "whatsapp" ? cfg.waVarMap : channel === "sms" ? cfg.smsVarMap : cfg.rcsVarMap) ?? [];
  const body = tpl ? (channel === "whatsapp" ? (tpl as WaTemplate).body : channel === "sms" ? (tpl as SmsTemplate).content : (tpl as RcsTemplate).body) : "";
  const rows = tpl ? suggestMapping({ placeholders: placeholdersFor(channel, tpl), body, example: example(nodeId), schema, saved }) : [];
  const [vals, setVals] = useState<Record<string, { def: string; mode: "variable" | "constant" }>>(() =>
    Object.fromEntries(rows.map((r) => [r.v, { def: r.def, mode: (r.mode ?? "variable") as "variable" | "constant" }])),
  );
  if (!tpl) return null;
  const save = () => {
    const map = rows.map((r) => ({ v: r.v, def: vals[r.v]?.def ?? "", mode: vals[r.v]?.mode }));
    const patch = channel === "whatsapp" ? waPatch(cfg, tpl as WaTemplate, map) : channel === "sms" ? smsPatch(cfg, tpl as SmsTemplate, map) : rcsPatch(cfg, tpl as RcsTemplate, map);
    actions.apply({
      nodeId,
      patch: { config: patch.config, valid: patch.valid, error: patch.error },
      title: `Variables mapped on ${stepLabel(nodeId)}`,
      lines: map.map((m) => `${m.v} <- ${m.mode === "constant" ? `"${m.def}"` : m.def.replace(/^contact\./, "")}`),
      from: { msgId, index, label: "Variables mapped" },
    });
  };
  const allSet = rows.every((r) => vals[r.v]?.def?.trim());
  return (
    <Card>
      <CardHead nodeId={nodeId} label={`${tpl.name} · variables`} />
      {!resolved && (
        <div className="space-y-2 p-3">
          {rows.map((r) => {
            const v = vals[r.v] ?? { def: "", mode: "constant" as const };
            return (
              <div key={r.v} className="space-y-1">
                <div className="flex items-center gap-1.5 text-[11px]">
                  <span className="font-mono text-foreground">{r.v}</span>
                  {r.hint && <span className="text-muted-foreground">{r.hint}</span>}
                  {r.ok && <Check className="h-3 w-3 text-success" />}
                </div>
                <div className="flex gap-1.5">
                  <select
                    value={v.mode === "variable" ? v.def : "__fixed__"}
                    onChange={(e) => setVals((s) => ({ ...s, [r.v]: e.target.value === "__fixed__" ? { def: "", mode: "constant" } : { def: e.target.value, mode: "variable" } }))}
                    className="h-7 w-[46%] rounded-md border border-border bg-background px-1.5 font-mono text-[11px]"
                  >
                    <option value="__fixed__">Fixed value</option>
                    {schema.map((c) => <option key={c} value={`contact.${c}`}>{c}</option>)}
                  </select>
                  {v.mode === "constant" && (
                    <Input
                      value={v.def}
                      onChange={(e) => setVals((s) => ({ ...s, [r.v]: { def: e.target.value, mode: "constant" } }))}
                      placeholder={r.hint === "discount percentage" ? "e.g. 10" : r.hint === "date" ? "e.g. Sunday" : "Value"}
                      className="h-7 flex-1 text-[11.5px]"
                    />
                  )}
                </div>
              </div>
            );
          })}
          <p className="text-[10.5px] text-muted-foreground">A fixed value is the same for every customer. To vary it, add a column to your data and pick it here.</p>
          <div className="flex justify-end">
            <Button size="sm" className="h-7 text-[11.5px]" disabled={!allSet} onClick={save}>Apply mapping</Button>
          </div>
        </div>
      )}
      {resolved && <Resolved label={resolved} />}
    </Card>
  );
}

/* ------------------------------- Data gaps -------------------------------- */

function DataGapCard({ nodeId, variable, msgId, index, resolved }: { nodeId: string; variable: string } & CardProps) {
  const { nodes, actions, issues } = useAskPi();
  const aud = nodes.find((n) => n.data.kind === "audience");
  const add = () => {
    if (!aud) return;
    const cfg = (aud.data.config ?? {}) as PresetConfig;
    const fields: PresetSchemaField[] = cfg.fields ?? (cfg.csvKeys ?? []).map((k, i) => ({ id: `f${i + 1}`, name: k, type: "String" as const }));
    const nextFields = [...fields, { id: `f${fields.length + 1}`, name: variable, type: "String" as const }];
    actions.apply({
      nodeId: aud.id,
      patch: { config: { ...cfg, fields: nextFields, csvKeys: nextFields.map((f) => f.name) } },
      title: `Added ${variable} to the audience schema`,
      lines: ["Include it as a column in your file, or in each API payload, before the first run"],
      from: { msgId, index, label: `${variable} added to the schema` },
    });
  };
  const issueId = issues.find((i) => i.nodeId === nodeId && i.variable === variable)?.id ?? `${nodeId}:gap:${variable}`;
  return (
    <Card>
      <CardHead nodeId={nodeId} />
      {!resolved && (
        <div className="space-y-1.5 p-2.5">
          <button onClick={add} className="flex w-full items-start gap-2.5 rounded-lg border border-border px-2.5 py-2 text-left hover:border-ai/40 hover:bg-ai/[0.03]">
            <Users className="mt-0.5 h-4 w-4 shrink-0 text-chart-2" />
            <span className="min-w-0">
              <span className="block text-[12px] font-medium text-foreground">Add <code className="font-mono">{variable}</code> to the audience data</span>
              <span className="block text-[11px] text-muted-foreground">Best when the value is known when you upload or send the customer</span>
            </span>
          </button>
          <button onClick={() => actions.openSettings(nodeId)} className="flex w-full items-start gap-2.5 rounded-lg border border-border px-2.5 py-2 text-left hover:border-ai/40 hover:bg-ai/[0.03]">
            <Settings2 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0">
              <span className="block text-[12px] font-medium text-foreground">Route on a different variable</span>
              <span className="block text-[11px] text-muted-foreground">Opens this step's branch rules</span>
            </span>
          </button>
          <button onClick={() => actions.skip(issueId, { msgId, index })} className="w-full px-1 pt-0.5 text-left text-[11px] text-muted-foreground hover:text-foreground">
            Leave it for now
          </button>
        </div>
      )}
      {resolved && <Resolved label={resolved} />}
    </Card>
  );
}

/* -------------------------------- Wiring ---------------------------------- */

function WiringCard({ nodeId, msgId, index, resolved }: { nodeId: string } & CardProps) {
  const { node, edges, actions, stepLabel, nodes } = useAskPi();
  const n = node(nodeId);
  const unwired = (n?.data.outputs ?? []).filter((o) => o.id.startsWith("btn_") && !edges.some((e) => e.source === nodeId && e.sourceHandle === o.id));
  const timeoutEdge = edges.find((e) => e.source === nodeId && e.sourceHandle === "no_response")
    ?? edges.find((e) => e.source === nodeId && e.sourceHandle === "reply_received");
  const target = timeoutEdge ? nodes.find((x) => x.id === timeoutEdge.target) : undefined;
  const fix = () => {
    if (!timeoutEdge) return;
    actions.addEdges(
      unwired.map((o) => ({ id: `pi_${nodeId}_${o.id}`, source: nodeId, sourceHandle: o.id, target: timeoutEdge.target })),
      `Wired ${unwired.map((o) => `"${o.label}"`).join(", ")} to ${stepLabel(timeoutEdge.target)}`,
      ["Same next step as customers who don't respond"],
      { msgId, index, label: "Branch connected" },
    );
  };
  return (
    <Card>
      <CardHead nodeId={nodeId} />
      {!resolved && (
        <div className="flex flex-wrap gap-1.5 p-2.5">
          {unwired.length > 0 && target && (
            <Button size="sm" className="h-7 text-[11.5px]" onClick={fix}>
              Send {unwired.length === 1 ? `"${unwired[0].label}"` : "them"} to {target.data.title}
            </Button>
          )}
          <Button size="sm" variant="outline" className="h-7 gap-1 text-[11.5px]" onClick={() => actions.openSettings(nodeId)}>
            <Settings2 className="h-3 w-3" /> Wire it myself
          </Button>
        </div>
      )}
      {resolved && <Resolved label={resolved} />}
    </Card>
  );
}

function SettingsCard({ nodeId, msgId, index, resolved }: { nodeId: string } & CardProps) {
  const { actions, issues } = useAskPi();
  const issue = issues.find((i) => i.nodeId === nodeId);
  return (
    <Card>
      <CardHead nodeId={nodeId} />
      {!resolved && (
        <div className="flex flex-wrap gap-1.5 p-2.5">
          <Button size="sm" className="h-7 gap-1 text-[11.5px]" onClick={() => actions.openSettings(nodeId)}>
            <Settings2 className="h-3 w-3" /> Open its settings
          </Button>
          {issue && (
            <Button size="sm" variant="ghost" className="h-7 text-[11.5px]" onClick={() => actions.skip(issue.id, { msgId, index })}>Skip for now</Button>
          )}
        </div>
      )}
      {resolved && <Resolved label={resolved} />}
    </Card>
  );
}

/* ------------------------------- Pending ---------------------------------- */

function PendingCard({ nodeId, templateId, channel }: { nodeId: string; templateId: string; channel: "whatsapp" | "sms" | "rcs" }) {
  const wa = useWaTemplates();
  const rcs = useRcsTemplates();
  const t = channel === "whatsapp" ? wa.find((x) => x.id === templateId) : rcs.find((x) => x.id === templateId);
  const status = channel === "whatsapp" ? (t as WaTemplate | undefined)?.status : (t as RcsTemplate | undefined)?.approvalStatus;
  const approved = status === "Approved";
  return (
    <Card>
      <CardHead nodeId={nodeId} label={`${t?.name ?? "Template"} · ${channel === "whatsapp" ? "Meta review" : "RCS review"}`} />
      <div className="flex items-center gap-2 px-3 py-2">
        {approved ? <CircleCheck className="h-4 w-4 text-success" /> : <Loader2 className="h-4 w-4 animate-spin text-warning" />}
        <span className={cn("text-[12px] font-medium", approved ? "text-success" : "text-foreground")}>{approved ? "Approved" : "In review"}</span>
        <span className="text-[11px] text-muted-foreground">{approved ? "Bound to the step" : "The step stays blocked until it's approved"}</span>
      </div>
    </Card>
  );
}

/* ------------------------------- Applied ---------------------------------- */

function AppliedCard({ title, lines, undoId }: { title: string; lines: string[]; undoId?: string }) {
  const { actions, thread } = useAskPi();
  const canUndo = !!undoId && !!thread.undo[undoId];
  return (
    <div className="rounded-xl border border-success/25 bg-success/[0.04] px-3 py-2 text-[12px]">
      <div className="flex items-start gap-2">
        <CircleCheck className="mt-px h-3.5 w-3.5 shrink-0 text-success" />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-foreground"><RichText text={title} /></p>
          {lines.map((l) => <p key={l} className="font-mono text-[10.5px] text-muted-foreground">{l}</p>)}
        </div>
        {canUndo && (
          <button onClick={() => actions.undo(undoId!)} className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground">
            <Undo2 className="h-3 w-3" /> Undo
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------- Explain ---------------------------------- */

function ExplainCard({ nodeId }: { nodeId: string }) {
  const { briefStep, actions } = useAskPi();
  const s = briefStep(nodeId);
  if (!s) return null;
  return (
    <Card>
      <CardHead nodeId={nodeId} />
      <div className="space-y-1.5 px-3 py-2.5 text-[12px] leading-relaxed">
        <p className="text-foreground">{s.summary}</p>
        {s.details.map((d) => <p key={d} className="text-muted-foreground">{d}</p>)}
        {s.example?.body && <p className="whitespace-pre-wrap rounded-md bg-secondary/50 px-2 py-1.5 text-[11.5px]">{s.example.body}</p>}
        {s.needs && <p className="text-muted-foreground"><span className="font-medium text-foreground">Needs:</span> {s.needs}</p>}
        {s.outputs.map((o, i) => (
          <p key={i} className="text-[11.5px] text-muted-foreground"><span className="text-foreground">{o.label}</span> {"->"} {o.toN ? `${o.toN}. ${o.toTitle}` : "not connected"}</p>
        ))}
        <button onClick={() => actions.openSettings(nodeId)} className="inline-flex items-center gap-1 pt-1 text-[11px] text-muted-foreground hover:text-foreground">
          <Settings2 className="h-3 w-3" /> Open its settings
        </button>
      </div>
    </Card>
  );
}

/* -------------------------------- Ready ----------------------------------- */

function ReadyCard() {
  const { actions, issues, thread, journeyName, schema, nodes } = useAskPi();
  const apiMode = (nodes.find((n) => n.data.kind === "audience")?.data.config as PresetConfig | undefined)?.audienceMode === "api";
  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.filter((i) => i.severity === "warning");
  const applied = thread.messages.flatMap((m) => m.cards ?? []).filter((c) => c.type === "applied").length;
  if (errors) return null;
  return (
    <div className="overflow-hidden rounded-xl border border-success/30 bg-success/[0.05]">
      <div className="flex items-center gap-2 px-3 py-2.5">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-success/15"><Rocket className="h-4 w-4 text-success" /></span>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-foreground">{journeyName} is Ready</p>
          <p className="text-[11px] text-muted-foreground">No issues left · {applied} change{applied === 1 ? "" : "s"} applied with Ask Pi</p>
        </div>
      </div>
      <div className="space-y-1 border-t border-success/20 px-3 py-2 text-[11.5px] text-muted-foreground">
        <p className="font-medium text-foreground">Before your first run</p>
        <p>
          {!schema.length
            ? <>Upload your audience CSV when you create the run, or send customers by API.</>
            : apiMode
              ? <>Send each customer to the run's trigger endpoint with {schema.join(", ")}.</>
              : <>Upload a CSV with {schema.join(", ")}, or send customers by API with the same fields.</>}
        </p>
        {warnings.length > 0 && <p className="text-warning">{warnings.length} data warning{warnings.length === 1 ? "" : "s"} left: {warnings.map((w) => w.variable).join(", ")}</p>}
      </div>
      <div className="flex justify-end gap-1.5 border-t border-success/20 px-3 py-2">
        <Button size="sm" className="h-7 gap-1.5 text-[11.5px]" onClick={actions.publish}><Rocket className="h-3 w-3" /> Publish</Button>
      </div>
    </div>
  );
}
