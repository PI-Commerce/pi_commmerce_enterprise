/**
 * Voice channel: connections to the Pi Commerce voice platform, the phone
 * numbers mapped to agents, and the call log. Types, demo data and pure
 * helpers for Channels -> Voice.
 *
 * Bring your own telephony (BYOT): you keep your numbers, carrier contracts,
 * TRAI/DND compliance, IVR and dialer. Your SBC, IVR, dialer or app always
 * starts the call (sends the SIP INVITE) and Pi Commerce answers it. Two ways
 * to connect:
 *  - Private SIP trunk, over a site-to-site IPsec tunnel or a dedicated leased
 *    line (SIP over UDP 5061, RTP on UDP 30000-40000, allowlisted SBC IPs).
 *    Incoming calls are matched to an agent by the dialed number in the
 *    Diversion header. Outgoing calls from your dialer carry a hex call
 *    reference in the User-to-User header.
 *  - App and web calling, over public WSS (TCP 443, DTLS-SRTP, Opus). Each
 *    call carries a short-lived token in X-JWT-TOKEN and a CallContext header
 *    whose scenario picks the agent.
 * When Pi Commerce can't take a call it rejects it before answering (403, 503,
 * ...) so your IVR fails over to your human queue. There is no SIP REFER, no
 * forwarding and no voicemail on the Pi Commerce side.
 *
 * In-memory only; see {@link file://./voice-store.ts} for the reactive store.
 */
import { AGENT_RECORDS, type AgentRecord } from "@/lib/agent-data";

/* ----------------------------------------------------------------- */
/* Numbers                                                            */
/* ----------------------------------------------------------------- */

export type VoiceNumberType = "local" | "toll_free";
/** Incoming = a helpline number your IVR sends to an agent. Outgoing = caller ID your dialer calls from. */
export type VoiceNumberUse = "inbound" | "outbound" | "both";
/** "activating" until Pi Commerce confirms the number's mapping. */
export type VoiceNumberStatus = "active" | "activating";
export type CallerIdReputation = "good" | "at_risk" | "flagged";

/** Rolling 7-day usage for a number. */
export type VoiceNumberStats = {
  /** Incoming calls your IVR sent to Pi Commerce for this number. */
  inbound: number;
  /** Incoming calls the agent answered. */
  answered: number;
  /** Incoming calls Pi Commerce rejected before answering, so your IVR failed them over. */
  failedOver: number;
  /** Answered customers your dialer connected to an agent, calling from this number. */
  outbound: number;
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
  /** The private SIP trunk your IVR or dialer sends this number's calls over. */
  connectionId: string;
  /** The agent that answers incoming calls (matched on the Diversion header). */
  agentId?: string;
  addedOn: string;
  /** How carriers and caller ID apps rate this number. Matters for outgoing calls. */
  reputation: CallerIdReputation;
  stats: VoiceNumberStats;
};

export const NUMBER_TYPE_LABEL: Record<VoiceNumberType, string> = {
  local: "Local",
  toll_free: "Toll-free",
};

export const USE_LABEL: Record<VoiceNumberUse, string> = {
  inbound: "Incoming",
  outbound: "Outgoing",
  both: "Incoming and outgoing",
};

export const REPUTATION_LABEL: Record<CallerIdReputation, string> = {
  good: "Good",
  at_risk: "At risk",
  flagged: "Flagged as spam",
};

export const EMPTY_STATS: VoiceNumberStats = {
  inbound: 0, answered: 0, failedOver: 0, outbound: 0, minutes: 0, daily: [0, 0, 0, 0, 0, 0, 0],
};

/* ----------------------------------------------------------------- */
/* Connections                                                        */
/* ----------------------------------------------------------------- */

export type ConnectionKind = "private_sip" | "app_wss";
export type NetworkPath = "ipsec" | "leased_line";
/** Submitted -> network being set up -> go-live tests -> live. */
export type ConnectionStatus = "submitted" | "setting_up" | "certifying" | "live";
export type Codec = "PCMA" | "G729";
export type DtmfMethod = "rfc2833" | "sip_info";
/** What your dialer puts in From on outgoing calls: the customer's mobile number, or their customer ID. */
export type IdentityType = "MOBILENO" | "CUSTID";
/** How a call reaches your human team. SIP REFER isn't supported, so it's one of these. */
export type Escalation = "platform_transfer" | "callback" | "disconnect";
export type GateId = "network" | "routing" | "media" | "dtmf" | "teardown" | "failover";
export type GateStatus = "passed" | "pending" | "failed";

/** Your side of a site-to-site IPsec tunnel. */
export type IpsecTunnel = {
  peerIp: string;
  ikeVersion: "IKEv2" | "IKEv1";
  encryption: string;
  integrity: string;
  dhGroup: string;
  /** Your subnets that talk to Pi Commerce over the tunnel. */
  encryptionDomains: string[];
};

/** Hand-off details of a dedicated leased line. */
export type LeasedCircuit = {
  carrier: string;
  circuitId: string;
  /** Where the circuit is handed off, e.g. a data centre. */
  handoff: string;
  bandwidthMbps: number;
};

export type PrivateSip = {
  path: NetworkPath;
  tunnel?: IpsecTunnel;
  circuit?: LeasedCircuit;
  /** Static SBC, IVR or dialer IPs Pi Commerce allowlists (they send from port 5060). */
  sbcIps: string[];
  /** Your IVR sends helpline calls to agents. */
  inbound: boolean;
  /** Your dialer connects answered customers to agents. */
  outbound: boolean;
  identityType: IdentityType;
  codecs: Codec[];
  dtmf: DtmfMethod;
};

/** An app or web calling scenario and the agent that takes it. */
export type AppScenario = { id: string; scenario: string; subType: string; agentId?: string };

export type AppWss = {
  /** CallContext "Org", e.g. RETAIL. */
  org: string;
  /** CallContext "BusinessVertical", e.g. SUPPORT. */
  vertical: string;
  scenarios: AppScenario[];
};

/** What Pi Commerce sends back once it has set up its side. */
export type PlatformDetails = {
  /** Private SIP address your SBC sends INVITEs to (UDP 5061). */
  sipIp?: string;
  /** The user part of the Request-URI, e.g. sip:<dnis>@<sipIp>:5061. */
  dnis?: string;
  /** Media proxy addresses your firewall opens UDP 30000-40000 to. */
  mediaRange?: string;
  /** Pi Commerce's tunnel end (IPsec only). */
  tunnelPeer?: string;
  /** Key for the authentication API that issues X-JWT-TOKEN (app and web only). */
  authKeyId?: string;
};

export type VoiceConnection = {
  id: string;
  kind: ConnectionKind;
  name: string;
  createdOn: string;
  status: ConnectionStatus;
  sip?: PrivateSip;
  app?: AppWss;
  /** Most calls at once, as forecast at onboarding. */
  peakConcurrency: number;
  /** New calls per second, as forecast at onboarding. */
  cps: number;
  /** Where your IVR sends calls Pi Commerce rejects. */
  failover: { target: string; label: string };
  escalation: Escalation;
  platform?: PlatformDetails;
  gates: Record<GateId, GateStatus>;
  /** Round trip of the latest SIP OPTIONS keepalive, once traffic flows. */
  keepaliveRttMs?: number;
};

/** Your tenant on the Pi Commerce voice platform. */
export const TENANT_ID = "acme";

/** Public signalling address for app and web calling. */
export const APP_WSS_ENDPOINT = "wss://agentic-voice-opensips-appcalling.paytm.com:443";

export const PLATFORM_PORTS = {
  sip: "UDP 5061",
  clientSource: "UDP 5060",
  media: "UDP 30000-40000",
  wss: "TCP 443",
};

export const CONNECTION_KIND_LABEL: Record<ConnectionKind, string> = {
  private_sip: "Private SIP trunk",
  app_wss: "App and web calling",
};

export const NETWORK_PATH_LABEL: Record<NetworkPath, string> = {
  ipsec: "Site-to-site IPsec tunnel",
  leased_line: "Dedicated leased line",
};

export const STATUS_LABEL: Record<ConnectionStatus, string> = {
  submitted: "Submitted",
  setting_up: "Setting up network",
  certifying: "Go-live tests",
  live: "Live",
};

export const CODEC_LABEL: Record<Codec, string> = { PCMA: "G.711 A-law (PCMA)", G729: "G.729" };
export const DTMF_LABEL: Record<DtmfMethod, string> = { rfc2833: "RFC 2833 (telephone-event)", sip_info: "SIP INFO" };
export const IDENTITY_LABEL: Record<IdentityType, string> = {
  MOBILENO: "Customer's mobile number",
  CUSTID: "Customer ID",
};

export const ESCALATION_LABEL: Record<Escalation, string> = {
  platform_transfer: "Pi Commerce transfers the call to your team",
  callback: "Pi Commerce books a callback from your team",
  disconnect: "The agent ends the call with a reason, and your IVR re-routes it",
};

/** The six go-live tests every connection passes before production traffic. */
export const GATES: { id: GateId; title: string; sip: string; app: string }[] = [
  {
    id: "network",
    title: "Network and keepalive",
    sip: "The tunnel or circuit is up, and SIP OPTIONS from your SBC get 200 OK.",
    app: "Your app connects over WSS, and SIP OPTIONS get 200 OK.",
  },
  {
    id: "routing",
    title: "Call identification and routing",
    sip: "The Diversion header (incoming) and User-to-User header (outgoing) land on the right agent.",
    app: "X-JWT-TOKEN and CallContext land on the right agent.",
  },
  {
    id: "media",
    title: "Media and codecs",
    sip: "180 Ringing, 200 OK and ACK complete, with clean two-way audio through the media proxy.",
    app: "180 Ringing, 200 OK and ACK complete, with clean two-way Opus audio.",
  },
  {
    id: "dtmf",
    title: "Keypad tones",
    sip: "Digits sent by RFC 2833 or SIP INFO are recognised.",
    app: "Digits sent as telephone-event are recognised.",
  },
  {
    id: "teardown",
    title: "Clean hang-up",
    sip: "Hang-ups from either side complete with 200 OK and a Q.850 reason. No hung channels.",
    app: "Hang-ups from either side complete with 200 OK and a Q.850 reason.",
  },
  {
    id: "failover",
    title: "Failover drill",
    sip: "Test 403 and 503 rejections send callers to your fallback queue with no dead air.",
    app: "Test 403 and 503 rejections show your in-app fallback with no dead air.",
  },
];

export const ALL_PENDING: Record<GateId, GateStatus> = {
  network: "pending", routing: "pending", media: "pending", dtmf: "pending", teardown: "pending", failover: "pending",
};

const ALL_PASSED: Record<GateId, GateStatus> = {
  network: "passed", routing: "passed", media: "passed", dtmf: "passed", teardown: "passed", failover: "passed",
};

/** How Pi Commerce rejects a call it can't take, and what your SBC or IVR must do. */
export const SIP_FAILURES: { code: number; name: string; meaning: string; action: string }[] = [
  { code: 400, name: "Bad Request", meaning: "Malformed SIP headers, a bad User-to-User value, or bad CallContext.", action: "Don't retry the same call. Send it to your fallback IVR and alert your integration team." },
  { code: 403, name: "Forbidden", meaning: "Number not mapped, token not valid, or the outgoing call's reference has expired.", action: "Don't retry. Send the caller to your fallback IVR or human queue." },
  { code: 408, name: "Request Timeout", meaning: "Call setup timed out.", action: "Fail over at once to your backup route or human queue." },
  { code: 483, name: "Too Many Hops", meaning: "Max-Forwards ran out: a routing loop.", action: "Check your SBC routing rules. Don't loop the call back." },
  { code: 500, name: "Internal Server Error", meaning: "No agent capacity free, or the tenant couldn't be resolved.", action: "Fail over at once to your human queue." },
  { code: 503, name: "Service Unavailable", meaning: "The agent isn't live, or a dependency is down. Pi Commerce never answers without a live agent.", action: "Fail over at once to your human queue. Alert your NOC if it keeps happening." },
];

export const isLive = (c: VoiceConnection) => c.status === "live";
export const gatesPassed = (c: VoiceConnection) => GATES.filter((g) => c.gates[g.id] === "passed").length;

/** "Private SIP trunk · IPsec tunnel" / "App and web calling". */
export function connectionSummary(c: VoiceConnection): string {
  if (c.kind === "app_wss") return CONNECTION_KIND_LABEL.app_wss;
  return `${CONNECTION_KIND_LABEL.private_sip} · ${c.sip?.path === "leased_line" ? "Leased line" : "IPsec tunnel"}`;
}

/* ----------------------------------------------------------------- */
/* Wire helpers                                                       */
/* ----------------------------------------------------------------- */

/** ASCII to hex, two characters per byte, as the User-to-User header expects. */
export function toHex(s: string): string {
  return Array.from(new TextEncoder().encode(s)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The ASCII call reference "<tenantId>#<identityType>#<txnId>". */
export const uuiPlain = (identity: IdentityType, txnId: string) => `${TENANT_ID}#${identity}#${txnId}`;

/** The CallContext header value for an app or web call. */
export function callContextHeader(app: Pick<AppWss, "org" | "vertical">, s: Pick<AppScenario, "scenario" | "subType">): string {
  const parts = [
    ["Tenant", TENANT_ID],
    ["Org", app.org],
    ["BusinessVertical", app.vertical],
    ["Scenario", s.scenario],
    ...(s.subType ? [["ScenarioSub-Type", s.subType]] : []),
    ["Channel", "app-voice"],
  ];
  return parts.map(([k, v]) => `"${k}"="${v}"`).join(";");
}

/** E.164 with no spaces, e.g. "+912071174400". */
export const compactE164 = (e164: string) => e164.replace(/[^\d+]/g, "");

/* ----------------------------------------------------------------- */
/* Validation and formatting                                          */
/* ----------------------------------------------------------------- */

/** Digits only, for comparing numbers typed in different formats. */
export const phoneDigits = (s: string) => s.replace(/[^\d]/g, "");

/** A single IPv4 address. */
export function isIpv4(s: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s.trim());
  return !!m && m.slice(1).every((o) => Number(o) <= 255);
}

/** An IPv4 subnet in CIDR form, e.g. 10.40.12.0/24. */
export function isCidr(s: string): boolean {
  const [ip, bits, extra] = s.trim().split("/");
  return extra === undefined && isIpv4(ip ?? "") && bits !== undefined && /^\d{1,2}$/.test(bits) && Number(bits) <= 32;
}

/** Two-digit STD codes for the metros; everything else is grouped generically. */
const STD_CITY: Record<string, string> = {
  "11": "Delhi", "20": "Pune", "22": "Mumbai", "33": "Kolkata", "40": "Hyderabad", "44": "Chennai", "79": "Ahmedabad", "80": "Bengaluru",
};

/**
 * Normalise a typed Indian number ("+918041234567", "08041234567") to display
 * form ("+91 80 4123 4567"). Returns undefined when it isn't one.
 */
export function formatIndianNumber(raw: string): string | undefined {
  let d = phoneDigits(raw);
  if (raw.trim().startsWith("+")) {
    if (!d.startsWith("91")) return undefined;
    d = d.slice(2);
  } else if (d.startsWith("0")) {
    d = d.slice(1);
  } else if (d.length === 12 && d.startsWith("91")) {
    d = d.slice(2);
  }
  if (d.startsWith("1800") && (d.length === 10 || d.length === 11)) return `+91 1800 ${d.slice(4, 7)} ${d.slice(7)}`;
  if (d.length !== 10) return undefined;
  // Helplines are mostly landlines, so metro codes (80, 79, ...) win over the mobile pattern.
  if (STD_CITY[d.slice(0, 2)]) return `+91 ${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}`;
  if (/^[6-9]/.test(d)) return `+91 ${d.slice(0, 5)} ${d.slice(5)}`;
  return `+91 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
}

/** Best guess at the kind of number and where it is, from its code. */
export function placeOf(e164: string): { type: VoiceNumberType; city: string } {
  const d = phoneDigits(e164);
  if (d.startsWith("911800")) return { type: "toll_free", city: "India (national)" };
  if (d.startsWith("91")) return { type: "local", city: STD_CITY[d.slice(2, 4)] ?? "India" };
  return { type: "local", city: "International" };
}

/* ----------------------------------------------------------------- */
/* Demo data                                                          */
/* ----------------------------------------------------------------- */

export const SEED_CONNECTIONS: VoiceConnection[] = [
  {
    id: "vc_pune",
    kind: "private_sip",
    name: "Pune contact centre trunk",
    createdOn: "21 Aug 2026",
    status: "live",
    sip: {
      path: "ipsec",
      tunnel: {
        peerIp: "115.112.44.20",
        ikeVersion: "IKEv2",
        encryption: "AES-256-GCM",
        integrity: "SHA-256",
        dhGroup: "Group 20 (ECP-384)",
        encryptionDomains: ["10.40.12.0/24"],
      },
      sbcIps: ["10.40.12.11", "10.40.12.12"],
      inbound: true,
      outbound: true,
      identityType: "MOBILENO",
      codecs: ["PCMA", "G729"],
      dtmf: "rfc2833",
    },
    peakConcurrency: 60,
    cps: 5,
    failover: { target: "+91 20 6650 1000", label: "Pune human queue" },
    escalation: "disconnect",
    platform: { sipIp: "10.200.8.21", dnis: "acme-pune", mediaRange: "10.200.8.32/28", tunnelPeer: "13.235.18.90" },
    gates: ALL_PASSED,
    keepaliveRttMs: 18,
  },
  {
    id: "vc_mumbai",
    kind: "private_sip",
    name: "Mumbai helpline",
    createdOn: "02 Dec 2026",
    status: "certifying",
    sip: {
      path: "leased_line",
      circuit: { carrier: "Tata Tele Services", circuitId: "TTSL-MPLS-448812", handoff: "Equinix MB1, Mumbai", bandwidthMbps: 50 },
      sbcIps: ["172.20.4.10"],
      inbound: true,
      outbound: false,
      identityType: "MOBILENO",
      codecs: ["PCMA"],
      dtmf: "sip_info",
    },
    peakConcurrency: 120,
    cps: 10,
    failover: { target: "+91 22 6140 9000", label: "Mumbai support queue" },
    escalation: "platform_transfer",
    platform: { sipIp: "10.200.9.14", dnis: "acme-mumbai", mediaRange: "10.200.9.48/28" },
    gates: { network: "passed", routing: "passed", media: "passed", dtmf: "failed", teardown: "pending", failover: "pending" },
    keepaliveRttMs: 6,
  },
  {
    id: "vc_app",
    kind: "app_wss",
    name: "ACME app voice",
    createdOn: "05 Oct 2026",
    status: "live",
    app: {
      org: "RETAIL",
      vertical: "SUPPORT",
      scenarios: [
        { id: "sc_refund", scenario: "order_help", subType: "refund", agentId: "a_support_voice" },
        { id: "sc_loan", scenario: "loan_offer", subType: "", agentId: "a_voice_react" },
      ],
    },
    peakConcurrency: 200,
    cps: 20,
    failover: { target: "In-app message with a call-back option", label: "In-app fallback" },
    escalation: "callback",
    platform: { authKeyId: "vk_live_acme_7Q2M9X" },
    gates: ALL_PASSED,
    keepaliveRttMs: 41,
  },
];

export const SEED_VOICE_NUMBERS: VoiceNumber[] = [
  {
    id: "pn_support",
    e164: "+91 1800 266 4411",
    label: "Customer support line",
    type: "toll_free",
    city: "India (national)",
    status: "active",
    use: "inbound",
    connectionId: "vc_pune",
    agentId: "a_support_voice",
    addedOn: "21 Aug 2026",
    reputation: "good",
    stats: { inbound: 4812, answered: 4766, failedOver: 46, outbound: 0, minutes: 13240, daily: [612, 655, 701, 688, 742, 803, 611] },
  },
  {
    id: "pn_mum",
    e164: "+91 22 6140 2200",
    label: "Mumbai reactivation line",
    type: "local",
    city: "Mumbai",
    status: "active",
    use: "both",
    connectionId: "vc_pune",
    agentId: "a_voice_react",
    addedOn: "21 Aug 2026",
    reputation: "good",
    stats: { inbound: 386, answered: 371, failedOver: 15, outbound: 4378, minutes: 9870, daily: [690, 710, 688, 702, 640, 615, 589] },
  },
  {
    id: "pn_sip_pune",
    e164: "+91 20 7117 4400",
    label: "Pune contact centre",
    type: "local",
    city: "Pune",
    status: "active",
    use: "inbound",
    connectionId: "vc_pune",
    agentId: "a_support_voice",
    addedOn: "21 Aug 2026",
    reputation: "good",
    stats: { inbound: 1288, answered: 1136, failedOver: 152, outbound: 0, minutes: 3020, daily: [190, 204, 197, 211, 186, 172, 128] },
  },
  {
    id: "pn_del",
    e164: "+91 11 4100 8800",
    label: "Delhi win-back line",
    type: "local",
    city: "Delhi",
    status: "active",
    use: "both",
    connectionId: "vc_pune",
    agentId: "a_winback",
    addedOn: "04 Sep 2026",
    reputation: "at_risk",
    stats: { inbound: 64, answered: 0, failedOver: 64, outbound: 0, minutes: 38, daily: [12, 10, 9, 11, 8, 7, 7] },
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
    connectionId: "vc_pune",
    agentId: "a_support_voice",
    addedOn: "21 Aug 2026",
    reputation: "good",
    stats: { inbound: 42, answered: 42, failedOver: 0, outbound: 15, minutes: 64, daily: [6, 9, 12, 8, 10, 7, 8] },
  },
  {
    id: "pn_mum_help",
    e164: "+91 22 6140 9100",
    label: "Mumbai helpline",
    type: "local",
    city: "Mumbai",
    status: "activating",
    use: "inbound",
    connectionId: "vc_mumbai",
    agentId: "a_support_voice",
    addedOn: "02 Dec 2026",
    reputation: "good",
    stats: EMPTY_STATS,
  },
];

/* ----------------------------------------------------------------- */
/* Helpers                                                            */
/* ----------------------------------------------------------------- */

export const takesIncoming = (n: Pick<VoiceNumber, "use">) => n.use === "inbound" || n.use === "both";
export const makesOutgoing = (n: Pick<VoiceNumber, "use">) => n.use === "outbound" || n.use === "both";

/** Voice agents that can answer a number or scenario. */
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

/** Share of incoming calls the agent answered (0..1), or undefined with no calls. */
export function answerRate(s: VoiceNumberStats): number | undefined {
  return s.inbound > 0 ? s.answered / s.inbound : undefined;
}

export const pct = (v?: number) => (v === undefined ? "-" : `${Math.round(v * 1000) / 10}%`);

export type HealthTone = "good" | "warn" | "bad" | "muted";
export type HealthIssue = { tone: HealthTone; label: string; detail: string };

const TONE_RANK: Record<HealthTone, number> = { bad: 0, warn: 1, muted: 2, good: 3 };

/**
 * Everything worth flagging about a number, worst first. Empty = healthy.
 * Pass the number's connection to also check the trunk it uses.
 */
export function healthIssues(n: VoiceNumber, conn?: VoiceConnection): HealthIssue[] {
  if (conn && !isLive(conn)) {
    return [{ tone: "muted", label: "Trunk not live", detail: `${conn.name} is at "${STATUS_LABEL[conn.status]}". Calls on this number start once it passes its go-live tests.` }];
  }
  if (n.status === "activating") {
    return [{ tone: "muted", label: "Confirming", detail: "Pi Commerce is confirming this number's mapping. Until then its calls are rejected with 403, so your IVR fails them over." }];
  }
  const out: HealthIssue[] = [];
  const s = n.stats;
  const sip = conn?.sip;

  if (sip && takesIncoming(n) && !sip.inbound) {
    out.push({ tone: "bad", label: "Trunk takes no incoming", detail: `${conn!.name} isn't set up for incoming calls, so calls to this number are rejected with 403.` });
  }
  if (sip && makesOutgoing(n) && !sip.outbound) {
    out.push({ tone: "bad", label: "Trunk takes no outgoing", detail: `${conn!.name} isn't set up for your dialer, so calls from this number can't reach an agent.` });
  }

  if (takesIncoming(n)) {
    const agent = agentById(n.agentId);
    if (!agent) {
      out.push({ tone: "bad", label: "No agent", detail: "Calls to this number are rejected with 403, so your IVR fails every one over. Pick the agent that answers it." });
    } else if (agent.status !== "live") {
      out.push({
        tone: "warn",
        label: agent.status === "paused" ? "Agent paused" : "Agent not live",
        detail: `${agent.name} is ${agent.status}, so Pi Commerce rejects this number's calls with 503 and your IVR fails them over.`,
      });
    } else if (s.inbound > 0 && s.failedOver / s.inbound > 0.05) {
      out.push({
        tone: "warn",
        label: "Failovers",
        detail: `${s.failedOver.toLocaleString()} calls in the last 7 days were rejected because the agent had no free capacity, and went to your fallback queue. Ask Pi Commerce to raise the trunk's peak calls.`,
      });
    }
  }

  if (makesOutgoing(n)) {
    if (n.reputation === "flagged") {
      out.push({ tone: "bad", label: "Flagged as spam", detail: "Caller ID apps label calls from this number as spam. Stop dialing from it and move your campaigns to another number." });
    } else if (n.reputation === "at_risk") {
      out.push({ tone: "warn", label: "Spam risk", detail: "Customers reported earlier calls from this number as spam. Rest it, or lower daily call volume, before dialing from it again." });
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

/**
 * answered: an agent took an incoming call. connected: your dialer connected an
 * answered customer to an agent. failed_over: Pi Commerce rejected the call
 * before answering (see `sipCode`), so your IVR or app took it.
 */
export type VoiceCallOutcome = "answered" | "connected" | "failed_over";

export type VoiceCallRow = {
  id: string;
  /** Minutes before "now" (12:30 PM today in the demo). Drives the time label and sort. */
  minutesAgo: number;
  direction: "in" | "out";
  /** The number dialed (incoming) or called from (outgoing). Absent for app calls. */
  numberId?: string;
  /** App and web calls: the CallContext scenario. */
  scenario?: string;
  /** The customer's number, or the device for app calls. */
  counterpart: string;
  /** Known lead name, when the number matches one. */
  customer?: string;
  /** The agent that spoke on the call, if any. */
  agentId?: string;
  outcome: VoiceCallOutcome;
  /** The SIP code Pi Commerce rejected the call with. */
  sipCode?: number;
  /** Why the call ended up where it did, e.g. "Agent paused". */
  reason?: string;
  durationSec: number;
};

export const OUTCOME_LABEL: Record<VoiceCallOutcome, string> = {
  answered: "Answered by agent",
  connected: "Connected by dialer",
  failed_over: "Failed over",
};

export const OUTCOME_TONE: Record<VoiceCallOutcome, HealthTone> = {
  answered: "good",
  connected: "good",
  failed_over: "warn",
};

export const SEED_VOICE_CALLS: VoiceCallRow[] = [
  { id: "c01", minutesAgo: 3,    direction: "in",  numberId: "pn_support",  counterpart: "+91 98201 44718", customer: "Riya Sharma",     agentId: "a_support_voice", outcome: "answered",  durationSec: 214 },
  { id: "c02", minutesAgo: 6,    direction: "in",  scenario: "order_help / refund", counterpart: "App user 4471", customer: "Sana Khan", agentId: "a_support_voice", outcome: "answered", durationSec: 131 },
  { id: "c03", minutesAgo: 11,   direction: "out", numberId: "pn_mum",      counterpart: "+91 99870 11245", customer: "Arjun Mehta",     agentId: "a_voice_react",   outcome: "connected", durationSec: 142 },
  { id: "c04", minutesAgo: 14,   direction: "in",  numberId: "pn_sip_pune", counterpart: "+91 90110 23876",                               agentId: "a_support_voice", outcome: "answered",  durationSec: 156 },
  { id: "c05", minutesAgo: 18,   direction: "in",  numberId: "pn_mum",      counterpart: "+91 97690 33012", customer: "Neha Gupta",      agentId: "a_voice_react",   outcome: "answered",  reason: "Returned a missed call", durationSec: 98 },
  { id: "c06", minutesAgo: 22,   direction: "in",  numberId: "pn_del",      counterpart: "+91 98110 70456", customer: "Rahul Verma",                                 outcome: "failed_over", sipCode: 503, reason: "Agent paused", durationSec: 0 },
  { id: "c07", minutesAgo: 26,   direction: "in",  numberId: "pn_sip_pune", counterpart: "+91 70200 55190",                                                         outcome: "failed_over", sipCode: 500, reason: "No agent capacity free", durationSec: 0 },
  { id: "c08", minutesAgo: 34,   direction: "out", numberId: "pn_mum",      counterpart: "+91 98190 22715", customer: "Pooja Nair",      agentId: "a_voice_react",   outcome: "connected", durationSec: 176 },
  { id: "c09", minutesAgo: 41,   direction: "in",  numberId: "pn_support",  counterpart: "+91 91678 80412",                               agentId: "a_support_voice", outcome: "answered",  durationSec: 302 },
  { id: "c10", minutesAgo: 48,   direction: "out", numberId: "pn_mum",      counterpart: "+91 99300 41877", customer: "Vikram Singh",                                outcome: "failed_over", sipCode: 403, reason: "Call reference expired", durationSec: 0 },
  { id: "c11", minutesAgo: 55,   direction: "in",  numberId: "pn_test_blr", counterpart: "+91 98450 12090", customer: "Internal test",   agentId: "a_support_voice", outcome: "answered",  durationSec: 65 },
  { id: "c12", minutesAgo: 63,   direction: "in",  scenario: "loan_offer",  counterpart: "App user 9032",   customer: "Aditya Rao",      agentId: "a_voice_react",   outcome: "answered",  durationSec: 188 },
  { id: "c13", minutesAgo: 72,   direction: "in",  numberId: "pn_sip_pune", counterpart: "+91 98220 64531",                               agentId: "a_support_voice", outcome: "answered",  durationSec: 241 },
  { id: "c14", minutesAgo: 85,   direction: "out", numberId: "pn_mum",      counterpart: "+91 98920 56034", customer: "Meera Joshi",     agentId: "a_voice_react",   outcome: "connected", durationSec: 121 },
  { id: "c15", minutesAgo: 96,   direction: "in",  numberId: "pn_support",  counterpart: "+91 90040 77215", customer: "Ishaan Malhotra", agentId: "a_support_voice", outcome: "answered",  durationSec: 133 },
  { id: "c16", minutesAgo: 110,  direction: "in",  numberId: "pn_del",      counterpart: "+91 98990 31540",                                                         outcome: "failed_over", sipCode: 503, reason: "Agent paused", durationSec: 0 },
  { id: "c17", minutesAgo: 128,  direction: "in",  numberId: "pn_sip_pune", counterpart: "+91 95520 18804",                                                         outcome: "failed_over", sipCode: 500, reason: "No agent capacity free", durationSec: 0 },
  { id: "c18", minutesAgo: 145,  direction: "out", numberId: "pn_test_blr", counterpart: "+91 98450 12090", customer: "Internal test",   agentId: "a_voice_react",   outcome: "connected", durationSec: 54 },
  { id: "c19", minutesAgo: 238,  direction: "in",  numberId: "pn_support",  counterpart: "+91 98450 66713", customer: "Sneha Kulkarni",  agentId: "a_support_voice", outcome: "answered",  durationSec: 176 },
  { id: "c20", minutesAgo: 800,  direction: "in",  scenario: "order_help / refund", counterpart: "App user 1182",                                                   outcome: "failed_over", sipCode: 403, reason: "Token expired", durationSec: 0 },
  { id: "c21", minutesAgo: 960,  direction: "in",  numberId: "pn_sip_pune", counterpart: "+91 97300 88412",                               agentId: "a_support_voice", outcome: "answered",  durationSec: 260 },
  { id: "c22", minutesAgo: 1110, direction: "in",  numberId: "pn_mum",      counterpart: "+91 98670 22109", customer: "Farhan Qureshi",  agentId: "a_voice_react",   outcome: "answered",  reason: "Returned a missed call", durationSec: 87 },
  { id: "c23", minutesAgo: 1180, direction: "out", numberId: "pn_mum",      counterpart: "+91 98670 22109", customer: "Farhan Qureshi",  agentId: "a_voice_react",   outcome: "connected", durationSec: 64 },
  { id: "c24", minutesAgo: 1300, direction: "in",  numberId: "pn_sip_pune", counterpart: "+91 99600 11834",                                                         outcome: "failed_over", sipCode: 408, reason: "Call setup timed out", durationSec: 0 },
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
