/**
 * Voice channel: phone numbers, how each is answered, the connections that
 * bring them to Pi Commerce, number pools, and the call log. Types, demo data
 * and pure helpers for Channels -> Voice and Engage -> Inbound.
 *
 * Ways a number reaches Pi Commerce (a "connection"):
 *  - "pi": rented from Pi Commerce, after business KYC. Billed monthly.
 *  - "provider": a number in your own Exotel, Plivo, Twilio, Vobiz, Tata
 *    Smartflo, Knowlarity or Ozonetel account, connected with its API keys.
 *  - "sip": your carrier's SIP trunk over the internet (IP allowlist, digest
 *    or registration; TLS and SRTP available).
 *  - "private_sip": a private SIP trunk over a site-to-site IPsec tunnel or a
 *    dedicated leased line. Your SBC, IVR or dialer always starts the call;
 *    numbers are matched on the Diversion header, outgoing calls carry a
 *    User-to-User call reference.
 *  - "app_wss": app and web calling over WSS, with a token and CallContext
 *    on every call (no phone number).
 * A rented number can also take calls forwarded from any existing number.
 *
 * How a number is answered: straight by an AI agent (with open hours and an
 * outside-hours rule), by a call flow (menu IVR, see voice-flows.ts), or by
 * forwarding to a phone number.
 *
 * In-memory only; see {@link file://./voice-store.ts} for the reactive store.
 */
import { AGENT_RECORDS, type AgentRecord } from "@/lib/agent-data";

/* ----------------------------------------------------------------- */
/* Numbers                                                            */
/* ----------------------------------------------------------------- */

export type VoiceNumberType = "local" | "mobile" | "toll_free" | "promo_140" | "bfsi_1600" | "service_1601";
/** Incoming = takes calls. Outgoing = caller ID for agents and campaigns. */
export type VoiceNumberUse = "inbound" | "outbound" | "both";
/** "activating" until the carrier or the trunk mapping is confirmed. */
export type VoiceNumberStatus = "active" | "activating";
export type CallerIdReputation = "good" | "at_risk" | "flagged";
export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export const WEEKDAYS: { id: Weekday; short: string }[] = [
  { id: "mon", short: "Mon" }, { id: "tue", short: "Tue" }, { id: "wed", short: "Wed" }, { id: "thu", short: "Thu" },
  { id: "fri", short: "Fri" }, { id: "sat", short: "Sat" }, { id: "sun", short: "Sun" },
];
export const ALL_DAYS: Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/** What answers a number's incoming calls. */
export type AnswerMode = "agent" | "flow" | "forward" | "none";
export type OutsideHours = "message" | "voicemail" | "forward";

export type NumberAnswer = {
  mode: AnswerMode;
  agentId?: string;
  flowId?: string;
  /** "forward" mode, and the outside-hours forward. */
  forwardTo?: string;
  /** Agent mode only: when the agent answers. Call flows set hours with their own step. */
  hours: "always" | "custom";
  days: Weekday[];
  open: string;
  close: string;
  outside: OutsideHours;
  outsideMessage: string;
  /** Agent mode: your team's phone rings first, and the agent picks up if nobody answers. */
  teamFirst: "never" | "hours" | "always";
  teamNumber?: string;
  ringSec: number;
  /** Backup mode: send every call straight to `backupNumber`, skipping the agent (a kill switch). */
  backup: boolean;
  backupNumber?: string;
};

/** Rolling 7-day usage for a number. */
export type VoiceNumberStats = {
  inbound: number;
  /** Incoming calls handled without a person (agent or flow). */
  answered: number;
  /** Incoming calls that ended up with a person, a voicemail, or your IVR's fallback. */
  failedOver: number;
  outbound: number;
  minutes: number;
  daily: number[];
};

export type Rental = { amountInr: number; renewsOn: string };

export type VoiceNumber = {
  id: string;
  /** Display form, e.g. "+91 22 6140 2200". */
  e164: string;
  label: string;
  type: VoiceNumberType;
  city: string;
  status: VoiceNumberStatus;
  use: VoiceNumberUse;
  test?: boolean;
  connectionId: string;
  answer: NumberAnswer;
  /** Rented from Pi Commerce. */
  rental?: Rental;
  /** A rented number your existing number forwards its calls to. */
  forwardedFrom?: string;
  addedOn: string;
  reputation: CallerIdReputation;
  stats: VoiceNumberStats;
};

export const NUMBER_TYPE_LABEL: Record<VoiceNumberType, string> = {
  local: "Local",
  mobile: "Mobile",
  toll_free: "Toll-free",
  promo_140: "Promotional (140)",
  bfsi_1600: "BFSI service (1600)",
  service_1601: "Service (1601)",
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

export const OUTSIDE_LABEL: Record<OutsideHours, string> = {
  message: "Play a message and end the call",
  voicemail: "Take a voicemail",
  forward: "Forward to a phone number",
};

export const EMPTY_STATS: VoiceNumberStats = {
  inbound: 0, answered: 0, failedOver: 0, outbound: 0, minutes: 0, daily: [0, 0, 0, 0, 0, 0, 0],
};

export function defaultAnswer(p: Partial<NumberAnswer> = {}): NumberAnswer {
  return {
    mode: "none",
    hours: "always",
    days: ["mon", "tue", "wed", "thu", "fri", "sat"],
    open: "09:00",
    close: "19:00",
    outside: "voicemail",
    outsideMessage: "Thanks for calling. We're closed right now. Please call back during working hours.",
    teamFirst: "never",
    ringSec: 20,
    backup: false,
    ...p,
  };
}

/* ----------------------------------------------------------------- */
/* Renting from Pi Commerce                                           */
/* ----------------------------------------------------------------- */

export type RentType = {
  type: VoiceNumberType;
  title: string;
  desc: string;
  /** Monthly rent (placeholder rates). */
  priceInr: number;
  incoming: boolean;
  outgoing: boolean;
  /** How long until it works. */
  lead: string;
  /** Allotted by the telco after checks: requested, not picked from a list. */
  request?: boolean;
  /** Rules to show before choosing. */
  rule?: string;
  /** What else the request needs. */
  needs?: string[];
};

export const RENT_TYPES: RentType[] = [
  { type: "local", title: "Local landline", desc: "A city number, like Mumbai 022 or Bengaluru 080. For service calls, both ways.", priceInr: 499, incoming: true, outgoing: true, lead: "Ready in minutes" },
  { type: "toll_free", title: "Toll-free (1800)", desc: "Free for callers anywhere in India. For helplines.", priceInr: 1999, incoming: true, outgoing: false, lead: "1 to 2 days", rule: "Takes calls only. You pay for the minutes callers use." },
  { type: "mobile", title: "Mobile number", desc: "A 10-digit number customers can call or WhatsApp.", priceInr: 699, incoming: true, outgoing: true, lead: "Ready in minutes", rule: "Fine for taking calls and low-volume replies. TRAI restricts 10-digit numbers for bulk or telemarketing calls, so use 140, 1600 or 1601 numbers for campaigns." },
  { type: "promo_140", title: "Promotional (140)", desc: "For marketing and offer calls.", priceInr: 999, incoming: false, outgoing: true, lead: "5 to 10 business days", request: true,
    rule: "Outgoing only, 10 AM to 8 PM, to people who haven't opted out (DND). Needs your business registered on the telco's DLT platform, with voice headers and templates.",
    needs: ["Your DLT principal entity ID", "Approved voice header and templates", "Proof of customer consent"] },
  { type: "bfsi_1600", title: "BFSI service calls (1600)", desc: "For banks, NBFCs, insurers, brokers and fund houses regulated by RBI, SEBI, IRDAI or PFRDA.", priceInr: 999, incoming: false, outgoing: true, lead: "7 to 14 business days", request: true,
    rule: "Required for service and transactional calls from regulated financial firms. Allotted to your regulated entity after the telco checks your licence; Pi Commerce registers as your telemarketer. No promotions.",
    needs: ["Regulator and registration number (RBI, SEBI, IRDAI or PFRDA)", "Registration certificate", "DLT principal entity ID"] },
  { type: "service_1601", title: "Service calls, other sectors (1601)", desc: "For large utilities, logistics, retail, e-commerce, healthcare, travel, telecom and lending service providers.", priceInr: 999, incoming: false, outgoing: true, lead: "7 to 14 business days", request: true,
    rule: "For service and relationship calls, no promotions. Needs an Indian company with ₹500 crore or more turnover in an eligible sector, telco KYC and DLT registration.",
    needs: ["Sector", "Last audited turnover", "DLT principal entity ID"] },
];

export const rentType = (t: VoiceNumberType) => RENT_TYPES.find((r) => r.type === t)!;

export const RENT_REGIONS: { name: string; cities: { name: string; code: string }[] }[] = [
  { name: "Maharashtra", cities: [{ name: "Mumbai", code: "22" }, { name: "Pune", code: "20" }] },
  { name: "Karnataka", cities: [{ name: "Bengaluru", code: "80" }] },
  { name: "Delhi", cities: [{ name: "Delhi", code: "11" }] },
  { name: "Tamil Nadu", cities: [{ name: "Chennai", code: "44" }] },
  { name: "Telangana", cities: [{ name: "Hyderabad", code: "40" }] },
  { name: "West Bengal", cities: [{ name: "Kolkata", code: "33" }] },
  { name: "Gujarat", cities: [{ name: "Ahmedabad", code: "79" }] },
];

/** A 140, 1600 or 1601 number asked for from the telco, before it's allotted. */
export type NumberRequest = {
  id: string;
  type: VoiceNumberType;
  quantity: number;
  submittedOn: string;
  status: "submitted" | "with_telco" | "allotted";
  detail: string;
};

/** Days a rented number keeps working after a renewal fails, before it is released. */
export const RENEWAL_GRACE_DAYS = 7;

export type KycEntity = "company" | "llp" | "partnership" | "proprietor";
export type KycStatus = "not_started" | "in_review" | "verified" | "rejected";

/** Business KYC, done once per workspace before renting numbers (Indian telecom rules). */
export type Kyc = {
  status: KycStatus;
  entity: KycEntity;
  legalName: string;
  pan: string;
  gstin: string;
  cin: string;
  signatory: string;
  email: string;
  documents: string[];
  submittedOn?: string;
  note?: string;
};

export const KYC_ENTITY_LABEL: Record<KycEntity, string> = {
  company: "Private or public limited company",
  llp: "LLP",
  partnership: "Partnership firm",
  proprietor: "Sole proprietor",
};

/** Documents asked for by entity type. */
export const KYC_DOCUMENTS: Record<KycEntity, string[]> = {
  company: ["Certificate of incorporation", "Company PAN", "GST certificate", "Authorised signatory's ID", "Letter of authorisation"],
  llp: ["LLP agreement", "LLP PAN", "GST certificate", "Designated partner's ID", "Letter of authorisation"],
  partnership: ["Partnership deed", "Firm PAN", "GST certificate", "Partner's ID"],
  proprietor: ["Proprietor's PAN", "GST certificate or shop licence", "Proprietor's Aadhaar"],
};

export const KYC_NONE: Kyc = {
  status: "not_started", entity: "company", legalName: "", pan: "", gstin: "", cin: "", signatory: "", email: "", documents: [],
};

/* ----------------------------------------------------------------- */
/* Provider accounts                                                  */
/* ----------------------------------------------------------------- */

export type ProviderId = "exotel" | "plivo" | "twilio" | "vobiz" | "smartflo" | "knowlarity" | "ozonetel";

export type ProviderField = { key: string; label: string; placeholder?: string; secret?: boolean; options?: string[] };
export type SetupStep = { text: string; value?: string };

export type ProviderInfo = {
  name: string;
  blurb: string;
  fields: ProviderField[];
  /** Where the keys are in the provider's dashboard. */
  credsHelp: string;
  /** Pi Commerce points the numbers at itself. Otherwise the user follows `steps` once. */
  autoSetup: boolean;
  steps: SetupStep[];
  /** Agents can hand calls to a person on this provider. */
  transfer: boolean;
  /** Callers' keypad presses reach the agent. */
  keypad: boolean;
  tint: string;
};

export const VOICE_WEBHOOK = "https://api.picommerce.paytm.com/v1/voice";

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  exotel: {
    name: "Exotel",
    blurb: "ExoPhones across India",
    fields: [
      { key: "sid", label: "Account SID", placeholder: "e.g. acmecorp1" },
      { key: "key", label: "API key" },
      { key: "token", label: "API token", secret: true },
      { key: "base", label: "Region", options: ["India (api.in.exotel.com)", "Singapore (api.exotel.com)"] },
    ],
    credsHelp: "In Exotel, open Settings, then API Settings. The API token is shown only once when you create it.",
    autoSetup: false,
    steps: [
      { text: "In Exotel App Bazaar, create an app called Pi Commerce and add the Voicebot applet to it." },
      { text: "Paste this address into the Voicebot applet:", value: `${VOICE_WEBHOOK}/exotel` },
      { text: "Under ExoPhones, set each imported number's incoming call flow to the Pi Commerce app." },
    ],
    transfer: true,
    keypad: true,
    tint: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
  plivo: {
    name: "Plivo",
    blurb: "Indian and global numbers",
    fields: [
      { key: "sid", label: "Auth ID" },
      { key: "token", label: "Auth token", secret: true },
    ],
    credsHelp: "Both are on the Overview page of your Plivo console.",
    autoSetup: true,
    steps: [],
    transfer: true,
    keypad: true,
    tint: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  twilio: {
    name: "Twilio",
    blurb: "Global numbers",
    fields: [
      { key: "sid", label: "Account SID", placeholder: "AC followed by 32 characters" },
      { key: "token", label: "Auth token", secret: true },
    ],
    credsHelp: "Both are in the Account Info panel on your Twilio console home page.",
    autoSetup: true,
    steps: [],
    transfer: true,
    keypad: true,
    tint: "bg-rose-500/10 text-rose-700 dark:text-rose-300",
  },
  vobiz: {
    name: "Vobiz",
    blurb: "Indian numbers, instant KYC",
    fields: [
      { key: "sid", label: "Auth ID" },
      { key: "token", label: "Auth token", secret: true },
    ],
    credsHelp: "Both are on the dashboard of your Vobiz console.",
    autoSetup: true,
    steps: [],
    transfer: true,
    keypad: true,
    tint: "bg-violet-500/10 text-violet-700 dark:text-violet-300",
  },
  smartflo: {
    name: "Tata Smartflo",
    blurb: "Tata Tele business numbers",
    fields: [{ key: "token", label: "Account API token", secret: true }],
    credsHelp: "In Smartflo, open API Connect to find or generate your account API token.",
    autoSetup: false,
    steps: [
      { text: "In Smartflo, open Settings, Channels, Voice, Voice Streaming, and add this endpoint:", value: "wss://api.picommerce.paytm.com/v1/voice/smartflo/stream" },
      { text: "Under My Numbers, set each imported number's destination to Voice Streaming and pick the endpoint." },
    ],
    transfer: false,
    keypad: true,
    tint: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
  },
  knowlarity: {
    name: "Knowlarity",
    blurb: "SuperReceptionist numbers",
    fields: [
      { key: "sid", label: "SR API key" },
      { key: "token", label: "Authorization key", secret: true },
    ],
    credsHelp: "In Knowlarity, open Settings, then API, to find both keys.",
    autoSetup: false,
    steps: [{ text: "In your Knowlarity call flow, add a SIP transfer step to:", value: "sip:knowlarity@sip.picommerce.paytm.com" }],
    transfer: false,
    keypad: false,
    tint: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  ozonetel: {
    name: "Ozonetel",
    blurb: "CloudAgent numbers",
    fields: [
      { key: "sid", label: "CloudAgent username" },
      { key: "token", label: "API key", secret: true },
    ],
    credsHelp: "In CloudAgent, open Admin, then API keys.",
    autoSetup: false,
    steps: [{ text: "In CloudAgent, point the number's campaign to this SIP address:", value: "sip:ozonetel@sip.picommerce.paytm.com" }],
    transfer: false,
    keypad: true,
    tint: "bg-teal-500/10 text-teal-700 dark:text-teal-300",
  },
};

export const PROVIDER_IDS: ProviderId[] = ["exotel", "plivo", "vobiz", "twilio", "smartflo", "knowlarity", "ozonetel"];

/** What a provider account returns when its numbers are listed. */
export const PROVIDER_INVENTORY: Partial<Record<ProviderId, { e164: string; type: VoiceNumberType; city: string }[]>> = {
  exotel: [
    { e164: "+91 1800 266 4411", type: "toll_free", city: "India (national)" },
    { e164: "+91 11 4100 8800", type: "local", city: "Delhi" },
    { e164: "+91 80 3170 5928", type: "local", city: "Bengaluru" },
    { e164: "+91 80 6948 1120", type: "local", city: "Bengaluru" },
    { e164: "+91 22 4893 7720", type: "local", city: "Mumbai" },
    { e164: "+91 1800 572 9031", type: "toll_free", city: "India (national)" },
  ],
  plivo: [
    { e164: "+91 80 4568 1190", type: "local", city: "Bengaluru" },
    { e164: "+91 11 4733 2810", type: "local", city: "Delhi" },
  ],
  vobiz: [
    { e164: "+91 80 6911 2045", type: "local", city: "Bengaluru" },
    { e164: "+91 1800 890 1123", type: "toll_free", city: "India (national)" },
  ],
  twilio: [{ e164: "+1 415 555 0132", type: "local", city: "San Francisco" }],
  smartflo: [{ e164: "+91 22 6911 0042", type: "local", city: "Mumbai" }],
  knowlarity: [{ e164: "+91 40 4920 3381", type: "local", city: "Hyderabad" }],
  ozonetel: [{ e164: "+91 33 4012 7781", type: "local", city: "Kolkata" }],
};

/* ----------------------------------------------------------------- */
/* Connections                                                        */
/* ----------------------------------------------------------------- */

export type ConnectionKind = "pi" | "provider" | "sip" | "private_sip" | "app_wss";
export type NetworkPath = "ipsec" | "leased_line";
export type ConnectionStatus = "submitted" | "setting_up" | "certifying" | "live";
export type Codec = "PCMA" | "G729";
export type DtmfMethod = "rfc2833" | "sip_info";
export type IdentityType = "MOBILENO" | "CUSTID";
export type Escalation = "platform_transfer" | "callback" | "disconnect";
export type GateId = "network" | "routing" | "media" | "dtmf" | "teardown" | "failover";
export type GateStatus = "passed" | "pending" | "failed";
export type SipAuthMode = "ip" | "digest" | "registration";
export type SipTransport = "udp" | "tcp" | "tls";

export type IpsecTunnel = {
  peerIp: string;
  ikeVersion: "IKEv2" | "IKEv1";
  encryption: string;
  integrity: string;
  dhGroup: string;
  encryptionDomains: string[];
};

export type LeasedCircuit = { carrier: string; circuitId: string; handoff: string; bandwidthMbps: number };

/** Private SIP trunk (IPsec tunnel or leased line). */
export type PrivateSip = {
  path: NetworkPath;
  tunnel?: IpsecTunnel;
  circuit?: LeasedCircuit;
  sbcIps: string[];
  inbound: boolean;
  outbound: boolean;
  identityType: IdentityType;
  codecs: Codec[];
  dtmf: DtmfMethod;
};

/** SIP trunk over the internet from a carrier or PBX. */
export type PublicSip = {
  carrier: string;
  trunkId: string;
  inbound: boolean;
  outbound: boolean;
  /** Where outgoing calls go on the carrier side. */
  address: string;
  port: number;
  transport: SipTransport;
  auth: SipAuthMode;
  username?: string;
  carrierIps: string[];
  srtp: boolean;
  health: "waiting" | "ready" | "degraded";
};

export type AppScenario = { id: string; scenario: string; subType: string; agentId?: string };
export type AppWss = { org: string; vertical: string; scenarios: AppScenario[] };

export type PlatformDetails = { sipIp?: string; dnis?: string; mediaRange?: string; tunnelPeer?: string; authKeyId?: string };

export type ProviderAccount = { provider: ProviderId; ref: string; setupDone: boolean };

export type VoiceConnection = {
  id: string;
  kind: ConnectionKind;
  name: string;
  createdOn: string;
  status: ConnectionStatus;
  account?: ProviderAccount;
  trunk?: PublicSip;
  sip?: PrivateSip;
  app?: AppWss;
  peakConcurrency: number;
  cps: number;
  failover: { target: string; label: string };
  escalation: Escalation;
  platform?: PlatformDetails;
  gates: Record<GateId, GateStatus>;
  keepaliveRttMs?: number;
};

export const TENANT_ID = "acme";
export const APP_WSS_ENDPOINT = "wss://agentic-voice-opensips-appcalling.paytm.com:443";
export const PI_CONNECTION = "vc_pi";

export const PLATFORM_PORTS = { sip: "UDP 5061", clientSource: "UDP 5060", media: "UDP 30000-40000", wss: "TCP 443" };

/** Pi Commerce's public SIP addresses for internet trunks. */
export const PI_SIP = { host: "sip.picommerce.paytm.com", primary: "203.0.113.10", failover: "203.0.113.11", port: 5060, tlsPort: 5061 };

export const SIP_CARRIERS = ["Airtel", "Tata Tele Services", "Jio", "Vodafone Idea", "Exotel vSIP", "Ozonetel", "Other carrier or PBX"];
export const SIP_TRANSPORT_LABEL: Record<SipTransport, string> = { udp: "UDP", tcp: "TCP", tls: "TLS (encrypted)" };
export const SIP_AUTH_LABEL: Record<SipAuthMode, string> = { ip: "IP allowlist", digest: "Username and password", registration: "Registration" };

export const CONNECTION_KIND_LABEL: Record<ConnectionKind, string> = {
  pi: "Pi Commerce numbers",
  provider: "Provider account",
  sip: "SIP trunk",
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
export const IDENTITY_LABEL: Record<IdentityType, string> = { MOBILENO: "Customer's mobile number", CUSTID: "Customer ID" };
export const ESCALATION_LABEL: Record<Escalation, string> = {
  platform_transfer: "Pi Commerce transfers the call to your team",
  callback: "Pi Commerce books a callback from your team",
  disconnect: "The agent ends the call with a reason, and your IVR re-routes it",
};

export const GATES: { id: GateId; title: string; sip: string; app: string }[] = [
  { id: "network", title: "Network and keepalive", sip: "The tunnel or circuit is up, and SIP OPTIONS from your SBC get 200 OK.", app: "Your app connects over WSS, and SIP OPTIONS get 200 OK." },
  { id: "routing", title: "Call identification and routing", sip: "The Diversion header (incoming) and User-to-User header (outgoing) land on the right agent.", app: "X-JWT-TOKEN and CallContext land on the right agent." },
  { id: "media", title: "Media and codecs", sip: "180 Ringing, 200 OK and ACK complete, with clean two-way audio through the media proxy.", app: "180 Ringing, 200 OK and ACK complete, with clean two-way Opus audio." },
  { id: "dtmf", title: "Keypad tones", sip: "Digits sent by RFC 2833 or SIP INFO are recognised.", app: "Digits sent as telephone-event are recognised." },
  { id: "teardown", title: "Clean hang-up", sip: "Hang-ups from either side complete with 200 OK and a Q.850 reason. No hung channels.", app: "Hang-ups from either side complete with 200 OK and a Q.850 reason." },
  { id: "failover", title: "Failover drill", sip: "Test 403 and 503 rejections send callers to your fallback queue with no dead air.", app: "Test 403 and 503 rejections show your in-app fallback with no dead air." },
];

export const ALL_PENDING: Record<GateId, GateStatus> = {
  network: "pending", routing: "pending", media: "pending", dtmf: "pending", teardown: "pending", failover: "pending",
};
export const ALL_PASSED: Record<GateId, GateStatus> = {
  network: "passed", routing: "passed", media: "passed", dtmf: "passed", teardown: "passed", failover: "passed",
};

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

/** "Private SIP trunk · IPsec tunnel", "Exotel account", ... */
export function connectionSummary(c: VoiceConnection): string {
  switch (c.kind) {
    case "pi": return "Rented from Pi Commerce";
    case "provider": return `${c.account ? PROVIDERS[c.account.provider].name : "Provider"} account`;
    case "sip": return `SIP trunk · ${c.trunk?.carrier ?? "carrier"}`;
    case "app_wss": return CONNECTION_KIND_LABEL.app_wss;
    default: return `${CONNECTION_KIND_LABEL.private_sip} · ${c.sip?.path === "leased_line" ? "Leased line" : "IPsec tunnel"}`;
  }
}

/** Short source label for a number row. */
export function sourceLabel(n: VoiceNumber, c?: VoiceConnection): string {
  if (!c) return "-";
  if (c.kind === "pi") return n.forwardedFrom ? "Pi Commerce · forwarding" : "Pi Commerce";
  if (c.kind === "provider" && c.account) return PROVIDERS[c.account.provider].name;
  return c.name;
}

/** What a number can do, given where it comes from. */
export type Capabilities = { incoming: boolean; outgoing: boolean; keypad: boolean; transfer: boolean; flows: boolean };

export function capabilities(n: VoiceNumber, c?: VoiceConnection): Capabilities {
  const t = rentType(n.type);
  const base = { incoming: t.incoming, outgoing: t.outgoing };
  if (!c) return { ...base, keypad: false, transfer: false, flows: false };
  switch (c.kind) {
    case "pi": return { ...base, keypad: true, transfer: true, flows: true };
    case "provider": {
      const p = c.account ? PROVIDERS[c.account.provider] : undefined;
      return { ...base, keypad: !!p?.keypad, transfer: !!p?.transfer, flows: true };
    }
    case "sip": return { ...base, keypad: true, transfer: true, flows: true };
    case "private_sip": return { ...base, keypad: true, transfer: false, flows: true };
    default: return { ...base, keypad: false, transfer: false, flows: false };
  }
}

/* ----------------------------------------------------------------- */
/* Number pools                                                       */
/* ----------------------------------------------------------------- */

/** Caller IDs used in turn for outgoing calls, skipping numbers flagged as spam. */
export type NumberPool = {
  id: string;
  name: string;
  numberIds: string[];
  rotation: "round_robin" | "random";
  skipSpam: boolean;
  /** Rent a replacement when a number is flagged. */
  autoReplace: boolean;
  usedBy: string[];
  isDefault?: boolean;
};

/* ----------------------------------------------------------------- */
/* Wire helpers                                                       */
/* ----------------------------------------------------------------- */

export function toHex(s: string): string {
  return Array.from(new TextEncoder().encode(s)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const uuiPlain = (identity: IdentityType, txnId: string) => `${TENANT_ID}#${identity}#${txnId}`;

export function callContextHeader(app: Pick<AppWss, "org" | "vertical">, s: Pick<AppScenario, "scenario" | "subType">): string {
  const parts = [
    ["Tenant", TENANT_ID], ["Org", app.org], ["BusinessVertical", app.vertical], ["Scenario", s.scenario],
    ...(s.subType ? [["ScenarioSub-Type", s.subType]] : []),
    ["Channel", "app-voice"],
  ];
  return parts.map(([k, v]) => `"${k}"="${v}"`).join(";");
}

export const compactE164 = (e164: string) => e164.replace(/[^\d+]/g, "");

/* ----------------------------------------------------------------- */
/* Validation and formatting                                          */
/* ----------------------------------------------------------------- */

export const phoneDigits = (s: string) => s.replace(/[^\d]/g, "");

export function isIpv4(s: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s.trim());
  return !!m && m.slice(1).every((o) => Number(o) <= 255);
}

export function isCidr(s: string): boolean {
  const [ip, bits, extra] = s.trim().split("/");
  return extra === undefined && isIpv4(ip ?? "") && bits !== undefined && /^\d{1,2}$/.test(bits) && Number(bits) <= 32;
}

/** An IPv4 address, or a range no wider than /24. */
export function isCarrierIp(s: string): boolean {
  if (isIpv4(s)) return true;
  return isCidr(s) && Number(s.split("/")[1]) >= 24;
}

export const formatInr = (v: number) => `₹${v.toLocaleString("en-IN")}`;

const STD_CITY: Record<string, string> = {
  "11": "Delhi", "20": "Pune", "22": "Mumbai", "33": "Kolkata", "40": "Hyderabad", "44": "Chennai", "79": "Ahmedabad", "80": "Bengaluru",
};

/** "+918041234567" or "08041234567" -> "+91 80 4123 4567". Undefined when it isn't an Indian number. */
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
  if (d.startsWith("140") || d.startsWith("160")) return `+91 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  // Helplines are mostly landlines, so metro codes (80, 79, ...) win over the mobile pattern.
  if (STD_CITY[d.slice(0, 2)]) return `+91 ${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}`;
  if (/^[6-9]/.test(d)) return `+91 ${d.slice(0, 5)} ${d.slice(5)}`;
  return `+91 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
}

/** Best guess at a number's type and city, from its code. */
export function placeOf(e164: string): { type: VoiceNumberType; city: string } {
  const d = phoneDigits(e164);
  if (d.startsWith("911800")) return { type: "toll_free", city: "India (national)" };
  if (d.startsWith("911600")) return { type: "bfsi_1600", city: "India (national)" };
  if (d.startsWith("911601")) return { type: "service_1601", city: "India (national)" };
  if (d.startsWith("91140")) return { type: "promo_140", city: "India (national)" };
  if (d.startsWith("91")) {
    const city = STD_CITY[d.slice(2, 4)];
    if (city) return { type: "local", city };
    return /^[6-9]/.test(d.slice(2)) ? { type: "mobile", city: "India" } : { type: "local", city: "India" };
  }
  return { type: "local", city: "International" };
}

/** A display date `days` from today, e.g. "13 Jan 2027". */
export function daysFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

/* ----------------------------------------------------------------- */
/* Helpers                                                            */
/* ----------------------------------------------------------------- */

export const takesIncoming = (n: Pick<VoiceNumber, "use">) => n.use === "inbound" || n.use === "both";
export const makesOutgoing = (n: Pick<VoiceNumber, "use">) => n.use === "outbound" || n.use === "both";

export function voiceAgentOptions(): AgentRecord[] {
  return Object.values(AGENT_RECORDS).filter((a) => a.type === "voice");
}

export function agentById(id?: string): AgentRecord | undefined {
  return id ? AGENT_RECORDS[id] : undefined;
}

export function agentsCallingFrom(numberId: string): AgentRecord[] {
  return voiceAgentOptions().filter((a) => a.settings?.phoneNumberId === numberId);
}

export function answerRate(s: VoiceNumberStats): number | undefined {
  return s.inbound > 0 ? s.answered / s.inbound : undefined;
}

export const pct = (v?: number) => (v === undefined ? "-" : `${Math.round(v * 1000) / 10}%`);

export function formatDays(days: Weekday[]): string {
  const idx = ALL_DAYS.filter((d) => days.includes(d)).map((d) => ALL_DAYS.indexOf(d));
  if (idx.length === 7) return "Every day";
  if (idx.length === 0) return "No days";
  const contiguous = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  if (contiguous && idx.length > 2) return `${WEEKDAYS[idx[0]].short}-${WEEKDAYS[idx[idx.length - 1]].short}`;
  return idx.map((i) => WEEKDAYS[i].short).join(", ");
}

export type HealthTone = "good" | "warn" | "bad" | "muted";
export type HealthIssue = { tone: HealthTone; label: string; detail: string };

const TONE_RANK: Record<HealthTone, number> = { bad: 0, warn: 1, muted: 2, good: 3 };

/**
 * Everything worth flagging about a number, worst first. Empty = healthy.
 * `flowLive` says whether the number's call flow is published.
 */
export function healthIssues(n: VoiceNumber, conn?: VoiceConnection, flowLive?: boolean): HealthIssue[] {
  if (conn && !isLive(conn)) {
    return [{ tone: "muted", label: "Connection not live", detail: `${conn.name} is at "${STATUS_LABEL[conn.status]}". Calls start once it's live.` }];
  }
  if (n.status === "activating") {
    return [{ tone: "muted", label: "Activating", detail: "The carrier or trunk is confirming this number. It usually takes a few minutes." }];
  }
  const out: HealthIssue[] = [];
  const s = n.stats;

  if (takesIncoming(n)) {
    const a = n.answer;
    if (a.mode === "none") {
      out.push({ tone: "bad", label: "Not answered", detail: "Nothing answers this number yet. Pick an AI agent or a call flow." });
    } else if (a.mode === "agent") {
      const agent = agentById(a.agentId);
      if (!agent) out.push({ tone: "bad", label: "No agent", detail: "Pick the agent that answers this number." });
      else if (agent.status !== "live") out.push({ tone: "warn", label: agent.status === "paused" ? "Agent paused" : "Agent not live", detail: `${agent.name} is ${agent.status}, so calls go to the fallback.` });
      else if (s.inbound > 0 && s.failedOver / s.inbound > 0.05) out.push({ tone: "warn", label: "Missed calls", detail: `${s.failedOver.toLocaleString()} calls in 7 days went to the fallback because every line was busy.` });
    } else if (a.mode === "flow" && flowLive === false) {
      out.push({ tone: "warn", label: "Flow is a draft", detail: "Publish the call flow so this number starts using it." });
    }
  }

  if (makesOutgoing(n)) {
    if (n.reputation === "flagged") out.push({ tone: "bad", label: "Flagged as spam", detail: "Caller ID apps label calls from this number as spam. Pools skip it." });
    else if (n.reputation === "at_risk") out.push({ tone: "warn", label: "Spam risk", detail: "Customers reported earlier calls as spam. Rest it or lower daily volume." });
  }

  if (out.length === 0 && s.inbound + s.outbound === 0) out.push({ tone: "muted", label: "Idle", detail: "No calls in the last 7 days." });
  return out.sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone]);
}

/* ----------------------------------------------------------------- */
/* Demo data                                                          */
/* ----------------------------------------------------------------- */

const BYOT_DEFAULTS = {
  peakConcurrency: 20,
  cps: 2,
  failover: { target: "", label: "" },
  escalation: "platform_transfer" as Escalation,
  gates: ALL_PASSED,
};

export const SEED_CONNECTIONS: VoiceConnection[] = [
  { id: PI_CONNECTION, kind: "pi", name: "Pi Commerce numbers", createdOn: "-", status: "live", ...BYOT_DEFAULTS },
  {
    id: "vc_exotel",
    kind: "provider",
    name: "Exotel Mumbai",
    createdOn: "12 Mar 2026",
    status: "live",
    account: { provider: "exotel", ref: "acmecorp1 · api.in.exotel.com", setupDone: true },
    ...BYOT_DEFAULTS,
  },
  {
    id: "vc_airtel",
    kind: "sip",
    name: "Airtel SIP trunk",
    createdOn: "02 Oct 2026",
    status: "live",
    trunk: {
      carrier: "Airtel", trunkId: "trk_A7K2Q", inbound: true, outbound: true, address: "sip.airtel-acme.in", port: 5061,
      transport: "tls", auth: "ip", carrierIps: ["125.16.40.0/28"], srtp: true, health: "ready",
    },
    ...BYOT_DEFAULTS,
  },
  {
    id: "vc_pune",
    kind: "private_sip",
    name: "Pune contact centre trunk",
    createdOn: "21 Aug 2026",
    status: "live",
    sip: {
      path: "ipsec",
      tunnel: { peerIp: "115.112.44.20", ikeVersion: "IKEv2", encryption: "AES-256-GCM", integrity: "SHA-256", dhGroup: "Group 20 (ECP-384)", encryptionDomains: ["10.40.12.0/24"] },
      sbcIps: ["10.40.12.11", "10.40.12.12"],
      inbound: true, outbound: true, identityType: "MOBILENO", codecs: ["PCMA", "G729"], dtmf: "rfc2833",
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
      sbcIps: ["172.20.4.10"], inbound: true, outbound: false, identityType: "MOBILENO", codecs: ["PCMA"], dtmf: "sip_info",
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
    id: "pn_support", e164: "+91 1800 266 4411", label: "Customer support helpline", type: "toll_free", city: "India (national)",
    status: "active", use: "inbound", connectionId: "vc_exotel", answer: defaultAnswer({ mode: "flow", flowId: "fl_helpline" }),
    addedOn: "12 Mar 2026", reputation: "good",
    stats: { inbound: 4812, answered: 4398, failedOver: 414, outbound: 0, minutes: 13240, daily: [612, 655, 701, 688, 742, 803, 611] },
  },
  {
    id: "pn_mum", e164: "+91 22 6140 2200", label: "Mumbai reactivation line", type: "local", city: "Mumbai",
    status: "active", use: "both", connectionId: "vc_pune", answer: defaultAnswer({ mode: "agent", agentId: "a_voice_react" }),
    addedOn: "21 Aug 2026", reputation: "good",
    stats: { inbound: 386, answered: 371, failedOver: 15, outbound: 4378, minutes: 9870, daily: [690, 710, 688, 702, 640, 615, 589] },
  },
  {
    id: "pn_sip_pune", e164: "+91 20 7117 4400", label: "Pune contact centre", type: "local", city: "Pune",
    status: "active", use: "inbound", connectionId: "vc_pune", answer: defaultAnswer({ mode: "flow", flowId: "fl_after" }),
    addedOn: "21 Aug 2026", reputation: "good",
    stats: { inbound: 1288, answered: 1136, failedOver: 152, outbound: 0, minutes: 3020, daily: [190, 204, 197, 211, 186, 172, 128] },
  },
  {
    id: "pn_chennai", e164: "+91 44 7110 2290", label: "Chennai sales line", type: "local", city: "Chennai",
    status: "active", use: "both", connectionId: "vc_airtel",
    answer: defaultAnswer({ mode: "agent", agentId: "a_support_voice", hours: "custom", outside: "voicemail" }),
    addedOn: "02 Oct 2026", reputation: "good",
    stats: { inbound: 512, answered: 488, failedOver: 24, outbound: 930, minutes: 2410, daily: [180, 210, 205, 198, 220, 230, 199] },
  },
  {
    id: "pn_del", e164: "+91 11 4100 8800", label: "Delhi win-back line", type: "local", city: "Delhi",
    status: "active", use: "both", connectionId: "vc_exotel", answer: defaultAnswer({ mode: "agent", agentId: "a_winback" }),
    addedOn: "04 Sep 2026", reputation: "at_risk",
    stats: { inbound: 64, answered: 0, failedOver: 64, outbound: 1240, minutes: 380, daily: [190, 180, 175, 181, 168, 177, 169] },
  },
  {
    id: "pn_out1", e164: "+91 80 6948 1120", label: "Collections caller 1", type: "local", city: "Bengaluru",
    status: "active", use: "outbound", connectionId: "vc_exotel", answer: defaultAnswer(),
    addedOn: "04 Sep 2026", reputation: "good",
    stats: { inbound: 0, answered: 0, failedOver: 0, outbound: 2210, minutes: 3105, daily: [320, 330, 310, 318, 300, 322, 310] },
  },
  {
    id: "pn_out2", e164: "+91 22 4893 7720", label: "Collections caller 2", type: "local", city: "Mumbai",
    status: "active", use: "outbound", connectionId: "vc_exotel", answer: defaultAnswer(),
    addedOn: "04 Sep 2026", reputation: "flagged",
    stats: { inbound: 0, answered: 0, failedOver: 0, outbound: 1980, minutes: 2210, daily: [300, 290, 288, 280, 270, 276, 276] },
  },
  {
    id: "pn_test_blr", e164: "+91 80 3170 5928", label: "Bengaluru test line", type: "local", city: "Bengaluru",
    status: "active", use: "both", test: true, connectionId: "vc_exotel", answer: defaultAnswer({ mode: "agent", agentId: "a_support_voice" }),
    addedOn: "21 Aug 2026", reputation: "good",
    stats: { inbound: 42, answered: 42, failedOver: 0, outbound: 15, minutes: 64, daily: [6, 9, 12, 8, 10, 7, 8] },
  },
  {
    id: "pn_mum_help", e164: "+91 22 6140 9100", label: "Mumbai helpline", type: "local", city: "Mumbai",
    status: "activating", use: "inbound", connectionId: "vc_mumbai", answer: defaultAnswer({ mode: "agent", agentId: "a_support_voice" }),
    addedOn: "02 Dec 2026", reputation: "good", stats: EMPTY_STATS,
  },
];

export const SEED_POOLS: NumberPool[] = [
  { id: "pool_default", name: "Default", numberIds: ["pn_mum"], rotation: "round_robin", skipSpam: true, autoReplace: false, usedBy: ["Reactivation journey"], isDefault: true },
  { id: "pool_collect", name: "Collections callers", numberIds: ["pn_out1", "pn_out2", "pn_del"], rotation: "round_robin", skipSpam: true, autoReplace: true, usedBy: ["EMI reminder journey", "Win-back journey"] },
];

/* ----------------------------------------------------------------- */
/* Call log                                                           */
/* ----------------------------------------------------------------- */

export type VoiceCallOutcome = "answered" | "connected" | "failed_over" | "transferred" | "voicemail";

export type VoiceCallRow = {
  id: string;
  minutesAgo: number;
  direction: "in" | "out";
  numberId?: string;
  scenario?: string;
  counterpart: string;
  customer?: string;
  agentId?: string;
  /** The call flow it went through, and the path taken. */
  flowId?: string;
  path?: string;
  outcome: VoiceCallOutcome;
  sipCode?: number;
  reason?: string;
  durationSec: number;
  test?: boolean;
};

export const OUTCOME_LABEL: Record<VoiceCallOutcome, string> = {
  answered: "Answered by agent",
  connected: "Connected",
  failed_over: "Failed over",
  transferred: "Transferred to a person",
  voicemail: "Voicemail",
};

export const OUTCOME_TONE: Record<VoiceCallOutcome, HealthTone> = {
  answered: "good", connected: "good", failed_over: "warn", transferred: "muted", voicemail: "muted",
};

export const SEED_VOICE_CALLS: VoiceCallRow[] = [
  { id: "c01", minutesAgo: 3, direction: "in", numberId: "pn_support", flowId: "fl_helpline", path: "English · Open · 1 Loans · Found", counterpart: "+91 98201 44718", customer: "Riya Sharma", agentId: "a_support_voice", outcome: "answered", durationSec: 214 },
  { id: "c02", minutesAgo: 6, direction: "in", scenario: "order_help / refund", counterpart: "App user 4471", customer: "Sana Khan", agentId: "a_support_voice", outcome: "answered", durationSec: 131 },
  { id: "c03", minutesAgo: 9, direction: "in", numberId: "pn_support", flowId: "fl_helpline", path: "Hindi · Open · 0 Talk to us", counterpart: "+91 90110 23876", outcome: "transferred", reason: "Support team queue", durationSec: 302 },
  { id: "c04", minutesAgo: 11, direction: "out", numberId: "pn_out1", counterpart: "+91 99870 11245", customer: "Arjun Mehta", agentId: "a_voice_react", outcome: "connected", durationSec: 142 },
  { id: "c05", minutesAgo: 15, direction: "in", numberId: "pn_test_blr", counterpart: "Your phone · +91 98450 12090", agentId: "a_support_voice", outcome: "answered", durationSec: 65, test: true },
  { id: "c06", minutesAgo: 18, direction: "in", numberId: "pn_chennai", counterpart: "+91 97690 33012", customer: "Neha Gupta", agentId: "a_support_voice", outcome: "answered", durationSec: 98 },
  { id: "c07", minutesAgo: 22, direction: "in", numberId: "pn_del", counterpart: "+91 98110 70456", customer: "Rahul Verma", outcome: "voicemail", reason: "Agent paused", durationSec: 41 },
  { id: "c08", minutesAgo: 26, direction: "in", numberId: "pn_sip_pune", flowId: "fl_after", path: "Open · No answer from team", counterpart: "+91 70200 55190", agentId: "a_support_voice", outcome: "answered", durationSec: 188 },
  { id: "c09", minutesAgo: 34, direction: "out", numberId: "pn_mum", counterpart: "+91 98190 22715", customer: "Pooja Nair", agentId: "a_voice_react", outcome: "connected", durationSec: 176 },
  { id: "c10", minutesAgo: 41, direction: "in", numberId: "pn_mum", counterpart: "+91 91678 80412", outcome: "failed_over", sipCode: 500, reason: "No agent capacity free", durationSec: 0 },
  { id: "c11", minutesAgo: 48, direction: "out", numberId: "pn_mum", counterpart: "+91 99300 41877", customer: "Vikram Singh", outcome: "failed_over", sipCode: 403, reason: "Call reference expired", durationSec: 0 },
  { id: "c12", minutesAgo: 63, direction: "in", scenario: "loan_offer", counterpart: "App user 9032", customer: "Aditya Rao", agentId: "a_voice_react", outcome: "answered", durationSec: 188 },
  { id: "c13", minutesAgo: 72, direction: "in", numberId: "pn_support", flowId: "fl_helpline", path: "English · Closed · AI after hours", counterpart: "+91 98220 64531", agentId: "a_support_voice", outcome: "answered", durationSec: 241 },
  { id: "c14", minutesAgo: 85, direction: "out", numberId: "pn_out2", counterpart: "+91 98920 56034", customer: "Meera Joshi", agentId: "a_voice_react", outcome: "connected", reason: "Skipped next time: flagged as spam", durationSec: 21 },
  { id: "c15", minutesAgo: 238, direction: "in", numberId: "pn_support", flowId: "fl_helpline", path: "English · Open · 2 Cards", counterpart: "+91 98450 66713", customer: "Sneha Kulkarni", agentId: "a_support_voice", outcome: "answered", durationSec: 176 },
  { id: "c16", minutesAgo: 960, direction: "in", numberId: "pn_chennai", counterpart: "+91 97300 88412", outcome: "voicemail", reason: "Outside open hours", durationSec: 35 },
];

const NOW_MIN = 12 * 60 + 30;

function clock(minOfDay: number): string {
  const h24 = Math.floor(minOfDay / 60);
  const m = minOfDay % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h24 < 12 ? "AM" : "PM"}`;
}

export function callTimeLabel(minutesAgo: number): string {
  if (minutesAgo <= NOW_MIN) return `Today, ${clock(NOW_MIN - minutesAgo)}`;
  if (minutesAgo <= NOW_MIN + 1440) return `Yesterday, ${clock(NOW_MIN + 1440 - minutesAgo)}`;
  return `${Math.ceil((minutesAgo - NOW_MIN) / 1440)} days ago`;
}

export function fmtDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
