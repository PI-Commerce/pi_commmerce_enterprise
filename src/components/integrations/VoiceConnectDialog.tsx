import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ArrowRight, Bot as BotIcon, Cable, Check, ChevronLeft, Info, Lock, Network, Plus, Server, Smartphone, X,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  ALL_PASSED, ALL_PENDING, CODEC_LABEL, DTMF_LABEL, EMPTY_STATS, ESCALATION_LABEL, IDENTITY_LABEL, NETWORK_PATH_LABEL, PI_SIP, PLATFORM_PORTS,
  SIP_AUTH_LABEL, SIP_CARRIERS, defaultAnswer, formatIndianNumber, isCarrierIp, isCidr, isIpv4, phoneDigits, placeOf, voiceAgentOptions,
  type Codec, type DtmfMethod, type Escalation, type IdentityType, type NetworkPath, type SipAuthMode, type SipTransport,
  type VoiceConnection, type VoiceNumber,
} from "@/lib/voice-numbers";
import { addVoiceConnection, addVoiceNumbers, updateVoiceConnection, useVoiceConnections, useVoiceNumbers } from "@/lib/voice-store";
import { CheckRow, CopyBox, Field, ListInput, Note, PhaseTag, Segmented } from "@/components/integrations/VoiceParts";

/* ------------------------------------------------------------------ */
/* Number rows (shared by the trunk form and "Add numbers")            */
/* ------------------------------------------------------------------ */

type NumberRow = { id: string; number: string; agentId: string };

const newRow = (): NumberRow => ({ id: Math.random().toString(36).slice(2), number: "", agentId: "" });

/** Display form of a typed number: Indian numbers normalised, others as +digits. */
function normaliseNumber(raw: string): string | undefined {
  const india = formatIndianNumber(raw);
  if (india) return india;
  const compact = raw.replace(/[\s()-]/g, "");
  return /^\+\d{8,15}$/.test(compact) && !compact.startsWith("+91") ? compact : undefined;
}

/** Checks the rows; returns the numbers to add, or the first problem. */
function readRows(rows: NumberRow[], taken: Set<string>): { list: { e164: string; agentId: string }[]; error?: string } {
  const filled = rows.filter((r) => r.number.trim() || r.agentId);
  if (filled.length === 0) return { list: [], error: "Add at least one number your IVR sends to an agent." };
  const seen = new Set<string>();
  const list: { e164: string; agentId: string }[] = [];
  for (const r of filled) {
    const e164 = normaliseNumber(r.number);
    if (!e164) return { list: [], error: `Check ${r.number || "the number"}. Use +91 and the number, or 0 and 10 digits.` };
    const key = phoneDigits(e164);
    if (taken.has(key)) return { list: [], error: `${e164} is already in your workspace.` };
    if (seen.has(key)) return { list: [], error: `${e164} is listed twice.` };
    if (!r.agentId) return { list: [], error: `Pick the agent that answers ${e164}.` };
    seen.add(key);
    list.push({ e164, agentId: r.agentId });
  }
  return { list };
}

function makeNumber(e164: string, agentId: string, connectionId: string, i: number): VoiceNumber {
  const place = placeOf(e164);
  return {
    id: `pn_${Date.now().toString(36)}${i}`,
    e164,
    label: place.type === "toll_free" ? "Toll-free helpline" : `${place.city} helpline`,
    type: place.type,
    city: place.city,
    status: "activating",
    use: "inbound",
    connectionId,
    answer: defaultAnswer({ mode: "agent", agentId }),
    addedOn: "Today",
    reputation: "good",
    stats: EMPTY_STATS,
  };
}

function NumberRows({ rows, onChange }: { rows: NumberRow[]; onChange: (r: NumberRow[]) => void }) {
  const agents = voiceAgentOptions();
  const set = (id: string, p: Partial<NumberRow>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...p } : r)));
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.id} className="flex items-center gap-2">
          <Input
            value={r.number}
            onChange={(e) => set(r.id, { number: e.target.value })}
            placeholder="+91 20 7117 4400"
            className="h-9 min-w-0 flex-1 font-mono text-sm"
            aria-label="Phone number"
          />
          <Select value={r.agentId} onValueChange={(agentId) => set(r.id, { agentId })}>
            <SelectTrigger className="h-9 w-[200px] shrink-0 text-sm" aria-label="Answered by"><SelectValue placeholder="Answered by" /></SelectTrigger>
            <SelectContent>
              {agents.map((a) => (
                <SelectItem key={a.id} value={a.id} className="text-sm">
                  <span className="flex items-center gap-2"><BotIcon className="h-3.5 w-3.5 text-ai" />{a.name}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <button
            type="button"
            onClick={() => onChange(rows.length > 1 ? rows.filter((x) => x.id !== r.id) : [newRow()])}
            className="shrink-0 text-muted-foreground hover:text-foreground"
            aria-label="Remove row"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
      <Button type="button" variant="ghost" size="sm" onClick={() => onChange([...rows, newRow()])} className="h-8 gap-1 px-2 text-xs">
        <Plus className="h-3.5 w-3.5" /> Add another number
      </Button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Add connection                                                      */
/* ------------------------------------------------------------------ */

type Kind = "choose" | "sip" | "isip" | "app";
/** Where the dialog opens: every choice, just the two SIP trunk choices, or straight into one kind. */
export type ConnectStart = Kind | "sip_pick";
const ISIP_STEPS = ["General", "Security", "Calls", "Review"] as const;
const SIP_STEPS = ["General", "Network", "Calls", "Capacity and failover", "Review"] as const;
const APP_STEPS = ["General", "Scenarios", "Capacity and fallback", "Review"] as const;

type ScenarioRow = { id: string; scenario: string; subType: string; agentId: string };
const newScenario = (): ScenarioRow => ({ id: Math.random().toString(36).slice(2), scenario: "", subType: "", agentId: "" });

const ENCRYPTIONS = ["AES-256-GCM", "AES-256-CBC", "AES-128-GCM"];
const INTEGRITIES = ["SHA-256", "SHA-384", "SHA-512"];
const DH_GROUPS = ["Group 14 (MODP-2048)", "Group 19 (ECP-256)", "Group 20 (ECP-384)"];

/**
 * Add a connection to the Pi Commerce voice platform. Pick how your calls
 * arrive, then fill in what Pi Commerce needs to set up its side:
 *  - Private SIP trunk: network path (IPsec tunnel or leased line) and its
 *    details, your SBC IPs, the numbers your IVR sends and their agents, how
 *    your dialer identifies customers, codecs and keypad tones, capacity and
 *    failover.
 *  - WebSocket: CallContext org and vertical, scenarios and their
 *    agents, capacity and fallback.
 * Submitting creates the connection as "Submitted"; Pi Commerce then shares its
 * SIP and media addresses and runs the go-live tests with you.
 */
export function VoiceConnectDialog({ open, onOpenChange, onCreated, start = "choose" }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreated: (id: string) => void;
  start?: ConnectStart;
}) {
  const existing = useVoiceNumbers();
  const taken = useMemo(() => new Set(existing.map((n) => phoneDigits(n.e164))), [existing]);

  const [kind, setKind] = useState<Kind>("choose");
  const [step, setStep] = useState(0);

  // Shared
  const [name, setName] = useState("");
  const [peak, setPeak] = useState("");
  const [cps, setCps] = useState("");
  const [failTarget, setFailTarget] = useState("");
  const [failLabel, setFailLabel] = useState("");
  const [escalation, setEscalation] = useState<Escalation>("disconnect");

  // Private SIP
  const [path, setPath] = useState<NetworkPath>("ipsec");
  const [inbound, setInbound] = useState(true);
  const [outbound, setOutbound] = useState(false);
  const [peerIp, setPeerIp] = useState("");
  const [ike, setIke] = useState<"IKEv2" | "IKEv1">("IKEv2");
  const [encryption, setEncryption] = useState(ENCRYPTIONS[0]);
  const [integrity, setIntegrity] = useState(INTEGRITIES[0]);
  const [dhGroup, setDhGroup] = useState(DH_GROUPS[2]);
  const [domains, setDomains] = useState<string[]>([]);
  const [carrier, setCarrier] = useState("");
  const [circuitId, setCircuitId] = useState("");
  const [handoff, setHandoff] = useState("");
  const [bandwidth, setBandwidth] = useState("");
  const [sbcIps, setSbcIps] = useState<string[]>([]);
  const [rows, setRows] = useState<NumberRow[]>([newRow()]);
  const [identity, setIdentity] = useState<IdentityType>("MOBILENO");
  const [codecs, setCodecs] = useState<Codec[]>(["PCMA"]);
  const [dtmf, setDtmf] = useState<DtmfMethod>("rfc2833");

  // SIP trunk over the internet
  const [isCarrier, setIsCarrier] = useState(SIP_CARRIERS[0]);
  const [isAddress, setIsAddress] = useState("");
  const [isPort, setIsPort] = useState("5061");
  const [isTransport, setIsTransport] = useState<SipTransport>("tls");
  const [isAuth, setIsAuth] = useState<SipAuthMode>("ip");
  const [isIps, setIsIps] = useState<string[]>([]);
  const [isUser, setIsUser] = useState("");
  const [isSrtp, setIsSrtp] = useState(true);
  const [isPass] = useState(() => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 8).toUpperCase());

  // App and web
  const [org, setOrg] = useState("");
  const [vertical, setVertical] = useState("");
  const [scenarios, setScenarios] = useState<ScenarioRow[]>([newScenario()]);

  const steps: readonly string[] = kind === "app" ? APP_STEPS : kind === "isip" ? ISIP_STEPS : SIP_STEPS;

  const reset = () => {
    setKind("choose"); setStep(0);
    setName(""); setPeak(""); setCps(""); setFailTarget(""); setFailLabel(""); setEscalation("disconnect");
    setPath("ipsec"); setInbound(true); setOutbound(false); setPeerIp(""); setIke("IKEv2");
    setEncryption(ENCRYPTIONS[0]); setIntegrity(INTEGRITIES[0]); setDhGroup(DH_GROUPS[2]); setDomains([]);
    setCarrier(""); setCircuitId(""); setHandoff(""); setBandwidth(""); setSbcIps([]); setRows([newRow()]);
    setIdentity("MOBILENO"); setCodecs(["PCMA"]); setDtmf("rfc2833");
    setOrg(""); setVertical(""); setScenarios([newScenario()]);
    setIsCarrier(SIP_CARRIERS[0]); setIsAddress(""); setIsPort("5061"); setIsTransport("tls"); setIsAuth("ip"); setIsIps([]); setIsUser(""); setIsSrtp(true);
  };

  const close = (v: boolean) => {
    onOpenChange(v);
    if (!v) reset();
  };

  const choose = (k: Exclude<Kind, "choose">) => {
    setKind(k);
    setStep(0);
    setEscalation(k === "app" ? "callback" : "disconnect");
  };

  useEffect(() => { if (open) { if (start !== "choose" && start !== "sip_pick") choose(start); else setKind("choose"); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  /** The first problem on the current step, or undefined. */
  const problem = (): string | undefined => {
    const label = steps[step];
    if (label === "General") {
      if (!name.trim()) return "Give the connection a name.";
      if ((kind === "sip" || kind === "isip") && !inbound && !outbound) return "Pick at least one kind of call this trunk carries.";
      if (kind === "app" && (!/^[A-Z0-9_]+$/i.test(org.trim()) || !/^[A-Z0-9_]+$/i.test(vertical.trim()))) {
        return "Enter the org and business vertical your app sends, e.g. RETAIL and SUPPORT.";
      }
    }
    if (label === "Network") {
      if (path === "ipsec") {
        if (!isIpv4(peerIp)) return "Enter your tunnel peer's public IP, e.g. 115.112.44.20.";
        if (domains.length === 0) return "Add at least one encryption domain (your subnet), e.g. 10.40.12.0/24.";
      } else {
        if (!carrier.trim() || !circuitId.trim() || !handoff.trim()) return "Enter the circuit's carrier, circuit ID and hand-off location.";
        const bw = Number(bandwidth);
        if (!Number.isFinite(bw) || bw <= 0) return "Enter the circuit's bandwidth in Mbps.";
      }
      if (sbcIps.length === 0) return "Add the static IPs your SBC, IVR or dialer sends SIP from.";
    }
    if (label === "Security") {
      if (outbound && !isAddress.trim()) return "Enter where outgoing calls go on your carrier's side.";
      if (isAuth === "ip" && isIps.length === 0) return "Add the IPs your carrier sends calls from.";
      if (isAuth !== "ip" && !isUser.trim()) return "Enter a username for the trunk.";
    }
    if (label === "Calls") {
      if (inbound) {
        const { error } = readRows(rows, taken);
        if (error) return error;
      }
      if (codecs.length === 0) return "Pick at least one codec.";
    }
    if (label === "Scenarios") {
      const filled = scenarios.filter((s) => s.scenario.trim() || s.agentId);
      if (filled.length === 0) return "Add at least one scenario your app calls with.";
      for (const s of filled) {
        if (!/^[a-z0-9_]+$/i.test(s.scenario.trim())) return `Check the scenario "${s.scenario}". Use letters, numbers and underscores.`;
        if (!s.agentId) return `Pick the agent for ${s.scenario}.`;
      }
    }
    if (label.startsWith("Capacity")) {
      const p = Number(peak), r = Number(cps);
      if (!Number.isInteger(p) || p < 1 || p > 10000) return "Peak calls at once must be a whole number from 1 to 10,000.";
      if (!Number.isInteger(r) || r < 1 || r > 500) return "New calls per second must be a whole number from 1 to 500.";
      if (!failTarget.trim()) return kind === "app" ? "Say what your app shows when a call can't connect." : "Enter where your IVR sends calls Pi Commerce rejects.";
    }
    return undefined;
  };

  const next = () => {
    const p = problem();
    if (p) { toast.error("Check this step", { description: p }); return; }
    setStep((s) => Math.min(s + 1, steps.length - 1));
  };

  const submit = () => {
    const id = `vc_${Date.now().toString(36)}`;
    const base = {
      id,
      name: name.trim(),
      createdOn: "Today",
      status: "submitted" as const,
      peakConcurrency: Number(peak),
      cps: Number(cps),
      failover: { target: failTarget.trim(), label: failLabel.trim() || (kind === "app" ? "In-app fallback" : "Fallback queue") },
      escalation,
      gates: ALL_PENDING,
    };
    let conn: VoiceConnection;
    let added: VoiceNumber[] = [];
    if (kind === "isip") {
      const trunkId = `trk_${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      conn = {
        ...base, status: "live", peakConcurrency: 20, cps: 2, gates: ALL_PASSED,
        failover: { target: "", label: "" },
        kind: "sip",
        trunk: {
          carrier: isCarrier, trunkId, inbound, outbound, address: isAddress.trim(), port: Number(isPort) || 5061, transport: isTransport,
          auth: isAuth, username: isAuth === "ip" ? undefined : isUser.trim(), carrierIps: isIps, srtp: isSrtp, health: "waiting",
        },
      };
      if (inbound) added = readRows(rows, taken).list.map((r, i) => makeNumber(r.e164, r.agentId, id, i));
      addVoiceConnection(conn);
      addVoiceNumbers(added);
      setTimeout(() => {
        updateVoiceConnection(id, { trunk: { ...conn.trunk!, health: "ready" } });
        toast.success(`${conn.name} is ready`, { description: `${isCarrier} reached Pi Commerce.` });
      }, 6000);
      toast.success("Trunk created", { description: "Give your carrier the setup values on the trunk's page." });
      close(false);
      onCreated(id);
      return;
    }
    if (kind === "sip") {
      conn = {
        ...base,
        kind: "private_sip",
        sip: {
          path,
          tunnel: path === "ipsec" ? { peerIp: peerIp.trim(), ikeVersion: ike, encryption, integrity, dhGroup, encryptionDomains: domains } : undefined,
          circuit: path === "leased_line" ? { carrier: carrier.trim(), circuitId: circuitId.trim(), handoff: handoff.trim(), bandwidthMbps: Number(bandwidth) } : undefined,
          sbcIps,
          inbound,
          outbound,
          identityType: identity,
          codecs,
          dtmf,
        },
      };
      if (inbound) added = readRows(rows, taken).list.map((r, i) => makeNumber(r.e164, r.agentId, id, i));
    } else {
      conn = {
        ...base,
        kind: "app_wss",
        app: {
          org: org.trim().toUpperCase(),
          vertical: vertical.trim().toUpperCase(),
          scenarios: scenarios
            .filter((s) => s.scenario.trim())
            .map((s) => ({ id: `sc_${s.id}`, scenario: s.scenario.trim(), subType: s.subType.trim(), agentId: s.agentId })),
        },
      };
    }
    addVoiceConnection(conn);
    addVoiceNumbers(added);
    toast.success("Connection submitted", { description: "Pi Commerce shares its side of the connection within one working day." });
    close(false);
    onCreated(id);
  };

  const isLast = step === steps.length - 1;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className={cn("flex flex-col gap-0 overflow-hidden p-0", kind === "choose" ? "max-w-2xl" : "h-[min(700px,92vh)] max-w-4xl sm:max-w-4xl sm:flex-row")}>
        {kind === "choose" ? (
          <ChooseKind onChoose={choose} sipOnly={start === "sip_pick"} />
        ) : (
          <>
            {/* Stepper */}
            <aside className="flex shrink-0 gap-1 overflow-x-auto border-b border-border bg-secondary/20 px-4 py-3 sm:w-52 sm:flex-col sm:border-b-0 sm:border-r sm:px-3 sm:py-5">
              <DialogTitle className="hidden px-2 pb-3 text-[13px] font-semibold sm:block">
                {kind === "sip" ? "Private SIP trunk" : kind === "isip" ? "SIP trunk" : "WebSocket"}
              </DialogTitle>
              {steps.map((s, i) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => { if (i < step) setStep(i); }}
                  className={cn(
                    "flex shrink-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px]",
                    i === step ? "bg-background font-medium text-foreground shadow-sm" : i < step ? "text-foreground hover:bg-background/60" : "cursor-default text-muted-foreground",
                  )}
                >
                  <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[10px]", i < step ? "border-success bg-success text-white" : i === step ? "border-foreground" : "border-border")}>
                    {i < step ? <Check className="h-3 w-3" /> : i + 1}
                  </span>
                  {s}
                </button>
              ))}
            </aside>

            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <div className="shrink-0 border-b border-border px-6 pb-3 pt-5">
                <button
                  type="button"
                  onClick={() => (step === 0 ? setKind("choose") : setStep(step - 1))}
                  className="mb-1 inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Back
                </button>
                <p className="pr-8 text-[15px] font-semibold">{steps[step]}</p>
                <DialogDescription className="sr-only">Set up a connection to the Pi Commerce voice platform.</DialogDescription>
              </div>

              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
                {kind === "isip" && steps[step] === "General" && (
                  <>
                    <Field label="Trunk name">
                      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Airtel SIP trunk" className="h-9 text-sm" />
                    </Field>
                    <Field label="Carrier or phone system">
                      <Select value={isCarrier} onValueChange={setIsCarrier}>
                        <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                        <SelectContent>{SIP_CARRIERS.map((c) => <SelectItem key={c} value={c} className="text-sm">{c}</SelectItem>)}</SelectContent>
                      </Select>
                    </Field>
                    <Field label="Calls this trunk carries">
                      <div className="space-y-2">
                        <CheckRow checked={inbound} onChange={setInbound} title="Incoming" desc="Your carrier sends calls for your numbers to Pi Commerce." />
                        <CheckRow checked={outbound} onChange={setOutbound} title="Outgoing" desc="Agents and campaigns call out through your carrier, from your numbers." />
                      </div>
                    </Field>
                  </>
                )}

                {kind === "isip" && steps[step] === "Security" && (
                  <>
                    <Field label="How Pi Commerce knows calls are really from your carrier">
                      <div className="space-y-2">
                        {(["ip", "digest", "registration"] as SipAuthMode[]).map((m) => (
                          <CheckRow key={m} checked={isAuth === m} onChange={() => setIsAuth(m)} title={SIP_AUTH_LABEL[m]}
                            desc={m === "ip" ? "Calls are accepted only from your carrier's IP addresses. Most common." : m === "digest" ? "Your carrier signs in with a username and password on each call." : "Pi Commerce registers with your carrier, like a desk phone. For PBXs."} />
                        ))}
                      </div>
                    </Field>
                    {isAuth === "ip" ? (
                      <Field label="Your carrier's IP addresses" hint="Single IPs, or ranges up to /24. Your carrier gives you these.">
                        <ListInput values={isIps} onChange={setIsIps} placeholder="125.16.40.0/28" validate={isCarrierIp} max={32} invalidMessage="Enter an IP like 125.16.40.10, or a range up to /24." />
                      </Field>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Username"><Input value={isUser} onChange={(e) => setIsUser(e.target.value)} placeholder="acme-trunk" className="h-9 font-mono text-sm" /></Field>
                        <Field label="Password" hint="Generated for you. Copy it now; it's shown only once."><CopyBox value={isPass} /></Field>
                      </div>
                    )}
                    {outbound && (
                      <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
                        <Field label="Where outgoing calls go" hint="Your carrier's SIP address."><Input value={isAddress} onChange={(e) => setIsAddress(e.target.value)} placeholder="sip.airtel-acme.in" className="h-9 font-mono text-sm" /></Field>
                        <Field label="Port"><Input value={isPort} onChange={(e) => setIsPort(e.target.value)} className="h-9 text-sm tabular-nums" /></Field>
                      </div>
                    )}
                    <Field label="Encryption">
                      <div className="space-y-2">
                        <CheckRow checked={isTransport === "tls"} onChange={() => { setIsTransport("tls"); setIsPort("5061"); }} title="Encrypted signalling (TLS)" desc="Recommended. Tata Tele requires it." />
                        <CheckRow checked={isTransport !== "tls"} onChange={() => { setIsTransport("udp"); setIsPort("5060"); }} title="Unencrypted (UDP)" desc="Only if your carrier doesn't support TLS." />
                        <CheckRow checked={isSrtp} onChange={setIsSrtp} title="Encrypt the audio (SRTP)" />
                      </div>
                    </Field>
                    <Note icon={Info}>Your carrier sends calls to <span className="font-mono text-foreground">{PI_SIP.host}</span>. The trunk's page shows every value to give them, and an echo test.</Note>
                  </>
                )}

                {kind === "sip" && steps[step] === "General" && (
                  <>
                    <Field label="Connection name">
                      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Pune contact centre trunk" className="h-9 text-sm" />
                    </Field>
                    <Field label="Network">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <PathCard active={path === "ipsec"} onClick={() => setPath("ipsec")} icon={Lock} title={NETWORK_PATH_LABEL.ipsec} desc="Fastest to set up. No physical circuit." />
                        <PathCard active={path === "leased_line"} onClick={() => setPath("leased_line")} icon={Cable} title={NETWORK_PATH_LABEL.leased_line} desc="Most predictable latency, for high volume." />
                      </div>
                    </Field>
                    <Field label="Calls this trunk carries">
                      <div className="space-y-2">
                        <CheckRow checked={inbound} onChange={setInbound} title="Incoming, from your helpline or IVR" desc="Your IVR sends calls for your numbers to agents." />
                        <CheckRow checked={outbound} onChange={setOutbound} title="Outgoing, from your dialer" desc="Your dialer calls customers and connects the ones who answer to agents." />
                      </div>
                    </Field>
                  </>
                )}

                {steps[step] === "Network" && (
                  <>
                    {path === "ipsec" ? (
                      <>
                        <Field label="Your tunnel peer's public IP">
                          <Input value={peerIp} onChange={(e) => setPeerIp(e.target.value)} placeholder="115.112.44.20" className="h-9 font-mono text-sm" />
                        </Field>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field label="IKE version">
                            <Segmented<"IKEv2" | "IKEv1"> value={ike} onChange={setIke} options={[{ value: "IKEv2", label: "IKEv2" }, { value: "IKEv1", label: "IKEv1" }]} />
                          </Field>
                          <SelectField label="Encryption" value={encryption} onChange={setEncryption} options={ENCRYPTIONS} />
                          <SelectField label="Integrity" value={integrity} onChange={setIntegrity} options={INTEGRITIES} />
                          <SelectField label="DH group" value={dhGroup} onChange={setDhGroup} options={DH_GROUPS} />
                        </div>
                        <Field label="Encryption domains" hint="Your subnets that talk to Pi Commerce over the tunnel.">
                          <ListInput values={domains} onChange={setDomains} placeholder="10.40.12.0/24" validate={isCidr} invalidMessage="Enter a subnet like 10.40.12.0/24." />
                        </Field>
                      </>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Carrier"><Input value={carrier} onChange={(e) => setCarrier(e.target.value)} placeholder="e.g. Tata Tele Services" className="h-9 text-sm" /></Field>
                        <Field label="Circuit ID"><Input value={circuitId} onChange={(e) => setCircuitId(e.target.value)} placeholder="e.g. TTSL-MPLS-448812" className="h-9 font-mono text-sm" /></Field>
                        <Field label="Hand-off location"><Input value={handoff} onChange={(e) => setHandoff(e.target.value)} placeholder="e.g. Equinix MB1, Mumbai" className="h-9 text-sm" /></Field>
                        <Field label="Bandwidth (Mbps)"><Input type="number" min={1} value={bandwidth} onChange={(e) => setBandwidth(e.target.value)} placeholder="50" className="h-9 text-sm tabular-nums" /></Field>
                      </div>
                    )}
                    <Field label="SBC, IVR or dialer IPs" hint={`Static IPs Pi Commerce allowlists. They send SIP from ${PLATFORM_PORTS.clientSource}.`}>
                      <ListInput values={sbcIps} onChange={setSbcIps} placeholder="10.40.12.11" validate={isIpv4} max={16} invalidMessage="Enter a single IPv4 address, like 10.40.12.11." />
                    </Field>
                    <Note icon={Info}>
                      This connection uses SIP over {PLATFORM_PORTS.sip} and plain RTP on {PLATFORM_PORTS.media}. TLS, TCP and SRTP aren't supported: the {path === "ipsec" ? "tunnel" : "circuit"} secures the traffic.
                    </Note>
                  </>
                )}

                {steps[step] === "Calls" && (
                  <>
                    {inbound && (
                      <Field label="Numbers your IVR sends to agents" hint="Pi Commerce reads the dialed number from the Diversion header and sends the call to its agent.">
                        <NumberRows rows={rows} onChange={setRows} />
                      </Field>
                    )}
                    {kind === "sip" && outbound && (
                      <Field label="What your dialer puts in From" hint="Sent with the call reference in the User-to-User header when a customer answers.">
                        <Segmented<IdentityType>
                          value={identity}
                          onChange={setIdentity}
                          options={[{ value: "MOBILENO", label: IDENTITY_LABEL.MOBILENO }, { value: "CUSTID", label: IDENTITY_LABEL.CUSTID }]}
                        />
                      </Field>
                    )}
                    {kind === "sip" && <Field label="Codecs your SBC offers">
                      <div className="space-y-2">
                        {(["PCMA", "G729"] as Codec[]).map((k) => (
                          <CheckRow
                            key={k}
                            checked={codecs.includes(k)}
                            onChange={(on) => setCodecs(on ? [...codecs, k] : codecs.filter((x) => x !== k))}
                            title={CODEC_LABEL[k]}
                          />
                        ))}
                      </div>
                    </Field>}
                    {kind === "sip" && <Field label="Keypad tones (DTMF)">
                      <Segmented<DtmfMethod> value={dtmf} onChange={setDtmf} options={[{ value: "rfc2833", label: DTMF_LABEL.rfc2833 }, { value: "sip_info", label: DTMF_LABEL.sip_info }]} />
                    </Field>}
                    {kind === "isip" && !inbound && <Note icon={Info}>This trunk only makes outgoing calls, so there are no numbers to map. Add its numbers as caller IDs from the Numbers tab.</Note>}
                  </>
                )}

                {kind === "app" && steps[step] === "General" && (
                  <>
                    <Field label="Connection name">
                      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. ACME app voice" className="h-9 text-sm" />
                    </Field>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Org" hint='Sent as "Org" in CallContext.'>
                        <Input value={org} onChange={(e) => setOrg(e.target.value)} placeholder="RETAIL" className="h-9 font-mono text-sm uppercase" />
                      </Field>
                      <Field label="Business vertical" hint='Sent as "BusinessVertical".'>
                        <Input value={vertical} onChange={(e) => setVertical(e.target.value)} placeholder="SUPPORT" className="h-9 font-mono text-sm uppercase" />
                      </Field>
                    </div>
                    <Note icon={Info}>
                      Your app connects to Pi Commerce over secure WebSocket on {PLATFORM_PORTS.wss}, with Opus audio over DTLS-SRTP. No tunnel or circuit is needed.
                    </Note>
                  </>
                )}

                {steps[step] === "Scenarios" && (
                  <Field label="Scenarios and their agents" hint='Your app sends one as "Scenario" (and optionally "ScenarioSub-Type") in CallContext on each call.'>
                    <div className="space-y-2">
                      {scenarios.map((s) => (
                        <div key={s.id} className="flex items-center gap-2">
                          <Input value={s.scenario} onChange={(e) => setScenarios(scenarios.map((x) => (x.id === s.id ? { ...x, scenario: e.target.value } : x)))} placeholder="order_help" className="h-9 min-w-0 flex-1 font-mono text-sm" aria-label="Scenario" />
                          <Input value={s.subType} onChange={(e) => setScenarios(scenarios.map((x) => (x.id === s.id ? { ...x, subType: e.target.value } : x)))} placeholder="Sub-type (optional)" className="h-9 min-w-0 flex-1 font-mono text-sm" aria-label="Sub-type" />
                          <Select value={s.agentId} onValueChange={(agentId) => setScenarios(scenarios.map((x) => (x.id === s.id ? { ...x, agentId } : x)))}>
                            <SelectTrigger className="h-9 w-[180px] shrink-0 text-sm" aria-label="Agent"><SelectValue placeholder="Agent" /></SelectTrigger>
                            <SelectContent>
                              {voiceAgentOptions().map((a) => <SelectItem key={a.id} value={a.id} className="text-sm">{a.name}</SelectItem>)}
                            </SelectContent>
                          </Select>
                          <button
                            type="button"
                            onClick={() => setScenarios(scenarios.length > 1 ? scenarios.filter((x) => x.id !== s.id) : [newScenario()])}
                            className="shrink-0 text-muted-foreground hover:text-foreground"
                            aria-label="Remove scenario"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                      <Button type="button" variant="ghost" size="sm" onClick={() => setScenarios([...scenarios, newScenario()])} className="h-8 gap-1 px-2 text-xs">
                        <Plus className="h-3.5 w-3.5" /> Add another scenario
                      </Button>
                    </div>
                  </Field>
                )}

                {steps[step]?.startsWith("Capacity") && (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Peak calls at once" hint="Your busiest moment.">
                        <Input type="number" min={1} value={peak} onChange={(e) => setPeak(e.target.value)} placeholder="60" className="h-9 text-sm tabular-nums" />
                      </Field>
                      <Field label="New calls per second" hint="Highest rate calls start.">
                        <Input type="number" min={1} value={cps} onChange={(e) => setCps(e.target.value)} placeholder="5" className="h-9 text-sm tabular-nums" />
                      </Field>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label={kind === "app" ? "When a call can't connect, your app" : "Your IVR fails over to"} hint={kind === "app" ? "For example, an in-app message with a call-back option." : "A human queue number or extension."}>
                        <Input value={failTarget} onChange={(e) => setFailTarget(e.target.value)} placeholder={kind === "app" ? "Shows a call-back option" : "+91 20 6650 1000"} className="h-9 text-sm" />
                      </Field>
                      <Field label="Name for it" hint="Shown across Pi Commerce.">
                        <Input value={failLabel} onChange={(e) => setFailLabel(e.target.value)} placeholder={kind === "app" ? "In-app fallback" : "Pune human queue"} className="h-9 text-sm" />
                      </Field>
                    </div>
                    <Field label="Handing calls to your team" hint="SIP REFER isn't supported, so pick how an agent passes a caller to a person.">
                      <div className="space-y-2">
                        {(["platform_transfer", "callback", "disconnect"] as Escalation[]).map((e) => (
                          <CheckRow key={e} checked={escalation === e} onChange={() => setEscalation(e)} title={ESCALATION_LABEL[e]} />
                        ))}
                      </div>
                    </Field>
                  </>
                )}

                {steps[step] === "Review" && (
                  <Review
                    kind={kind}
                    rows={[
                      ["Name", name.trim()],
                      ...(kind === "isip"
                        ? ([
                            ["Carrier", isCarrier],
                            ["Calls", [inbound && "Incoming", outbound && "Outgoing"].filter(Boolean).join(" and ")],
                            ["Security", `${SIP_AUTH_LABEL[isAuth]}${isAuth === "ip" ? ` (${isIps.join(", ")})` : ` (${isUser})`} · ${isTransport === "tls" ? "TLS" : "UDP"}${isSrtp ? " · SRTP" : ""}`],
                            ...(outbound ? [["Outgoing calls go to", `${isAddress}:${isPort}`]] : []),
                            ...(inbound ? [["Numbers", readRows(rows, taken).list.map((r) => r.e164).join(", ")]] : []),
                          ] as [string, string][])
                        : kind === "sip"
                        ? ([
                            ["Network", NETWORK_PATH_LABEL[path]],
                            ...(path === "ipsec"
                              ? [["Tunnel peer", `${peerIp} · ${ike} · ${encryption} · ${integrity} · ${dhGroup}`], ["Encryption domains", domains.join(", ")]]
                              : [["Circuit", `${carrier} · ${circuitId} · ${handoff} · ${bandwidth} Mbps`]]),
                            ["SBC IPs", sbcIps.join(", ")],
                            ["Calls", [inbound && "Incoming from your IVR", outbound && "Outgoing from your dialer"].filter(Boolean).join(", ")],
                            ...(inbound ? [["Numbers", readRows(rows, taken).list.map((r) => r.e164).join(", ")]] : []),
                            ...(outbound ? [["Dialer puts in From", IDENTITY_LABEL[identity]]] : []),
                            ["Codecs", codecs.map((k) => CODEC_LABEL[k]).join(", ")],
                            ["Keypad tones", DTMF_LABEL[dtmf]],
                          ] as [string, string][])
                        : ([
                            ["CallContext", `Org ${org.trim().toUpperCase()} · BusinessVertical ${vertical.trim().toUpperCase()}`],
                            ["Scenarios", scenarios.filter((s) => s.scenario.trim()).map((s) => (s.subType.trim() ? `${s.scenario.trim()} / ${s.subType.trim()}` : s.scenario.trim())).join(", ")],
                          ] as [string, string][])),
                      ...(kind === "isip" ? [] : ([
                        ["Capacity", `${peak} calls at once · ${cps} new per second`],
                        [kind === "app" ? "Fallback" : "Failover", `${failLabel.trim() || (kind === "app" ? "In-app fallback" : "Fallback queue")} · ${failTarget.trim()}`],
                        ["Handing calls to your team", ESCALATION_LABEL[escalation]],
                      ] as [string, string][])),
                    ]}
                  />
                )}
              </div>

              <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-6 py-3">
                <Button variant="outline" size="sm" onClick={() => close(false)} className="h-8 text-xs">Cancel</Button>
                {isLast ? (
                  <Button size="sm" onClick={submit} className="h-8 text-xs">{kind === "isip" ? "Create trunk" : "Submit for setup"}</Button>
                ) : (
                  <Button size="sm" onClick={next} className="h-8 gap-1.5 text-xs">Continue <ArrowRight className="h-3.5 w-3.5" /></Button>
                )}
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ChooseKind({ onChoose, sipOnly }: { onChoose: (k: Exclude<Kind, "choose">) => void; sipOnly?: boolean }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-border px-6 pb-4 pt-5">
        <DialogTitle className="pr-8 text-[16px] font-semibold">{sipOnly ? "Add a SIP trunk" : "Bring your own telephony"}</DialogTitle>
        <DialogDescription className="mt-1 text-[12.5px]">
          {sipOnly ? "How does your carrier, IVR or dialer reach Pi Commerce?" : "Keep your numbers, carrier and IVR. Connect them over a SIP trunk or a WebSocket."}
        </DialogDescription>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-5">
        <KindCard
          icon={Network}
          title="Over the internet"
          tag="For carriers and PBXs: Airtel, Tata, Jio, Exotel vSIP"
          desc="Your carrier sends calls to Pi Commerce over the internet, encrypted with TLS and SRTP. Set up in minutes."
          facts={["TLS and SRTP", "IP allowlist or password", "Incoming and outgoing"]}
          phase="next"
          onClick={() => onChoose("isip")}
        />
        <KindCard
          icon={Server}
          title="Over a private link"
          tag="For contact centres, IVRs, SBCs and dialers"
          desc="Your SBC sends calls over a site-to-site IPsec tunnel or a dedicated leased line, from IPs Pi Commerce allowlists. Your IVR takes back any call we can't handle."
          facts={["SIP over UDP 5061", "G.711 A-law or G.729", "Go-live tests"]}
          phase="now"
          onClick={() => onChoose("sip")}
        />
        {!sipOnly && (
          <KindCard
            icon={Smartphone}
            title="WebSocket"
            tag="For mobile apps, websites and softphones"
            desc="Your app calls Pi Commerce over secure WebSocket with a short-lived token on each call. No phone number or network setup."
            facts={["SIP over WSS 443", "Opus with DTLS-SRTP", "Scenario picks the agent"]}
            phase="now"
            onClick={() => onChoose("app")}
          />
        )}
      </div>
    </div>
  );
}

function KindCard({ icon: Icon, title, tag, desc, facts, onClick, soon, phase }: {
  icon: React.ComponentType<{ className?: string }>; title: string; tag: string; desc: string; facts: string[]; onClick?: () => void; soon?: boolean;
  phase?: "now" | "instant" | "next" | "end";
}) {
  return (
    <button
      type="button"
      disabled={soon}
      onClick={onClick}
      className={cn(
        "flex w-full items-start gap-3 rounded-xl border px-4 py-3.5 text-left transition-colors",
        soon ? "cursor-not-allowed border-dashed border-border opacity-60" : "border-border hover:border-foreground/30 hover:bg-accent/40",
      )}
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary text-foreground"><Icon className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-[13.5px] font-semibold text-foreground">{title}</span>
          <span className="text-[11.5px] text-muted-foreground">{tag}</span>
          {soon && <span className="rounded-full border border-border bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">Soon</span>}
          {phase && <PhaseTag phase={phase} />}
        </span>
        <span className="mt-1 block text-[12px] text-muted-foreground">{desc}</span>
        {!soon && (
          <span className="mt-2 flex flex-wrap gap-1.5">
            {facts.map((f) => <span key={f} className="rounded-md bg-secondary px-1.5 py-0.5 text-[11px] text-foreground/80">{f}</span>)}
          </span>
        )}
      </span>
      {!soon && <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />}
    </button>
  );
}

function PathCard({ active, onClick, icon: Icon, title, desc }: {
  active: boolean; onClick: () => void; icon: React.ComponentType<{ className?: string }>; title: string; desc: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors",
        active ? "border-foreground/40 bg-accent" : "border-border hover:bg-accent/50",
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <span>
        <span className="block text-[12.5px] font-medium">{title}</span>
        <span className="mt-0.5 block text-[11.5px] text-muted-foreground">{desc}</span>
      </span>
    </button>
  );
}

function SelectField({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <Field label={label}>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
        <SelectContent>
          {options.map((o) => <SelectItem key={o} value={o} className="text-sm">{o}</SelectItem>)}
        </SelectContent>
      </Select>
    </Field>
  );
}

function Review({ kind, rows }: { kind: Kind; rows: [string, string][] }) {
  return (
    <>
      <dl className="divide-y divide-border overflow-hidden rounded-lg border border-border">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[150px_1fr] gap-3 px-3 py-2 text-[12px]">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="min-w-0 break-words font-medium">{v || "-"}</dd>
          </div>
        ))}
      </dl>
      {kind === "isip" ? (
        <Note icon={Info}>
          <p className="font-medium text-foreground">What happens next</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-4">
            <li>The trunk is created straight away.</li>
            <li>Give your carrier the setup values on the trunk's page: Pi Commerce's SIP address and IPs.</li>
            <li>Run the echo test. The trunk shows Ready once your carrier's first call arrives.</li>
          </ol>
        </Note>
      ) : <Note icon={Info}>
        <p className="font-medium text-foreground">What happens next</p>
        <ol className="mt-1 list-decimal space-y-0.5 pl-4">
          <li>Pi Commerce reviews your details and sends {kind === "app" ? "your tenant ID and authentication key" : "its SIP address, media proxy range, tunnel or circuit details and your tenant ID"}.</li>
          <li>{kind === "app" ? "Your app team points the app at the endpoint and adds the call headers." : "Your network team brings up the connection and allows Pi Commerce's addresses."}</li>
          <li>You run the six go-live tests together in staging. Calls go live once all pass.</li>
        </ol>
      </Note>}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Add numbers to a trunk                                              */
/* ------------------------------------------------------------------ */

/** Map more numbers onto a private SIP trunk that takes incoming calls. */
export function VoiceAddNumbersDialog({ open, connectionId, onOpenChange, onAdded }: {
  open: boolean;
  /** Preselected trunk; otherwise the first one that takes incoming calls. */
  connectionId: string | null;
  onOpenChange: (v: boolean) => void;
  onAdded: (ids: string[]) => void;
}) {
  const existing = useVoiceNumbers();
  const connections = useVoiceConnections();
  const trunks = connections.filter((c) => (c.kind === "private_sip" && c.sip?.inbound) || (c.kind === "sip" && c.trunk?.inbound));
  const taken = useMemo(() => new Set(existing.map((n) => phoneDigits(n.e164))), [existing]);
  const [picked, setPicked] = useState<string | null>(null);
  const [rows, setRows] = useState<NumberRow[]>([newRow()]);

  const trunkId = picked ?? connectionId ?? trunks[0]?.id ?? "";
  const trunk = trunks.find((t) => t.id === trunkId);

  const close = (v: boolean) => {
    onOpenChange(v);
    if (!v) { setPicked(null); setRows([newRow()]); }
  };

  const submit = () => {
    if (!trunk) { toast.error("Pick a trunk first"); return; }
    const { list, error } = readRows(rows, taken);
    if (error) { toast.error("Can't add yet", { description: error }); return; }
    const added = list.map((r, i) => makeNumber(r.e164, r.agentId, trunk.id, i));
    addVoiceNumbers(added);
    toast.success(added.length === 1 ? "Number added" : `${added.length} numbers added`, {
      description: trunk.status === "live" ? "Pi Commerce is confirming the mapping." : `They go live with ${trunk.name}.`,
    });
    close(false);
    onAdded(added.map((n) => n.id));
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-xl gap-0 p-0">
        <div className="border-b border-border px-6 pb-4 pt-5">
          <DialogTitle className="pr-8 text-[16px] font-semibold">Add numbers</DialogTitle>
          <DialogDescription className="mt-1 text-[12.5px]">
            Numbers your IVR sends over a trunk. Pi Commerce matches the dialed number in the Diversion header to its agent.
          </DialogDescription>
        </div>
        <div className="space-y-5 px-6 py-5">
          {trunks.length === 0 ? (
            <Note icon={Info}>Set up a private SIP trunk that takes incoming calls first. Numbers reach Pi Commerce over it.</Note>
          ) : (
            <>
              <Field label="Trunk">
                <Select value={trunkId} onValueChange={setPicked}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {trunks.map((t) => <SelectItem key={t.id} value={t.id} className="text-sm">{t.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Numbers and their agents">
                <NumberRows rows={rows} onChange={setRows} />
              </Field>
              {trunk && trunk.status !== "live" && (
                <Note icon={Info}>{trunk.name} isn't live yet. These numbers start taking calls once it passes its go-live tests.</Note>
              )}
            </>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-6 py-3">
          <Button variant="outline" size="sm" onClick={() => close(false)} className="h-8 text-xs">Cancel</Button>
          <Button size="sm" onClick={submit} disabled={trunks.length === 0} className="h-8 text-xs">Add numbers</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
