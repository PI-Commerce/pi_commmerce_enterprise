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

export type VoiceNumberType = "local" | "toll_free";
export type VoiceNumberUse = "inbound" | "outbound" | "both";
/** Telephony providers a number can come from. "sip" is any carrier or PBX on a SIP trunk. */
export type VoiceProviderId =
  | "exotel" | "plivo" | "ozonetel" | "tata" | "knowlarity" | "mcube" | "twilio" | "telnyx" | "vonage" | "sip";
export type VoiceCountry = "IN" | "US" | "GB";
export type SipAuth = "ip" | "credentials";
export type SipTransport = "udp" | "tcp" | "tls";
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

/** Number rental: `amountInr` every `months` months. */
export type Rental = { amountInr: number; months: number };

/** Telephony account id for Pi Commerce's own account with a provider. */
export const PI_ACCOUNT = "pi";

/**
 * Where a number comes from:
 *  - `provider`: the telco that holds the number (Exotel, Plivo, ..., or a SIP trunk).
 *  - `accountId`: the telephony account it lives in. PI_ACCOUNT means Pi Commerce's
 *    own account with that provider, so Pi Commerce bills the rental. Anything
 *    else is one of your connected accounts (or SIP trunks), so the provider
 *    bills you directly.
 *  - `rental`: set when the number was bought here; absent when imported or
 *    added by hand.
 */
export type NumberConnection = {
  provider: VoiceProviderId;
  accountId: string;
  rental?: Rental;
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
  connection: NumberConnection;
  addedOn: string;
  inbound: InboundRouting;
  /** How carriers and caller ID apps rate this number. Matters for outgoing calls. */
  reputation: CallerIdReputation;
  stats: VoiceNumberStats;
};

export const NUMBER_TYPE_LABEL: Record<VoiceNumberType, string> = {
  local: "Local",
  toll_free: "Toll-free",
};

/* ----------------------------------------------------------------- */
/* Providers                                                          */
/* ----------------------------------------------------------------- */

export type ProviderField = {
  key: string;
  label: string;
  placeholder?: string;
  secret?: boolean;
  /** Renders a select instead of a text box. */
  options?: string[];
};

export type VoiceProviderInfo = {
  name: string;
  blurb: string;
  /** Countries it has numbers in. */
  countries: VoiceCountry[];
  /** Pi Commerce sells this provider's numbers from its own account. */
  piSells: boolean;
  /**
   * Its API lists and buys numbers, so a connected account gets "Buy new" and
   * "Import your own". Otherwise numbers are added by hand.
   */
  lists: boolean;
  /** Credentials asked for when connecting an account (not used for SIP trunks). */
  fields: ProviderField[];
  /** What we set up in the provider account so its calls reach Pi Commerce. */
  setup: string;
  /** Monogram tint. */
  tint: string;
};

export const VOICE_PROVIDERS: Record<VoiceProviderId, VoiceProviderInfo> = {
  exotel: {
    name: "Exotel",
    blurb: "ExoPhones across India",
    countries: ["IN"],
    piSells: true,
    lists: true,
    fields: [
      { key: "sid", label: "Account SID", placeholder: "e.g. acmecorp1" },
      { key: "key", label: "API key", placeholder: "From Exotel > Settings > API" },
      { key: "token", label: "API token", placeholder: "Your Exotel API token", secret: true },
      { key: "subdomain", label: "Subdomain", options: ["api.in.exotel.com (Mumbai)", "api.exotel.com (Singapore)"] },
    ],
    setup: "We attach the number to a Pi Commerce call flow in your Exotel account.",
    tint: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
  plivo: {
    name: "Plivo",
    blurb: "Indian and global numbers",
    countries: ["IN", "US", "GB"],
    piSells: true,
    lists: true,
    fields: [
      { key: "sid", label: "Auth ID", placeholder: "From the Plivo console overview" },
      { key: "token", label: "Auth token", placeholder: "Your Plivo auth token", secret: true },
    ],
    setup: "We link the number to a Pi Commerce application in your Plivo account.",
    tint: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  ozonetel: {
    name: "Ozonetel",
    blurb: "CloudAgent numbers in India",
    countries: ["IN"],
    piSells: false,
    lists: false,
    fields: [
      { key: "sid", label: "Username", placeholder: "Your CloudAgent username" },
      { key: "token", label: "API key", placeholder: "Your Ozonetel API key", secret: true },
    ],
    setup: "We point the number's call flow in your Ozonetel account at Pi Commerce.",
    tint: "bg-teal-500/10 text-teal-700 dark:text-teal-300",
  },
  tata: {
    name: "Tata Tele",
    blurb: "Smartflo numbers across India",
    countries: ["IN"],
    piSells: true,
    lists: false,
    fields: [
      { key: "sid", label: "Smartflo account ID", placeholder: "e.g. 7300112" },
      { key: "token", label: "API token", placeholder: "Your Smartflo API token", secret: true },
    ],
    setup: "We route the number to Pi Commerce through your Tata Tele Smartflo account.",
    tint: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
  },
  knowlarity: {
    name: "Knowlarity",
    blurb: "SuperReceptionist numbers",
    countries: ["IN"],
    piSells: false,
    lists: false,
    fields: [
      { key: "sid", label: "SR API key", placeholder: "From Knowlarity > Settings > API" },
      { key: "token", label: "Authorization key", placeholder: "Your Knowlarity authorization key", secret: true },
    ],
    setup: "We point the number's call flow in your Knowlarity account at Pi Commerce.",
    tint: "bg-violet-500/10 text-violet-700 dark:text-violet-300",
  },
  mcube: {
    name: "Mcube",
    blurb: "Virtual numbers in India",
    countries: ["IN"],
    piSells: false,
    lists: false,
    fields: [
      { key: "sid", label: "API token", placeholder: "Your Mcube API token", secret: true },
    ],
    setup: "We point the number's call flow in your Mcube account at Pi Commerce.",
    tint: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  twilio: {
    name: "Twilio",
    blurb: "Numbers in the US and UK",
    countries: ["US", "GB"],
    piSells: true,
    lists: true,
    fields: [
      { key: "sid", label: "Account SID", placeholder: "AC followed by 32 characters" },
      { key: "token", label: "Auth token", placeholder: "Your Twilio auth token", secret: true },
    ],
    setup: "We point the number's incoming calls at Pi Commerce in your Twilio account. Nothing else on the number changes.",
    tint: "bg-rose-500/10 text-rose-700 dark:text-rose-300",
  },
  telnyx: {
    name: "Telnyx",
    blurb: "Numbers in the US and UK",
    countries: ["US", "GB"],
    piSells: false,
    lists: true,
    fields: [
      { key: "sid", label: "API key", placeholder: "KEY followed by your key", secret: true },
    ],
    setup: "We attach the number to a Pi Commerce connection in your Telnyx account.",
    tint: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  vonage: {
    name: "Vonage",
    blurb: "Numbers in the US and UK",
    countries: ["US", "GB"],
    piSells: false,
    lists: true,
    fields: [
      { key: "sid", label: "API key", placeholder: "From the Vonage dashboard" },
      { key: "token", label: "API secret", placeholder: "Your Vonage API secret", secret: true },
    ],
    setup: "We link the number to a Pi Commerce voice application in your Vonage account.",
    tint: "bg-violet-500/10 text-violet-700 dark:text-violet-300",
  },
  sip: {
    name: "SIP trunk",
    blurb: "Any carrier or PBX",
    countries: ["IN", "US", "GB"],
    piSells: false,
    lists: false,
    fields: [],
    setup: "Point the number's incoming route on your trunk at its Pi Commerce SIP address.",
    tint: "bg-secondary text-muted-foreground",
  },
};

/** Order of the provider list when adding a number. */
export const PROVIDER_IDS: VoiceProviderId[] = [
  "exotel", "plivo", "ozonetel", "tata", "knowlarity", "mcube", "twilio", "telnyx", "vonage", "sip",
];

/** A SIP trunk's settings. A trunk is the "account" for SIP numbers. */
export type SipTrunk = {
  carrier: string;
  transport: SipTransport;
  auth: SipAuth;
  /** SIP username, when `auth` is "credentials". */
  username?: string;
  /** The carrier's SIP URI that outgoing calls are sent to. */
  terminationUri?: string;
};

/** One of your telephony accounts: a connected provider account, or a SIP trunk. */
export type ProviderAccount = {
  id: string;
  provider: VoiceProviderId;
  /** Your name for it, e.g. "Exotel Mumbai". */
  name: string;
  /** Masked reference, e.g. "acmecorp1 · api.in.exotel.com" or "AC…41f2". */
  accountRef: string;
  connectedOn: string;
  trunk?: SipTrunk;
};

export const SEED_PROVIDER_ACCOUNTS: ProviderAccount[] = [
  { id: "pa_exotel", provider: "exotel", name: "Exotel Mumbai", accountRef: "acmecorp1 · api.in.exotel.com", connectedOn: "12 Mar 2026" },
  { id: "pa_twilio", provider: "twilio", name: "ACME US", accountRef: "AC…41f2", connectedOn: "18 Jun 2026" },
  {
    id: "pa_sip_pune",
    provider: "sip",
    name: "ACME contact centre trunk",
    accountRef: "Tata Tele Business Services · TLS",
    connectedOn: "21 Aug 2026",
    trunk: { carrier: "Tata Tele Business Services", transport: "tls", auth: "ip", terminationUri: "sip:trunk.acmecorp.internal:5061" },
  },
];

/** Countries numbers can be bought in, their regions and cities. */
export const VOICE_COUNTRIES: Record<VoiceCountry, {
  name: string;
  regions: { name: string; cities: { name: string; code: string }[] }[];
  /** Toll-free prefix, when toll-free numbers are sold there. */
  tollFree?: string;
  /** Numbers are registered to the business (Indian DoT rules). */
  kyc: boolean;
}> = {
  IN: {
    name: "India",
    regions: [
      { name: "Maharashtra", cities: [{ name: "Mumbai", code: "22" }, { name: "Pune", code: "20" }] },
      { name: "Karnataka", cities: [{ name: "Bengaluru", code: "80" }] },
      { name: "Delhi", cities: [{ name: "Delhi", code: "11" }] },
      { name: "Tamil Nadu", cities: [{ name: "Chennai", code: "44" }] },
      { name: "Telangana", cities: [{ name: "Hyderabad", code: "40" }] },
      { name: "West Bengal", cities: [{ name: "Kolkata", code: "33" }] },
    ],
    tollFree: "1800",
    kyc: true,
  },
  US: {
    name: "United States",
    regions: [
      { name: "California", cities: [{ name: "San Francisco", code: "415" }] },
      { name: "New York", cities: [{ name: "New York", code: "212" }] },
      { name: "Illinois", cities: [{ name: "Chicago", code: "312" }] },
    ],
    tollFree: "888",
    kyc: false,
  },
  GB: {
    name: "United Kingdom",
    regions: [
      { name: "England", cities: [{ name: "London", code: "20" }, { name: "Manchester", code: "161" }] },
    ],
    kyc: false,
  },
};

/**
 * Rental for a number bought here. On Pi Commerce's account it is Pi Commerce's
 * rate, billed on the Pi Commerce invoice; on your own account it is the
 * provider's list rate, billed by the provider.
 */
export function rentalFor(country: VoiceCountry, type: VoiceNumberType, onPiAccount: boolean): Rental {
  if (country === "IN") {
    if (type === "toll_free") return { amountInr: onPiAccount ? 4497 : 3900, months: 3 };
    return { amountInr: onPiAccount ? 1497 : 1200, months: 3 };
  }
  if (country === "US") return { amountInr: type === "toll_free" ? (onPiAccount ? 399 : 199) : (onPiAccount ? 299 : 99), months: 1 };
  return { amountInr: onPiAccount ? 349 : 149, months: 1 };
}

/** A number sitting in one of your provider accounts, as listed when importing. */
export type ProviderNumber = { e164: string; type: VoiceNumberType; city: string; region: string };

/** Numbers each provider account returns when we list them (providers that list only). */
export const PROVIDER_INVENTORY: Partial<Record<VoiceProviderId, ProviderNumber[]>> = {
  exotel: [
    { e164: "+91 1800 266 4411", type: "toll_free", city: "India (national)", region: "National" },
    { e164: "+91 80 6948 1120", type: "local", city: "Bengaluru", region: "Karnataka" },
    { e164: "+91 22 4893 7720", type: "local", city: "Mumbai", region: "Maharashtra" },
    { e164: "+91 1800 572 9031", type: "toll_free", city: "India (national)", region: "National" },
  ],
  plivo: [
    { e164: "+91 80 4568 1190", type: "local", city: "Bengaluru", region: "Karnataka" },
    { e164: "+91 11 4733 2810", type: "local", city: "Delhi", region: "Delhi" },
    { e164: "+1 650 555 0145", type: "local", city: "Palo Alto", region: "California" },
  ],
  twilio: [
    { e164: "+1 415 555 0132", type: "local", city: "San Francisco", region: "California" },
    { e164: "+1 628 555 0190", type: "local", city: "San Francisco", region: "California" },
    { e164: "+1 888 555 0117", type: "toll_free", city: "United States (national)", region: "National" },
    { e164: "+44 20 7946 0410", type: "local", city: "London", region: "England" },
  ],
  vonage: [
    { e164: "+44 20 7946 0771", type: "local", city: "London", region: "England" },
    { e164: "+1 212 555 0176", type: "local", city: "New York", region: "New York" },
  ],
  telnyx: [
    { e164: "+1 312 555 0164", type: "local", city: "Chicago", region: "Illinois" },
    { e164: "+44 161 496 0122", type: "local", city: "Manchester", region: "England" },
  ],
};

/** Carriers commonly connected over SIP; "Other" covers any PBX or carrier. */
export const SIP_CARRIERS = [
  "Tata Tele Business Services", "Airtel", "Jio", "Vodafone Idea", "Ozonetel", "Knowlarity", "Other",
];

export const SIP_TRANSPORT_LABEL: Record<SipTransport, string> = { udp: "UDP", tcp: "TCP", tls: "TLS" };
export const SIP_AUTH_LABEL: Record<SipAuth, string> = { ip: "IP allowlist", credentials: "Username and password" };

/** Pi Commerce signalling addresses a carrier allowlists for IP-authenticated trunks. */
export const PI_SIP_IPS = ["203.0.113.10", "203.0.113.11"];

export const isPiAccount = (c: NumberConnection) => c.accountId === PI_ACCOUNT;

/** Digits only, for comparing numbers typed in different formats. */
export const phoneDigits = (s: string) => s.replace(/[^\d]/g, "");

export const formatInr = (v: number) => `₹${v.toLocaleString("en-IN")}`;

/** "₹1,497 / 3 months" or "₹299 / month". */
export const formatRental = (r: Rental) => `${formatInr(r.amountInr)} / ${r.months === 1 ? "month" : `${r.months} months`}`;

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
    connection: { provider: "exotel", accountId: "pa_exotel" },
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
    connection: { provider: "plivo", accountId: PI_ACCOUNT, rental: { amountInr: 1497, months: 3 } },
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
    type: "local",
    city: "Pune",
    status: "active",
    use: "inbound",
    connection: { provider: "sip", accountId: "pa_sip_pune" },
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
    connection: { provider: "plivo", accountId: PI_ACCOUNT, rental: { amountInr: 1497, months: 3 } },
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
    connection: { provider: "exotel", accountId: PI_ACCOUNT, rental: { amountInr: 1497, months: 3 } },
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
    connection: { provider: "twilio", accountId: "pa_twilio" },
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
