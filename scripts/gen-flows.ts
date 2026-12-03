/**
 * Generates docs/templates-epic/flows/** from the live seed data, so the flow
 * docs attached to Jira always match what the code ships. Run from the repo root:
 *   npx esbuild scripts/gen-flows.ts --bundle --platform=node --format=esm --tsconfig=tsconfig.json --outfile=/tmp/gen-flows.mjs && node /tmp/gen-flows.mjs docs/templates-epic/flows
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { EXPLORE_ITEMS, COLLECTION_LABEL, type ExploreItem } from "@/lib/studio-explore";
import { EXAMPLE_CAMPAIGNS } from "@/lib/campaign-examples";
import { getAgentTemplate } from "@/lib/agent-data";
import { resolveWaTemplate } from "@/lib/wa-outputs";
import { getRcsTemplates } from "@/lib/rcs-store";
import { getSmsTemplates } from "@/lib/sms-store";
import { waSlotFor, rcsSlotFor, formatMb } from "@/lib/media-specs";
import { getTool } from "@/lib/tool-registry";
import type { WaTemplate } from "@/lib/waba-templates";
import type { RcsTemplate } from "@/lib/rcs-templates";

const OUT = path.resolve(process.argv[2] ?? "docs/templates-epic/flows");

/** House format: prose has no em / en dashes. Template text stays verbatim in code blocks. */
const prose = (s?: string) => (s ?? "").replace(/\s*[—–]\s*/g, " - ").replace(/\s+/g, " ").trim();
const slug = (s: string) => s.replace(/[^a-z0-9_]+/gi, "-").toLowerCase();
const code = (s: string, lang = "text") => "```" + lang + "\n" + s + "\n```";
const mmd = (s: string) => prose(s).replace(/"/g, "'").replace(/[[\]{}()<>]/g, " ");

function write(rel: string, body: string) {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body.trimEnd() + "\n");
}

const HOW_TO_USE = `> Common to every merchant: this starting point is part of the curated Explore catalog (Templates -> Explore). It is read-only in Explore; "Use this" / "Add workflow" always produces the merchant's own copy and never mutates this source.`;

/* ------------------------------- WhatsApp ------------------------------- */

function waBlock(t: WaTemplate): string {
  const lines: string[] = [];
  lines.push(`| Field | Value |`, `|---|---|`);
  lines.push(`| Template name | \`${t.name}\` |`, `| Category | ${t.category} |`, `| Language | ${t.language} |`, `| Header format | ${t.format} |`);
  lines.push("");
  if (t.format === "TEXT" && t.header) lines.push("Header (text, max 60 characters, at most 1 variable):", code(t.header), "");
  if (t.format !== "TEXT") {
    const s = waSlotFor(t.format);
    lines.push(`Header media slot: ${s.label}. ${s.exts.map((e) => e.toUpperCase()).join(", ")}, up to ${formatMb(s.maxBytes)}${s.aspect ? `, ${s.aspect} recommended` : ""}. The merchant picks or generates it from Templates -> Assets when using this template.`, "");
  }
  lines.push("Body (max 1,024 characters; must not start or end with a variable):", code(t.body), "");
  if (t.footer) lines.push("Footer (max 60 characters, no variables):", code(t.footer), "");
  const btns = t.buttons ?? [];
  if (btns.length) {
    lines.push("Buttons:", "", "| # | Type | Text | Value | Click tracking |", "|---|---|---|---|---|");
    btns.forEach((b, i) => lines.push(`| ${i + 1} | ${b.type} | ${prose(b.text)} | ${b.url ? `\`${b.url}${b.urlType === "Dynamic" ? (b.urlSuffix ?? "{{1}}") : ""}\`` : b.phone ? `${b.dialCode ?? ""} ${b.phone}` : "-"} | ${b.type === "URL" ? (b.clickTracking === false ? "Off" : "On") : "-"} |`));
    lines.push("");
  }
  const vars = [...new Set([...(t.header ?? "").matchAll(/\{\{\d+\}\}/g), ...t.body.matchAll(/\{\{\d+\}\}/g)].map((m) => m[0]))];
  if (vars.length) lines.push(`Variables: ${vars.map((v) => `\`${v}\``).join(", ")} (positional; a sample value per variable is required for Meta review).`);
  return lines.join("\n");
}

function rcsBlock(t: RcsTemplate): string {
  const lines: string[] = [];
  lines.push(`| Field | Value |`, `|---|---|`);
  lines.push(`| Template name | \`${t.name}\` |`, `| Type | ${t.type === "RICH_CARD" ? "Rich card" : "Text"} |`, `| Agent | \`${t.agentId}\` |`);
  lines.push("");
  if (t.type === "RICH_CARD") {
    if (t.title) lines.push("Card title (max 200 characters):", code(t.title), "");
    if (t.media) {
      const s = rcsSlotFor("JIO", t.media.mediaType);
      lines.push(`Card media: ${t.media.mediaType.toLowerCase()}, ${t.media.orientation.toLowerCase()}${t.media.height ? `, height ${t.media.height.toLowerCase()}` : ""}. Sample: \`${t.media.url ?? t.media.fileName ?? "-"}\`. Provider caps apply (JIO / Netcore-VI: ${s.exts.map((e) => e.toUpperCase()).join(", ")}, up to ${formatMb(s.maxBytes)}).`, "");
    }
  }
  lines.push(`${t.type === "RICH_CARD" ? "Card description (max 2,000 characters)" : "Body (max 3,072 characters)"}:`, code(t.body), "");
  const btns = t.buttons ?? [];
  if (btns.length) {
    lines.push("Suggestions (max 4 per card, label max 25 characters):", "", "| # | Type | Label | Value |", "|---|---|---|---|");
    btns.forEach((b, i) => lines.push(`| ${i + 1} | ${b.type} | ${prose(b.text)} | ${b.url ? `\`${b.url}\`` : b.phone ?? "-"} |`));
    lines.push("");
  }
  const vars = [...new Set([...(t.title ?? "").matchAll(/\{\{\s*([\w.]+)\s*\}\}/g), ...t.body.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]))];
  if (vars.length) lines.push(`Variables: ${vars.map((v) => `\`{{${v}}}\``).join(", ")} (named).`);
  return lines.join("\n");
}

/* ------------------------------- Workflows ------------------------------- */

type AnyNode = { id: string; data: { kind: string; title: string; subtitle?: string; description?: string; config?: Record<string, unknown>; outputs?: { id: string; label: string }[] } };
type AnyEdge = { source: string; target: string; sourceHandle?: string | null; label?: unknown };

function orderNodes(nodes: AnyNode[], edges: AnyEdge[]): AnyNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const start = nodes.find((n) => n.data.kind === "start") ?? nodes[0];
  const seen = new Set<string>();
  const out: AnyNode[] = [];
  const queue = start ? [start.id] : [];
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id) || !byId.has(id)) continue;
    seen.add(id);
    out.push(byId.get(id)!);
    for (const e of edges.filter((x) => x.source === id)) queue.push(e.target);
  }
  for (const n of nodes) if (!seen.has(n.id)) out.push(n);
  return out;
}

function configLines(n: AnyNode, refs: { wa: Set<string>; rcs: Set<string>; sms: Set<string>; agents: Set<string> }): string[] {
  const c = (n.data.config ?? {}) as Record<string, unknown>;
  const out: string[] = [];
  const show = (label: string, v: unknown) => { if (v !== undefined && v !== "" && v !== null) out.push(`- ${label}: ${typeof v === "string" ? prose(v) : JSON.stringify(v)}`); };
  const mapLine = (label: string, m: unknown) => {
    if (!Array.isArray(m) || !m.length) return;
    out.push(`- ${label}: ${m.map((x: { v?: string; def?: string; mode?: string }) => `\`${x.v}\` <- ${x.mode === "constant" ? `"${x.def}"` : `\`${x.def || "(unmapped)"}\``}`).join(", ")}`);
  };
  switch (n.data.kind) {
    case "audience":
      show("Source", c.audienceMode); show("File", c.fileName); show("Primary key", c.primaryKey); show("Phone column", c.phoneCol);
      if (Array.isArray(c.csvKeys)) out.push(`- Columns: ${(c.csvKeys as string[]).map((k) => `\`${k}\``).join(", ")}`);
      if (Array.isArray(c.fields)) out.push(`- Payload fields: ${(c.fields as { key?: string; name?: string }[]).map((f) => `\`${f.key ?? f.name}\``).join(", ")}`);
      break;
    case "whatsapp": {
      const id = (c.waTemplate as string) ?? "";
      if (id) { refs.wa.add(id); const t = resolveWaTemplate(id); show("Template", t ? `${t.name} (${t.category}, ${t.format})` : id); }
      show("Mode", c.waMode); mapLine("Body variables", c.waVarMap); mapLine("Header variables", c.waHeaderVarMap);
      if (c.waMediaUrl) mapLine("Header media URL", [c.waMediaUrl]);
      show("Reply window (hours)", c.waTimeoutHours); show("Freeform workflow", c.ffWorkflowId);
      break;
    }
    case "rcs": {
      const id = (c.rcsTemplate ?? c.rcsTemplateId ?? c.templateId) as string | undefined;
      if (id) { refs.rcs.add(id); const t = getRcsTemplates().find((x) => x.id === id || x.name === id); show("Template", t ? `${t.name} (${t.type})` : id); }
      mapLine("Variables", c.rcsVarMap);
      break;
    }
    case "sms": {
      const id = (c.smsTemplate ?? c.smsTemplateId ?? c.templateId) as string | undefined;
      if (id) { refs.sms.add(id); const t = getSmsTemplates().find((x) => x.id === id || x.name === id); show("Template", t ? `${t.name} (${t.category}, sender ${t.senderId})` : id); }
      mapLine("Variables", c.smsVarMap);
      break;
    }
    case "voice": case "voiceCall": case "chat": case "chatAgent": case "agent":
      if (c.agent) { refs.agents.add(String(c.agent)); show("Agent", c.agent); }
      show("Agent version", c.agentVersion); mapLine("Input variables", c.voiceVarMap);
      show("Calling window", c.callStart && c.callEnd ? `${c.callStart} to ${c.callEnd} ${c.timezone ?? ""}` : undefined);
      show("Max attempts", c.maxAttempts); show("Retry interval", c.retryInterval);
      break;
    case "delay":
      show("Wait", c.delayValue !== undefined ? `${c.delayValue} ${String(c.delayUnit ?? "").toLowerCase()}` : (c.delay ?? c.duration));
      if (c.delayMode) show("Mode", c.delayMode);
      break;
    case "conditional":
      if (Array.isArray(c.branches)) {
        for (const b of c.branches as { label?: string; variable?: string; op?: string; value?: string; value2?: string; conditions?: { variable?: string; op?: string; value?: string; value2?: string }[]; match?: string }[]) {
          const conds = b.conditions?.length ? b.conditions : [b];
          const text = conds.map((x) => `\`${x.variable ?? "?"}\` ${x.op ?? "is"}${x.value !== undefined ? ` ${x.value}` : ""}${x.value2 !== undefined ? ` and ${x.value2}` : ""}`).join(b.match === "any" ? " OR " : " AND ");
          out.push(`- Branch "${prose(b.label ?? "")}": ${prose(text)}`);
        }
        out.push("- Default / else: anything that matches no branch");
      }
      break;
    case "abSplit": {
      const v = (c.splitVariants ?? c.abVariants) as { label?: string; pct?: number }[] | undefined;
      if (Array.isArray(v) && v.length) out.push(`- Variants: ${v.map((x) => `${prose(x.label)} ${x.pct}%`).join(", ")}`);
      else if (n.data.outputs?.length) out.push(`- Variants: ${n.data.outputs.map((o) => prose(o.label)).join(", ")} (random split)`);
      break;
    }
    case "split": case "ab":
      if (Array.isArray(c.splitVariants)) out.push(`- Variants: ${(c.splitVariants as { label?: string; pct?: number }[]).map((v) => `${v.label} ${v.pct}%`).join(", ")}`);
      break;
    case "apiToolCall": case "tool": {
      const tid = (c.tool ?? c.toolId) as string | undefined;
      if (tid) { const t = getTool(tid); show("Tool", t ? `${t.name ?? tid}` : tid); }
      mapLine("Tool inputs", c.toolInputMap);
      break;
    }
    default: {
      for (const [k, v] of Object.entries(c)) {
        if (["csvPreview", "preset"].includes(k)) continue;
        if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") show(k, v);
      }
    }
  }
  return out;
}

function workflowDoc(item: ExploreItem): string {
  const ex = item.workflowExampleId ? EXAMPLE_CAMPAIGNS[item.workflowExampleId] : undefined;
  if (!ex) return `# Workflow: ${prose(item.title)}\n\nExample graph \`${item.workflowExampleId}\` not found.`;
  const nodes = ex.nodes as unknown as AnyNode[];
  const edges = ex.edges as unknown as AnyEdge[];
  const ordered = orderNodes(nodes, edges);
  const idx = new Map(ordered.map((n, i) => [n.id, i + 1]));
  const refs = { wa: new Set<string>(), rcs: new Set<string>(), sms: new Set<string>(), agents: new Set<string>() };
  const outLabel = (e: AnyEdge) => {
    const src = nodes.find((n) => n.id === e.source);
    const o = src?.data.outputs?.find((x) => x.id === e.sourceHandle);
    return prose(o?.label ?? (typeof e.label === "string" ? e.label : "") ?? "") || "next";
  };

  const parts: string[] = [];
  parts.push(`# Workflow: ${prose(item.title)}`, "", HOW_TO_USE, "");
  parts.push("| Field | Value |", "|---|---|");
  parts.push(`| Explore id | \`${item.id}\` |`, `| Example graph id | \`${item.workflowExampleId}\` |`, `| Campaign name on clone | ${prose(ex.name)} |`);
  parts.push(`| Collections | ${item.collections.map((c) => COLLECTION_LABEL[c]).join(", ")} |`, `| Tags | ${item.tags.join(", ")} |`, `| Graph size | ${nodes.length} nodes, ${edges.length} edges |`, "");
  parts.push("## Purpose", "", prose(item.description), "");
  parts.push("## Flow at a glance", "", "```mermaid", "flowchart LR");
  for (const n of ordered) parts.push(`  n${idx.get(n.id)}["${idx.get(n.id)}. ${mmd(n.data.title)} (${n.data.kind})"]`);
  for (const e of edges) if (idx.has(e.source) && idx.has(e.target)) parts.push(`  n${idx.get(e.source)} -- "${mmd(outLabel(e))}" --> n${idx.get(e.target)}`);
  parts.push("```", "");
  parts.push("## Nodes in flow order", "");
  for (const n of ordered) {
    parts.push(`### ${idx.get(n.id)}. ${prose(n.data.title)}`, "");
    parts.push(`- Kind: \`${n.data.kind}\`${n.data.description ? ` (${prose(n.data.description)})` : ""}`);
    if (n.data.subtitle) parts.push(`- Subtitle: ${prose(n.data.subtitle)}`);
    parts.push(...configLines(n, refs));
    if (n.data.outputs?.length) parts.push(`- Outputs: ${n.data.outputs.map((o) => prose(o.label)).join(", ")}`);
    parts.push("");
  }
  parts.push("## Edges", "", "| From | Branch / output | To |", "|---|---|---|");
  for (const e of edges) {
    const a = nodes.find((n) => n.id === e.source); const b = nodes.find((n) => n.id === e.target);
    parts.push(`| ${idx.get(e.source)}. ${prose(a?.data.title)} | ${outLabel(e)} | ${idx.get(e.target)}. ${prose(b?.data.title)} |`);
  }
  parts.push("");
  if (refs.wa.size || refs.rcs.size || refs.sms.size) {
    parts.push("## Channel templates used", "");
    for (const id of refs.wa) { const t = resolveWaTemplate(id); if (t) parts.push(`### WhatsApp: ${t.name}`, "", waBlock(t), ""); }
    for (const id of refs.rcs) { const t = getRcsTemplates().find((x) => x.id === id || x.name === id); if (t) parts.push(`### RCS: ${t.name}`, "", rcsBlock(t), ""); }
    for (const id of refs.sms) {
      const t = getSmsTemplates().find((x) => x.id === id || x.name === id);
      if (t) parts.push(`### SMS: ${t.name}`, "", `| Field | Value |`, `|---|---|`, `| DLT template id | \`${t.id}\` |`, `| Category | ${t.category} |`, `| Sender | ${t.senderId} |`, `| PE id | \`${t.peId}\` |`, "", code(t.content), "");
    }
  }
  if (refs.agents.size) parts.push("## Agents used", "", ...[...refs.agents].map((a) => `- \`${a}\``), "");
  parts.push("## Build notes", "");
  parts.push("- Seeded, read-only catalog graph. \"Add workflow\" clones it into a new campaign in Draft status (same nodes, edges, configs and outputs) and opens the campaign builder on it. The source graph is never mutated.");
  parts.push("- Every channel template referenced must exist in the shared template stores (WhatsApp templates are WABA-scoped and Approved-only in the WhatsApp node).");
  parts.push("- Node outputs are derived, not hand-authored: WhatsApp branches come from branchable template buttons plus reply / timeout; RCS from every button plus delivered / failed / timeout.");
  return parts.join("\n");
}

/* ------------------------------- Agents ------------------------------- */

function agentDoc(item: ExploreItem): string {
  const a = item.agent ? getAgentTemplate(item.agent.agentType, item.agent.templateId) : undefined;
  const parts: string[] = [`# Agent: ${prose(item.title)}`, "", HOW_TO_USE, ""];
  parts.push("| Field | Value |", "|---|---|", `| Explore id | \`${item.id}\` |`, `| Agent type | ${item.agent?.agentType} |`, `| Template id | \`${item.agent?.templateId}\` |`);
  parts.push(`| Collections | ${item.collections.map((c) => COLLECTION_LABEL[c]).join(", ")} |`, `| Tags | ${item.tags.join(", ")} |`, "");
  parts.push("## Purpose", "", prose(a?.description ?? item.description), "");
  if (!a) return parts.join("\n");
  const r = a.record as unknown as Record<string, unknown>;
  const tools = (r.tools as string[] | undefined) ?? [];
  if (tools.length) {
    parts.push("## Tools", "", "| Tool id | Name | What it does |", "|---|---|---|");
    for (const id of tools) { const t = getTool(id) as { name?: string; description?: string } | undefined; parts.push(`| \`${id}\` | ${prose(t?.name ?? id)} | ${prose(t?.description ?? "")} |`); }
    parts.push("");
  }
  const inputs = (r.inputVars as { name: string }[] | undefined) ?? [];
  if (inputs.length) parts.push("## Input variables", "", ...inputs.map((v) => `- \`{{${v.name}}}\``), "");
  if (r.settings) parts.push("## Settings", "", code(JSON.stringify(r.settings, null, 2), "json"), "");
  if (typeof r.masterPrompt === "string") parts.push("## Master prompt", "", code(r.masterPrompt as string), "");
  for (const [k, v] of Object.entries(r)) {
    if (["id", "name", "type", "status", "tools", "inputVars", "settings", "masterPrompt"].includes(k)) continue;
    if (Array.isArray(v) && v.length) parts.push(`## ${k}`, "", code(JSON.stringify(v, null, 2), "json"), "");
  }
  parts.push("## Build notes", "", "- \"Use this\" opens the agent builder (`/agents/new?type=<type>&template=<templateId>`) pre-filled from this template; the merchant saves it as their own agent. The catalog template is never mutated.");
  return parts.join("\n");
}

/* ------------------------------- Templates ------------------------------- */

function templateDoc(item: ExploreItem): string {
  const raw = item.template?.raw;
  const channel = raw?.channel === "whatsapp" ? "WhatsApp" : "RCS";
  const parts: string[] = [`# ${channel} template: ${prose(item.title)}`, "", HOW_TO_USE, ""];
  parts.push("| Field | Value |", "|---|---|", `| Explore id | \`${item.id}\` |`, `| Collections | ${item.collections.map((c) => COLLECTION_LABEL[c]).join(", ")} |`, `| Tags | ${item.tags.join(", ")} |`, "");
  parts.push("## Purpose", "", prose(item.description), "");
  parts.push("## Structure", "");
  if (raw?.channel === "whatsapp") parts.push(waBlock(raw.template));
  if (raw?.channel === "rcs") parts.push(rcsBlock(raw.template));
  parts.push("", "## Build notes", "");
  parts.push(`- "Use this" switches to Templates -> Channel Templates -> ${channel} and opens the ${channel} builder pre-filled as a copy: name \`<name>_copy\`, ${raw?.channel === "whatsapp" ? "status Draft, on the selected WABA, variable samples pre-filled" : "status Pending (submitted to the provider on save)"}. The merchant edits and submits it for approval as their own template.`);
  parts.push(`- AI Assist, media (Assets / Upload / Generate / URL) and the Links panel are available in the builder exactly as for a new ${channel} template.`);
  return parts.join("\n");
}

/* ------------------------------- Index ------------------------------- */

const groups: { type: ExploreItem["type"]; dir: string; label: string; doc: (i: ExploreItem) => string }[] = [
  { type: "workflow", dir: "workflows", label: "Journey workflows", doc: workflowDoc },
  { type: "whatsapp", dir: "whatsapp", label: "WhatsApp templates", doc: templateDoc },
  { type: "rcs", dir: "rcs", label: "RCS templates", doc: templateDoc },
  { type: "agent", dir: "agents", label: "Agents", doc: agentDoc },
];

const index: string[] = [
  "# Explore catalog: flow and structure docs",
  "",
  "One file per ready-to-use starting point in Templates -> Explore. The catalog is common to every merchant (curated, seeded, read-only in Explore), so these files are the build spec: attach them to the Explore story (PICOM-7680) so anyone building or re-seeding the catalog reproduces exactly the same flows.",
  "",
  "Generated from the seed data in code (`src/lib/studio-explore.ts`, `src/lib/campaign-examples.ts`, `src/lib/agent-data.ts`, the template stores). Do not hand-edit: regenerate when the catalog changes. Template text is reproduced verbatim inside code blocks (including any emoji in the message itself); all other prose follows the house format.",
  "",
];
for (const g of groups) {
  const items = EXPLORE_ITEMS.filter((i) => i.type === g.type);
  index.push(`## ${g.label} (${items.length})`, "", "| Starting point | Collections | File |", "|---|---|---|");
  for (const i of items) {
    const file = `${g.dir}/${slug(i.id)}.md`;
    write(file, g.doc(i));
    index.push(`| ${prose(i.title)} | ${i.collections.map((c) => COLLECTION_LABEL[c]).join(", ")} | [${file}](${file}) |`);
  }
  index.push("");
}
index.push(`Total: ${EXPLORE_ITEMS.length} starting points. SMS is intentionally absent: SMS templates are registered on the operator's DLT portal, so there is no in-product builder for a "Use this" to open into.`);
write("README.md", index.join("\n"));
console.log(`Wrote ${EXPLORE_ITEMS.length} flow docs + index to ${OUT}`);
