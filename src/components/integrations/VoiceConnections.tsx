import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Activity, Bot as BotIcon, Check, CheckCircle2, ChevronRight, Circle, FileText, Info, KeyRound, Loader2, Network, PhoneIncoming, PhoneOutgoing, Plus,
  ShieldCheck, Smartphone, Trash2, Undo2, X,
} from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  APP_WSS_ENDPOINT, CODEC_LABEL, DTMF_LABEL, ESCALATION_LABEL, GATES, IDENTITY_LABEL, KYC_ENTITY_LABEL,
  NETWORK_PATH_LABEL, PI_CONNECTION, PI_SIP, PLATFORM_PORTS, PROVIDERS, RENEWAL_GRACE_DAYS, SIP_AUTH_LABEL, SIP_FAILURES, SIP_TRANSPORT_LABEL,
  STATUS_LABEL, TENANT_ID, agentById, callContextHeader, connectionSummary, formatInr, isLive, rentType, takesIncoming, toHex, uuiPlain,
  voiceAgentOptions,
  type AppScenario, type ConnectionKind, type ConnectionStatus, type GateStatus, type VoiceConnection, type VoiceNumber,
} from "@/lib/voice-numbers";
import { numbersOn, removeVoiceConnection, updateVoiceConnection, useKyc, useRequests, useVoiceConnections } from "@/lib/voice-store";
import {
  Block, ConnectionMark, ConnectionStatusBadge, CopyBox, Note, PhaseTag, Readout, Section,
} from "@/components/integrations/VoiceParts";

const GROUPS: { title: string; kinds: ConnectionKind[]; desc: string; action: "rent" | "provider" | "sip" | "app" }[] = [
  { title: "Rented numbers", kinds: ["pi"], desc: "Numbers rented from Pi Commerce. Business KYC once, billed monthly on your invoice.", action: "rent" },
  { title: "Provider accounts", kinds: ["provider"], desc: "Your Exotel, Plivo, Vobiz, Twilio or Tata Smartflo account, connected with its API keys. The provider bills its numbers.", action: "provider" },
  { title: "SIP trunks", kinds: ["sip", "private_sip"], desc: "Your carrier, IVR or dialer, over the internet or a private IPsec tunnel or leased line. Your carrier bills its numbers.", action: "sip" },
  { title: "WebSocket", kinds: ["app_wss"], desc: "Calls from your app, website or softphone, over secure WebSocket.", action: "app" },
];

const KIND_PHASE: Record<ConnectionKind, "now" | "instant" | "next" | "end"> = { pi: "end", provider: "next", sip: "next", private_sip: "now", app_wss: "now" };

/**
 * Channels -> Voice -> Connections. Every way calls reach Pi Commerce, grouped:
 * Pi Commerce numbers (with KYC), provider accounts, internet SIP trunks,
 * private SIP trunks and app calling. Each row shows its state: KYC, setup
 * progress, trunk health or the latest keepalive.
 */
export function VoiceConnections({ connections, numbers, onOpen, onAdd, onGetNumber, onConnectProvider }: {
  connections: VoiceConnection[];
  numbers: VoiceNumber[];
  onOpen: (id: string) => void;
  onAdd: (kind: "sip" | "app") => void;
  onGetNumber: () => void;
  onConnectProvider: () => void;
}) {
  const kyc = useKyc();
  return (
    <div className="h-full overflow-y-auto px-8 pb-6">
      <div className="space-y-8 pb-10">
        {GROUPS.map((g) => {
          const list = connections.filter((c) => g.kinds.includes(c.kind));
          return (
            <Section
              key={g.title}
              title={g.title}
              desc={g.desc}
              action={
                <div className="flex items-center gap-2">
                  {g.kinds.map((k) => <PhaseTag key={k} phase={KIND_PHASE[k]} />)}
                  {g.action === "rent" ? (
                    <Button variant="outline" size="sm" onClick={onGetNumber} className="h-7 gap-1 text-[11.5px]"><Plus className="h-3 w-3" /> Rent a number</Button>
                  ) : g.action === "provider" ? (
                    <Button variant="outline" size="sm" onClick={onConnectProvider} className="h-7 gap-1 text-[11.5px]"><Plus className="h-3 w-3" /> Connect account</Button>
                  ) : (
                    <Button variant="outline" size="sm" onClick={() => onAdd(g.action as "sip" | "app")} className="h-7 gap-1 text-[11.5px]"><Plus className="h-3 w-3" /> {g.action === "sip" ? "Add SIP trunk" : "Add WebSocket"}</Button>
                  )}
                </div>
              }
            >
              {list.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-card/40 px-6 py-5 text-center text-[12.5px] text-muted-foreground">None yet.</div>
              ) : (
                <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                  {list.map((c) => {
                    const count = c.kind === "app_wss" ? c.app?.scenarios.length ?? 0 : numbersOn(numbers, c.id).length;
                    return (
                      <button key={c.id} type="button" onClick={() => onOpen(c.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/40">
                        <ConnectionMark conn={c} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-medium">{c.name}</p>
                          <p className="truncate text-[11.5px] text-muted-foreground">
                            {c.kind === "pi" ? `${count} rented ${count === 1 ? "number" : "numbers"}` : `${connectionSummary(c)} · ${count} ${c.kind === "app_wss" ? (count === 1 ? "scenario" : "scenarios") : (count === 1 ? "number" : "numbers")}`}
                            {c.kind === "provider" && c.account && ` · ${c.account.ref}`}
                          </p>
                        </div>
                        <div className="hidden shrink-0 text-right sm:block">
                          {c.kind === "pi" ? <KycBadge status={kyc.status} /> : c.kind === "provider" && c.account && !c.account.setupDone ? (
                            <span className="rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-[11px] font-medium text-warning">Finish setup</span>
                          ) : c.kind === "sip" && c.trunk ? (
                            <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium", c.trunk.health === "ready" ? "border-success/30 bg-success/10 text-success" : "border-warning/30 bg-warning/10 text-warning")}>
                              {c.trunk.health === "ready" ? "Ready" : c.trunk.health === "waiting" ? "Waiting for carrier" : "Degraded"}
                            </span>
                          ) : <ConnectionStatusBadge c={c} />}
                          {isLive(c) && c.keepaliveRttMs !== undefined && <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">Keepalive 200 OK · {c.keepaliveRttMs} ms</p>}
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                      </button>
                    );
                  })}
                </div>
              )}
            </Section>
          );
        })}
      </div>
    </div>
  );
}

export function KycBadge({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    not_started: ["KYC not started", "border-border bg-secondary text-muted-foreground"],
    in_review: ["KYC under review", "border-warning/30 bg-warning/10 text-warning"],
    verified: ["KYC verified", "border-success/30 bg-success/10 text-success"],
    rejected: ["KYC rejected", "border-destructive/30 bg-destructive/10 text-destructive"],
  };
  const [label, cls] = map[status] ?? map.not_started;
  return <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium", cls)}>{label}</span>;
}

/* ------------------------------------------------------------------ */
/* Connection sheet                                                    */
/* ------------------------------------------------------------------ */

const STEPS: ConnectionStatus[] = ["submitted", "setting_up", "certifying", "live"];

const STEP_NOTE: Record<ConnectionStatus, string> = {
  submitted: "Pi Commerce is reviewing your details. It shares its side of the connection within one working day.",
  setting_up: "Pi Commerce and your network team are bringing up the tunnel or circuit. Allow its SIP and media addresses on your firewall.",
  certifying: "Your connection is up. It goes live once all six go-live tests pass.",
  live: "",
};

/**
 * One connection: setup progress, what Pi Commerce has given you to configure
 * your side, the numbers (or app scenarios) and their agents, how outgoing
 * calls identify themselves, go-live tests, your submitted setup, and the SIP
 * codes your IVR must fail over on.
 */
export function VoiceConnectionSheet({ connectionId, numbers, onClose, onOpenNumber, onAddNumbers, onGetNumber, onConnectProvider }: {
  connectionId: string | null;
  numbers: VoiceNumber[];
  onClose: () => void;
  onOpenNumber: (id: string) => void;
  onAddNumbers: (connectionId: string) => void;
  onGetNumber: () => void;
  onConnectProvider: () => void;
}) {
  const connections = useVoiceConnections();
  const c = connectionId ? connections.find((x) => x.id === connectionId) : undefined;
  const mapped = c ? numbersOn(numbers, c.id) : [];

  const remove = () => {
    if (!c) return;
    removeVoiceConnection(c.id);
    toast.success("Connection deleted", { description: c.name });
    onClose();
  };

  return (
    <Sheet open={!!c} onOpenChange={(v) => { if (!v) onClose(); }}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-[640px]">
        {c && (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
              <div className="flex items-start gap-3 pr-8">
                <ConnectionMark conn={c} />
                <div className="min-w-0">
                  <SheetTitle className="text-[18px] tracking-tight">{c.name}</SheetTitle>
                  <SheetDescription className="mt-0.5 text-[12.5px]">{connectionSummary(c)}{c.kind !== "pi" ? ` · Added ${c.createdOn}` : ""}</SheetDescription>
                  {(c.kind === "private_sip" || c.kind === "app_wss") && <div className="mt-2"><ConnectionStatusBadge c={c} /></div>}
                </div>
              </div>

              {(c.kind === "private_sip" || c.kind === "app_wss") && !isLive(c) && <Progress status={c.status} />}

              <div className="mt-6 space-y-7">
                {c.kind === "pi" && <PiBlock numbers={mapped} onOpen={onOpenNumber} onGetNumber={onGetNumber} />}
                {c.kind === "provider" && <ProviderBlock c={c} numbers={mapped} onOpen={onOpenNumber} onGetNumber={onConnectProvider} />}
                {c.kind === "sip" && <PublicSipBlock c={c} numbers={mapped} onOpen={onOpenNumber} onAdd={() => onAddNumbers(c.id)} />}
                {(c.kind === "private_sip" || c.kind === "app_wss") && (
                  <>
                    <PlatformBlock c={c} />
                    {c.kind === "private_sip" && c.sip?.inbound && (
                      <NumbersBlock c={c} numbers={mapped} onOpen={onOpenNumber} onAdd={() => onAddNumbers(c.id)} />
                    )}
                    {c.kind === "private_sip" && c.sip?.outbound && <OutgoingBlock c={c} />}
                    {c.kind === "app_wss" && <ScenariosBlock c={c} />}
                    <GatesBlock c={c} />
                    <SetupBlock c={c} />
                    <FailoverBlock c={c} />
                  </>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border bg-background px-6 py-3">
              <Button
                variant="ghost"
                size="sm"
                disabled={mapped.length > 0 || c.id === PI_CONNECTION}
                title={mapped.length > 0 ? "Remove this connection's numbers first" : undefined}
                onClick={remove}
                className="h-8 gap-1.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete connection
              </Button>
              <Button variant="outline" size="sm" onClick={onClose} className="h-8 text-xs">Close</Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Progress({ status }: { status: ConnectionStatus }) {
  const at = STEPS.indexOf(status);
  return (
    <div className="mt-5 rounded-xl border border-border bg-secondary/20 px-4 py-3">
      <ol className="flex items-center gap-2">
        {STEPS.map((s, i) => (
          <li key={s} className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className={cn(
                "grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[10px] font-semibold",
                i < at ? "border-success bg-success text-white" : i === at ? "border-foreground text-foreground" : "border-border text-muted-foreground",
              )}
            >
              {i < at ? <Check className="h-3 w-3" /> : i + 1}
            </span>
            <span className={cn("truncate text-[11.5px]", i === at ? "font-medium text-foreground" : "text-muted-foreground")}>{STATUS_LABEL[s]}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-[11.5px] text-muted-foreground">{STEP_NOTE[status]}</p>
    </div>
  );
}

/** What Pi Commerce provides so you can configure your side. */
function PlatformBlock({ c }: { c: VoiceConnection }) {
  const p = c.platform;
  if (c.kind === "app_wss") {
    return (
      <Block title="From Pi Commerce" icon={KeyRound}>
        <div className="grid grid-cols-2 gap-3">
          <Readout label="Tenant ID" value={TENANT_ID} mono />
          <Readout label="Authentication key" value={p?.authKeyId ?? "Shared after review"} mono />
        </div>
        <CopyBox label="Signalling endpoint" value={APP_WSS_ENDPOINT} hint="SIP over secure WebSocket. Open TCP 443 to it." />
        <Note icon={Info}>
          Before each call, get a short-lived token from the Pi Commerce authentication API with your key, and send it as is (no "Bearer")
          in <span className="font-mono">X-JWT-TOKEN</span>. Media flows to the public IP in Pi Commerce's SDP answer on {PLATFORM_PORTS.media}, using
          DTLS-SRTP, ICE and rtcp-mux with Opus 48 kHz.
        </Note>
      </Block>
    );
  }
  return (
    <Block title="From Pi Commerce" icon={KeyRound}>
      {p?.sipIp ? (
        <>
          <CopyBox
            label="Send INVITEs to"
            value={`sip:${p.dnis ?? "<assigned DNIS>"}@${p.sipIp}:5061`}
            hint={`SIP over ${PLATFORM_PORTS.sip}, from your allowlisted SBC IPs on ${PLATFORM_PORTS.clientSource}.`}
          />
          <div className="grid grid-cols-2 gap-3">
            <Readout label="Tenant ID" value={TENANT_ID} mono />
            <Readout label="Media proxy" value={`${p.mediaRange ?? "-"} · ${PLATFORM_PORTS.media}`} mono />
            {c.sip?.path === "ipsec" && <Readout label="Pi Commerce tunnel end" value={p.tunnelPeer ?? "Shared during setup"} mono />}
          </div>
          <Note icon={Info}>
            Allow RTP and RTCP both ways on {PLATFORM_PORTS.media} to the media proxy. Send SIP OPTIONS every 30 seconds or so; Pi Commerce replies 200 OK while healthy.
          </Note>
        </>
      ) : (
        <Note icon={Info}>
          Pi Commerce shares its SIP address, media proxy range{c.sip?.path === "ipsec" ? ", tunnel end" : ""} and your tenant ID once it has reviewed your setup, usually within one working day.
        </Note>
      )}
    </Block>
  );
}

function NumbersBlock({ c, numbers, onOpen, onAdd }: {
  c: VoiceConnection; numbers: VoiceNumber[]; onOpen: (id: string) => void; onAdd: () => void;
}) {
  return (
    <Block
      title="Incoming numbers"
      icon={PhoneIncoming}
      action={
        <Button variant="outline" size="sm" onClick={onAdd} className="h-7 gap-1 text-[11.5px]">
          <Plus className="h-3 w-3" /> Add numbers
        </Button>
      }
    >
      <p className="-mt-2 text-[11.5px] text-muted-foreground">
        Pi Commerce reads the dialed number from the Diversion header and sends the call to that number's agent. Calls for any other number are rejected with 403.
      </p>
      {numbers.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-[12px] text-muted-foreground">
          No numbers on {c.name} yet.
        </div>
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
          {numbers.map((n) => {
            const agent = n.answer.mode === "agent" ? agentById(n.answer.agentId) : undefined;
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => onOpen(n.id)}
                className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-accent/40"
              >
                <div className="min-w-0 flex-1">
                  <p className="whitespace-nowrap font-mono text-[12.5px] tabular-nums">{n.e164}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{n.label}</p>
                </div>
                <span className="flex min-w-0 items-center gap-1.5 text-[12px]">
                  {takesIncoming(n) ? (
                    agent ? <><BotIcon className="h-3.5 w-3.5 shrink-0 text-ai" /><span className="truncate">{agent.name}</span></> : <span className="text-destructive">No agent</span>
                  ) : (
                    <span className="text-muted-foreground">Outgoing only</span>
                  )}
                </span>
                {n.status === "activating" && <span className="shrink-0 text-[11px] text-muted-foreground">Confirming</span>}
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            );
          })}
        </div>
      )}
    </Block>
  );
}

/** How your dialer identifies an answered customer to Pi Commerce: the User-to-User call reference. */
function OutgoingBlock({ c }: { c: VoiceConnection }) {
  const identity = c.sip!.identityType;
  const [txn, setTxn] = useState("TXN_20261214_90045611");
  const plain = uuiPlain(identity, txn.trim() || "<txnId>");
  return (
    <Block title="Outgoing calls" icon={PhoneOutgoing}>
      <ol className="list-decimal space-y-1 pl-4 text-[12px] text-muted-foreground">
        <li>When a journey asks for a call, Pi Commerce registers a call reference (txnId) for it and passes it to your dialer.</li>
        <li>Your dialer calls the customer from your own number.</li>
        <li>When they answer, your dialer sends the call to Pi Commerce with the reference in the User-to-User header, and the {IDENTITY_LABEL[identity].toLowerCase()} in From.</li>
      </ol>
      <div className="grid grid-cols-2 gap-3">
        <Readout label="Your dialer puts in From" value={IDENTITY_LABEL[identity]} />
        <Readout label="Identity type" value={identity} mono />
      </div>
      <div className="space-y-3 rounded-lg border border-border bg-card p-3">
        <p className="text-[12px] font-medium">Build a User-to-User value</p>
        <Input value={txn} onChange={(e) => setTxn(e.target.value)} aria-label="Call reference (txnId)" className="h-9 font-mono text-sm" />
        <CopyBox label="Reference" value={plain} hint="tenantId#identityType#txnId" />
        <CopyBox label="User-to-User header" value={`User-to-User: ${toHex(plain)}`} hint="The reference as hex, two characters per byte." />
      </div>
      <Note icon={Info}>
        A reference is good only for the call it was registered for. Expired or unknown references are rejected with 403.
        {identity === "MOBILENO" && " Pi Commerce stores the customer's number as a SHA-256 hash."}
      </Note>
    </Block>
  );
}

/** App and web calling: each CallContext scenario and the agent that takes it. */
function ScenariosBlock({ c }: { c: VoiceConnection }) {
  const app = c.app!;
  const agents = voiceAgentOptions();
  const [scenario, setScenario] = useState("");
  const [subType, setSubType] = useState("");
  const [pick, setPick] = useState(app.scenarios[0]?.id ?? "");
  const picked = app.scenarios.find((s) => s.id === pick) ?? app.scenarios[0];

  const setScenarios = (scenarios: AppScenario[]) => updateVoiceConnection(c.id, { app: { ...app, scenarios } });

  const add = () => {
    const s = scenario.trim();
    if (!/^[a-z0-9_]+$/i.test(s)) { toast.error("Check the scenario", { description: "Use letters, numbers and underscores, e.g. order_help." }); return; }
    if (app.scenarios.some((x) => x.scenario === s && x.subType === subType.trim())) { toast.error("That scenario is already listed"); return; }
    const row: AppScenario = { id: `sc_${Date.now().toString(36)}`, scenario: s, subType: subType.trim() };
    setScenarios([...app.scenarios, row]);
    setScenario(""); setSubType(""); setPick(row.id);
  };

  return (
    <Block title="Scenarios" icon={Smartphone}>
      <p className="-mt-2 text-[11.5px] text-muted-foreground">
        Your app names a scenario in the CallContext header of each call, and Pi Commerce sends the call to its agent.
      </p>
      <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
        {app.scenarios.map((s) => (
          <div key={s.id} className="flex items-center gap-2 px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono text-[12.5px]">{s.scenario}{s.subType && <span className="text-muted-foreground"> / {s.subType}</span>}</p>
            </div>
            <Select value={s.agentId ?? ""} onValueChange={(agentId) => setScenarios(app.scenarios.map((x) => (x.id === s.id ? { ...x, agentId } : x)))}>
              <SelectTrigger className="h-8 w-[190px] text-xs" aria-label={`Agent for ${s.scenario}`}><SelectValue placeholder="Pick an agent" /></SelectTrigger>
              <SelectContent>
                {agents.map((a) => <SelectItem key={a.id} value={a.id} className="text-xs">{a.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <button
              type="button"
              onClick={() => setScenarios(app.scenarios.filter((x) => x.id !== s.id))}
              className="text-muted-foreground hover:text-foreground"
              aria-label={`Remove ${s.scenario}`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2 bg-secondary/20 px-3 py-2">
          <Input value={scenario} onChange={(e) => setScenario(e.target.value)} placeholder="Scenario, e.g. order_help" className="h-8 min-w-0 flex-1 font-mono text-xs" />
          <Input value={subType} onChange={(e) => setSubType(e.target.value)} placeholder="Sub-type (optional)" className="h-8 min-w-0 flex-1 font-mono text-xs" />
          <Button variant="outline" size="sm" onClick={add} className="h-8 text-xs">Add</Button>
        </div>
      </div>

      {picked && (
        <div className="space-y-3 rounded-lg border border-border bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[12px] font-medium">Headers for a call</p>
            <Select value={picked.id} onValueChange={setPick}>
              <SelectTrigger className="h-8 w-[200px] font-mono text-xs" aria-label="Scenario"><SelectValue /></SelectTrigger>
              <SelectContent>
                {app.scenarios.map((s) => <SelectItem key={s.id} value={s.id} className="font-mono text-xs">{s.scenario}{s.subType ? ` / ${s.subType}` : ""}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <CopyBox label="CallContext" value={`CallContext: ${callContextHeader(app, picked)}`} />
          <div className="grid grid-cols-2 gap-3">
            <Readout label="P-Channel" value="app-voice" mono />
            <Readout label="X-JWT-TOKEN" value="<token from the auth API>" mono />
          </div>
        </div>
      )}
    </Block>
  );
}

const GATE_ICON: Record<GateStatus, React.ReactNode> = {
  passed: <span className="grid h-5 w-5 place-items-center rounded-full bg-success text-white"><Check className="h-3 w-3" /></span>,
  failed: <span className="grid h-5 w-5 place-items-center rounded-full bg-destructive text-white"><X className="h-3 w-3" /></span>,
  pending: <Circle className="h-5 w-5 text-muted-foreground/50" />,
};

function GatesBlock({ c }: { c: VoiceConnection }) {
  return (
    <Block title="Go-live tests" icon={ShieldCheck}>
      <p className="-mt-2 text-[11.5px] text-muted-foreground">
        Run with Pi Commerce in staging. Production calls start only once all six pass.
      </p>
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
        {GATES.map((g, i) => (
          <li key={g.id} className="flex items-start gap-3 px-3 py-2.5">
            <span className="mt-px shrink-0">{GATE_ICON[c.gates[g.id]]}</span>
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-medium">{i + 1}. {g.title}</p>
              <p className="text-[11.5px] text-muted-foreground">{c.kind === "app_wss" ? g.app : g.sip}</p>
            </div>
            <span className={cn("shrink-0 text-[11px] capitalize", c.gates[g.id] === "failed" ? "text-destructive" : c.gates[g.id] === "passed" ? "text-success" : "text-muted-foreground")}>
              {c.gates[g.id]}
            </span>
          </li>
        ))}
      </ul>
      {c.keepaliveRttMs !== undefined && (
        <p className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
          <Activity className="h-3.5 w-3.5" /> Latest SIP OPTIONS keepalive: 200 OK in {c.keepaliveRttMs} ms
        </p>
      )}
    </Block>
  );
}

/** What you sent Pi Commerce when you set the connection up. */
function SetupBlock({ c }: { c: VoiceConnection }) {
  const sip = c.sip;
  return (
    <Block title="Your setup" icon={Network}>
      {sip && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Readout label="Network" value={NETWORK_PATH_LABEL[sip.path]} />
            <Readout label="Calls" value={[sip.inbound && "Incoming from your IVR", sip.outbound && "Outgoing from your dialer"].filter(Boolean).join(", ")} wrap />
            {sip.tunnel && (
              <>
                <Readout label="Your tunnel peer" value={sip.tunnel.peerIp} mono />
                <Readout label="IKE and IPsec" value={`${sip.tunnel.ikeVersion} · ${sip.tunnel.encryption} · ${sip.tunnel.integrity} · ${sip.tunnel.dhGroup}`} wrap />
                <Readout label="Encryption domains" value={sip.tunnel.encryptionDomains.join(", ")} mono />
              </>
            )}
            {sip.circuit && (
              <>
                <Readout label="Circuit" value={`${sip.circuit.carrier} · ${sip.circuit.circuitId}`} />
                <Readout label="Hand-off" value={`${sip.circuit.handoff} · ${sip.circuit.bandwidthMbps} Mbps`} wrap />
              </>
            )}
            <Readout label="SBC IPs (allowlisted)" value={sip.sbcIps.join(", ")} mono />
            <Readout label="Codecs" value={sip.codecs.map((k) => CODEC_LABEL[k]).join(", ")} wrap />
            <Readout label="Keypad tones" value={DTMF_LABEL[sip.dtmf]} />
          </div>
          <Note icon={Info}>
            This connection carries SIP over UDP only, with plain RTP: no TLS, TCP or SRTP. The tunnel or circuit secures the traffic.
          </Note>
        </>
      )}
      {c.app && (
        <div className="grid grid-cols-2 gap-3">
          <Readout label="Org" value={c.app.org} mono />
          <Readout label="Business vertical" value={c.app.vertical} mono />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Readout label="Peak calls at once" value={c.peakConcurrency.toLocaleString()} />
        <Readout label="New calls per second" value={c.cps.toLocaleString()} />
      </div>
    </Block>
  );
}

function FailoverBlock({ c }: { c: VoiceConnection }) {
  const rows = useMemo(() => SIP_FAILURES, []);
  return (
    <Block title="Failover" icon={Undo2}>
      <div className="grid grid-cols-2 gap-3">
        <Readout label={c.kind === "app_wss" ? "Your app falls back to" : "Your IVR fails over to"} value={`${c.failover.label} · ${c.failover.target}`} wrap />
        <Readout label="Handing calls to your team" value={ESCALATION_LABEL[c.escalation]} wrap />
      </div>
      <p className="text-[11.5px] text-muted-foreground">
        Pi Commerce rejects a call it can't take before answering. Transfers can't use SIP REFER, so calls reach your team the way set above.
      </p>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-[12px]">
          <thead>
            <tr className="border-b border-border bg-secondary/30 text-[10.5px] uppercase tracking-wider text-muted-foreground">
              <th className="px-3 py-2 text-left font-medium">Code</th>
              <th className="px-3 py-2 text-left font-medium">Why</th>
              <th className="px-3 py-2 text-left font-medium">{c.kind === "app_wss" ? "Your app" : "Your SBC or IVR"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={r.code} className="align-top">
                <td className="whitespace-nowrap px-3 py-2 font-mono">{r.code} <span className="font-sans text-muted-foreground">{r.name}</span></td>
                <td className="px-3 py-2 text-muted-foreground">{r.meaning}</td>
                <td className="px-3 py-2">{r.action}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Block>
  );
}

/* ------------------------------------------------------------------ */
/* Pi Commerce numbers, provider accounts, internet SIP trunks         */
/* ------------------------------------------------------------------ */

function NumberList({ numbers, onOpen, sub }: { numbers: VoiceNumber[]; onOpen: (id: string) => void; sub?: (n: VoiceNumber) => string }) {
  if (numbers.length === 0) return <div className="rounded-lg border border-dashed border-border px-4 py-5 text-center text-[12px] text-muted-foreground">No numbers yet.</div>;
  return (
    <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
      {numbers.map((n) => (
        <button key={n.id} type="button" onClick={() => onOpen(n.id)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-accent/40">
          <div className="min-w-0 flex-1">
            <p className="whitespace-nowrap font-mono text-[12.5px] tabular-nums">{n.e164}</p>
            <p className="truncate text-[11px] text-muted-foreground">{n.label}</p>
          </div>
          {sub && <span className="shrink-0 text-[11.5px] text-muted-foreground">{sub(n)}</span>}
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      ))}
    </div>
  );
}

function PiBlock({ numbers, onOpen, onGetNumber }: { numbers: VoiceNumber[]; onOpen: (id: string) => void; onGetNumber: () => void }) {
  const kyc = useKyc();
  const requests = useRequests();
  const monthly = numbers.reduce((s, n) => s + (n.rental?.amountInr ?? 0), 0);
  return (
    <>
      <Block title="Business KYC" icon={ShieldCheck} action={<KycBadge status={kyc.status} />}>
        {kyc.status === "not_started" ? (
          <>
            <p className="text-[12.5px] text-muted-foreground">Indian telecom rules need every rented number registered to a verified business. Do it once for the workspace; it's part of renting your first number.</p>
            <Button size="sm" onClick={onGetNumber} className="h-8 w-fit text-xs">Start KYC</Button>
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Readout label="Business" value={kyc.legalName} wrap />
              <Readout label="Type" value={KYC_ENTITY_LABEL[kyc.entity]} wrap />
              <Readout label="PAN" value={kyc.pan} mono />
              <Readout label="GSTIN" value={kyc.gstin} mono />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {kyc.documents.map((d) => <span key={d} className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary px-2 py-1 text-[11.5px]"><FileText className="h-3 w-3" /> {d}</span>)}
            </div>
            {kyc.status === "in_review" && <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Under review since {kyc.submittedOn}. Usually within one working day.</p>}
          </>
        )}
      </Block>
      <Block title="Rented numbers" icon={PhoneIncoming} action={<Button variant="outline" size="sm" onClick={onGetNumber} className="h-7 gap-1 text-[11.5px]"><Plus className="h-3 w-3" /> Rent a number</Button>}>
        <NumberList numbers={numbers} onOpen={onOpen} sub={(n) => (n.rental ? `${formatInr(n.rental.amountInr)}/mo · renews ${n.rental.renewsOn}` : "")} />
        {numbers.length > 0 && (
          <p className="text-[11.5px] text-muted-foreground">
            {formatInr(monthly)} a month in total, on your Pi Commerce invoice. If a renewal fails, numbers keep working for {RENEWAL_GRACE_DAYS} days and we email you before anything is released.
          </p>
        )}
      </Block>
      {requests.length > 0 && (
        <Block title="Requested from the telco" icon={FileText}>
          <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
            {requests.map((r) => (
              <div key={r.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-medium">{r.quantity} × {rentType(r.type).title}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{r.detail} · sent {r.submittedOn}</p>
                </div>
                <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium", r.status === "allotted" ? "border-success/30 bg-success/10 text-success" : "border-warning/30 bg-warning/10 text-warning")}>
                  {r.status === "submitted" ? "Submitted" : r.status === "with_telco" ? "With the telco" : "Allotted"}
                </span>
              </div>
            ))}
          </div>
          <p className="text-[11.5px] text-muted-foreground">1600 and 1601 numbers take 7 to 14 business days; 140 numbers 5 to 10. They appear under Rented numbers once allotted.</p>
        </Block>
      )}
    </>
  );
}

function ProviderBlock({ c, numbers, onOpen, onGetNumber }: { c: VoiceConnection; numbers: VoiceNumber[]; onOpen: (id: string) => void; onGetNumber: () => void }) {
  const acc = c.account!;
  const info = PROVIDERS[acc.provider];
  const [checking, setChecking] = useState(false);
  return (
    <>
      <Block title="Account" icon={KeyRound}>
        <div className="grid grid-cols-2 gap-3">
          <Readout label="Provider" value={info.name} />
          <Readout label="Account" value={acc.ref} mono />
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11.5px]">
          <span className={cn("rounded-full border px-2 py-0.5", info.transfer ? "border-border bg-secondary" : "border-dashed border-border text-muted-foreground line-through")}>Transfer to a person</span>
          <span className={cn("rounded-full border px-2 py-0.5", info.keypad ? "border-border bg-secondary" : "border-dashed border-border text-muted-foreground line-through")}>Keypad input</span>
        </div>
        <Button
          variant="outline" size="sm" disabled={checking}
          onClick={() => { setChecking(true); setTimeout(() => { setChecking(false); toast.success(`${info.name} keys work`); }, 900); }}
          className="h-8 w-fit gap-1.5 text-xs"
        >
          {checking ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking…</> : "Check keys"}
        </Button>
      </Block>
      <Block title="Calls point at Pi Commerce">
        {info.autoSetup ? (
          <p className="flex items-center gap-1.5 text-[12.5px] text-success"><CheckCircle2 className="h-4 w-4" /> Set up for you in {info.name}. Disconnecting puts each number's old setup back.</p>
        ) : acc.setupDone ? (
          <p className="flex items-center gap-1.5 text-[12.5px] text-success"><CheckCircle2 className="h-4 w-4" /> Done. A test call reached Pi Commerce.</p>
        ) : (
          <>
            <ol className="space-y-3">
              {info.steps.map((st, i) => (
                <li key={i} className="rounded-lg border border-border bg-card p-3">
                  <p className="text-[12.5px]"><span className="mr-1.5 font-semibold">{i + 1}.</span>{st.text}</p>
                  {st.value && <div className="mt-2"><CopyBox value={st.value} /></div>}
                </li>
              ))}
            </ol>
            <Button size="sm" onClick={() => { updateVoiceConnection(c.id, { account: { ...acc, setupDone: true } }); toast.success("Test call reached Pi Commerce"); }} className="h-8 w-fit text-xs">I've done this: check</Button>
          </>
        )}
      </Block>
      <Block title="Numbers" icon={PhoneIncoming} action={<Button variant="outline" size="sm" onClick={onGetNumber} className="h-7 gap-1 text-[11.5px]"><Plus className="h-3 w-3" /> Import more</Button>}>
        <NumberList numbers={numbers} onOpen={onOpen} />
        <p className="text-[11.5px] text-muted-foreground">{info.name} bills these numbers and their minutes. Pi Commerce charges for agent minutes only.</p>
      </Block>
    </>
  );
}

function PublicSipBlock({ c, numbers, onOpen, onAdd }: { c: VoiceConnection; numbers: VoiceNumber[]; onOpen: (id: string) => void; onAdd: () => void }) {
  const t = c.trunk!;
  const [echo, setEcho] = useState<"idle" | "listening" | "heard">("idle");
  const tls = t.transport === "tls";
  return (
    <>
      <Block title="Carrier setup" icon={Network}>
        <p className="-mt-2 text-[11.5px] text-muted-foreground">Give these to {t.carrier} (or paste them into your PBX), so calls for your numbers come to Pi Commerce.</p>
        <CopyBox label="Send calls to" value={`sip:${t.trunkId}@${PI_SIP.host}:${tls ? PI_SIP.tlsPort : PI_SIP.port};transport=${t.transport}`} />
        <div className="grid grid-cols-2 gap-3">
          <Readout label="Allow these Pi Commerce IPs" value={`${PI_SIP.primary}, ${PI_SIP.failover}`} mono wrap />
          <Readout label="Audio" value={`G.711 (PCMU, PCMA) · RFC 2833 keypad${t.srtp ? " · SRTP" : ""}`} wrap />
        </div>
      </Block>
      <Block title="Trunk" icon={Activity}>
        <div className="grid grid-cols-2 gap-3">
          <Readout label="Calls" value={[t.inbound && "Incoming", t.outbound && "Outgoing"].filter(Boolean).join(" and ")} />
          <Readout label="Health" value={t.health === "ready" ? "Ready" : t.health === "waiting" ? "Waiting for carrier" : "Degraded"} />
          {t.outbound && <Readout label="Outgoing calls go to" value={`${t.address}:${t.port}`} mono />}
          <Readout label="Security" value={`${SIP_TRANSPORT_LABEL[t.transport]} · ${SIP_AUTH_LABEL[t.auth]}`} wrap />
          <Readout label="Carrier IPs" value={t.carrierIps.join(", ")} mono wrap />
        </div>
        <div className="rounded-lg border border-border p-3">
          <p className="text-[12.5px] font-medium">Test the trunk</p>
          <p className="mt-0.5 text-[11.5px] text-muted-foreground">Call any of this trunk's numbers within 5 minutes and you'll hear your own voice played back. This proves audio flows both ways.</p>
          <Button size="sm" variant="outline" disabled={echo === "listening"} onClick={() => { setEcho("listening"); setTimeout(() => setEcho("heard"), 2200); }} className="mt-2 h-8 gap-1.5 text-xs">
            {echo === "listening" ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Listening for your call…</> : echo === "heard" ? <><CheckCircle2 className="h-3.5 w-3.5 text-success" /> Heard you: audio works</> : "Start listening"}
          </Button>
        </div>
      </Block>
      <Block title="Numbers" icon={PhoneIncoming} action={<Button variant="outline" size="sm" onClick={onAdd} className="h-7 gap-1 text-[11.5px]"><Plus className="h-3 w-3" /> Add numbers</Button>}>
        <NumberList numbers={numbers} onOpen={onOpen} />
      </Block>
    </>
  );
}
