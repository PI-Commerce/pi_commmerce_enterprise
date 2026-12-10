/**
 * Journey brief: a plain-language description of a workflow graph.
 *
 * One pure function turns any campaign graph (nodes + edges) into what a
 * merchant needs to know before using it: the goal, who it's for, the channels,
 * the audience schema, what has to be set up before launch, and every step in
 * flow order with what it does and where each branch leads.
 *
 * Two surfaces read it, so they can never drift apart:
 *  - Templates → Explore: the description panel beside the workflow preview.
 *  - The journey builder: Ask Pi's first message (the "Journey brief") and the
 *    context Ask Pi reasons over for the rest of the conversation.
 *
 * It covers the same ground as the generated flow docs under
 * `docs/templates-epic/flows/`, but runs in the app.
 */
import type { Edge, Node } from "reactflow";
import type { NodeKind, PresetConfig, WorkflowNodeData } from "./campaign-types";
import { branchConditions } from "./campaign-types";
import { resolveWaTemplate } from "./waba-templates-store";
import { resolveSmsTemplate } from "./sms-store";
import { resolveRcsTemplate } from "./rcs-store";
import { resolveAgent } from "./agent-data";
import { isBranchableButton } from "./wa-outputs";
import { EXAMPLE_CAMPAIGNS } from "./campaign-examples";
import { exploreWorkflowFor, WORKFLOW_WHO_FOR } from "./studio-explore";

/* --------------------------------- Types --------------------------------- */

export type BriefChannel = "whatsapp" | "sms" | "rcs" | "voice" | "chat";

export const CHANNEL_LABEL: Record<BriefChannel, string> = {
  whatsapp: "WhatsApp",
  sms: "SMS",
  rcs: "RCS",
  voice: "Voice",
  chat: "AI chat",
};

/** What a message or agent node was built around in the source workflow. */
export type BriefExample = {
  /** Template name (WhatsApp / RCS) or DLT label (SMS) the source used. */
  templateName?: string;
  category?: string;
  body?: string;
  /** Every button / suggestion label, in order. */
  buttons?: string[];
  /** Buttons that produce their own branch on the canvas. */
  branchButtons?: string[];
  /** Placeholder -> what it was filled with, e.g. `{{1}}` <- `first_name`. */
  variables?: { v: string; from: string }[];
  /** Agent name (voice / chat). */
  agent?: string;
  agentPurpose?: string;
};

export type BriefStep = {
  /** 1-based position in flow order. */
  n: number;
  id: string;
  kind: NodeKind;
  kindLabel: string;
  serial?: string;
  title: string;
  /** One sentence: what this step does for the customer. */
  summary: string;
  /** Short facts (rules, timings, weights). */
  details: string[];
  /** Each output and the step it leads to. */
  outputs: { label: string; toN?: number; toTitle?: string }[];
  channel?: BriefChannel;
  /** What the merchant has to bind before launch (message and agent nodes). */
  needs?: string;
  example?: BriefExample;
};

export type BriefSetupItem = { id: string; label: string };

export type JourneyBrief = {
  name: string;
  description?: string;
  whoFor?: string;
  channels: BriefChannel[];
  audience: {
    fields: { name: string; type: string }[];
    phoneField?: string;
    mode?: "csv" | "api";
  };
  /** Audience attributes the journey actually reads (conditions, mappings, agents). */
  attributesUsed: string[];
  setup: BriefSetupItem[];
  steps: BriefStep[];
  counts: {
    nodes: number;
    connections: number;
    messages: number;
    agents: number;
    conditions: number;
    delays: number;
    splits: number;
  };
};

export type BriefMeta = { name: string; description?: string; whoFor?: string };

/* ------------------------------ Flow ordering ----------------------------- */

const KIND_LABEL: Record<NodeKind, string> = {
  start: "Start",
  end: "End",
  audience: "Audience",
  apiToolCall: "Tool call",
  conditional: "Condition",
  abSplit: "A/B split",
  delay: "Delay",
  voiceCall: "Voice call",
  whatsapp: "WhatsApp",
  whatsappFreeform: "WhatsApp Flow",
  aiChat: "AI chat",
  sms: "SMS",
  rcs: "RCS",
  aiTransform: "AI transform",
  adsCampaign: "Ads",
  needsReview: "Human handoff",
};

export function kindLabel(kind: NodeKind): string {
  return KIND_LABEL[kind] ?? kind;
}

/**
 * Breadth-first walk from Start, following each node's outputs in their
 * declared order, so steps read top-to-bottom the way a customer moves. End is
 * always last; anything unreachable is appended so nothing is hidden.
 */
export function flowOrder(nodes: Node<WorkflowNodeData>[], edges: Edge[]): Node<WorkflowNodeData>[] {
  const byId = new Map(nodes.map((n) => [n.id, n] as const));
  const out = new Map<string, Edge[]>();
  for (const e of edges) {
    if (!out.has(e.source)) out.set(e.source, []);
    out.get(e.source)!.push(e);
  }
  const handleRank = (n: Node<WorkflowNodeData>, handle?: string | null) => {
    const idx = (n.data.outputs ?? []).findIndex((o) => o.id === handle);
    return idx === -1 ? 999 : idx;
  };
  const start = nodes.find((n) => n.data.kind === "start") ?? nodes[0];
  const seen = new Set<string>();
  const order: Node<WorkflowNodeData>[] = [];
  const ends: Node<WorkflowNodeData>[] = [];
  const queue = start ? [start] : [];
  while (queue.length) {
    const n = queue.shift()!;
    if (seen.has(n.id)) continue;
    seen.add(n.id);
    if (n.data.kind === "end") ends.push(n);
    else order.push(n);
    const next = [...(out.get(n.id) ?? [])].sort((a, b) => handleRank(n, a.sourceHandle) - handleRank(n, b.sourceHandle));
    for (const e of next) {
      const t = byId.get(e.target);
      if (t && !seen.has(t.id)) queue.push(t);
    }
  }
  const rest = nodes.filter((n) => !seen.has(n.id));
  return [...order, ...rest.filter((n) => n.data.kind !== "end"), ...ends, ...rest.filter((n) => n.data.kind === "end")];
}

/* ------------------------------ Descriptions ------------------------------ */

const varFrom = (def?: string) => (def ?? "").replace(/^contact\./, "");

const OP_WORDS: Record<string, string> = {
  equals: "is",
  "not equals": "is not",
  "greater than": "is more than",
  "less than": "is less than",
  "greater than or equal to": "is at least",
  "less than or equal to": "is at most",
  contains: "contains",
  between: "is between",
};

function ruleText(variable: string, op: string, value: string, value2?: string): string {
  const word = OP_WORDS[op] ?? op;
  if (op === "between" && value2 != null) return `${variable} ${word} ${value} and ${value2}`;
  return `${variable} ${word} ${value}`;
}

function channelOf(kind: NodeKind): BriefChannel | undefined {
  if (kind === "whatsapp" || kind === "whatsappFreeform") return "whatsapp";
  if (kind === "sms") return "sms";
  if (kind === "rcs") return "rcs";
  if (kind === "voiceCall") return "voice";
  if (kind === "aiChat") return "chat";
  return undefined;
}

function firstSentence(text?: string): string | undefined {
  if (!text) return undefined;
  const plain = text.replace(/[#*_`>]/g, "").replace(/\s+/g, " ").trim();
  const roleLine = plain.match(/You are ([^.]+)\./i)?.[1];
  if (roleLine) return `You are ${roleLine}.`;
  const s = plain.split(/(?<=[.!?])\s/)[0];
  return s.length > 160 ? `${s.slice(0, 157)}...` : s;
}

/** The example content a message / agent node carried in the source workflow. */
function exampleFor(data: WorkflowNodeData): BriefExample | undefined {
  const c = (data.config ?? {}) as PresetConfig;
  switch (data.kind) {
    case "whatsapp": {
      const t = resolveWaTemplate(c.waTemplate);
      if (!t && !c.waTemplate) return undefined;
      return {
        templateName: t?.name ?? c.waTemplate?.split(" · ")[0],
        category: t?.category,
        body: t?.body,
        buttons: (t?.buttons ?? []).map((b) => b.text),
        branchButtons: (t?.buttons ?? []).filter(isBranchableButton).map((b) => b.text),
        variables: (c.waVarMap ?? []).map((m) => ({ v: m.v, from: varFrom(m.def) })),
      };
    }
    case "sms": {
      const t = resolveSmsTemplate(c.smsTemplateId);
      if (!t) return undefined;
      return {
        templateName: t.name,
        category: t.category,
        body: t.content,
        variables: (c.smsVarMap ?? []).map((m) => ({ v: m.v, from: varFrom(m.def) })),
      };
    }
    case "rcs": {
      const t = resolveRcsTemplate(c.rcsTemplateId);
      if (!t) return undefined;
      return {
        templateName: t.name,
        category: t.type === "RICH_CARD" ? "Rich card" : "Text",
        body: t.body,
        buttons: t.buttons.map((b) => b.text),
        branchButtons: t.buttons.map((b) => b.text),
        variables: (c.rcsVarMap ?? []).map((m) => ({ v: m.v, from: varFrom(m.def) })),
      };
    }
    case "voiceCall": {
      const a = resolveAgent(c.agent);
      if (!a && !c.agent) return undefined;
      return {
        agent: a?.name ?? c.agent,
        agentPurpose: firstSentence(a?.masterPrompt),
        variables: (c.voiceVarMap ?? []).map((m) => ({ v: m.v, from: varFrom(m.def) })),
      };
    }
    case "aiChat": {
      const a = resolveAgent(c.chatAgent);
      if (!a && !c.chatAgent) return undefined;
      return {
        agent: a?.name ?? c.chatAgent,
        agentPurpose: firstSentence(a?.masterPrompt),
        variables: (c.chatVarMap ?? []).map((m) => ({ v: m.v, from: varFrom(m.def) })),
      };
    }
    default:
      return undefined;
  }
}

function summarize(data: WorkflowNodeData, ex?: BriefExample): { summary: string; details: string[]; needs?: string } {
  const c = (data.config ?? {}) as PresetConfig;
  const details: string[] = [];
  switch (data.kind) {
    case "start":
      return { summary: "Every customer enters the journey here.", details };
    case "end":
      return { summary: "The customer leaves the journey.", details };
    case "audience": {
      const cols = c.fields?.map((f) => f.name) ?? c.csvKeys ?? [];
      const phone = c.phoneField ?? c.phoneCol;
      const mode = c.audienceMode === "api" ? "pushed by API" : "from a CSV upload";
      if (cols.length) details.push(`Attributes: ${cols.join(", ")}`);
      if (phone) details.push(`Phone column: ${phone}`);
      return {
        summary: `Loads each customer ${mode} with ${cols.length || "their"} attribute${cols.length === 1 ? "" : "s"}; ${phone ?? "the phone column"} is the number every channel reaches.`,
        details,
        needs: "Pick your sender and confirm your data has these columns",
      };
    }
    case "aiTransform": {
      const ts = c.transforms ?? [];
      ts.forEach((t) => details.push(`${t.label ?? t.type}: ${t.input ? `${varFrom(t.input)} -> ` : "writes "}${t.output}`));
      return {
        summary: ts.length
          ? `Uses AI to derive ${ts.length} new variable${ts.length === 1 ? "" : "s"} (${ts.map((t) => t.output).join(", ")}) from each customer's data before routing.`
          : "Uses AI to derive extra variables from each customer's data before routing.",
        details,
      };
    }
    case "conditional": {
      const branches = c.branches ?? [];
      const vars = new Set<string>();
      branches.forEach((b) => {
        const conds = branchConditions(b);
        conds.forEach((x) => vars.add(x.variable));
        const joiner = b.logic === "OR" ? " or " : " and ";
        details.push(`${b.label}: ${conds.map((x) => ruleText(x.variable, x.op, x.value, x.value2)).join(joiner)}`);
      });
      details.push("Default / else: anyone who matches no branch");
      return {
        summary: `Routes each customer by ${[...vars].join(", ") || "a variable"} into ${branches.length} branch${branches.length === 1 ? "" : "es"}, with a default path for everyone else.`,
        details,
      };
    }
    case "abSplit": {
      const vs = c.splitVariants ?? [];
      vs.forEach((v) => details.push(`${v.label}: ${v.pct}% of traffic`));
      return {
        summary: `Splits traffic ${vs.map((v) => `${v.pct}% ${v.label}`).join(" / ")} to learn which variant converts better.`,
        details,
      };
    }
    case "delay": {
      const v = c.delayValue;
      const u = (c.delayUnit ?? "Hours").toLowerCase();
      return {
        summary: v != null ? `Waits ${v} ${u} before the next step, giving the customer time to act.` : "Waits before the next step.",
        details: v != null ? [`Wait: ${v} ${u}`] : [],
      };
    }
    case "whatsapp": {
      if (ex?.templateName) details.push(`Example template: ${ex.templateName}${ex.category ? ` (${ex.category})` : ""}`);
      if (ex?.buttons?.length) details.push(`Buttons: ${ex.buttons.join(", ")}`);
      if (ex?.variables?.length) details.push(`Personalised with ${ex.variables.map((v) => `${v.v} <- ${v.from}`).join(", ")}`);
      const intent = data.subtitle ? data.subtitle.replace(/^WhatsApp\s*·\s*/i, "").replace(/^Variant\s*·\s*/i, "") : "the message";
      return {
        summary: `Sends a WhatsApp template (${intent}) and branches on what the customer does: ${ex?.branchButtons?.length ? `taps ${ex.branchButtons.map((b) => `"${b}"`).join(" or ")}, ` : ""}replies, or doesn't respond.`,
        details,
        needs: `An approved WhatsApp template${ex?.category ? ` (${ex.category})` : ""}${ex?.branchButtons?.length ? ` with ${ex.branchButtons.length} tracked button${ex.branchButtons.length === 1 ? "" : "s"}` : ""}`,
      };
    }
    case "whatsappFreeform":
      return { summary: "Runs a WhatsApp Flow inside the open 24-hour window after the customer replies.", details, needs: "A ready WhatsApp Flow" };
    case "sms": {
      if (ex?.templateName) details.push(`Example DLT template: ${ex.templateName} (${ex.category})`);
      if (ex?.variables?.length) details.push(`Personalised with ${ex.variables.map((v) => `${v.v} <- ${v.from}`).join(", ")}`);
      return {
        summary: `Sends a DLT-registered SMS${ex?.category ? ` (${ex.category.toLowerCase()})` : ""} and branches on delivery: delivered, failed, or no report.`,
        details,
        needs: `A DLT-registered SMS template${ex?.category ? ` (${ex.category})` : ""} and its sender ID`,
      };
    }
    case "rcs": {
      if (ex?.templateName) details.push(`Example template: ${ex.templateName} (${ex.category})`);
      if (ex?.buttons?.length) details.push(`Suggestions: ${ex.buttons.join(", ")}`);
      return {
        summary: `Sends an RCS ${ex?.category === "Rich card" ? "rich card" : "message"} and branches on suggestion taps, delivery or failure.`,
        details,
        needs: "An approved RCS template on one of your RCS agents",
      };
    }
    case "voiceCall": {
      if (ex?.agent) details.push(`Example agent: ${ex.agent}`);
      if (c.callStart && c.callEnd) details.push(`Calling window: ${c.callStart} to ${c.callEnd}${c.timezone ? ` ${c.timezone}` : ""}`);
      if (c.maxAttempts) details.push(`Up to ${c.maxAttempts} attempt${c.maxAttempts === 1 ? "" : "s"}${c.retryInterval ? `, ${c.retryInterval} apart` : ""}`);
      return {
        summary: `An AI voice agent calls the customer${data.subtitle ? ` (${data.subtitle.toLowerCase()})` : ""}, then continues on success or failure.`,
        details,
        needs: "A live voice agent",
      };
    }
    case "aiChat": {
      if (ex?.agent) details.push(`Example agent: ${ex.agent}`);
      return {
        summary: "An AI chat agent takes over the live WhatsApp conversation once the customer replies.",
        details,
        needs: "A live chat agent",
      };
    }
    case "apiToolCall":
      return { summary: "Calls one of your APIs and branches on the result.", details, needs: "An API tool" };
    case "needsReview":
      return { summary: "Flags the customer for a human to follow up, then ends their journey.", details };
    case "adsCampaign":
      return { summary: "Listens for Click-to-WhatsApp ad leads.", details, needs: "An ad account and creative" };
    default:
      return { summary: data.subtitle ?? data.title, details };
  }
}

/** Audience attributes read anywhere downstream (conditions, mappings, delays). */
function attributesReferenced(nodes: Node<WorkflowNodeData>[], schema: string[]): string[] {
  const used = new Set<string>();
  const add = (s?: string) => {
    const k = varFrom(s);
    if (k && schema.includes(k)) used.add(k);
  };
  for (const n of nodes) {
    const c = (n.data.config ?? {}) as PresetConfig;
    (c.branches ?? []).forEach((b) => branchConditions(b).forEach((x) => add(x.variable)));
    [c.waVarMap, c.waHeaderVarMap, c.smsVarMap, c.rcsVarMap, c.voiceVarMap, c.chatVarMap, c.toolInputMap]
      .forEach((m) => (m ?? []).forEach((x) => add(x.def)));
    (c.transforms ?? []).forEach((t) => add(t.input));
  }
  const phone = schema.find((s) => s === "phone");
  if (phone) used.add(phone);
  return schema.filter((s) => used.has(s));
}

/* --------------------------------- Brief --------------------------------- */

export function describeJourney(
  graph: { nodes: Node<WorkflowNodeData>[]; edges: Edge[] },
  meta: BriefMeta,
): JourneyBrief {
  const ordered = flowOrder(graph.nodes, graph.edges);
  const nOf = new Map(ordered.map((n, i) => [n.id, i + 1] as const));
  const titleOf = new Map(ordered.map((n) => [n.id, n.data.title] as const));

  const steps: BriefStep[] = ordered.map((n, i) => {
    const ex = exampleFor(n.data);
    const { summary, details, needs } = summarize(n.data, ex);
    const outs = graph.edges.filter((e) => e.source === n.id);
    const declared = n.data.outputs ?? [];
    const outputs = declared.length
      ? declared.map((o) => {
        const e = outs.find((x) => x.sourceHandle === o.id);
        return { label: o.label, toN: e ? nOf.get(e.target) : undefined, toTitle: e ? titleOf.get(e.target) : undefined };
      })
      : outs.map((e) => ({ label: "Next", toN: nOf.get(e.target), toTitle: titleOf.get(e.target) }));
    return {
      n: i + 1,
      id: n.id,
      kind: n.data.kind,
      kindLabel: kindLabel(n.data.kind),
      serial: n.data.serial,
      title: n.data.title,
      summary,
      details,
      outputs,
      channel: channelOf(n.data.kind),
      needs,
      example: ex,
    };
  });

  const audienceNode = graph.nodes.find((n) => n.data.kind === "audience");
  const ac = (audienceNode?.data.config ?? {}) as PresetConfig;
  const fields = ac.fields?.map((f) => ({ name: f.name, type: f.type }))
    ?? (ac.csvKeys ?? []).map((k) => ({ name: k, type: "String" }));
  const schemaNames = fields.map((f) => f.name);

  const count = (k: NodeKind | NodeKind[]) =>
    graph.nodes.filter((n) => (Array.isArray(k) ? k.includes(n.data.kind) : n.data.kind === k)).length;
  const wa = count("whatsapp");
  const sms = count("sms");
  const rcs = count("rcs");
  const voice = count("voiceCall");
  const chat = count("aiChat");
  const flows = count("whatsappFreeform");
  const tools = count("apiToolCall");

  const channels: BriefChannel[] = [];
  if (wa || flows) channels.push("whatsapp");
  if (rcs) channels.push("rcs");
  if (sms) channels.push("sms");
  if (voice) channels.push("voice");
  if (chat) channels.push("chat");

  const attributesUsed = attributesReferenced(graph.nodes, schemaNames);
  const plural = (n: number, s: string) => `${s}${n === 1 ? "" : "s"}`;
  const setup: BriefSetupItem[] = [];
  setup.push({ id: "audience", label: "Select an audience source and confirm the phone column" });
  if (fields.length) setup.push({ id: "attributes", label: `Map ${fields.length} audience ${plural(fields.length, "attribute")} to your data model` });
  if (wa || flows) setup.push({ id: "sender", label: "Pick the WhatsApp sender (Business Manager and WABA)" });
  if (wa) setup.push({ id: "wa", label: `Bind WhatsApp ${plural(wa, "template")} (${wa})` });
  if (rcs) setup.push({ id: "rcs", label: `Bind RCS ${plural(rcs, "template")} (${rcs})` });
  if (sms) setup.push({ id: "sms", label: `Bind DLT SMS ${plural(sms, "template")} (${sms})` });
  if (voice) setup.push({ id: "voice", label: `Assign voice ${plural(voice, "agent")} (${voice})` });
  if (chat) setup.push({ id: "chat", label: `Assign chat ${plural(chat, "agent")} (${chat})` });
  if (flows) setup.push({ id: "flows", label: `Pick WhatsApp ${plural(flows, "Flow")} (${flows})` });
  if (tools) setup.push({ id: "tools", label: `Connect API ${plural(tools, "tool")} (${tools})` });

  return {
    name: meta.name,
    description: meta.description,
    whoFor: meta.whoFor,
    channels,
    audience: { fields, phoneField: ac.phoneField ?? ac.phoneCol, mode: ac.audienceMode },
    attributesUsed,
    setup,
    steps,
    counts: {
      nodes: graph.nodes.length,
      connections: graph.edges.length,
      messages: wa + sms + rcs,
      agents: voice + chat,
      conditions: count("conditional"),
      delays: count("delay"),
      splits: count("abSplit"),
    },
  };
}

/**
 * Brief for an Explore workflow, described from its published (fully
 * configured) graph so the example templates and agents are known even after
 * the merchant's copy has had them stripped.
 */
export function exampleBrief(exampleId: string): JourneyBrief | undefined {
  const ex = EXAMPLE_CAMPAIGNS[exampleId];
  if (!ex) return undefined;
  const item = exploreWorkflowFor(exampleId);
  return describeJourney(ex, {
    name: item?.title ?? ex.name,
    description: item?.description,
    whoFor: item ? WORKFLOW_WHO_FOR[item.id] : undefined,
  });
}

/**
 * The brief as plain text: the first message posted into Ask Pi when a
 * workflow lands as a draft, and the journey section of Ask Pi's context.
 */
export function briefToText(b: JourneyBrief): string {
  const L: string[] = [];
  L.push(`Journey: ${b.name}`);
  if (b.description) L.push(`Goal: ${b.description}`);
  if (b.whoFor) L.push(`Who it's for: ${b.whoFor}`);
  L.push(`Channels: ${b.channels.map((c) => CHANNEL_LABEL[c]).join(", ") || "none"}`);
  L.push("");
  L.push(`Setup before launch (${b.setup.length}):`);
  b.setup.forEach((s, i) => L.push(`${i + 1}. ${s.label}`));
  L.push("");
  L.push(`Audience schema (${b.audience.fields.length}): ${b.audience.fields.map((f) => `${f.name} (${f.type})`).join(", ")}`);
  if (b.audience.phoneField) L.push(`Phone column: ${b.audience.phoneField}`);
  if (b.attributesUsed.length) L.push(`Attributes the journey reads: ${b.attributesUsed.join(", ")}`);
  L.push("");
  L.push(`Steps in flow order (${b.steps.length}):`);
  for (const s of b.steps) {
    L.push(`${s.n}. ${s.title} [${s.kindLabel}${s.serial ? `, ${s.serial}` : ""}]: ${s.summary}`);
    s.details.forEach((d) => L.push(`   - ${d}`));
    if (s.example?.body) L.push(`   - Example copy: "${s.example.body.replace(/\s+/g, " ")}"`);
    if (s.needs) L.push(`   - Needs: ${s.needs}`);
    s.outputs.forEach((o) => L.push(`   - ${o.label} -> ${o.toN ? `${o.toN}. ${o.toTitle}` : "not connected"}`));
  }
  return L.join("\n");
}
