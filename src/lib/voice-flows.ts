/**
 * Call flows: menu IVRs that answer a number before (or instead of) an AI
 * agent. "Press 1 for loans", collect an account number, check open hours,
 * look up data, then hand the caller to an AI agent, a person, a queue or a
 * voicemail.
 *
 * A flow is a tree of steps. Each step has exits (one per menu key, "open" and
 * "closed", "found" and "not found", ...), and each exit leads to the next
 * step or ends the call. Loops ("back to the main menu") use a Go to step.
 */
import { agentById } from "@/lib/voice-numbers";

export type StepKind =
  | "play" | "menu" | "language" | "collect" | "hours" | "lookup"
  | "agent" | "transfer" | "queue" | "voicemail" | "message" | "goto" | "hangup";

export type MenuOption = { key: string; label: string; lang?: string };

export type FlowExit = { id: string; label: string; step: FlowStep | null };

export type FlowStep = {
  id: string;
  kind: StepKind;
  /** Spoken text (play, voicemail greeting, hang-up goodbye, transfer announcement). */
  text?: string;
  /** "Text to speech" or an uploaded recording. */
  audio?: "tts" | "recording";
  recording?: string;
  /** Menu, language and collect prompts. */
  prompt?: string;
  options?: MenuOption[];
  timeoutSec?: number;
  retries?: number;
  /** Menu: callers can also say the option ("loans") instead of pressing a key. */
  speech?: boolean;
  /** Menu: build the prompt from the option labels ("For loans, press 1"). */
  autoPrompt?: boolean;
  /** Menu: 0 reaches a person from this menu. */
  zeroToPerson?: boolean;
  /** Menu: * plays the options again. */
  starRepeat?: boolean;
  /** Callers can press a key before the prompt ends. */
  bargeIn?: boolean;
  /** Said on a retry, simpler than the first prompt. */
  retryPrompt?: string;
  /** Collect: read the digits back and ask the caller to confirm. */
  readBack?: boolean;
  /** Collect: where the digits are saved, and how many. */
  variable?: string;
  minDigits?: number;
  maxDigits?: number;
  endKey?: string;
  /** Hours. */
  hoursLabel?: string;
  days?: string;
  open?: string;
  close?: string;
  holidays?: boolean;
  /** Look up data with a tool. */
  tool?: string;
  input?: string;
  /** AI agent and what it's told. */
  agentId?: string;
  passVars?: string[];
  /** Transfer to a person. */
  transferTo?: string;
  transferLabel?: string;
  warm?: boolean;
  ringSec?: number;
  /** Queue. */
  queue?: string;
  maxWaitSec?: number;
  announcePosition?: boolean;
  holdMusic?: string;
  /** Voicemail. */
  transcribe?: boolean;
  notify?: string;
  /** Send a message. */
  channel?: "sms" | "whatsapp";
  template?: string;
  /** Go to. */
  targetId?: string;
  exits: FlowExit[];
};

export type FlowVersion = { version: number; publishedOn: string; by: string; note: string; root: FlowStep };

export type CallFlow = {
  id: string;
  name: string;
  description: string;
  status: "draft" | "live";
  /** Published versions, newest first. Rolling back republishes an old one. */
  versions?: FlowVersion[];
  /** Calls from these numbers run the draft instead of the published version. */
  testNumbers?: string[];
  /** Unpublished edits on a live flow. */
  dirty?: boolean;
  root: FlowStep;
  /** Languages prompts are spoken in. */
  languages: string[];
  updatedOn: string;
  publishedOn?: string;
  stats?: { calls: number; handledByAi: number; toPerson: number; abandoned: number };
};

export type StepMeta = {
  kind: StepKind;
  title: string;
  desc: string;
  group: "Say and ask" | "Decide" | "Connect" | "End";
  /** Exits are fixed (non-menu steps). */
  exits?: { id: string; label: string }[];
};

export const STEP_META: Record<StepKind, StepMeta> = {
  play: { kind: "play", title: "Play a message", desc: "Say something, like a welcome or a recording notice.", group: "Say and ask", exits: [{ id: "next", label: "Then" }] },
  menu: { kind: "menu", title: "Menu", desc: "Press 1 for this, 2 for that. Each key goes somewhere.", group: "Say and ask" },
  language: { kind: "language", title: "Choose language", desc: "Callers pick a language. Later prompts use it.", group: "Say and ask" },
  collect: { kind: "collect", title: "Collect digits", desc: "Ask for an account number, OTP or PIN.", group: "Say and ask", exits: [{ id: "ok", label: "Got the digits" }, { id: "none", label: "No valid input" }] },
  hours: { kind: "hours", title: "Check open hours", desc: "Send calls one way when you're open, another when closed.", group: "Decide", exits: [{ id: "open", label: "Open" }, { id: "closed", label: "Closed" }] },
  lookup: { kind: "lookup", title: "Look up data", desc: "Fetch details from your system, like a loan by its number.", group: "Decide", exits: [{ id: "found", label: "Found" }, { id: "missing", label: "Not found or failed" }] },
  goto: { kind: "goto", title: "Go to step", desc: "Jump back, for example to the main menu.", group: "Decide", exits: [] },
  agent: { kind: "agent", title: "AI agent", desc: "Hand the caller to a voice agent, with what was collected.", group: "Connect", exits: [{ id: "resolved", label: "Resolved" }, { id: "human", label: "Wants a person" }, { id: "fallback", label: "Can't take the call" }] },
  transfer: { kind: "transfer", title: "Transfer to a person", desc: "Ring your team's number or extension.", group: "Connect", exits: [{ id: "noanswer", label: "No answer or busy" }] },
  queue: { kind: "queue", title: "Queue", desc: "Hold with music until someone in your team is free.", group: "Connect", exits: [{ id: "timeout", label: "Waited too long" }] },
  message: { kind: "message", title: "Send SMS or WhatsApp", desc: "Send a link or details while the call goes on.", group: "Connect", exits: [{ id: "next", label: "Then" }] },
  voicemail: { kind: "voicemail", title: "Voicemail", desc: "Record a message for your team.", group: "End", exits: [] },
  hangup: { kind: "hangup", title: "End call", desc: "Say goodbye and hang up.", group: "End", exits: [] },
};

export const STEP_GROUPS: StepMeta["group"][] = ["Say and ask", "Decide", "Connect", "End"];

export const LANGUAGES: Record<string, string> = {
  "en-IN": "English", "hi-IN": "Hindi", "ta-IN": "Tamil", "te-IN": "Telugu", "kn-IN": "Kannada", "mr-IN": "Marathi", "bn-IN": "Bengali", "gu-IN": "Gujarati",
};

let seq = 0;
export const newId = (p = "st") => `${p}_${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Exits a step should have, keeping existing children where the exit still exists. */
export function syncExits(step: FlowStep): FlowStep {
  const keep = new Map(step.exits.map((e) => [e.id, e.step]));
  let defs: { id: string; label: string }[];
  if (step.kind === "menu" || step.kind === "language") {
    defs = [
      ...(step.options ?? []).map((o) => ({ id: `key:${o.key}`, label: `${o.key} · ${o.label || (o.lang ? LANGUAGES[o.lang] : "Option")}` })),
      ...(step.kind === "menu" && step.zeroToPerson && !(step.options ?? []).some((o) => o.key === "0") ? [{ id: "key:0", label: "0 · Talk to a person" }] : []),
      { id: "none", label: "No valid choice" },
    ];
  } else if (step.kind === "hours" && step.holidays) {
    defs = [{ id: "open", label: "Open" }, { id: "closed", label: "Closed" }, { id: "holiday", label: "Holiday" }];
  } else {
    defs = STEP_META[step.kind].exits ?? [];
  }
  return { ...step, exits: defs.map((d) => ({ id: d.id, label: d.label, step: keep.get(d.id) ?? null })) };
}

/** A new step with sensible defaults. */
export function makeStep(kind: StepKind): FlowStep {
  const base: FlowStep = { id: newId(), kind, exits: [] };
  const defaults: Partial<Record<StepKind, Partial<FlowStep>>> = {
    play: { text: "Welcome to ACME. This call may be recorded for quality.", audio: "tts" },
    menu: { prompt: "For loans, press 1. For cards, press 2. To talk to us, press 0.", options: [{ key: "1", label: "Loans" }, { key: "2", label: "Cards" }, { key: "0", label: "Talk to us" }], timeoutSec: 5, retries: 2, speech: false, autoPrompt: true, starRepeat: true, bargeIn: true, retryPrompt: "Sorry, I didn't get that. Press 1 for loans, 2 for cards, or 0 to talk to us." },
    language: { prompt: "For English, press 1. Hindi ke liye 2 dabaiye.", options: [{ key: "1", label: "English", lang: "en-IN" }, { key: "2", label: "Hindi", lang: "hi-IN" }], timeoutSec: 5, retries: 2 },
    collect: { prompt: "Please enter your 10-digit loan number, then press hash.", variable: "loan_number", minDigits: 10, maxDigits: 10, endKey: "#", timeoutSec: 8, retries: 2, readBack: true, bargeIn: true },
    hours: { hoursLabel: "Support hours", days: "Mon-Sat", open: "09:00", close: "19:00", holidays: true },
    lookup: { tool: "Get loan by number", input: "loan_number" },
    agent: { passVars: [] },
    transfer: { transferTo: "", transferLabel: "Support team", warm: true, ringSec: 30, text: "Connecting you to our team." },
    queue: { queue: "Support team", maxWaitSec: 120, announcePosition: true, holdMusic: "Calm piano" },
    voicemail: { text: "Please leave your name, number and a short message after the tone.", transcribe: true, notify: "support@acme.in" },
    message: { channel: "whatsapp", template: "payment_link" },
    hangup: { text: "Thank you for calling. Goodbye." },
    goto: {},
  };
  return syncExits({ ...base, ...defaults[kind] });
}

/** "For loans, press 1. For cards, press 2." from the options. */
export function menuPrompt(step: FlowStep): string {
  const parts = (step.options ?? []).map((o) => `For ${o.label.toLowerCase()}, press ${o.key}.`);
  if (step.starRepeat) parts.push("To hear these again, press star.");
  return parts.join(" ");
}

/** Step with a child attached at one exit. */
const at = (step: FlowStep, exitId: string, child: FlowStep | null): FlowStep => ({
  ...step,
  exits: step.exits.map((e) => (e.id === exitId ? { ...e, step: child } : e)),
});

/** Deep copy with fresh ids (Go to targets are kept). */
export function cloneStep(st: FlowStep): FlowStep {
  return { ...st, id: newId(), exits: st.exits.map((e) => ({ ...e, step: e.step ? cloneStep(e.step) : null })) };
}

/** Build a step from a kind, settings and children by exit id. */
function s(kind: StepKind, settings: Partial<FlowStep>, children: Record<string, FlowStep | null> = {}): FlowStep {
  // An agent's "wants a person" path defaults to the same place as its fallback.
  if (kind === "agent" && !("human" in children) && children.fallback) children = { ...children, human: cloneStep(children.fallback) };
  let step = syncExits({ ...makeStep(kind), ...settings, exits: [] });
  for (const [k, v] of Object.entries(children)) step = at(step, k, v);
  return step;
}

/* ------------------------------ Templates ------------------------------ */

export type FlowTemplate = { id: string; name: string; desc: string; tags: string[]; build: () => FlowStep };

export const FLOW_TEMPLATES: FlowTemplate[] = [
  {
    id: "agent_hours",
    name: "AI agent answers",
    desc: "An agent answers in open hours. Outside them, callers leave a voicemail.",
    tags: ["Simplest", "Hours"],
    build: () =>
      s("hours", { hoursLabel: "Open hours", days: "Mon-Sat", open: "09:00", close: "19:00" }, {
        open: s("agent", { agentId: "a_support_voice", passVars: ["caller_number"] }, { fallback: s("voicemail", {}) }),
        closed: s("play", { text: "We're closed right now. Our hours are Monday to Saturday, 9 AM to 7 PM." }, { next: s("voicemail", {}) }),
      }),
  },
  {
    id: "menu_agents",
    name: "Menu to agents",
    desc: "Callers press a key for what they need, and each option goes to its own agent or your team.",
    tags: ["Menu", "Transfer"],
    build: () =>
      s("play", { text: "Welcome to ACME." }, {
        next: s("menu", {
          prompt: "For sales, press 1. For support, press 2. To talk to us, press 0.",
          options: [{ key: "1", label: "Sales" }, { key: "2", label: "Support" }, { key: "0", label: "Talk to us" }],
        }, {
          "key:1": s("agent", { agentId: "a_voice_react" }, { fallback: s("voicemail", {}) }),
          "key:2": s("agent", { agentId: "a_support_voice" }, { fallback: s("voicemail", {}) }),
          "key:0": s("transfer", { transferTo: "+91 22 6140 9000", transferLabel: "Support team" }, { noanswer: s("voicemail", {}) }),
          none: s("transfer", { transferTo: "+91 22 6140 9000", transferLabel: "Support team" }, { noanswer: s("voicemail", {}) }),
        }),
      }),
  },
  {
    id: "language_agent",
    name: "Language, then agent",
    desc: "Callers choose English or Hindi, and the agent speaks that language.",
    tags: ["Multilingual"],
    build: () =>
      s("language", {}, {
        "key:1": s("agent", { agentId: "a_support_voice", passVars: ["language"] }, { fallback: s("voicemail", {}) }),
        "key:2": s("agent", { agentId: "a_support_voice", passVars: ["language"] }, { fallback: s("voicemail", {}) }),
        none: s("agent", { agentId: "a_support_voice" }, { fallback: s("voicemail", {}) }),
      }),
  },
  {
    id: "after_hours",
    name: "Team by day, AI after hours",
    desc: "Your team answers in working hours, and the agent covers no-answers and nights.",
    tags: ["Hours", "Transfer"],
    build: () =>
      s("hours", { hoursLabel: "Team hours", days: "Mon-Fri", open: "09:30", close: "18:30" }, {
        open: s("transfer", { transferTo: "+91 20 6650 1000", transferLabel: "Pune team", ringSec: 25 }, {
          noanswer: s("agent", { agentId: "a_support_voice", passVars: ["caller_number"] }, { fallback: s("voicemail", {}) }),
        }),
        closed: s("agent", { agentId: "a_support_voice", passVars: ["caller_number"] }, { fallback: s("voicemail", {}) }),
      }),
  },
  {
    id: "bank",
    name: "Bank helpline",
    desc: "Recording notice, language, hours, a menu, a verified loan lookup, then the right agent or a queue.",
    tags: ["Full IVR", "Lookup", "Queue"],
    build: buildHelpline,
  },
];

function buildHelpline(): FlowStep {
  const mainMenu = s("menu", {
    id: "st_main_menu",
    prompt: "For your existing loan, press 1. For credit cards, press 2. For a new loan, press 3. To talk to us, press 0.",
    options: [{ key: "1", label: "Existing loan" }, { key: "2", label: "Cards" }, { key: "3", label: "New loan" }, { key: "0", label: "Talk to us" }],
    speech: true,
  }, {
    "key:1": s("collect", {}, {
      ok: s("lookup", {}, {
        found: s("agent", { agentId: "a_support_voice", passVars: ["loan_number", "emi_due", "language"] }, {
          fallback: s("queue", {}, { timeout: s("voicemail", {}) }),
        }),
        missing: s("play", { text: "Sorry, we couldn't find that loan." }, { next: s("goto", { targetId: "st_main_menu" }) }),
      }),
      none: s("queue", {}, { timeout: s("voicemail", {}) }),
    }),
    "key:2": s("agent", { agentId: "a_support_voice", passVars: ["language"] }, { fallback: s("queue", {}, { timeout: s("voicemail", {}) }) }),
    "key:3": s("agent", { agentId: "a_voice_react", passVars: ["language"] }, { fallback: s("voicemail", {}) }),
    "key:0": s("queue", {}, { timeout: s("voicemail", {}) }),
    none: s("queue", {}, { timeout: s("voicemail", {}) }),
  });
  return s("play", { text: "Welcome to ACME Finance. This call may be recorded for quality and training." }, {
    next: s("language", {}, {
      "key:1": s("hours", { hoursLabel: "Helpline hours", days: "Mon-Sat", open: "08:00", close: "22:00" }, {
        open: mainMenu,
        closed: s("agent", { agentId: "a_support_voice", passVars: ["language", "caller_number"] }, { fallback: s("voicemail", {}) }),
      }),
      "key:2": s("goto", { targetId: "st_main_menu" }),
      none: s("goto", { targetId: "st_main_menu" }),
    }),
  });
}

/* -------------------------------- Seeds -------------------------------- */

export const SEED_FLOWS: CallFlow[] = [
  {
    id: "fl_helpline",
    name: "Customer support helpline",
    description: "Language, hours and a menu, with a loan lookup before the support agent.",
    status: "live",
    root: buildHelpline(),
    languages: ["en-IN", "hi-IN"],
    updatedOn: "09 Dec 2026",
    publishedOn: "09 Dec 2026",
    stats: { calls: 4812, handledByAi: 3920, toPerson: 702, abandoned: 190 },
    versions: [
      { version: 3, publishedOn: "09 Dec 2026", by: "Support ops", note: "Added the loan lookup before the agent", root: buildHelpline() },
      { version: 2, publishedOn: "21 Nov 2026", by: "Support ops", note: "Hindi option and helpline hours", root: buildHelpline() },
      { version: 1, publishedOn: "02 Oct 2026", by: "Support ops", note: "First version", root: buildHelpline() },
    ],
    testNumbers: ["+91 98450 12090"],
  },
  {
    id: "fl_after",
    name: "Team by day, AI after hours",
    description: "Pune team answers in working hours; the agent covers no-answers and nights.",
    status: "live",
    root: FLOW_TEMPLATES[3].build(),
    languages: ["en-IN"],
    updatedOn: "28 Nov 2026",
    publishedOn: "28 Nov 2026",
    stats: { calls: 1288, handledByAi: 690, toPerson: 512, abandoned: 86 },
  },
  {
    id: "fl_collect",
    name: "Collections callback line",
    description: "Customers calling back about a missed EMI reminder.",
    status: "draft",
    root: s("play", { text: "Thanks for calling ACME Finance about your EMI." }, {
      next: s("collect", {}, {
        ok: s("lookup", {}, {
          found: s("agent", { agentId: "a_winback", passVars: ["loan_number", "emi_due"] }, { fallback: s("voicemail", {}) }),
          missing: s("transfer", { transferTo: "+91 22 6140 9000", transferLabel: "Collections team" }, { noanswer: s("voicemail", {}) }),
        }),
        none: s("transfer", { transferTo: "+91 22 6140 9000", transferLabel: "Collections team" }, { noanswer: s("voicemail", {}) }),
      }),
    }),
    languages: ["en-IN", "hi-IN"],
    updatedOn: "13 Dec 2026",
  },
];

/* ------------------------------ Tree helpers ------------------------------ */

export function findStep(root: FlowStep, id: string): FlowStep | undefined {
  if (root.id === id) return root;
  for (const e of root.exits) {
    const hit = e.step && findStep(e.step, id);
    if (hit) return hit;
  }
  return undefined;
}

/** Replace the step with `id` (and its subtree) using `fn`. Returning null removes it. */
export function updateStep(root: FlowStep, id: string, fn: (s: FlowStep) => FlowStep | null): FlowStep | null {
  if (root.id === id) return fn(root);
  return { ...root, exits: root.exits.map((e) => (e.step ? { ...e, step: updateStep(e.step, id, fn) } : e)) };
}

/** Put `child` at `exitId` of the step `parentId`. */
export function setExit(root: FlowStep, parentId: string, exitId: string, child: FlowStep | null): FlowStep {
  return updateStep(root, parentId, (p) => at(p, exitId, child)) ?? root;
}

export function allSteps(root: FlowStep): FlowStep[] {
  return [root, ...root.exits.flatMap((e) => (e.step ? allSteps(e.step) : []))];
}

/** Steps a Go to can jump to (anything that asks the caller something). */
export const gotoTargets = (root: FlowStep) => allSteps(root).filter((x) => x.kind === "menu" || x.kind === "language" || x.kind === "collect" || x.kind === "play");

/** One-line summary of a step, for cards. */
export function stepSummary(step: FlowStep, root?: FlowStep): string {
  switch (step.kind) {
    case "play": return step.audio === "recording" ? `Recording: ${step.recording ?? "not uploaded"}` : `"${step.text ?? ""}"`;
    case "menu": return (step.options ?? []).map((o) => `${o.key} ${o.label}`).join(" · ") || "No options yet";
    case "language": return (step.options ?? []).map((o) => `${o.key} ${o.label}`).join(" · ");
    case "collect": return `${step.minDigits === step.maxDigits ? step.maxDigits : `${step.minDigits}-${step.maxDigits}`} digits into {{${step.variable}}}`;
    case "hours": return `${step.days}, ${step.open} to ${step.close}${step.holidays ? ", closed on holidays" : ""}`;
    case "lookup": return `${step.tool} with {{${step.input}}}`;
    case "agent": return agentById(step.agentId)?.name ?? "Pick an agent";
    case "transfer": return `${step.transferLabel || "Team"} · ${step.transferTo || "no number yet"}`;
    case "queue": return `${step.queue} · up to ${Math.round((step.maxWaitSec ?? 0) / 60)} min`;
    case "voicemail": return step.transcribe ? `Transcribed, sent to ${step.notify}` : "Recorded";
    case "message": return `${step.channel === "sms" ? "SMS" : "WhatsApp"} · ${step.template}`;
    case "goto": {
      const target = root && step.targetId ? findStep(root, step.targetId) : undefined;
      return target ? `Back to: ${STEP_META[target.kind].title}` : "Pick a step";
    }
    case "hangup": return `"${step.text ?? "Goodbye"}"`;
  }
}

/* ------------------------------ Validation ------------------------------ */

export type FlowIssue = { stepId: string; level: "error" | "warning"; message: string };

/** Problems that block publishing (errors) or are worth a look (warnings). */
export function validateFlow(root: FlowStep): FlowIssue[] {
  const out: FlowIssue[] = [];
  for (const st of allSteps(root)) {
    if ((st.kind === "menu" || st.kind === "language") && (st.options ?? []).length === 0) out.push({ stepId: st.id, level: "error", message: "Add at least one option." });
    if ((st.kind === "menu" || st.kind === "language") && new Set((st.options ?? []).map((o) => o.key)).size !== (st.options ?? []).length) out.push({ stepId: st.id, level: "error", message: "Two options use the same key." });
    if (st.kind === "agent" && !agentById(st.agentId)) out.push({ stepId: st.id, level: "error", message: "Pick the agent that takes these calls." });
    if (st.kind === "agent" && agentById(st.agentId) && agentById(st.agentId)!.status !== "live") out.push({ stepId: st.id, level: "warning", message: `${agentById(st.agentId)!.name} isn't live, so callers take the fallback path.` });
    if (st.kind === "transfer" && !/^\+\d[\d\s-]{7,17}$/.test((st.transferTo ?? "").trim())) out.push({ stepId: st.id, level: "error", message: "Enter the number to transfer to, with its country code." });
    if (st.kind === "collect" && !/^[a-z_][a-z0-9_]*$/.test(st.variable ?? "")) out.push({ stepId: st.id, level: "error", message: "Name where the digits are saved, like loan_number." });
    if (st.kind === "goto" && (!st.targetId || !findStep(root, st.targetId))) out.push({ stepId: st.id, level: "error", message: "Pick the step to go to." });
    if (st.kind === "play" && st.audio === "recording" && !st.recording) out.push({ stepId: st.id, level: "error", message: "Upload the recording, or switch to text to speech." });
    if (st.kind === "menu" && (st.options ?? []).length > 5) out.push({ stepId: st.id, level: "warning", message: "More than 5 options is hard to remember. Split them into a second menu." });
    if (st.kind === "play" && (st.text ?? "").split(/\s+/).length > 30) out.push({ stepId: st.id, level: "warning", message: "Long messages lose callers. Keep greetings under about 8 seconds." });
    for (const e of st.exits) {
      if (!e.step && e.id !== "resolved") out.push({ stepId: st.id, level: "warning", message: `"${e.label}" leads nowhere, so the call hangs up there.` });
    }
  }
  return out;
}

/* ------------------------------ Simulator ------------------------------ */

export type SimLine = { from: "system" | "caller" | "note"; text: string };

export type SimState = {
  stepId: string | null;
  lines: SimLine[];
  /** Waiting for keypad input at this step. */
  waiting: boolean;
  tries: number;
  vars: Record<string, string>;
  ended: boolean;
  path: string[];
};

export type SimEnv = { open: boolean; holiday: boolean; found: boolean; agentAnswers: boolean; teamAnswers: boolean; caller: string };

const exitStep = (st: FlowStep, id: string) => st.exits.find((e) => e.id === id)?.step ?? null;

/** Run from a step until the call needs input or ends. */
export function simulate(root: FlowStep, from: FlowStep | null, state: SimState, env: SimEnv): SimState {
  let cur = from;
  const lines = [...state.lines];
  const path = [...state.path];
  const vars = { ...state.vars };
  let guard = 0;
  while (cur && guard++ < 50) {
    switch (cur.kind) {
      case "play":
        lines.push({ from: "system", text: cur.audio === "recording" ? `[Recording: ${cur.recording ?? "not uploaded"}]` : cur.text ?? "" });
        cur = exitStep(cur, "next");
        continue;
      case "menu":
      case "language":
      case "collect":
        lines.push({ from: "system", text: cur.kind === "menu" && cur.autoPrompt ? menuPrompt(cur) : cur.prompt ?? "" });
        return { ...state, stepId: cur.id, lines, waiting: true, tries: 0, vars, path, ended: false };
      case "hours": {
        const which = cur.holidays && env.holiday ? "holiday" : env.open ? "open" : "closed";
        lines.push({ from: "note", text: `${cur.hoursLabel}: ${which === "holiday" ? "holiday" : which}` });
        path.push(which === "holiday" ? "Holiday" : which === "open" ? "Open" : "Closed");
        cur = exitStep(cur, which);
        continue;
      }
      case "lookup":
        lines.push({ from: "note", text: env.found ? `${cur.tool}: found (EMI ₹4,250 due 5 Jan)` : `${cur.tool}: not found` });
        if (env.found) vars.emi_due = "₹4,250 on 5 Jan";
        path.push(env.found ? "Found" : "Not found");
        cur = exitStep(cur, env.found ? "found" : "missing");
        continue;
      case "agent": {
        const agent = agentById(cur.agentId);
        if (env.agentAnswers && agent?.status === "live") {
          const passed = (cur.passVars ?? []).map((v) => `${v}=${vars[v] ?? (v === "caller_number" ? env.caller : "…")}`).join(", ");
          lines.push({ from: "note", text: `Connected to ${agent.name}${passed ? ` with ${passed}` : ""}` });
          lines.push({ from: "system", text: "Hi, I can help with that. What would you like to do today?" });
          return { ...state, stepId: null, lines, waiting: false, vars, path: [...path, agent.name], ended: true };
        }
        lines.push({ from: "note", text: `${agent?.name ?? "Agent"} can't take the call` });
        cur = exitStep(cur, "fallback");
        continue;
      }
      case "transfer":
        if (cur.text) lines.push({ from: "system", text: cur.text });
        if (env.teamAnswers) {
          lines.push({ from: "note", text: `Ringing ${cur.transferLabel} (${cur.transferTo})… answered${cur.warm ? ", with a summary first" : ""}` });
          return { ...state, stepId: null, lines, waiting: false, vars, path: [...path, cur.transferLabel ?? "Team"], ended: true };
        }
        lines.push({ from: "note", text: `Ringing ${cur.transferLabel} for ${cur.ringSec}s… no answer` });
        cur = exitStep(cur, "noanswer");
        continue;
      case "queue":
        lines.push({ from: "system", text: cur.announcePosition ? "All our team members are busy. You are number 3 in line." : "Please hold." });
        if (env.teamAnswers) {
          lines.push({ from: "note", text: `${cur.queue}: a team member picked up` });
          return { ...state, stepId: null, lines, waiting: false, vars, path: [...path, cur.queue ?? "Queue"], ended: true };
        }
        lines.push({ from: "note", text: `${cur.queue}: waited ${Math.round((cur.maxWaitSec ?? 0) / 60)} min` });
        cur = exitStep(cur, "timeout");
        continue;
      case "message":
        lines.push({ from: "note", text: `Sent ${cur.channel === "sms" ? "SMS" : "WhatsApp"} "${cur.template}" to ${env.caller}` });
        cur = exitStep(cur, "next");
        continue;
      case "voicemail":
        lines.push({ from: "system", text: cur.text ?? "" });
        lines.push({ from: "note", text: "Recording voicemail" });
        return { ...state, stepId: null, lines, waiting: false, vars, path: [...path, "Voicemail"], ended: true };
      case "goto": {
        const target = cur.targetId ? findStep(root, cur.targetId) : undefined;
        cur = target ?? null;
        continue;
      }
      case "hangup":
        lines.push({ from: "system", text: cur.text ?? "Goodbye." });
        return { ...state, stepId: null, lines, waiting: false, vars, path, ended: true };
    }
  }
  if (!cur) lines.push({ from: "note", text: "Call ended (this path leads nowhere)" });
  return { ...state, stepId: null, lines, waiting: false, vars, path, ended: true };
}

/** The caller pressed keys (or said something) at a waiting step. */
export function simInput(root: FlowStep, state: SimState, input: string, env: SimEnv): SimState {
  const st = state.stepId ? findStep(root, state.stepId) : undefined;
  if (!st) return state;
  const lines: SimLine[] = [...state.lines, { from: "caller", text: input === "" ? "(no input)" : input }];
  if (st.kind === "collect") {
    const digits = input.replace(/[^\d]/g, "");
    const ok = digits.length >= (st.minDigits ?? 1) && digits.length <= (st.maxDigits ?? 20);
    if (ok && st.readBack) lines.push({ from: "system", text: `You entered ${digits.split("").join(" ")}. Press 1 to confirm.` }, { from: "caller", text: "1" });
    if (ok) return simulate(root, exitStep(st, "ok"), { ...state, lines, vars: { ...state.vars, [st.variable ?? "digits"]: digits }, path: [...state.path, `Entered ${st.variable}`] }, env);
    if (state.tries + 1 < (st.retries ?? 2)) return { ...state, lines: [...lines, { from: "system", text: "Sorry, that didn't work. " + (st.prompt ?? "") }], tries: state.tries + 1 };
    return simulate(root, exitStep(st, "none"), { ...state, lines, path: [...state.path, "No valid input"] }, env);
  }
  if (st.kind === "menu" && st.starRepeat && input.trim() === "*") {
    return { ...state, lines: [...lines, { from: "system", text: st.autoPrompt ? menuPrompt(st) : st.prompt ?? "" }] };
  }
  const lower = input.trim().toLowerCase();
  const opt = (st.options ?? []).find((o) => o.key === input.trim() || (st.speech && lower && o.label.toLowerCase().includes(lower)));
  if (opt) {
    const vars = st.kind === "language" && opt.lang ? { ...state.vars, language: LANGUAGES[opt.lang] } : state.vars;
    return simulate(root, exitStep(st, `key:${opt.key}`), { ...state, lines, vars, path: [...state.path, `${opt.key} ${opt.label}`] }, env);
  }
  if (st.kind === "menu" && st.zeroToPerson && input.trim() === "0") {
    return simulate(root, exitStep(st, "key:0"), { ...state, lines, path: [...state.path, "0 Talk to a person"] }, env);
  }
  if (state.tries + 1 < (st.retries ?? 2)) return { ...state, lines: [...lines, { from: "system", text: st.retryPrompt || ((input ? "That's not a valid option. " : "") + (st.autoPrompt ? menuPrompt(st) : st.prompt ?? "")) }], tries: state.tries + 1 };
  return simulate(root, exitStep(st, "none"), { ...state, lines, path: [...state.path, "No valid choice"] }, env);
}

export const SIM_START: SimState = { stepId: null, lines: [], waiting: false, tries: 0, vars: {}, ended: false, path: [] };
