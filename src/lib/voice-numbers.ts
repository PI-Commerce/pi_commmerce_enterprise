/**
 * Voice channel: phone numbers, how each is used, and who answers incoming
 * calls. Types, demo data and pure helpers for Channels -> Voice.
 *
 * Routing model: every number that takes incoming calls is answered by exactly
 * one voice agent. Two rules cover the times that agent cannot take the call:
 *  - outside hours (the number's open hours are closed), and
 *  - the agent can't answer (every concurrent line is busy, or the agent is not
 *    live).
 * Each rule ends in a voicemail, a forward to a phone number, or (outside hours
 * only) a recorded message.
 *
 * In-memory only; see {@link file://./voice-store.ts} for the reactive store.
 */
import { AGENT_RECORDS, type AgentRecord } from "@/lib/agent-data";

export type VoiceNumberType = "local" | "toll_free" | "sip";
export type VoiceNumberUse = "inbound" | "outbound" | "both";
export type VoiceNumberStatus = "active" | "activating";
export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export type AfterHoursAction = "voicemail" | "message" | "forward";
export type UnavailableAction = "queue" | "voicemail" | "forward";
export type CallerIdReputation = "good" | "at_risk" | "flagged";

export const WEEKDAYS: { id: Weekday; short: string }[] = [
  { id: "mon", short: "Mon" },
  { id: "tue", short: "Tue" },
  { id: "wed", short: "Wed" },
  { id: "thu", short: "Thu" },
  { id: "fri", short: "Fri" },
  { id: "sat", short: "Sat" },
  { id: "sun", short: "Sun" },
];

/** How incoming calls on a number are handled. */
export type InboundRouting = {
  /** The one voice agent that answers every incoming call. */
  agentId?: string;
  /** "always" = open 24x7; "custom" = open on `days` between `open` and `close` (IST). */
  hours: "always" | "custom";
  days: Weekday[];
  /** 24h "HH:MM". */
  open: string;
  close: string;
  /** What happens to a call that arrives outside hours. */
  afterHours: AfterHoursAction;
  /** Spoken before the call ends when `afterHours` is "message". */
  afterHoursMessage: string;
  /** What happens when the agent can't take the call (lines busy or agent not live). */
  unavailable: UnavailableAction;
  /** Longest a caller waits in the queue before going to voicemail. */
  maxWaitSec: number;
  /** E.164 number that "forward" rules send the call to. */
  forwardTo: string;
  /** Calls the agent can take at once on this number. */
  concurrentCalls: number;
};

/** Rolling 7-day usage for a number. */
export type VoiceNumberStats = {
  inbound: number;
  /** Incoming calls the agent answered. */
  answered: number;
  /** Incoming calls that arrived outside hours (handled by the outside-hours rule by design). */
  afterHours: number;
  /** Incoming calls in hours that the agent did not answer (queue hang-ups, voicemail). */
  missed: number;
  outbound: number;
  /** Outgoing calls the customer picked up. */
  connected: number;
  minutes: number;
  /** Total calls per day, oldest first (7 entries). */
  daily: number[];
};

export type VoiceNumber = {
  id: string;
  /** Display form, e.g. "+91 22 6140 2200". */
  e164: string;
  label: string;
  type: VoiceNumberType;
  city: string;
  status: VoiceNumberStatus;
  use: VoiceNumberUse;
  /** A test line, for trying agents before going live. */
  test?: boolean;
  /** SIP trunk name, for bring-your-own numbers. */
  trunkName?: string;
  /** Your provider's SIP URI that outgoing calls are sent to (bring-your-own only). */
  terminationUri?: string;
  addedOn: string;
  inbound: InboundRouting;
  /** How carriers and caller ID apps rate this number. Matters for outgoing calls. */
  reputation: CallerIdReputation;
  stats: VoiceNumberStats;
};

export const NUMBER_TYPE_LABEL: Record<VoiceNumberType, string> = {
  local: "Local",
  toll_free: "Toll-free",
  sip: "SIP trunk",
};

export const USE_LABEL: Record<VoiceNumberUse, string> = {
  inbound: "Incoming",
  outbound: "Outgoing",
  both: "Incoming and outgoing",
};

export const AFTER_HOURS_LABEL: Record<AfterHoursAction, string> = {
  voicemail: "Take a voicemail",
  message: "Play a message and end the call",
  forward: "Forward to a phone number",
};

export const UNAVAILABLE_LABEL: Record<UnavailableAction, string> = {
  queue: "Hold in a queue, then take a voicemail",
  voicemail: "Take a voicemail",
  forward: "Forward to a phone number",
};

export const REPUTATION_LABEL: Record<CallerIdReputation, string> = {
  good: "Good",
  at_risk: "At risk",
  flagged: "Flagged as spam",
};

export const DEFAULT_AFTER_HOURS_MESSAGE =
  "Thanks for calling. We're closed right now. Please call back during our working hours.";

export const ALL_DAYS: Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/** Routing for a number that has just been added. */
export function defaultInboundRouting(agentId?: string): InboundRouting {
  return {
    agentId,
    hours: "always",
    days: ["mon", "tue", "wed", "thu", "fri", "sat"],
    open: "09:00",
    close: "19:00",
    afterHours: "voicemail",
    afterHoursMessage: DEFAULT_AFTER_HOURS_MESSAGE,
    unavailable: "queue",
    maxWaitSec: 30,
    forwardTo: "",
    concurrentCalls: 5,
  };
}

export const EMPTY_STATS: VoiceNumberStats = {
  inbound: 0, answered: 0, afterHours: 0, missed: 0,
  outbound: 0, connected: 0, minutes: 0, daily: [0, 0, 0, 0, 0, 0, 0],
};

/* ----------------------------------------------------------------- */
/* Demo numbers                                                       */
/* ----------------------------------------------------------------- */

export const SEED_VOICE_NUMBERS: VoiceNumber[] = [
  {
    id: "pn_support",
    e164: "+91 1800 266 4411",
    label: "Customer support line",
    type: "toll_free",
    city: "India (national)",
    status: "active",
    use: "inbound",
    addedOn: "12 Mar 2026",
    inbound: {
      agentId: "a_support_voice",
      hours: "custom",
      days: ALL_DAYS,
      open: "08:00",
      close: "22:00",
      afterHours: "voicemail",
      afterHoursMessage: DEFAULT_AFTER_HOURS_MESSAGE,
      unavailable: "queue",
      maxWaitSec: 60,
      forwardTo: "",
      concurrentCalls: 25,
    },
    reputation: "good",
    stats: { inbound: 4812, answered: 4566, afterHours: 210, missed: 36, outbound: 0, connected: 0, minutes: 13240, daily: [612, 655, 701, 688, 742, 803, 611] },
  },
  {
    id: "pn_mum",
    e164: "+91 22 6140 2200",
    label: "Mumbai reactivation line",
    type: "local",
    city: "Mumbai",
    status: "active",
    use: "both",
    addedOn: "04 Feb 2026",
    inbound: {
      ...defaultInboundRouting("a_voice_react"),
      unavailable: "voicemail",
      concurrentCalls: 10,
    },
    reputation: "good",
    stats: { inbound: 386, answered: 371, afterHours: 0, missed: 15, outbound: 9120, connected: 4378, minutes: 9870, daily: [1320, 1410, 1388, 1452, 1366, 1290, 1280] },
  },
  {
    id: "pn_sip_pune",
    e164: "+91 20 7117 4400",
    label: "Pune contact centre",
    type: "sip",
    city: "Pune",
    status: "active",
    use: "inbound",
    trunkName: "ACME contact centre trunk",
    terminationUri: "sip:trunk.acmecorp.internal:5060",
    addedOn: "21 Aug 2026",
    inbound: {
      agentId: "a_support_voice",
      hours: "custom",
      days: ["mon", "tue", "wed", "thu", "fri", "sat"],
      open: "09:00",
      close: "19:00",
      afterHours: "forward",
      afterHoursMessage: DEFAULT_AFTER_HOURS_MESSAGE,
      unavailable: "queue",
      maxWaitSec: 45,
      forwardTo: "+91 20 6650 1000",
      concurrentCalls: 8,
    },
    reputation: "good",
    stats: { inbound: 1288, answered: 1040, afterHours: 96, missed: 152, outbound: 0, connected: 0, minutes: 3020, daily: [190, 204, 197, 211, 186, 172, 128] },
  },
  {
    id: "pn_del",
    e164: "+91 11 4100 8800",
    label: "Delhi win-back line",
    type: "local",
    city: "Delhi",
    status: "active",
    use: "both",
    addedOn: "04 Feb 2026",
    inbound: {
      ...defaultInboundRouting("a_winback"),
      unavailable: "voicemail",
    },
    reputation: "at_risk",
    stats: { inbound: 64, answered: 0, afterHours: 0, missed: 64, outbound: 0, connected: 0, minutes: 38, daily: [12, 10, 9, 11, 8, 7, 7] },
  },
  {
    id: "pn_test_blr",
    e164: "+91 80 3170 5928",
    label: "Bengaluru test line",
    type: "local",
    city: "Bengaluru",
    status: "active",
    use: "both",
    test: true,
    addedOn: "10 Jan 2026",
    inbound: {
      ...defaultInboundRouting("a_support_voice"),
      unavailable: "voicemail",
      concurrentCalls: 2,
    },
    reputation: "good",
    stats: { inbound: 42, answered: 42, afterHours: 0, missed: 0, outbound: 18, connected: 15, minutes: 64, daily: [6, 9, 12, 8, 10, 7, 8] },
  },
  {
    id: "pn_us",
    e164: "+1 415 555 0132",
    label: "US (San Francisco)",
    type: "local",
    city: "San Francisco",
    status: "active",
    use: "outbound",
    addedOn: "18 Jun 2026",
    inbound: defaultInboundRouting(),
    reputation: "good",
    stats: EMPTY_STATS,
  },
];

/* ----------------------------------------------------------------- */
/* Helpers                                                            */
/* ----------------------------------------------------------------- */

export const takesIncoming = (n: Pick<VoiceNumber, "use">) => n.use === "inbound" || n.use === "both";
export const makesOutgoing = (n: Pick<VoiceNumber, "use">) => n.use === "outbound" || n.use === "both";

/** Voice agents that can be put on a number. */
export function voiceAgentOptions(): AgentRecord[] {
  return Object.values(AGENT_RECORDS).filter((a) => a.type === "voice");
}

export function agentById(id?: string): AgentRecord | undefined {
  return id ? AGENT_RECORDS[id] : undefined;
}

/** Voice agents whose outgoing calls use this number as caller ID. */
export function agentsCallingFrom(numberId: string): AgentRecord[] {
  return voiceAgentOptions().filter((a) => a.settings?.phoneNumberId === numberId);
}

/** Compact day ranges, e.g. ["mon".."sat"] -> "Mon-Sat", all seven -> "Every day". */
export function formatDays(days: Weekday[]): string {
  const idx = WEEKDAYS.map((d) => d.id).filter((d) => days.includes(d)).map((d) => ALL_DAYS.indexOf(d));
  if (idx.length === 7) return "Every day";
  if (idx.length === 0) return "No days";
  const parts: string[] = [];
  let start = idx[0];
  let prev = idx[0];
  for (let i = 1; i <= idx.length; i++) {
    const cur = idx[i];
    if (cur === prev + 1) { prev = cur; continue; }
    const a = WEEKDAYS[start].short;
    const b = WEEKDAYS[prev].short;
    parts.push(start === prev ? a : prev === start + 1 ? `${a}, ${b}` : `${a}-${b}`);
    start = cur;
    prev = cur;
  }
  return parts.join(", ");
}

/** "24x7" or "Mon-Sat, 09:00 to 19:00". */
export function formatHours(r: InboundRouting): string {
  if (r.hours === "always") return "24x7";
  return `${formatDays(r.days)}, ${r.open} to ${r.close}`;
}

/** Share of in-hours incoming calls the agent answered (0..1), or undefined with no calls. */
export function answerRate(s: VoiceNumberStats): number | undefined {
  const inHours = s.inbound - s.afterHours;
  return inHours > 0 ? s.answered / inHours : undefined;
}

/** Share of outgoing calls the customer picked up (0..1), or undefined with no calls. */
export function pickupRate(s: VoiceNumberStats): number | undefined {
  return s.outbound > 0 ? s.connected / s.outbound : undefined;
}

export const pct = (v?: number) => (v === undefined ? "-" : `${Math.round(v * 1000) / 10}%`);

export type HealthTone = "good" | "warn" | "bad" | "muted";
export type HealthIssue = { tone: HealthTone; label: string; detail: string };

const TONE_RANK: Record<HealthTone, number> = { bad: 0, warn: 1, muted: 2, good: 3 };

/** Everything worth flagging about a number, worst first. Empty = healthy. */
export function healthIssues(n: VoiceNumber): HealthIssue[] {
  if (n.status === "activating") {
    return [{ tone: "muted", label: "Activating", detail: "Calls start once activation completes." }];
  }
  const out: HealthIssue[] = [];
  const s = n.stats;

  if (takesIncoming(n)) {
    const agent = agentById(n.inbound.agentId);
    if (!agent) {
      out.push({ tone: "bad", label: "No agent", detail: "Incoming calls can't be answered. Pick the agent that answers this number." });
    } else if (agent.status !== "live") {
      out.push({
        tone: "warn",
        label: agent.status === "paused" ? "Agent paused" : "Agent not live",
        detail: `${agent.name} is ${agent.status}, so every incoming call follows the "agent can't answer" rule (${UNAVAILABLE_LABEL[n.inbound.unavailable].toLowerCase()}).`,
      });
    } else {
      const rate = answerRate(s);
      if (rate !== undefined && rate < 0.9) {
        out.push({
          tone: "warn",
          label: "Missed calls",
          detail: `${s.missed.toLocaleString()} callers in the last 7 days hung up in the queue or went to voicemail because every line was busy. Raise the calls the agent can take at once.`,
        });
      }
    }
  }

  if (makesOutgoing(n)) {
    if (n.reputation === "flagged") {
      out.push({ tone: "bad", label: "Flagged as spam", detail: "Caller ID apps label calls from this number as spam. Stop outgoing calls from it and move them to another number." });
    } else if (n.reputation === "at_risk") {
      out.push({ tone: "warn", label: "Spam risk", detail: "Customers reported earlier calls from this number as spam. Rest it, or lower daily call volume, before calling from it again." });
    }
  }

  if (out.length === 0 && s.inbound + s.outbound === 0) {
    out.push({ tone: "muted", label: "Idle", detail: "No calls in the last 7 days." });
  }
  return out.sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone]);
}

/* ----------------------------------------------------------------- */
/* Call log                                                           */
/* ----------------------------------------------------------------- */

export type VoiceCallOutcome =
  | "answered" | "voicemail" | "forwarded" | "missed" | "message"
  | "connected" | "no_answer" | "busy";

export type VoiceCallRow = {
  id: string;
  /** Minutes before "now" (12:30 PM today in the demo). Drives the time label and sort. */
  minutesAgo: number;
  direction: "in" | "out";
  numberId: string;
  /** The customer's number. */
  counterpart: string;
  /** Known lead name, when the number matches one. */
  customer?: string;
  /** The agent that spoke on the call, if any. */
  agentId?: string;
  outcome: VoiceCallOutcome;
  /** Why the call ended up where it did, e.g. "Outside hours". */
  reason?: string;
  /** Talk time, or queue wait for a missed call (seconds). */
  durationSec: number;
};

export const OUTCOME_LABEL: Record<VoiceCallOutcome, string> = {
  answered: "Answered by agent",
  voicemail: "Voicemail",
  forwarded: "Forwarded",
  missed: "Missed",
  message: "Closed message",
  connected: "Connected",
  no_answer: "No answer",
  busy: "Busy",
};

export const OUTCOME_TONE: Record<VoiceCallOutcome, HealthTone> = {
  answered: "good",
  connected: "good",
  forwarded: "muted",
  voicemail: "warn",
  message: "muted",
  missed: "bad",
  no_answer: "muted",
  busy: "muted",
};

export const SEED_VOICE_CALLS: VoiceCallRow[] = [
  { id: "c01", minutesAgo: 3,    direction: "in",  numberId: "pn_support",  counterpart: "+91 98201 44718", customer: "Riya Sharma",     agentId: "a_support_voice", outcome: "answered",  durationSec: 214 },
  { id: "c02", minutesAgo: 7,    direction: "in",  numberId: "pn_sip_pune", counterpart: "+91 90110 23876",                               agentId: "a_support_voice", outcome: "answered",  durationSec: 156 },
  { id: "c03", minutesAgo: 11,   direction: "out", numberId: "pn_mum",      counterpart: "+91 99870 11245", customer: "Arjun Mehta",     agentId: "a_voice_react",   outcome: "connected", durationSec: 142 },
  { id: "c04", minutesAgo: 14,   direction: "out", numberId: "pn_mum",      counterpart: "+91 98330 66120", customer: "Kavya Iyer",      agentId: "a_voice_react",   outcome: "no_answer", durationSec: 0 },
  { id: "c05", minutesAgo: 18,   direction: "in",  numberId: "pn_mum",      counterpart: "+91 97690 33012", customer: "Neha Gupta",      agentId: "a_voice_react",   outcome: "answered",  reason: "Returned a missed call", durationSec: 98 },
  { id: "c06", minutesAgo: 22,   direction: "in",  numberId: "pn_del",      counterpart: "+91 98110 70456", customer: "Rahul Verma",                                 outcome: "voicemail", reason: "Agent paused", durationSec: 41 },
  { id: "c07", minutesAgo: 26,   direction: "in",  numberId: "pn_sip_pune", counterpart: "+91 70200 55190",                                                         outcome: "missed",    reason: "Lines busy, hung up in queue", durationSec: 38 },
  { id: "c08", minutesAgo: 34,   direction: "out", numberId: "pn_mum",      counterpart: "+91 98190 22715", customer: "Pooja Nair",      agentId: "a_voice_react",   outcome: "connected", durationSec: 176 },
  { id: "c09", minutesAgo: 41,   direction: "in",  numberId: "pn_support",  counterpart: "+91 91678 80412",                               agentId: "a_support_voice", outcome: "answered",  durationSec: 302 },
  { id: "c10", minutesAgo: 48,   direction: "out", numberId: "pn_mum",      counterpart: "+91 99300 41877", customer: "Vikram Singh",    agentId: "a_voice_react",   outcome: "busy",      durationSec: 0 },
  { id: "c11", minutesAgo: 55,   direction: "in",  numberId: "pn_test_blr", counterpart: "+91 98450 12090", customer: "Internal test",   agentId: "a_support_voice", outcome: "answered",  durationSec: 65 },
  { id: "c12", minutesAgo: 63,   direction: "in",  numberId: "pn_support",  counterpart: "+91 98864 31277", customer: "Aditya Rao",      agentId: "a_support_voice", outcome: "answered",  durationSec: 188 },
  { id: "c13", minutesAgo: 72,   direction: "in",  numberId: "pn_sip_pune", counterpart: "+91 98220 64531",                               agentId: "a_support_voice", outcome: "answered",  durationSec: 241 },
  { id: "c14", minutesAgo: 85,   direction: "out", numberId: "pn_mum",      counterpart: "+91 98920 56034", customer: "Meera Joshi",     agentId: "a_voice_react",   outcome: "connected", durationSec: 121 },
  { id: "c15", minutesAgo: 96,   direction: "in",  numberId: "pn_support",  counterpart: "+91 90040 77215", customer: "Ishaan Malhotra", agentId: "a_support_voice", outcome: "answered",  durationSec: 133 },
  { id: "c16", minutesAgo: 110,  direction: "in",  numberId: "pn_del",      counterpart: "+91 98990 31540",                                                         outcome: "voicemail", reason: "Agent paused", durationSec: 28 },
  { id: "c17", minutesAgo: 128,  direction: "in",  numberId: "pn_sip_pune", counterpart: "+91 95520 18804",                                                         outcome: "missed",    reason: "Lines busy, hung up in queue", durationSec: 45 },
  { id: "c18", minutesAgo: 145,  direction: "out", numberId: "pn_test_blr", counterpart: "+91 98450 12090", customer: "Internal test",   agentId: "a_voice_react",   outcome: "connected", durationSec: 54 },
  { id: "c19", minutesAgo: 238,  direction: "in",  numberId: "pn_support",  counterpart: "+91 98450 66713", customer: "Sneha Kulkarni",  agentId: "a_support_voice", outcome: "answered",  durationSec: 176 },
  { id: "c20", minutesAgo: 800,  direction: "in",  numberId: "pn_support",  counterpart: "+91 99456 20981",                                                         outcome: "voicemail", reason: "Outside hours", durationSec: 35 },
  { id: "c21", minutesAgo: 960,  direction: "in",  numberId: "pn_sip_pune", counterpart: "+91 97300 88412",                                                         outcome: "forwarded", reason: "Outside hours", durationSec: 260 },
  { id: "c22", minutesAgo: 1110, direction: "in",  numberId: "pn_mum",      counterpart: "+91 98670 22109", customer: "Farhan Qureshi",  agentId: "a_voice_react",   outcome: "answered",  reason: "Returned a missed call", durationSec: 87 },
  { id: "c23", minutesAgo: 1180, direction: "out", numberId: "pn_mum",      counterpart: "+91 98670 22109", customer: "Farhan Qureshi",  agentId: "a_voice_react",   outcome: "no_answer", durationSec: 0 },
  { id: "c24", minutesAgo: 1300, direction: "in",  numberId: "pn_sip_pune", counterpart: "+91 99600 11834",                                                         outcome: "forwarded", reason: "Outside hours", durationSec: 188 },
  { id: "c25", minutesAgo: 1390, direction: "in",  numberId: "pn_support",  counterpart: "+91 98860 45120", customer: "Divya Menon",     agentId: "a_support_voice", outcome: "answered",  durationSec: 245 },
  { id: "c26", minutesAgo: 1500, direction: "out", numberId: "pn_mum",      counterpart: "+91 98200 71834", customer: "Karan Bhatia",    agentId: "a_voice_react",   outcome: "connected", durationSec: 158 },
];

/** The demo's "now": 12:30 PM today, as minutes since midnight. */
const NOW_MIN = 12 * 60 + 30;

function clock(minOfDay: number): string {
  const h24 = Math.floor(minOfDay / 60);
  const m = minOfDay % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h24 < 12 ? "AM" : "PM"}`;
}

/** "Today, 11:42 AM" / "Yesterday, 6:05 PM" / "2 days ago". */
export function callTimeLabel(minutesAgo: number): string {
  if (minutesAgo <= NOW_MIN) return `Today, ${clock(NOW_MIN - minutesAgo)}`;
  if (minutesAgo <= NOW_MIN + 1440) return `Yesterday, ${clock(NOW_MIN + 1440 - minutesAgo)}`;
  return `${Math.ceil((minutesAgo - NOW_MIN) / 1440)} days ago`;
}

/** "3:34" from seconds. */
export function fmtDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
