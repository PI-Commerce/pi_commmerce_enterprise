/**
 * Ask Pi's recommendations: rank the merchant's own templates and agents for a
 * node, map template variables to audience columns, draft new templates when
 * nothing fits, and build the node patch the merchant applies with one click.
 *
 * Ranking is explainable by design: every option carries the reasons it scored
 * (category, buttons that match the branches the node wires, intent, variables)
 * and a warning when applying it would change the journey's branches.
 */
import type { NodeOutput, PresetConfig, PresetVarMap, WorkflowNodeData } from "@/lib/campaign-types";
import type { BriefExample } from "@/lib/journey-brief";
import { getWaTemplates, resolveWaTemplate } from "@/lib/waba-templates-store";
import { getSmsTemplates, getSmsConfig } from "@/lib/sms-store";
import { getRcsTemplates, getRcsConfig } from "@/lib/rcs-store";
import type { WaTemplate } from "@/lib/waba-templates";
import type { SmsCategory, SmsTemplate } from "@/lib/sms-templates";
import type { RcsTemplate } from "@/lib/rcs-templates";
import { templatePlaceholders } from "@/lib/rcs-templates";
import { smsPlaceholders } from "@/lib/sms-templates";
import { allAgents, agentById } from "@/lib/rcs-config";
import { sendersForCategory } from "@/lib/sms-config";
import { voiceAgents, chatAgents, type AgentRecord } from "@/lib/agent-data";
import { whatsappOutputs, smsOutputs, rcsOutputs, completedOutput, isBranchableButton } from "@/lib/wa-outputs";
import { getWorkspaceSession } from "@/lib/waba-store";
import { PENDING_PREFIX } from "./checks";

/* --------------------------------- Text --------------------------------- */

const STOP = new Set("a an the and or to of for in on at your you is are it its this that with we our be by from as us now get here just all can will has have one tap voice chat call calls calling agent agents paytm customer customers role opening greet name".split(" "));

function words(text?: string): Set<string> {
  return new Set(
    (text ?? "")
      .toLowerCase()
      .replace(/\{\{[^}]+\}\}/g, " ")
      .replace(/[^a-z\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
}

function overlap(a?: string, b?: string): { score: number; shared: string[] } {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return { score: 0, shared: [] };
  const shared = [...A].filter((w) => B.has(w));
  return { score: shared.length / Math.min(A.size, B.size), shared };
}

const stem = (name?: string) => (name ?? "").toLowerCase().replace(/_v\d+$/, "").split(/[_\s]/)[0];

function waPlaceholders(text?: string): string[] {
  return Array.from(new Set((text?.match(/\{\{\s*\d+\s*\}\}/g) ?? []).map((s) => s.replace(/\s+/g, ""))));
}

export type Ranked<T> = {
  item: T;
  score: number;
  best?: boolean;
  reasons: string[];
  warning?: string;
};

function top<T>(list: Ranked<T>[], n = 3): Ranked<T>[] {
  const sorted = list.filter((r) => r.score > 0).sort((a, b) => b.score - a.score).slice(0, n);
  if (sorted[0]) sorted[0] = { ...sorted[0], best: true };
  return sorted;
}

/* ------------------------------- WhatsApp ------------------------------- */

/**
 * Approved templates on the journey's WABA, ranked for a WhatsApp node.
 * `wiredButtons` is how many button branches the node currently wires onward.
 */
export function rankWaTemplates(opts: {
  example?: BriefExample;
  wabaId?: string;
  wiredButtons: number;
}): Ranked<WaTemplate>[] {
  const { example, wabaId, wiredButtons } = opts;
  const pool = getWaTemplates().filter((t) => t.status === "Approved" && (!wabaId || t.wabaId === wabaId));
  const exampleBranches = (example?.branchButtons ?? []).map((b) => b.toLowerCase());
  const ranked = pool.map((t): Ranked<WaTemplate> => {
    const reasons: string[] = [];
    let score = 0;
    let warning: string | undefined;
    if (example?.category) {
      if (t.category === example.category) { score += 3; reasons.push(t.category); }
      else score -= 2;
    }
    const branches = (t.buttons ?? []).filter(isBranchableButton);
    if (branches.length === wiredButtons) {
      score += 3;
      if (wiredButtons) reasons.push(`${wiredButtons} tracked button${wiredButtons === 1 ? "" : "s"}, matching this step's branches`);
      else reasons.push("No button branches, like this step");
    } else if (branches.length < wiredButtons) {
      score -= 2;
      warning = `Has ${branches.length} tracked button${branches.length === 1 ? "" : "s"}; this step wires ${wiredButtons}. The extra branch would be removed.`;
    } else {
      score -= 1;
      warning = `Adds ${branches.length - wiredButtons} button branch${branches.length - wiredButtons === 1 ? "" : "es"} you'd need to wire.`;
    }
    const labelHits = branches.filter((b) => exampleBranches.includes(b.text.toLowerCase())).map((b) => `"${b.text}"`);
    if (labelHits.length) { score += labelHits.length; reasons.push(`Button ${labelHits.join(", ")}`); }
    const ov = overlap(example?.body, t.body);
    if (ov.score > 0) {
      score += ov.score * 6;
      if (ov.shared.length) reasons.push(`Same intent (${ov.shared.slice(0, 3).join(", ")})`);
    }
    if (example?.templateName && stem(t.name) === stem(example.templateName)) score += 2;
    const vars = waPlaceholders(t.body).length;
    if (example?.body && vars === waPlaceholders(example.body).length) score += 0.5;
    return { item: t, score, reasons, warning };
  });
  return top(ranked);
}

/** Phone numbers under a WABA (first one is the default sender). */
export function wabaPhones(wabaId?: string) {
  const session = getWorkspaceSession();
  return session?.wabas.find((w) => w.id === wabaId)?.phones ?? [];
}

/* ---------------------------------- SMS --------------------------------- */

export function rankSmsTemplates(example?: BriefExample): Ranked<SmsTemplate>[] {
  const ranked = getSmsTemplates().map((t): Ranked<SmsTemplate> => {
    const reasons: string[] = [];
    let score = 0;
    if (example?.category) {
      if (t.category === example.category) { score += 3; reasons.push(t.category); }
      else score -= 2;
    }
    // Names carry intent too (and are the only signal for non-Latin copy).
    const ov = overlap(`${example?.body ?? ""} ${(example?.templateName ?? "").replace(/_/g, " ")}`, `${t.content} ${t.name.replace(/_/g, " ")}`);
    if (ov.score > 0) { score += ov.score * 6; if (ov.shared.length) reasons.push(`Same intent (${ov.shared.slice(0, 3).join(", ")})`); }
    if (example?.body && t.content === example.body) score += 3;
    reasons.push(`Sender ${t.senderId}`);
    return { item: t, score, reasons };
  });
  return top(ranked);
}

/* ---------------------------------- RCS --------------------------------- */

export function rankRcsTemplates(example?: BriefExample, wiredButtons = 0): Ranked<RcsTemplate>[] {
  const cfg = getRcsConfig();
  const ranked = getRcsTemplates()
    .filter((t) => t.approvalStatus === "Approved")
    .map((t): Ranked<RcsTemplate> => {
      const reasons: string[] = [];
      let score = 1;
      let warning: string | undefined;
      const type = t.type === "RICH_CARD" ? "Rich card" : "Text";
      if (example?.category === type) { score += 2; reasons.push(type); }
      if (t.buttons.length === wiredButtons) { score += 2; if (wiredButtons) reasons.push(`${wiredButtons} suggestion${wiredButtons === 1 ? "" : "s"}, matching this step's branches`); }
      else warning = `Has ${t.buttons.length} suggestion${t.buttons.length === 1 ? "" : "s"}; this step wires ${wiredButtons}.`;
      const ov = overlap(example?.body, t.body);
      if (ov.score > 0) { score += ov.score * 6; if (ov.shared.length) reasons.push(`Same intent (${ov.shared.slice(0, 3).join(", ")})`); }
      const agent = agentById(cfg, t.agentId);
      if (agent) reasons.push(`Agent ${agent.name}`);
      return { item: t, score, reasons, warning };
    });
  return top(ranked);
}

/* --------------------------------- Agents -------------------------------- */

export function rankAgents(type: "voice" | "chat", example?: BriefExample): Ranked<AgentRecord>[] {
  const pool = type === "voice" ? voiceAgents() : chatAgents();
  const ranked = pool.map((a): Ranked<AgentRecord> => {
    const reasons: string[] = [];
    let score = 1;
    if (a.status === "live") { score += 1; reasons.push("Live"); } else score -= 0.5;
    if (example?.agent && a.name === example.agent) { score += 2; reasons.push("Same agent role as the original"); }
    const ov = overlap(example?.agentPurpose ?? example?.agent?.replace(/_/g, " "), `${a.name.replace(/_/g, " ")} ${a.masterPrompt}`);
    if (ov.score > 0) { score += ov.score * 4; if (ov.shared.length) reasons.push(`Built for ${ov.shared.slice(0, 2).join(", ")}`); }
    if (a.tools.length) reasons.push(`${a.tools.length} tool${a.tools.length === 1 ? "" : "s"}`);
    return { item: a, score, reasons };
  });
  return top(ranked);
}

/* ---------------------------- Variable mapping --------------------------- */

export type SuggestedMap = PresetVarMap & { hint?: string; ok: boolean };

const NAMED_GUESS: [RegExp, string[]][] = [
  [/^(name|first_?name|customer_?name)$/, ["first_name", "name"]],
  [/phone|mobile/, ["phone"]],
  [/amount|due|premium|value/, ["amount_due", "amount", "premium", "cart_value"]],
  [/order_?id/, ["order_id"]],
  [/loan/, ["loan_id"]],
  [/policy/, ["policy_no"]],
  [/points/, ["points"]],
  [/tier/, ["tier", "fcc_tier"]],
  [/date|expiry/, ["expiry_date", "due_date"]],
  [/(link|url)/, ["reorder_url", "payment_link", "link"]],
  [/category|product/, ["fav_category", "product", "last_item"]],
];

/** What an unmapped placeholder probably means, from the words around it. */
export function describePlaceholder(body: string, v: string): string | undefined {
  const i = body.indexOf(v);
  if (i === -1) return undefined;
  const after = body.slice(i + v.length, i + v.length + 4);
  const before = body.slice(Math.max(0, i - 14), i).toLowerCase();
  if (after.startsWith("%")) return "discount percentage";
  if (/(rs\.?|₹|inr)\s*$/.test(before)) return "amount";
  if (/(ends|by|before|on|until|expires|valid till)\s*$/.test(before)) return "date";
  if (/(hi|hello|dear|hey)\s*$/.test(before) || i === 0) return "customer name";
  if (/(order|ref)\s*#?\s*$/.test(before)) return "order ID";
  return undefined;
}

/**
 * Map each placeholder to an audience column: the original mapping when the
 * column exists, else a name match, else left for the merchant (a fixed value).
 */
export function suggestMapping(opts: {
  placeholders: string[];
  body: string;
  example?: BriefExample;
  schema: string[];
  saved?: PresetVarMap[];
}): SuggestedMap[] {
  const { placeholders, body, example, schema, saved } = opts;
  const has = (c: string) => schema.includes(c);
  return placeholders.map((v) => {
    const keep = saved?.find((m) => m.v === v && m.def?.trim());
    if (keep) return { ...keep, ok: true };
    const ex = example?.variables?.find((x) => x.v === v);
    if (ex && has(ex.from)) return { v, def: `contact.${ex.from}`, mode: "variable", ok: true };
    const hint = describePlaceholder(body, v);
    const key = v.replace(/[{}\s]/g, "").toLowerCase();
    const probe = /^\d+$/.test(key) ? (hint === "customer name" ? "first_name" : "") : key;
    if (probe) {
      for (const [re, cols] of NAMED_GUESS) {
        if (re.test(probe)) {
          const col = cols.find(has);
          if (col) return { v, def: `contact.${col}`, mode: "variable", ok: true, hint };
        }
      }
      if (has(probe)) return { v, def: `contact.${probe}`, mode: "variable", ok: true, hint };
    }
    return { v, def: "", mode: "constant", ok: false, hint };
  });
}

/* --------------------------------- Drafts -------------------------------- */

const today = () => new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

function nextName(base: string, taken: string[]): string {
  const root = base.replace(/_v\d+$/, "");
  for (let v = 2; v < 50; v++) {
    const name = `${root}_v${v}`;
    if (!taken.includes(name)) return name;
  }
  return `${root}_${Date.now().toString(36)}`;
}

/** A WhatsApp draft modelled on the example: same category and buttons, so the branches keep working. */
export function draftWaTemplate(example: BriefExample | undefined, wabaId: string | undefined, fallbackBody: string): WaTemplate {
  const src = resolveWaTemplate(example?.templateName);
  const taken = getWaTemplates().filter((t) => t.wabaId === wabaId).map((t) => t.name);
  return {
    id: `wa_pi_${Date.now().toString(36)}`,
    name: nextName(src?.name ?? example?.templateName ?? "journey_message", taken),
    category: src?.category ?? (example?.category as WaTemplate["category"]) ?? "Marketing",
    language: src?.language ?? "en",
    format: "TEXT",
    status: "Draft",
    createdAt: today(),
    body: src?.body ?? example?.body ?? fallbackBody,
    footer: src?.footer ?? (src?.category === "Marketing" ? "Reply STOP to opt out" : undefined),
    buttons: src?.buttons ? structuredClone(src.buttons) : undefined,
    wabaId,
  };
}

export function draftSmsTemplate(example: BriefExample | undefined, fallbackBody: string): SmsTemplate {
  const cfg = getSmsConfig();
  const category = (example?.category as SmsCategory) ?? "Transactional";
  const sender = sendersForCategory(cfg, category)[0];
  const pe = cfg.principalEntities.find((p) => p.senderIds.some((s) => s.id === sender?.id)) ?? cfg.principalEntities[0];
  const taken = getSmsTemplates().map((t) => t.name);
  return {
    id: "",
    name: nextName(example?.templateName ?? "journey_sms", taken),
    smsType: "Text",
    category,
    peId: pe?.id ?? "",
    senderId: sender?.id ?? "",
    content: example?.body ?? fallbackBody,
    createdAt: today(),
  };
}

export function draftRcsTemplate(example: BriefExample | undefined, fallbackBody: string): RcsTemplate {
  const cfg = getRcsConfig();
  const src = getRcsTemplates().find((t) => t.name === example?.templateName);
  const agent = (src && agentById(cfg, src.agentId)) ?? allAgents(cfg).find((a) => a.type === "Promotional") ?? allAgents(cfg)[0];
  const taken = getRcsTemplates().map((t) => t.name);
  return {
    id: `rcs_pi_${Date.now().toString(36)}`,
    name: nextName(src?.name ?? example?.templateName ?? "journey_rcs", taken),
    agentId: agent?.id ?? "",
    type: src?.type ?? "TEXT",
    approvalStatus: "Pending",
    body: src?.body ?? example?.body ?? fallbackBody,
    title: src?.title,
    media: src?.media ? structuredClone(src.media) : undefined,
    buttons: src?.buttons ? structuredClone(src.buttons) : [],
    createdAt: today(),
  };
}

/* ------------------------------ Node patches ----------------------------- */

const unmappedCount = (m: PresetVarMap[]) => m.filter((x) => !x.def?.trim()).length;

/** Bind a WhatsApp template (plus sender phone and variable map) to a node. */
export function waPatch(cfg: PresetConfig | undefined, t: WaTemplate, map: PresetVarMap[], wabaId?: string): Partial<WorkflowNodeData> {
  const phones = wabaPhones(wabaId ?? t.wabaId);
  const phone = phones.find((p) => p.id === cfg?.waPhoneNumberId) ?? phones[0];
  const media = t.format !== "TEXT" && t.headerMedia ? { v: "media_url", def: t.headerMedia.url, mode: "constant" as const } : undefined;
  const mediaMissing = t.format !== "TEXT" && !media;
  const config: PresetConfig = {
    ...cfg,
    waMode: "template",
    waTemplate: t.id,
    waPhoneNumberId: phone?.id,
    waNumber: phone ? `${phone.display} · ${phone.displayName}` : undefined,
    waVarMap: map.map(({ v, def, mode }) => ({ v, def, mode })),
    ...(media ? { waMediaUrl: media } : {}),
  };
  delete (config as Record<string, unknown>).piPendingTemplate;
  const n = unmappedCount(map);
  const err = !phone ? "Select a connected WhatsApp number"
    : mediaMissing ? `Map the ${t.format.toLowerCase()} URL for this template's header`
    : n ? `Map ${n} template variable${n === 1 ? "" : "s"}`
    : undefined;
  return { config, outputs: whatsappOutputs(t), valid: !err, error: err };
}

export function smsPatch(cfg: PresetConfig | undefined, t: SmsTemplate, map: PresetVarMap[]): Partial<WorkflowNodeData> {
  const n = unmappedCount(map);
  const config: PresetConfig = {
    ...cfg,
    smsTemplateId: t.id,
    smsCategory: t.category,
    senderId: t.senderId,
    peId: t.peId,
    smsVarMap: map.map(({ v, def, mode }) => ({ v, def, mode })),
  };
  delete (config as Record<string, unknown>).piPendingTemplate;
  return { config, outputs: smsOutputs(), valid: n === 0, error: n ? `Map ${n} template variable${n === 1 ? "" : "s"}` : undefined };
}

export function rcsPatch(cfg: PresetConfig | undefined, t: RcsTemplate, map: PresetVarMap[]): Partial<WorkflowNodeData> {
  const n = unmappedCount(map);
  const config: PresetConfig = {
    ...cfg,
    rcsTemplateId: t.id,
    rcsAgentId: t.agentId,
    rcsAgentType: agentById(getRcsConfig(), t.agentId)?.type,
    rcsVarMap: map.map(({ v, def, mode }) => ({ v, def, mode })),
  };
  delete (config as Record<string, unknown>).piPendingTemplate;
  return { config, outputs: rcsOutputs(t), valid: n === 0, error: n ? `Map ${n} template variable${n === 1 ? "" : "s"}` : undefined };
}

const AGENT_DEFAULT_MAP: PresetVarMap[] = [
  { v: "{{name}}", def: "contact.first_name" },
  { v: "{{phone}}", def: "contact.phone" },
];

export function voicePatch(cfg: PresetConfig | undefined, a: AgentRecord): Partial<WorkflowNodeData> {
  return {
    config: { ...cfg, agent: a.name, voiceVarMap: cfg?.voiceVarMap ?? AGENT_DEFAULT_MAP },
    outputs: completedOutput(),
    valid: true,
    error: undefined,
  };
}

export function chatPatch(cfg: PresetConfig | undefined, a: AgentRecord): Partial<WorkflowNodeData> {
  return {
    config: { ...cfg, chatAgent: a.name, chatVarMap: cfg?.chatVarMap ?? AGENT_DEFAULT_MAP },
    valid: true,
    error: undefined,
  };
}

/** Pin the journey's WhatsApp sender on the Audience node. */
export function senderPatch(cfg: PresetConfig | undefined, bmId: string, wabaId: string): Partial<WorkflowNodeData> {
  const fields = cfg?.fields?.map((f) => f.name) ?? cfg?.csvKeys ?? [];
  const phone = cfg?.phoneField ?? cfg?.phoneCol;
  const ok = fields.length > 0 && !!phone && fields.includes(phone);
  return {
    config: { ...cfg, audienceBmId: bmId, audienceWabaId: wabaId },
    valid: ok,
    error: ok ? undefined : !phone ? "Select the phone number field" : "Phone field is not in the current schema",
  };
}

/** Hold a node while its new template is reviewed. */
export function pendingPatch(cfg: PresetConfig | undefined, templateId: string, name: string, outputs?: NodeOutput[]): Partial<WorkflowNodeData> {
  return {
    config: { ...cfg, piPendingTemplate: templateId } as PresetConfig,
    ...(outputs ? { outputs } : {}),
    valid: false,
    error: `${PENDING_PREFIX}: ${name}`,
  };
}

/** Placeholders for any channel's template text. */
export function placeholdersFor(channel: "whatsapp" | "sms" | "rcs", t: WaTemplate | SmsTemplate | RcsTemplate): string[] {
  if (channel === "whatsapp") return waPlaceholders((t as WaTemplate).body);
  if (channel === "sms") return smsPlaceholders((t as SmsTemplate).content);
  return templatePlaceholders(t as RcsTemplate);
}
