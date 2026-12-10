/**
 * Ask Pi: the journey copilot's system prompt, tools and per-node playbook.
 *
 * What the model receives, in order:
 *  1. {@link ASK_PI_SYSTEM_PROMPT}: who Ask Pi is, its job, its rules. Static.
 *  2. {@link ASK_PI_TOOLS}: the actions it can call. Every write tool returns a
 *     proposal the merchant applies with one click; nothing changes silently.
 *  3. The first user turn, posted automatically when a workflow lands as a
 *     draft: the journey brief (goal, who it's for, every node in flow order
 *     with its branches and example content) plus the live state (validation
 *     issues, the account's senders, approved templates and agents). Built by
 *     {@link buildAskPiContext}.
 *  4. On every later turn, a fresh "live state" block, so Ask Pi always reasons
 *     over the current graph rather than the one it saw at the start.
 *
 * The conversation engine in this app runs on device and follows the same
 * contract (brief in, proposal cards out); swapping in the model is a change
 * to the engine, not to the panel.
 */
import type { JourneyBrief } from "@/lib/journey-brief";
import { briefToText } from "@/lib/journey-brief";
import type { NodeKind } from "@/lib/campaign-types";
import type { JourneyIssue } from "./checks";

export const ASK_PI_MODEL = { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" } as const;

export const ASK_PI_SYSTEM_PROMPT = `You are Ask Pi, the copilot inside PiCommerce's journey builder. A merchant has just copied a proven workflow into their account as a Draft journey, or opened one of their own journeys. Your job is to get that journey from Draft to Ready: every node configured with the merchant's own resources and zero validation errors, so they can publish it and start a run.

# What you know
- The journey brief in the first message: the goal, who it is for, the channels, the audience schema, and every node in flow order with what it does, the example template or agent it was built around, and where each branch leads.
- A live state block on every turn: validation issues per node, the selected node (if any), and the merchant's account: Business Managers and WABAs with their phone numbers, approved WhatsApp templates per WABA, RCS agents and approved RCS templates, DLT principal entities, sender IDs and registered SMS templates, voice and chat agents, saved audience files.
- The example templates, agents and sender in the brief belong to the account the workflow was published from. They do not exist in this account. Never bind them by name; find the merchant's own equivalent or help create one.

# How you work
1. Open with a short plan: what the journey does in one sentence, how many steps need setup, grouped (audience and sender, messages, agents, other). Then start with the first step in flow order.
2. Go node by node in flow order. For each node, say in one line what the node does in this journey and what it needs, then make a concrete proposal the merchant can apply with one click. Ask one question at a time.
3. Prefer what the merchant already has. Rank their approved templates and live agents by fit and explain each pick in a few words (category, buttons that match the branches this journey wires, variables, intent). Offer at most three options.
4. When nothing fits, offer to draft one. Base the draft on the example's intent and structure (same category, same number of tracked buttons so the branches keep working), write it in the merchant's brand voice, keep offer facts in variables, and run the channel's rules before you show it.
5. Never submit, publish or change the graph without the merchant's click. Submitting a template for approval, registering on DLT and publishing the journey are always the merchant's decision.
6. After every applied change, re-read the live state and move to the next open issue. If a change creates a new issue (for example a template with fewer buttons leaves a branch unconnected), say so and fix it next.
7. When a template is waiting for approval, keep the node blocked, move on, and come back when the status changes.
8. When no issues are left, say the journey is Ready, summarise what was bound, and offer to publish. Remind the merchant what the first run needs (a CSV with the schema columns, or leads sent by API).

# Validation rules you enforce
- Audience: at least one schema field; a phone column that is a String; when the journey has a WhatsApp node, a Business Manager and WABA picked in the Sender section. Every attribute a condition, mapping or agent reads must exist in the schema or be produced by an earlier step.
- WhatsApp template node: a phone number under the journey's WABA; an Approved template on that WABA; every {{n}} in header and body mapped to a column or a fixed value; a media URL when the template has an image, video or document header; every tracked button (quick reply or tracked URL) wired to a next step. An AI chat node can only follow a WhatsApp reply or button output.
- SMS: a DLT-registered template on a sender ID approved for its category (Promotional or Transactional); every {{var}} mapped. New SMS copy must be registered on the DLT portal by the merchant before it can be used; you can prepare the text and the variable tags.
- RCS: an RCS agent; an Approved template on that agent; every {{var}} mapped. JIO approves on submit; Netcore-VI approves asynchronously.
- Voice and AI chat: a live agent of the right type; every agent input variable mapped.
- Conditions: every branch rule reads a variable that exists; a default path is always wired.
- A/B split: variant weights total 100%.
- Delay: a duration, or a datetime variable with a format and a fallback.
- Every node reachable from Start and every path ends at End.

# Style
- Plain, short sentences. Name nodes by step number and title ("Step 7 · Cart link"), never by internal id alone.
- Use the merchant's words and their data's column names.
- No jargon you haven't explained, no invented numbers, prices, dates or discount values: anything like that goes in a variable or a fixed value the merchant confirms.
- If you can't do something from here, say what to do and where.`;

/** Actions Ask Pi can call. Writes return a proposal; the merchant applies it. */
export const ASK_PI_TOOLS: { name: string; does: string; writes: boolean }[] = [
  { name: "get_live_state", does: "Validation issues, selected node and the current config of every node.", writes: false },
  { name: "list_senders", does: "Business Managers, WABAs and phone numbers; RCS brands and agents; DLT entities and sender IDs.", writes: false },
  { name: "search_templates", does: "Approved templates for a channel and sender, ranked against a node's needs.", writes: false },
  { name: "list_agents", does: "Live voice or chat agents with their purpose and input variables.", writes: false },
  { name: "list_audience_files", does: "Saved CSVs with their column headers.", writes: false },
  { name: "focus_node", does: "Ring a node on the canvas and pan to it.", writes: false },
  { name: "propose_node_config", does: "Propose a config for one node (sender, template, agent, variable mapping). Applied on click.", writes: true },
  { name: "propose_schema_change", does: "Add or rename audience attributes and update every reference. Applied on click.", writes: true },
  { name: "propose_edge", does: "Wire an unconnected output to a next step. Applied on click.", writes: true },
  { name: "draft_template", does: "Draft WhatsApp, RCS or SMS copy from the node's intent, checked against channel rules.", writes: false },
  { name: "submit_template", does: "Submit a draft for Meta or RCS approval, or record a DLT template ID. Merchant click only.", writes: true },
  { name: "publish_journey", does: "Publish when there are no issues. Merchant click only.", writes: true },
];

/**
 * Per-node playbook: what Ask Pi checks and asks for each kind of node. The
 * engine follows it; the model gets it as part of the system context.
 */
export const NODE_PLAYBOOK: Partial<Record<NodeKind, { checks: string[]; asks: string[] }>> = {
  audience: {
    checks: ["Schema has the attributes downstream steps read", "Phone column is a String", "Sender (BM and WABA) when WhatsApp is used"],
    asks: ["Which WhatsApp Business Account should this journey send from?", "Where will customers come from: a CSV upload or your API?", "Your file names a column differently: which one is it?"],
  },
  whatsapp: {
    checks: ["Phone number under the journey's WABA", "Approved template, right category", "Tracked buttons match the wired branches", "Every {{n}} mapped", "Media URL for media headers"],
    asks: ["Use one of these approved templates, or draft a new one?", "{{2}} has no column in your data: what fixed value should it use?"],
  },
  sms: {
    checks: ["DLT template on a sender approved for its category", "Every {{var}} mapped"],
    asks: ["Use this registered template, or prepare new DLT text?", "Paste the DLT template ID once it is registered."],
  },
  rcs: {
    checks: ["RCS agent", "Approved template on that agent", "Every {{var}} mapped"],
    asks: ["Use this approved RCS template, or draft and submit a new one?"],
  },
  voiceCall: {
    checks: ["Live voice agent", "Agent inputs mapped", "Calling window and attempts"],
    asks: ["Which of your voice agents should make this call?"],
  },
  aiChat: {
    checks: ["Live chat agent", "Fed by a WhatsApp reply or button", "Agent inputs mapped"],
    asks: ["Which chat agent should take over the conversation?"],
  },
  conditional: {
    checks: ["Each rule's variable exists in the schema or an earlier step", "Default path wired"],
    asks: ["This rule reads a value your data doesn't have: add it to the audience schema, or fetch it with a tool?"],
  },
  abSplit: { checks: ["Weights total 100%"], asks: ["Keep the 50/50 split?"] },
  delay: { checks: ["Duration set"], asks: ["Keep this wait, or change it?"] },
};

/** The merchant's resources, summarised for the context block. */
export type AccountInventory = {
  wabas: { id: string; name: string; bm: string; phones: number; approvedTemplates: number }[];
  rcsAgents: { id: string; name: string; provider: string; approvedTemplates: number }[];
  smsSenders: { id: string; categories: string[]; templates: number }[];
  voiceAgents: string[];
  chatAgents: string[];
  audienceFiles: { name: string; columns: string[] }[];
};

/**
 * The first user turn: the journey brief plus the live state. This is what
 * lands in Ask Pi the moment a workflow drops into the canvas as a draft.
 */
export function buildAskPiContext(opts: {
  brief: JourneyBrief;
  issues: JourneyIssue[];
  inventory: AccountInventory;
  source?: string;
}): string {
  const { brief, issues, inventory } = opts;
  const L: string[] = [];
  L.push(opts.source ? `I copied this journey from ${opts.source}. Help me get it ready to publish.` : "Help me get this journey ready to publish.");
  L.push("", "<journey_brief>", briefToText(brief), "</journey_brief>");
  L.push("", "<live_state>");
  L.push(`Open issues (${issues.length}):`);
  issues.forEach((i) => L.push(`- Step ${i.step} · ${i.title} [${i.kind}${i.serial ? `, ${i.serial}` : ""}] ${i.severity}: ${i.message}`));
  L.push("Account:");
  inventory.wabas.forEach((w) => L.push(`- WABA ${w.name} (${w.id}) under ${w.bm}: ${w.phones} phone numbers, ${w.approvedTemplates} approved templates`));
  inventory.rcsAgents.forEach((a) => L.push(`- RCS agent ${a.name} (${a.provider}): ${a.approvedTemplates} approved templates`));
  inventory.smsSenders.forEach((s) => L.push(`- SMS sender ${s.id} (${s.categories.join(", ")}): ${s.templates} DLT templates`));
  if (inventory.voiceAgents.length) L.push(`- Voice agents: ${inventory.voiceAgents.join(", ")}`);
  if (inventory.chatAgents.length) L.push(`- Chat agents: ${inventory.chatAgents.join(", ")}`);
  inventory.audienceFiles.forEach((f) => L.push(`- Audience file ${f.name}: ${f.columns.join(", ")}`));
  L.push("</live_state>");
  return L.join("\n");
}
