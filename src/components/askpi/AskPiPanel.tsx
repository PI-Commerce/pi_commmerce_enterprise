/**
 * Ask Pi: the journey copilot, docked on the right of the builder.
 *
 * When a workflow from Templates → Explore lands as a Draft journey, the panel
 * opens on its own and posts the journey brief as the first message (goal, who
 * it's for, channels, setup list, audience schema, every step in flow order
 * with its branches and example content). Ask Pi then reads the live graph and
 * walks the merchant through every open issue in flow order: sender, audience
 * data, a template for each message step, an agent for each voice / chat step,
 * data gaps and wiring, until the journey has no issues and can be published.
 *
 * Contract (see src/lib/ask-pi/system-prompt.ts): Ask Pi proposes, the merchant
 * applies. Every change is a card with one click to apply and one to undo;
 * submitting a template and publishing are always the merchant's click.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Edge, Node } from "reactflow";
import { X, RotateCcw, Eye, Loader2, Check, ArrowRight, Plus, Monitor, SendHorizontal, PanelRight, PictureInPicture2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import type { PresetConfig, WorkflowNodeData } from "@/lib/campaign-types";
import { describeJourney, exampleBrief, type JourneyBrief } from "@/lib/journey-brief";
import { checkJourney, schemaOf, type JourneyIssue } from "@/lib/ask-pi/checks";
import {
  getThread, saveThread, resetThread, piId, scheduleApproval, claimOpening,
  type PiCard, type PiMessage, type PiThread, type PiDraft,
} from "@/lib/ask-pi/thread";
import {
  draftWaTemplate, draftSmsTemplate, draftRcsTemplate, suggestMapping, placeholdersFor,
  waPatch, smsPatch, rcsPatch, pendingPatch,
} from "@/lib/ask-pi/recommend";
import { buildAskPiContext, ASK_PI_MODEL, type AccountInventory } from "@/lib/ask-pi/system-prompt";
import { useWaTemplates, upsertWaTemplate, getWaTemplates } from "@/lib/waba-templates-store";
import { useRcsTemplates, upsertRcsTemplate, getRcsConfig, getRcsTemplates } from "@/lib/rcs-store";
import { upsertSmsTemplate, getSmsConfig, getSmsTemplates } from "@/lib/sms-store";
import { providerForAgent, allAgents } from "@/lib/rcs-config";
import { getWorkspaceSession } from "@/lib/waba-store";
import { voiceAgents, chatAgents } from "@/lib/agent-data";
import { CSV_LIBRARY } from "@/lib/data-library";
import { draftCopy } from "@/lib/studio-ai";
import type { CanvasApi } from "@/components/workflow/WorkflowCanvas";
import { AskPiCtx, type AskPiCtxValue } from "./askpi-context";
import { PiCardView, RichText } from "./AskPiCards";
import { PiMark } from "./PiMark";

type Task =
  | { kind: "issue"; issue: JourneyIssue; step: number; nodeId: string }
  | { kind: "audience-data"; step: number; nodeId: string };

const THINKING = [
  "Reading the journey brief",
  "Checking every step against publish rules",
  "Looking up your senders, approved templates and agents",
];

export function AskPiPanel({
  journeyId, journeyName, sourceId, nodes, edges, selectedId, apiRef, onClose, onPublish, mode, onToggleMode,
}: {
  journeyId: string;
  journeyName: string;
  /** The Explore example this journey was copied from, if any. */
  sourceId?: string;
  nodes: Node<WorkflowNodeData>[];
  edges: Edge[];
  selectedId: string | null;
  apiRef: React.MutableRefObject<CanvasApi | null>;
  onClose: () => void;
  onPublish: () => void;
  /** Docked: a full-height column on the right. Floating: a panel over the canvas. */
  mode: "docked" | "floating";
  onToggleMode: () => void;
}) {
  const [thread, setThread] = useState<PiThread>(() => getThread(journeyId));
  const [busy, setBusy] = useState<{ steps?: string[] } | null>(null);
  const [input, setInput] = useState("");
  const [contextOpen, setContextOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const update = useCallback((fn: (t: PiThread) => PiThread) => {
    setThread((t) => {
      const next = fn(t);
      saveThread(journeyId, next);
      return next;
    });
  }, [journeyId]);

  /* ------------------------------ Live state ------------------------------ */

  const { issues } = useMemo(() => checkJourney(nodes, edges), [nodes, edges]);
  const liveBrief = useMemo(() => describeJourney({ nodes, edges }, { name: journeyName }), [nodes, edges, journeyName]);
  const sourceBrief = useMemo(() => (sourceId ? exampleBrief(sourceId) : undefined), [sourceId]);
  const brief: JourneyBrief = sourceBrief ?? liveBrief;
  const schema = useMemo(() => schemaOf(nodes), [nodes]);
  const audience = nodes.find((n) => n.data.kind === "audience");
  const wabaId = (audience?.data.config as PresetConfig | undefined)?.audienceWabaId;

  const ctxHelpers = useMemo(() => {
    const byId = new Map(nodes.map((n) => [n.id, n] as const));
    const liveStep = new Map(liveBrief.steps.map((s) => [s.id, s] as const));
    const srcStep = new Map((sourceBrief?.steps ?? []).map((s) => [s.id, s] as const));
    return {
      node: (id: string) => byId.get(id),
      briefStep: (id: string) => srcStep.get(id) ?? liveStep.get(id),
      example: (id: string) => srcStep.get(id)?.example ?? liveStep.get(id)?.example,
      stepLabel: (id: string) => {
        const s = liveStep.get(id);
        return s ? `Step ${s.n} · ${s.title}` : byId.get(id)?.data.title ?? id;
      },
    };
  }, [nodes, liveBrief, sourceBrief]);

  // Latest values for timers and callbacks.
  // A step @-mentioned in the composer, or the selected node, scopes the question.
  const [mentionId, setMentionId] = useState<string | null>(null);
  // The @ list is open from typing "@" until a step is picked or the "@" is deleted.
  const [mentionOpen, setMentionOpen] = useState(false);
  const [selectionCleared, setSelectionCleared] = useState<string | null>(null);
  useEffect(() => { setSelectionCleared(null); }, [selectedId]);
  const contextNodeId = mentionId ?? (selectedId && selectedId !== selectionCleared ? selectedId : null);

  const latest = useRef({ issues, thread, nodes, edges, schema, wabaId, ctxHelpers, brief, selectedId: contextNodeId, mentionId, sourceId });
  latest.current = { issues, thread, nodes, edges, schema, wabaId, ctxHelpers, brief, selectedId: contextNodeId, mentionId, sourceId };

  const push = useCallback((msg: Omit<PiMessage, "id">) => {
    update((t) => ({ ...t, messages: [...t.messages, { id: piId(), ...msg }] }));
  }, [update]);

  const resolve = useCallback((msgId: string, index: number, label: string) => {
    update((t) => ({
      ...t,
      messages: t.messages.map((m) => (m.id === msgId ? { ...m, resolved: { ...(m.resolved ?? {}), [index]: label } } : m)),
    }));
  }, [update]);

  const think = useCallback((ms: number, fn: () => void, steps?: string[]) => {
    setBusy({ steps });
    window.setTimeout(() => { setBusy(null); fn(); }, ms);
  }, []);

  // Keep the plan's checklist growing with every issue we've seen.
  useEffect(() => {
    if (!thread.started) return;
    const ids = issues.map((i) => i.id);
    if (ids.every((id) => thread.planIds.includes(id))) return;
    update((t) => {
      const add = ids.filter((id) => !t.planIds.includes(id));
      return add.length ? { ...t, planIds: [...t.planIds, ...add] } : t;
    });
  }, [issues, thread.planIds, thread.started, update]);

  /* --------------------------------- Tasks -------------------------------- */

  const tasks = useCallback((): Task[] => {
    const { issues: iss, thread: t, nodes: ns } = latest.current;
    const out: Task[] = [];
    for (const i of iss) {
      if (i.type === "pending" || t.skipped.includes(i.id)) continue;
      out.push({ kind: "issue", issue: i, step: i.step, nodeId: i.nodeId });
    }
    const aud = ns.find((n) => n.data.kind === "audience");
    const ac = (aud?.data.config ?? {}) as PresetConfig;
    // The data-source step is for copies from Explore, whose source file was stripped.
    const schemaSize = ac.fields?.length ?? ac.csvKeys?.length ?? 0;
    if (latest.current.sourceId && aud && schemaSize > 0 && !t.audienceDone && !t.skipped.includes("audience-data") && !ac.fileName && ac.audienceMode !== "api") {
      const step = latest.current.ctxHelpers.briefStep(aud.id);
      out.push({ kind: "audience-data", step: step?.n ?? 2, nodeId: aud.id });
    }
    // Flow order; on the same step a blocking issue comes before the data step.
    return out.sort((a, b) => a.step - b.step || (a.kind === "issue" ? -1 : 1));
  }, []);

  const turnFor = useCallback((task: Task): Omit<PiMessage, "id"> => {
    const h = latest.current.ctxHelpers;
    const label = h.stepLabel(task.nodeId);
    const bs = h.briefStep(task.nodeId);
    const summary = bs?.summary ? bs.summary.charAt(0).toLowerCase() + bs.summary.slice(1) : "";
    if (task.kind === "audience-data") {
      const b = latest.current.brief;
      const reads = b.attributesUsed.length ? `It reads **${b.attributesUsed.join(", ")}**` : "It reads your audience attributes";
      return {
        role: "pi",
        text: `Next, your customer data. ${reads}, and expects ${b.audience.fields.length} columns in all. Where will customers come from?`,
        cards: [{ type: "audience-data", nodeId: task.nodeId }],
        chips: ["Why these columns?", "Skip for now"],
      };
    }
    const i = task.issue;
    const n = latest.current.nodes.find((x) => x.id === i.nodeId);
    const kind = n?.data.kind;
    let card: PiCard;
    let text: string;
    const chips = ["Explain this step", "Skip for now"];
    switch (i.type) {
      case "sender": {
        const wa = latest.current.nodes.filter((x) => x.data.kind === "whatsapp").length;
        text = `Let's start with **${label}**. It ${summary.replace(/^loads/, "loads")} This journey sends ${wa} WhatsApp message${wa === 1 ? "" : "s"}, so it needs a sender: the WhatsApp Business Account every WhatsApp step sends from. I checked each of your accounts for approved templates that fit these messages:`;
        card = { type: "sender", nodeId: i.nodeId };
        break;
      }
      case "template": {
        const needs = bs?.needs ? ` It needs ${bs.needs.charAt(0).toLowerCase() + bs.needs.slice(1)}.` : "";
        text = `**${label}** ${summary}${needs}`;
        if (kind === "whatsapp") { card = { type: "wa-options", nodeId: i.nodeId }; text += " These are your best fits:"; chips.unshift("Draft a new template"); }
        else if (kind === "sms") { card = { type: "sms-options", nodeId: i.nodeId }; text += " From your DLT-registered templates:"; chips.unshift("Draft a new template"); }
        else if (kind === "rcs") { card = { type: "rcs-options", nodeId: i.nodeId }; text += " From your approved RCS templates:"; chips.unshift("Draft a new template"); }
        else { card = { type: "settings", nodeId: i.nodeId }; }
        break;
      }
      case "agent": {
        const type = kind === "aiChat" ? "chat" : "voice";
        text = `**${label}**: ${summary} Which of your ${type} agents should handle it?`;
        card = { type: "agent-options", nodeId: i.nodeId, agentType: type };
        break;
      }
      case "wiring":
        text = `**${label}** has a branch that goes nowhere: ${i.message.toLowerCase()}. A customer who takes it would be stuck.`;
        card = { type: "wiring", nodeId: i.nodeId };
        break;
      case "data-gap":
        text = `**${label}** ${i.message.charAt(0).toLowerCase() + i.message.slice(1)}. At run time every customer would fall through to the default path.`;
        card = { type: "data-gap", nodeId: i.nodeId, variable: i.variable! };
        break;
      default:
        if (/variable/i.test(i.message) && (kind === "whatsapp" || kind === "sms" || kind === "rcs")) {
          text = `**${label}** has a template, but some of its variables have no value yet.`;
          card = { type: "var-map", nodeId: i.nodeId };
        } else {
          text = `**${label}**: ${i.message}.`;
          card = { type: "settings", nodeId: i.nodeId };
        }
    }
    return { role: "pi", text, cards: [card], chips };
  }, []);

  const lastTaskNode = useRef<string | null>(null);

  const next = useCallback(() => {
    const ts = tasks();
    const { issues: iss, thread: t } = latest.current;
    if (!ts.length) {
      lastTaskNode.current = null;
      apiRef.current?.focusNode(null);
      const pending = iss.filter((i) => i.type === "pending");
      const errors = iss.filter((i) => i.severity === "error");
      const last = t.messages[t.messages.length - 1];
      if (pending.length) {
        push({
          role: "pi",
          text: `Everything else is set. ${pending.map((p) => `**${latest.current.ctxHelpers.stepLabel(p.nodeId)}**`).join(", ")} ${pending.length === 1 ? "is" : "are"} waiting for template approval; I'll bind ${pending.length === 1 ? "it" : "them"} the moment ${pending.length === 1 ? "it's" : "they're"} approved.`,
          chips: ["What's left?"],
        });
      } else if (errors.length === 0) {
        if (!last?.cards?.some((c) => c.type === "ready")) push({ role: "pi", cards: [{ type: "ready" }] });
      } else {
        push({
          role: "pi",
          text: `Only the steps you skipped are left (${errors.length}). Want to go back to them?`,
          chips: ["Go back to skipped steps", "What's left?"],
        });
      }
      return;
    }
    const task = ts[0];
    lastTaskNode.current = task.nodeId;
    apiRef.current?.focusNode(task.nodeId);
    push(turnFor(task));
  }, [tasks, turnFor, push, apiRef]);

  // After an applied change, move on once the graph reflects it.
  const wantNext = useRef(false);
  useEffect(() => {
    if (!wantNext.current) return;
    wantNext.current = false;
    think(550, next);
  }, [nodes, edges, think, next]);

  /* ------------------------------- Opening -------------------------------- */

  const inventory = useCallback((): AccountInventory => {
    const session = getWorkspaceSession();
    const wa = getWaTemplates();
    const rcsCfg = getRcsConfig();
    const sms = getSmsTemplates();
    return {
      wabas: (session?.wabas ?? []).map((w) => ({
        id: w.id, name: w.name, bm: session?.businessManagers.find((b) => b.id === w.bmId)?.name ?? w.bmId,
        phones: w.phones.length, approvedTemplates: wa.filter((t) => t.wabaId === w.id && t.status === "Approved").length,
      })),
      rcsAgents: allAgents(rcsCfg).map((a) => ({
        id: a.id, name: a.name, provider: providerForAgent(rcsCfg, a.id) ?? "",
        approvedTemplates: getRcsTemplates().filter((t) => t.agentId === a.id && t.approvalStatus === "Approved").length,
      })),
      smsSenders: getSmsConfig().principalEntities.flatMap((p) => p.senderIds).map((s) => ({
        id: s.id, categories: s.categories, templates: sms.filter((t) => t.senderId === s.id).length,
      })),
      voiceAgents: voiceAgents().filter((a) => a.status === "live").map((a) => a.name),
      chatAgents: chatAgents().filter((a) => a.status === "live").map((a) => a.name),
      audienceFiles: CSV_LIBRARY.map((f) => ({ name: f.name, columns: f.columns })),
    };
  }, []);

  // A journey copied from Explore opens with its brief as the first message.
  // Any other journey opens on the empty state and starts on the first question.
  useEffect(() => {
    if (thread.started || !sourceId || !claimOpening(journeyId)) return;
    const errors = issues.filter((i) => i.severity === "error");
    update((t) => ({ ...t, started: true, planIds: issues.map((i) => i.id) }));
    push({
      role: "user",
      auto: true,
      text: `I started this journey from the **${brief.name}** template. Here's the full brief; help me get it ready to publish.`,
      cards: [{ type: "brief" }],
    });
    think(2100, () => {
      const counts = `${brief.counts.nodes} steps and ${brief.counts.connections} connections`;
      push({
        role: "pi",
        text: `${brief.description ?? ""} Your copy kept all ${counts}. I removed the original account's sender, templates and agents, so **${errors.length} step${errors.length === 1 ? "" : "s"} need${errors.length === 1 ? "s" : ""} your setup** before it can be Ready. Here's the plan; I'll go in flow order and you approve every change.`,
        cards: [{ type: "plan" }],
      });
      window.setTimeout(next, 700);
    }, THINKING);
    // Opening runs once per thread.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Drop the focus ring when the panel closes.
  useEffect(() => () => { apiRef.current?.focusNode(null); }, [apiRef]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [thread.messages.length, busy]);

  /* -------------------------------- Actions ------------------------------- */

  const apply: AskPiCtxValue["actions"]["apply"] = useCallback((opts) => {
    const api = apiRef.current;
    if (!api) return;
    const snap = (id: string) => {
      const n = api.getNodes().find((x) => x.id === id);
      if (!n) return undefined;
      const prev = structuredClone(n.data);
      delete prev.piFocus;
      return prev;
    };
    const prev = snap(opts.nodeId);
    if (!prev) return;
    const removedEdges = opts.patch.outputs
      ? api.getEdges().filter((e) => e.source === opts.nodeId && e.sourceHandle && !opts.patch.outputs!.some((o) => o.id === e.sourceHandle))
      : [];
    const extra = (opts.also ?? []).map((a) => ({ nodeId: a.nodeId, prev: snap(a.nodeId)! })).filter((x) => x.prev);
    api.patchNode(opts.nodeId, opts.patch);
    (opts.also ?? []).forEach((a) => api.patchNode(a.nodeId, a.patch));
    const undoId = piId("u");
    update((t) => ({
      ...t,
      undo: { ...t.undo, [undoId]: { nodeId: opts.nodeId, prev, removedEdges, extra } },
      messages: [
        ...t.messages.map((m) => (opts.from && m.id === opts.from.msgId ? { ...m, resolved: { ...(m.resolved ?? {}), [opts.from.index]: opts.from.label } } : m)),
        { id: piId(), role: "pi" as const, cards: [{ type: "applied" as const, nodeId: opts.nodeId, title: opts.title, lines: opts.lines, undoId }] },
      ],
    }));
    if (!opts.stay) {
      wantNext.current = true;
      window.setTimeout(() => { if (wantNext.current) { wantNext.current = false; think(400, next); } }, 1500);
    }
  }, [apiRef, update, think, next]);

  const undo = useCallback((undoId: string) => {
    const api = apiRef.current;
    const u = latest.current.thread.undo[undoId];
    if (!api || !u) return;
    api.patchNode(u.nodeId, u.prev);
    u.extra?.forEach((x) => api.patchNode(x.nodeId, x.prev));
    if (u.removedEdges.length) api.addEdges(u.removedEdges);
    update((t) => {
      const rest = { ...t.undo };
      delete rest[undoId];
      return {
        ...t,
        undo: rest,
        messages: [...t.messages, { id: piId(), role: "pi", text: `Undone. **${latest.current.ctxHelpers.stepLabel(u.nodeId)}** is back to how it was.`, chips: ["Continue"] }],
      };
    });
  }, [apiRef, update]);

  const skip = useCallback((issueId: string, from?: { msgId: string; index: number }) => {
    if (from) resolve(from.msgId, from.index, "Skipped for now");
    update((t) => ({ ...t, skipped: [...t.skipped, issueId] }));
    window.setTimeout(() => think(450, next), 50);
  }, [resolve, update, think, next]);

  const startDraft = useCallback((nodeId: string, from?: { msgId: string; index: number }) => {
    const n = latest.current.nodes.find((x) => x.id === nodeId);
    if (!n) return;
    const h = latest.current.ctxHelpers;
    const ex = h.example(nodeId);
    const bs = h.briefStep(nodeId);
    const kind = n.data.kind;
    const channel = kind === "sms" ? "sms" : kind === "rcs" ? "rcs" : kind === "whatsapp" ? "whatsapp" : null;
    if (!channel) {
      push({ role: "pi", text: `**${h.stepLabel(nodeId)}** doesn't use a template. Pick an agent or open its settings instead.` });
      return;
    }
    const prompt = `${bs?.title ?? ""} ${bs?.summary ?? ""}`;
    const fallback = draftCopy({ prompt, channel });
    const id = piId("d");
    const draft: PiDraft = {
      id, channel, nodeId, status: "editing",
      wa: channel === "whatsapp" ? draftWaTemplate(ex, latest.current.wabaId, fallback) : undefined,
      sms: channel === "sms" ? draftSmsTemplate(ex, fallback) : undefined,
      rcs: channel === "rcs" ? draftRcsTemplate(ex, fallback) : undefined,
    };
    if (from) resolve(from.msgId, from.index, "Drafting a new one");
    const branchCount = (n.data.outputs ?? []).filter((o) => o.id.startsWith("btn_")).length;
    const how = channel === "whatsapp"
      ? `same category${branchCount ? ` and the same ${branchCount} tracked button${branchCount === 1 ? "" : "s"}, so this step's branches keep working` : ""}. Edit anything, then submit it to Meta.`
      : channel === "rcs"
        ? "same card type and suggestions. Edit anything, then submit it to your RCS provider."
        : "DLT-ready text with named variables. Register it on the DLT portal, then paste the template ID here.";
    think(900, () => {
      update((t) => ({
        ...t,
        drafts: { ...t.drafts, [id]: draft },
        messages: [...t.messages, {
          id: piId(), role: "pi",
          text: `Here's a draft for **${h.stepLabel(nodeId)}**, modelled on the original: ${how}`,
          cards: [{ type: "draft", nodeId, draftId: id }],
          chips: ["Submit it", "Explain this step"],
        }],
      }));
    });
  }, [push, resolve, think, update]);

  const updateDraft = useCallback((draftId: string, nextD: Partial<PiDraft>) => {
    update((t) => ({ ...t, drafts: { ...t.drafts, [draftId]: { ...t.drafts[draftId], ...nextD } } }));
  }, [update]);

  const cancelDraft = useCallback((draftId: string, from: { msgId: string; index: number }) => {
    resolve(from.msgId, from.index, "Discarded");
    updateDraft(draftId, { status: "cancelled" });
  }, [resolve, updateDraft]);

  const submitDraft = useCallback((draftId: string, from: { msgId: string; index: number }) => {
    const d = latest.current.thread.drafts[draftId];
    const api = apiRef.current;
    const n = latest.current.nodes.find((x) => x.id === d?.nodeId);
    if (!d || !api || !n) return;
    const h = latest.current.ctxHelpers;
    const cfg = n.data.config as PresetConfig | undefined;
    if (d.channel === "whatsapp" && d.wa) {
      const t = { ...d.wa, status: "Pending" as const };
      upsertWaTemplate(t);
      scheduleApproval("whatsapp", t.id, 9000);
      api.patchNode(n.id, pendingPatch(cfg, t.id, t.name));
      resolve(from.msgId, from.index, "Submitted to Meta");
      updateDraft(draftId, { status: "submitted" });
      update((th) => ({
        ...th,
        pending: [...th.pending, { templateId: t.id, nodeId: n.id, channel: "whatsapp" }],
        messages: [...th.messages, {
          id: piId(), role: "pi",
          text: `Submitted **${t.name}** to Meta. Reviews usually take minutes. I'll bind it to **${h.stepLabel(n.id)}** as soon as it's approved; meanwhile, let's keep going.`,
          cards: [{ type: "pending", nodeId: n.id, templateId: t.id, channel: "whatsapp" }],
        }],
      }));
      wantNext.current = true;
      return;
    }
    if (d.channel === "rcs" && d.rcs) {
      const provider = providerForAgent(getRcsConfig(), d.rcs.agentId);
      const t = { ...d.rcs, approvalStatus: "Pending" as const };
      upsertRcsTemplate(t);
      scheduleApproval("rcs", t.id, provider === "JIO" ? 2500 : 9000);
      api.patchNode(n.id, pendingPatch(cfg, t.id, t.name));
      resolve(from.msgId, from.index, `Submitted to ${provider === "JIO" ? "JIO" : "Netcore-VI"}`);
      updateDraft(draftId, { status: "submitted" });
      update((th) => ({
        ...th,
        pending: [...th.pending, { templateId: t.id, nodeId: n.id, channel: "rcs" }],
        messages: [...th.messages, {
          id: piId(), role: "pi",
          text: provider === "JIO"
            ? `Submitted **${t.name}** to JIO, which approves on submit. I'll bind it to **${h.stepLabel(n.id)}** in a moment.`
            : `Submitted **${t.name}** to Netcore-VI for review. I'll bind it to **${h.stepLabel(n.id)}** when it's approved.`,
          cards: [{ type: "pending", nodeId: n.id, templateId: t.id, channel: "rcs" }],
        }],
      }));
      wantNext.current = true;
      return;
    }
    if (d.channel === "sms" && d.sms) {
      const t = d.sms;
      upsertSmsTemplate(t);
      updateDraft(draftId, { status: "submitted" });
      const map = suggestMapping({ placeholders: placeholdersFor("sms", t), body: t.content, example: h.example(n.id), schema: latest.current.schema });
      const unmapped = map.filter((m) => !m.ok);
      apply({
        nodeId: n.id,
        patch: smsPatch(cfg, t, map),
        title: `Registered ${t.name} and bound it`,
        lines: [`DLT template ID ${t.id} on sender ${t.senderId} (${t.category})`, ...map.filter((m) => m.ok).map((m) => `${m.v} <- ${m.def.replace(/^contact\./, "")}`)],
        from: { ...from, label: `Registered ${t.id}` },
        stay: unmapped.length > 0,
      });
      if (unmapped.length) push({ role: "pi", text: `${unmapped.length} variable${unmapped.length === 1 ? " needs" : "s need"} a value:`, cards: [{ type: "var-map", nodeId: n.id }] });
    }
  }, [apiRef, resolve, update, updateDraft, apply, push]);

  // Bind templates the moment their review comes back approved.
  const waTemplates = useWaTemplates();
  const rcsTemplates = useRcsTemplates();
  useEffect(() => {
    const t = latest.current.thread;
    const api = apiRef.current;
    if (!api) return;
    for (const p of t.pending) {
      if (p.bound) continue;
      const n = latest.current.nodes.find((x) => x.id === p.nodeId);
      if (!n) continue;
      const cfg = n.data.config as PresetConfig | undefined;
      const h = latest.current.ctxHelpers;
      if (p.channel === "whatsapp") {
        const tpl = waTemplates.find((x) => x.id === p.templateId);
        if (!tpl || tpl.status !== "Approved") continue;
        update((th) => ({ ...th, pending: th.pending.map((x) => (x.templateId === p.templateId ? { ...x, bound: true } : x)) }));
        const map = suggestMapping({ placeholders: placeholdersFor("whatsapp", tpl), body: tpl.body, example: h.example(n.id), schema: latest.current.schema, saved: cfg?.waVarMap });
        const unmapped = map.filter((m) => !m.ok);
        apply({
          nodeId: n.id,
          patch: waPatch(cfg, tpl, map, latest.current.wabaId),
          title: `Meta approved ${tpl.name}: bound to ${h.stepLabel(n.id)}`,
          lines: map.filter((m) => m.ok).map((m) => `${m.v} <- ${m.def.replace(/^contact\./, "")}`),
          stay: unmapped.length > 0 || latest.current.thread.messages[latest.current.thread.messages.length - 1]?.role === "pi" && !!lastTaskNode.current,
        });
        if (unmapped.length) push({ role: "pi", text: `**${tpl.name}** has ${unmapped.length} variable${unmapped.length === 1 ? "" : "s"} your data has no column for:`, cards: [{ type: "var-map", nodeId: n.id }] });
      } else if (p.channel === "rcs") {
        const tpl = rcsTemplates.find((x) => x.id === p.templateId);
        if (!tpl || tpl.approvalStatus !== "Approved") continue;
        update((th) => ({ ...th, pending: th.pending.map((x) => (x.templateId === p.templateId ? { ...x, bound: true } : x)) }));
        const map = suggestMapping({ placeholders: placeholdersFor("rcs", tpl), body: tpl.body, example: h.example(n.id), schema: latest.current.schema, saved: cfg?.rcsVarMap });
        const unmapped = map.filter((m) => !m.ok);
        apply({
          nodeId: n.id,
          patch: rcsPatch(cfg, tpl, map),
          title: `${tpl.name} approved: bound to ${h.stepLabel(n.id)}`,
          lines: map.filter((m) => m.ok).map((m) => `${m.v} <- ${m.def.replace(/^contact\./, "")}`),
          stay: true,
        });
        if (unmapped.length) push({ role: "pi", text: `**${tpl.name}** has ${unmapped.length} variable${unmapped.length === 1 ? "" : "s"} your data has no column for:`, cards: [{ type: "var-map", nodeId: n.id }] });
      }
    }
  }, [waTemplates, rcsTemplates, apiRef, apply, push, update]);

  const audienceDone: AskPiCtxValue["actions"]["audienceDone"] = useCallback((from, patch, renames) => {
    const api = apiRef.current;
    const aud = latest.current.nodes.find((n) => n.data.kind === "audience");
    update((t) => ({ ...t, audienceDone: true }));
    if (!api || !aud || !patch) {
      resolve(from.msgId, from.index, from.label);
      window.setTimeout(() => think(450, next), 50);
      return;
    }
    // Renamed attributes: rewrite every reference so conditions and mappings follow.
    const also: { nodeId: string; patch: Partial<WorkflowNodeData> }[] = [];
    if (renames?.length) {
      for (const n of latest.current.nodes) {
        if (n.id === aud.id || !n.data.config) continue;
        let json = JSON.stringify(n.data.config);
        const before = json;
        for (const [from_, to] of renames) {
          json = json
            .split(`contact.${from_}"`).join(`contact.${to}"`)
            .split(`"variable":"${from_}"`).join(`"variable":"${to}"`)
            .split(`"input":"${from_}"`).join(`"input":"${to}"`);
        }
        if (json !== before) also.push({ nodeId: n.id, patch: { config: JSON.parse(json) } });
      }
    }
    apply({
      nodeId: aud.id,
      patch,
      also,
      title: "Audience source set",
      lines: [
        ...(renames ?? []).map(([a, b]) => `${a} is your column ${b}${also.length ? "" : ""}`),
        ...(also.length ? [`Updated ${also.length} step${also.length === 1 ? "" : "s"} that read the renamed attribute${(renames?.length ?? 0) === 1 ? "" : "s"}`] : []),
      ],
      from,
    });
  }, [apiRef, update, resolve, think, next, apply]);

  const addEdges: AskPiCtxValue["actions"]["addEdges"] = useCallback((add, title, lines, from) => {
    const api = apiRef.current;
    if (!api) return;
    api.addEdges(add);
    if (from) resolve(from.msgId, from.index, from.label);
    push({ role: "pi", cards: [{ type: "applied", nodeId: add[0]?.source ?? "", title, lines }] });
    wantNext.current = true;
  }, [apiRef, resolve, push]);

  const openSettings = useCallback((nodeId: string) => { apiRef.current?.openNode(nodeId); }, [apiRef]);
  const focus = useCallback((nodeId: string) => { apiRef.current?.focusNode(nodeId); }, [apiRef]);

  /* ----------------------------- Conversation ----------------------------- */

  const say = useCallback((raw: string) => {
    const text = raw.trim();
    if (!text) return;
    if (!latest.current.thread.started) {
      update((t) => ({ ...t, started: true, planIds: latest.current.issues.map((i) => i.id) }));
    }
    push({ role: "user", text });
    setInput("");
    const q = text.toLowerCase();
    const L = latest.current;
    const target = L.mentionId ?? L.selectedId ?? lastTaskNode.current;
    const label = target ? L.ctxHelpers.stepLabel(target) : undefined;
    const lastDraft = Object.values(L.thread.drafts).filter((d) => d.status === "editing").pop();

    const reply = (msg: Omit<PiMessage, "id" | "role">, ms = 650) => think(ms, () => push({ role: "pi", ...msg }));

    if (/^(continue|go on|next step|fix (the )?issues|let'?s go|start)\b/.test(q) || q === "next") { think(500, next); return; }
    if (/what'?s left|status|progress|plan\b|remaining/.test(q)) { reply({ text: "Here's where the journey stands:", cards: [{ type: "plan" }], chips: ["Continue"] }); return; }
    if (/go back to skipped/.test(q)) {
      update((t) => ({ ...t, skipped: [] }));
      window.setTimeout(() => think(500, next), 50);
      return;
    }
    if (/publish|go live|launch/.test(q)) {
      const errs = L.issues.filter((i) => i.severity === "error");
      if (!errs.length) reply({ cards: [{ type: "ready" }] });
      else reply({ text: `Not yet: ${errs.length} issue${errs.length === 1 ? "" : "s"} block publishing. ${errs.slice(0, 3).map((e) => `**Step ${e.step} · ${e.title}** (${e.message.toLowerCase()})`).join("; ")}.`, chips: ["Continue", "What's left?"] });
      return;
    }
    if (/\bissues\b/.test(q)) { reply({ text: "Here's where the journey stands:", cards: [{ type: "plan" }], chips: ["Continue"] }); return; }
    if (/^skip/.test(q) && target) {
      const issue = L.issues.find((i) => i.nodeId === target);
      skip(issue?.id ?? (L.nodes.find((n) => n.id === target)?.data.kind === "audience" ? "audience-data" : target));
      return;
    }
    if (lastDraft && /(friendl|shorter|short|professional|formal|playful|empathetic|warm|rephrase|rewrite)/.test(q)) {
      reply({ text: "Use the rewrite buttons on the draft card above: they keep every variable in place. I've highlighted it.", chips: ["Submit it"] }, 400);
      return;
    }
    if (/(draft|new template|create (a )?template|write (a )?(new )?template|from scratch)/.test(q) && target) { startDraft(target); return; }
    if (/why these columns|columns|attributes|schema/.test(q)) {
      const b = L.brief;
      reply({ text: `The journey's steps read these attributes: **${b.attributesUsed.join(", ") || "none"}**. The full schema is ${b.audience.fields.map((f) => f.name).join(", ")}; **${b.audience.phoneField ?? "phone"}** is the number every channel reaches. Extra columns in your file are fine; missing ones need a mapping.`, chips: ["Continue"] });
      return;
    }
    if (/explain (this )?journey|what does (this|the) journey|overview|summar/.test(q)) {
      const b = L.brief;
      reply({ text: `${b.description ?? ""}${b.whoFor ? ` It's for ${b.whoFor.charAt(0).toLowerCase() + b.whoFor.slice(1)}` : ""} It runs on ${b.channels.length ? b.channels.join(", ") : "no channels yet"} across ${b.counts.nodes} steps: ${b.counts.messages} messages, ${b.counts.agents} agent calls, ${b.counts.conditions} conditions, ${b.counts.splits} A/B split${b.counts.splits === 1 ? "" : "s"} and ${b.counts.delays} delay${b.counts.delays === 1 ? "" : "s"}.`, chips: ["What's left?", "Continue"] });
      return;
    }
    if (/explain|what does|why|how does|what is this|tell me about/.test(q) && target) {
      reply({ text: `About **${label}**:`, cards: [{ type: "explain", nodeId: target }], chips: ["Continue"] });
      return;
    }
    const delay = q.match(/(delay|wait)[^\d]*(\d+)\s*(min|minute|hour|hr|day)/);
    if (delay) {
      const dn = (target && L.nodes.find((n) => n.id === target && n.data.kind === "delay")) ?? L.nodes.find((n) => n.data.kind === "delay");
      if (dn) {
        const value = Number(delay[2]);
        const unit = delay[3].startsWith("min") ? "Minutes" : delay[3].startsWith("d") ? "Days" : "Hours";
        think(500, () => apply({
          nodeId: dn.id,
          patch: { config: { ...(dn.data.config ?? {}), delayValue: value, delayUnit: unit }, title: `Delay · ${value} ${unit.toLowerCase()}`, subtitle: `Wait ${value} ${unit.toLowerCase()}`, valid: true, error: undefined },
          title: `${L.ctxHelpers.stepLabel(dn.id)} now waits ${value} ${unit.toLowerCase()}`,
          lines: [],
          stay: true,
        }));
        return;
      }
    }
    if (/^(hi|hello|hey|help)\b|what can you do/.test(q)) {
      reply({ text: "I can walk you through every open step, recommend your own approved templates and agents, draft and submit new templates, map variables to your columns, fix unconnected branches, explain any step, and publish when it's clean. Click any node and ask me about it.", chips: ["Continue", "What's left?", "Explain this journey"] });
      return;
    }
    reply({
      text: target
        ? `I can't do that from here yet. For **${label}** I can explain it, recommend or draft a template or agent, or open its settings.`
        : "I can't do that from here yet. I can explain the journey, show what's left, or take you through the next step.",
      chips: target ? ["Explain this step", "Open its settings", "Continue"] : ["What's left?", "Continue"],
    });
  }, [push, think, next, update, skip, startDraft, apply]);

  // Chips that are commands rather than questions.
  const onChip = useCallback((chip: string) => {
    const target = latest.current.selectedId ?? lastTaskNode.current;
    if (chip === "Open its settings" && target) { openSettings(target); return; }
    if (chip === "Draft a new template" && target) { push({ role: "user", text: chip }); startDraft(target); return; }
    if (chip === "Submit it") {
      const d = Object.values(latest.current.thread.drafts).filter((x) => x.status === "editing").pop();
      const msg = latest.current.thread.messages.find((m) => m.cards?.some((c) => c.type === "draft" && c.draftId === d?.id));
      if (d && msg) { push({ role: "user", text: chip }); submitDraft(d.id, { msgId: msg.id, index: msg.cards!.findIndex((c) => c.type === "draft") }); return; }
    }
    if (/^make it|^more professional/i.test(chip)) {
      const d = Object.values(latest.current.thread.drafts).filter((x) => x.status === "editing").pop();
      if (d) { window.dispatchEvent(new CustomEvent("askpi:rewrite", { detail: { draftId: d.id, chip } })); return; }
    }
    say(chip);
  }, [say, openSettings, push, startDraft, submitDraft]);

  const restart = useCallback(() => {
    resetThread(journeyId);
    const fresh = getThread(journeyId);
    setThread(fresh);
    apiRef.current?.focusNode(null);
    lastTaskNode.current = null;
    window.setTimeout(() => {
      update((t) => ({ ...t, started: true, planIds: latest.current.issues.map((i) => i.id) }));
      think(700, () => {
        const errors = latest.current.issues.filter((i) => i.severity === "error");
        push({
          role: "pi",
          text: `Starting over on **${journeyName}**: ${errors.length} issue${errors.length === 1 ? "" : "s"} left.`,
          cards: [{ type: "plan" }],
          chips: ["Continue", "Explain this journey"],
        });
      });
    }, 30);
  }, [journeyId, apiRef, update, think, push, journeyName]);

  /* -------------------------------- Context ------------------------------- */

  const ctx: AskPiCtxValue = {
    journeyId,
    journeyName,
    thread,
    brief,
    nodes,
    edges,
    issues,
    schema,
    wabaId,
    ...ctxHelpers,
    actions: {
      apply, resolve, startDraft, updateDraft, submitDraft, cancelDraft, undo, skip,
      openSettings, focus, publish: onPublish, say, next: () => think(450, next), audienceDone, addEdges,
      varMap: (nodeId: string, text: string) => think(500, () => push({ role: "pi", text, cards: [{ type: "var-map", nodeId }] })),
    },
  };

  const errorsLeft = issues.filter((i) => i.severity === "error").length;
  const planTotal = Math.max(thread.planIds.length, issues.length);
  const planDone = thread.planIds.filter((id) => !issues.some((i) => i.id === id)).length;
  const lastPi = [...thread.messages].reverse().find((m) => m.role === "pi");
  const chips = !busy ? lastPi?.chips : undefined;
  const contextLabel = contextNodeId ? ctxHelpers.stepLabel(contextNodeId) : journeyName;

  const contextText = useMemo(
    () => buildAskPiContext({ brief, issues, inventory: inventory(), source: sourceId ? `the ${brief.name} template` : undefined }),
    // Recomputed when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contextOpen],
  );

  // @ mentions: the token being typed after the last "@".
  const mentionQuery = mentionOpen ? /(?:^|\s)@([^@\n]*)$/.exec(input)?.[1] : undefined;
  const mentionOptions = mentionQuery == null ? [] : liveBrief.steps
    .filter((st) => st.kind !== "start" && st.kind !== "end")
    .filter((st) => `${st.n} ${st.title} ${st.kindLabel}`.toLowerCase().includes(mentionQuery.toLowerCase()))
    .slice(0, 6);
  const pickMention = (id: string, title: string) => {
    setInput((v) => v.replace(/@([^@\n]*)$/, `@${title} `));
    setMentionId(id);
    setMentionOpen(false);
  };
  const send = (text: string) => {
    say(text);
    setMentionId(null);
  };

  const suggestions = errorsLeft
    ? ["What's left before I can publish?", "Fix the issues step by step", "Explain this journey"]
    : ["Explain this journey", "What does each step do?", "Publish this journey"];

  return (
    <AskPiCtx.Provider value={ctx}>
      <aside
        className={cn(
          "flex flex-col overflow-hidden bg-background",
          mode === "docked"
            ? "h-full w-[400px] shrink-0 border-l border-border animate-slide-in-right"
            : "absolute bottom-4 right-4 z-40 h-[min(680px,calc(100%-32px))] w-[440px] max-w-[calc(100%-32px)] rounded-2xl border border-border shadow-[0_24px_64px_-16px_rgba(0,0,0,0.25)] animate-slide-up",
        )}
      >
        {/* Header */}
        <div className="flex h-12 shrink-0 items-center gap-2 px-4">
          <PiMark className="h-4 w-4" />
          <p className="text-[14px] font-semibold text-foreground">Ask Pi</p>
          {thread.started && (
            <span
              className={cn(
                "ml-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium tabular-nums",
                errorsLeft === 0 ? "border-success/30 bg-success/10 text-success" : "border-border bg-secondary text-muted-foreground",
              )}
              title="Setup progress"
            >
              {errorsLeft === 0 ? <><Check className="h-3 w-3" /> Ready</> : `${planDone}/${planTotal} done`}
            </span>
          )}
          <div className="ml-auto flex items-center gap-0.5">
            <IconBtn title="What Ask Pi can see" onClick={() => setContextOpen(true)}><Eye className="h-3.5 w-3.5" /></IconBtn>
            {thread.messages.length > 0 && <IconBtn title="Start over" onClick={restart}><RotateCcw className="h-3.5 w-3.5" /></IconBtn>}
            <IconBtn title={mode === "docked" ? "Pop out" : "Dock to the right"} onClick={onToggleMode}>
              {mode === "docked" ? <PictureInPicture2 className="h-3.5 w-3.5" /> : <PanelRight className="h-3.5 w-3.5" />}
            </IconBtn>
            <IconBtn title="Close" onClick={onClose}><X className="h-4 w-4" /></IconBtn>
          </div>
        </div>

        {/* Messages, or the empty state */}
        <div ref={scrollRef} className="scrollbar-thin min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
          {thread.messages.length === 0 && !busy ? (
            <div className="flex h-full flex-col items-center justify-center px-2 text-center">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-ai/10"><PiMark className="h-7 w-7" /></span>
              <p className="mt-3 text-[17px] font-semibold text-foreground">What can I do for you?</p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                Ask about this journey or any step, see what blocks publishing, or tell me what to change. I recommend your own templates and agents, draft new ones, and map your data.
              </p>
              <div className="mt-5 w-full space-y-2">
                {suggestions.map((q) => (
                  <button
                    key={q}
                    onClick={() => send(q)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-background px-3.5 py-2.5 text-left text-[13px] text-foreground transition-colors hover:border-foreground/20 hover:bg-accent/50"
                  >
                    {q} <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {thread.messages.map((m) => <MessageView key={m.id} msg={m} />)}
              {busy && <Thinking steps={busy.steps} />}
            </>
          )}
        </div>

        {/* Composer */}
        <div className="relative shrink-0 px-3 pb-2.5 pt-1.5">
          {chips && chips.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {chips.map((c) => (
                <button
                  key={c}
                  onClick={() => onChip(c)}
                  className="rounded-full border border-border bg-background px-2.5 py-1 text-[11.5px] text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground"
                >
                  {c}
                </button>
              ))}
            </div>
          )}
          {mentionOptions.length > 0 && (
            <div className="absolute inset-x-3 bottom-full z-10 mb-1 overflow-hidden rounded-xl border border-border bg-popover shadow-lg">
              <p className="px-3 pb-1 pt-2 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">Mention a step</p>
              {mentionOptions.map((st) => (
                <button key={st.id} onClick={() => pickMention(st.id, st.title)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px] hover:bg-accent">
                  <span className="w-5 text-right text-[11px] tabular-nums text-muted-foreground">{st.n}</span>
                  <span className="min-w-0 flex-1 truncate text-foreground">{st.title}</span>
                  <span className="text-[11px] text-muted-foreground">{st.kindLabel}</span>
                </button>
              ))}
            </div>
          )}
          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm focus-within:border-ai/50 focus-within:ring-2 focus-within:ring-ai/15">
            <div className="flex items-center gap-1.5 bg-secondary/70 px-3 py-1.5 text-[11.5px] text-muted-foreground">
              <Monitor className="h-3.5 w-3.5" />
              <span className="min-w-0 flex-1 truncate">Context: <span className="text-foreground">{contextLabel}</span></span>
              {contextNodeId && (
                <button
                  onClick={() => { setMentionId(null); setSelectionCleared(selectedId); }}
                  className="rounded p-0.5 hover:bg-accent hover:text-foreground"
                  title="Back to the whole journey"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
            <div className="flex items-end gap-2 px-2.5 py-2">
              <button
                onClick={() => { setInput((v) => (v && !v.endsWith(" ") ? `${v} @` : `${v}@`)); setMentionOpen(true); }}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
                title="Mention a step"
              >
                <Plus className="h-4 w-4" />
              </button>
              <textarea
                rows={1}
                value={input}
                onChange={(e) => {
                    const v = e.target.value;
                    if (v.length > input.length && v.endsWith("@")) setMentionOpen(true);
                    if (!v.includes("@")) { setMentionOpen(false); setMentionId(null); }
                    setInput(v);
                  }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setMentionOpen(false);
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    if (mentionOptions.length) pickMention(mentionOptions[0].id, mentionOptions[0].title);
                    else send(input);
                  }
                }}
                placeholder="Ask anything. Type @ to mention"
                className="scrollbar-thin max-h-28 min-h-[22px] min-w-0 flex-1 resize-none self-center bg-transparent py-0.5 text-[13px] text-foreground placeholder:text-muted-foreground/80 focus:outline-none"
              />
              <button
                onClick={() => send(input)}
                disabled={!input.trim() || !!busy}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-border text-foreground transition-colors hover:bg-accent disabled:opacity-35"
                aria-label="Send"
              >
                <SendHorizontal className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <p className="mt-1.5 text-center text-[10.5px] text-muted-foreground">AI can make mistakes. Check before you make anything live.</p>
        </div>
      </aside>

      <Dialog open={contextOpen} onOpenChange={setContextOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><PiMark className="h-4 w-4" /> What Ask Pi can see</DialogTitle>
            <DialogDescription>
              The journey brief and the live state Ask Pi reasons over. It refreshes on every turn, so Ask Pi always works from the current graph.
            </DialogDescription>
          </DialogHeader>
          <pre className="scrollbar-thin max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-secondary/40 p-3 font-mono text-[11px] leading-relaxed text-foreground">
            {contextText}
          </pre>
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={() => { navigator.clipboard?.writeText(contextText); }}>Copy</Button>
          </div>
        </DialogContent>
      </Dialog>
    </AskPiCtx.Provider>
  );
}

function IconBtn({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} title={title} aria-label={title} className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
      {children}
    </button>
  );
}

/** The closed state: a round launcher in the canvas corner. */
export function AskPiLauncher({ onOpen, issues }: { onOpen: () => void; issues: number }) {
  return (
    <button
      onClick={onOpen}
      title="Ask Pi"
      aria-label="Open Ask Pi"
      className="absolute bottom-4 right-4 z-30 grid h-12 w-12 place-items-center rounded-full bg-ai text-ai-foreground shadow-[0_10px_30px_-8px_color-mix(in_oklch,var(--ai)_70%,transparent)] transition-transform hover:scale-105"
    >
      <PiMark className="h-5 w-5 text-ai-foreground" />
      {issues > 0 && (
        <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground ring-2 ring-background">
          {issues}
        </span>
      )}
    </button>
  );
}

/* ------------------------------- Messages -------------------------------- */

function MessageView({ msg }: { msg: PiMessage }) {
  if (msg.role === "user") {
    return (
      <div className="flex flex-col items-end gap-1">
        {msg.auto && <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Sent when the journey was created</span>}
        <div className={cn("max-w-[92%] rounded-2xl rounded-tr-md bg-secondary px-3 py-2 text-[12.5px] leading-relaxed text-foreground", msg.cards?.length && "w-[92%]")}>
          {msg.text && <RichText text={msg.text} />}
          {msg.cards?.map((c, i) => (
            <div key={i} className="mt-2"><PiCardView card={c} msgId={msg.id} index={i} resolved={msg.resolved?.[i]} /></div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="flex gap-2">
      <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ai/10">
        <PiMark className="h-3 w-3" />
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        {msg.text && <div className="text-[12.5px] leading-relaxed text-foreground"><RichText text={msg.text} /></div>}
        {msg.cards?.map((c, i) => (
          <PiCardView key={i} card={c} msgId={msg.id} index={i} resolved={msg.resolved?.[i]} />
        ))}
      </div>
    </div>
  );
}

function Thinking({ steps }: { steps?: string[] }) {
  const [shown, setShown] = useState(1);
  useEffect(() => {
    if (!steps?.length) return;
    const t = window.setInterval(() => setShown((s) => Math.min(steps.length, s + 1)), 650);
    return () => window.clearInterval(t);
  }, [steps]);
  return (
    <div className="flex gap-2">
      <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ai/10">
        <PiMark className="h-3 w-3 animate-pulse" />
      </span>
      {steps?.length ? (
        <div className="space-y-1 pt-0.5">
          {steps.slice(0, shown).map((s, i) => (
            <div key={s} className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground animate-fade-in">
              {i < shown - 1 ? <Check className="h-3 w-3 text-success" /> : <Loader2 className="h-3 w-3 animate-spin text-ai" />}
              {s}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-1 pt-2">
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60" style={{ animationDelay: `${i * 120}ms` }} />
          ))}
        </div>
      )}
    </div>
  );
}
