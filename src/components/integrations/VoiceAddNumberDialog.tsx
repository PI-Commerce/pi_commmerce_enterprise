import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Bot as BotIcon, ChevronLeft, Hash, PhoneIncoming, PhoneOutgoing, Server } from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  EMPTY_STATS, defaultInboundRouting, takesIncoming, voiceAgentOptions,
  type VoiceNumber, type VoiceNumberUse,
} from "@/lib/voice-numbers";
import { addVoiceNumber, useVoiceNumbers } from "@/lib/voice-store";
import { Segmented } from "@/components/integrations/VoiceNumberSheet";

type Source = "new" | "sip";
type NewType = "local" | "toll_free";

/** Cities with local numbers on offer, and their STD codes. */
const CITIES: { name: string; code: string }[] = [
  { name: "Bengaluru", code: "80" },
  { name: "Mumbai", code: "22" },
  { name: "Delhi", code: "11" },
  { name: "Chennai", code: "44" },
  { name: "Hyderabad", code: "40" },
  { name: "Pune", code: "20" },
  { name: "Kolkata", code: "33" },
];

const PHONE_RE = /^\+\d[\d\s-]{7,17}$/;
const SIP_RE = /^sips?:[^\s@]+(@[^\s]+)?$/i;

/** Small deterministic generator so the same city always offers the same numbers. */
function seeded(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

const digits = (rand: () => number, n: number) => Array.from({ length: n }, () => Math.floor(rand() * 10)).join("");

/** Four numbers on offer for a type and city. */
function availableNumbers(type: NewType, city: string): string[] {
  const rand = seeded(`${type}:${city}`);
  if (type === "toll_free") {
    return Array.from({ length: 4 }, () => `+91 1800 ${1 + Math.floor(rand() * 9)}${digits(rand, 2)} ${digits(rand, 4)}`);
  }
  const code = CITIES.find((c) => c.name === city)?.code ?? "80";
  return Array.from({ length: 4 }, () => `+91 ${code} ${4 + Math.floor(rand() * 5)}${digits(rand, 3)} ${digits(rand, 4)}`);
}

/**
 * Add a number to the Voice channel: either get a new local or toll-free
 * number, or connect one from your own SIP provider. A number that takes
 * incoming calls needs its answering agent up front; open hours and fallback
 * rules start from defaults and are edited on the number afterwards.
 */
export function VoiceAddNumberDialog({ open, onOpenChange, onAdded }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onAdded?: (id: string) => void;
}) {
  const existing = useVoiceNumbers();
  const agents = voiceAgentOptions();

  const [source, setSource] = useState<Source | null>(null);
  const [type, setType] = useState<NewType>("local");
  const [city, setCity] = useState("Bengaluru");
  const [picked, setPicked] = useState("");
  const [sipNumber, setSipNumber] = useState("");
  const [trunkName, setTrunkName] = useState("");
  const [terminationUri, setTerminationUri] = useState("");
  const [label, setLabel] = useState("");
  const [use, setUse] = useState<VoiceNumberUse>("inbound");
  const [agentId, setAgentId] = useState("");

  const offered = useMemo(() => {
    const taken = new Set(existing.map((n) => n.e164));
    return availableNumbers(type, city).filter((n) => !taken.has(n));
  }, [type, city, existing]);

  const reset = () => {
    setSource(null); setType("local"); setCity("Bengaluru"); setPicked("");
    setSipNumber(""); setTrunkName(""); setTerminationUri("");
    setLabel(""); setUse("inbound"); setAgentId("");
  };

  const close = (v: boolean) => {
    onOpenChange(v);
    if (!v) reset();
  };

  const submit = () => {
    const e164 = source === "new" ? picked : sipNumber.trim();
    const errs: string[] = [];
    if (source === "new" && !picked) errs.push("Pick one of the available numbers.");
    if (source === "sip") {
      if (!PHONE_RE.test(e164)) errs.push("Enter the number with its country code, e.g. +91 20 7117 4400.");
      else if (existing.some((n) => n.e164.replace(/\s/g, "") === e164.replace(/[\s-]/g, ""))) errs.push("This number is already in your workspace.");
      if (!trunkName.trim()) errs.push("Name the SIP trunk.");
      if (makesOut(use) && !SIP_RE.test(terminationUri.trim())) errs.push("Enter your provider's SIP address for outgoing calls, e.g. sip:trunk.example.com:5060.");
    }
    if (!label.trim()) errs.push("Give the number a name.");
    if (takesIncoming({ use }) && !agentId) errs.push("Pick the agent that answers incoming calls.");
    if (errs.length) { toast.error("Can't add the number yet", { description: errs[0] }); return; }

    const id = `pn_${Date.now().toString(36)}`;
    const cityName = source === "new" ? (type === "toll_free" ? "India (national)" : city) : "Your SIP provider";
    const n: VoiceNumber = {
      id,
      e164,
      label: label.trim(),
      type: source === "sip" ? "sip" : type,
      city: cityName,
      status: "activating",
      use,
      trunkName: source === "sip" ? trunkName.trim() : undefined,
      terminationUri: source === "sip" && makesOut(use) ? terminationUri.trim() : undefined,
      addedOn: "Today",
      inbound: defaultInboundRouting(agentId || undefined),
      reputation: "good",
      stats: EMPTY_STATS,
    };
    addVoiceNumber(n);
    toast.success(source === "sip" ? "Connecting your number" : "Activating your number", {
      description: `${e164} goes live in a few seconds.`,
    });
    onAdded?.(id);
    close(false);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-lg">
        {source === null ? (
          <>
            <DialogHeader>
              <DialogTitle>Add a number</DialogTitle>
              <DialogDescription>Get a new number, or connect one you already have.</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <SourceCard
                icon={Hash}
                title="Get a new number"
                desc="A local or toll-free Indian number, provided and billed by Pi Commerce."
                onClick={() => setSource("new")}
              />
              <SourceCard
                icon={Server}
                title="Bring your own"
                desc="Connect a number you hold with another provider over a SIP trunk."
                onClick={() => setSource("sip")}
              />
            </div>
          </>
        ) : (
          <>
            <DialogHeader>
              <button
                type="button"
                onClick={() => setSource(null)}
                className="mb-1 inline-flex w-fit items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Back
              </button>
              <DialogTitle>{source === "new" ? "Get a new number" : "Bring your own number"}</DialogTitle>
              <DialogDescription>
                {source === "new"
                  ? "Pick a number. It is activated for your workspace in a few seconds."
                  : "Connect a number from your SIP provider. You'll get a SIP address to send its incoming calls to."}
              </DialogDescription>
            </DialogHeader>

            <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
              {source === "new" ? (
                <>
                  <Row label="Type">
                    <Segmented<NewType>
                      value={type}
                      onChange={(t) => { setType(t); setPicked(""); }}
                      options={[{ value: "local", label: "Local" }, { value: "toll_free", label: "Toll-free (1800)" }]}
                    />
                  </Row>
                  {type === "local" && (
                    <Row label="City">
                      <Select value={city} onValueChange={(c) => { setCity(c); setPicked(""); }}>
                        <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {CITIES.map((c) => <SelectItem key={c.name} value={c.name} className="text-sm">{c.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </Row>
                  )}
                  <Row label="Available numbers">
                    <div className="grid grid-cols-2 gap-2" role="radiogroup">
                      {offered.map((num) => (
                        <button
                          key={num}
                          type="button"
                          role="radio"
                          aria-checked={picked === num}
                          onClick={() => setPicked(num)}
                          className={cn(
                            "rounded-lg border px-3 py-2 text-left font-mono text-[12.5px] tabular-nums transition-colors",
                            picked === num ? "border-foreground bg-accent font-medium text-foreground" : "border-border text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                          )}
                        >
                          {num}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[11.5px] text-muted-foreground">
                      {type === "toll_free" ? "Free for callers anywhere in India. You pay for incoming minutes." : "Callers pay standard rates to reach a local number."}
                    </p>
                  </Row>
                </>
              ) : (
                <>
                  <Row label="Phone number">
                    <Input value={sipNumber} onChange={(e) => setSipNumber(e.target.value)} placeholder="+91 20 7117 4400" className="h-9 font-mono text-sm" />
                  </Row>
                  <Row label="SIP trunk name">
                    <Input value={trunkName} onChange={(e) => setTrunkName(e.target.value)} placeholder="e.g. Contact centre trunk" className="h-9 text-sm" />
                  </Row>
                </>
              )}

              <Row label="Name">
                <Input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. Customer support line"
                  className="h-9 text-sm"
                />
              </Row>

              <Row label="Use">
                <Segmented<VoiceNumberUse>
                  value={use}
                  onChange={setUse}
                  options={[
                    { value: "inbound", label: "Incoming", icon: PhoneIncoming },
                    { value: "outbound", label: "Outgoing", icon: PhoneOutgoing },
                    { value: "both", label: "Both" },
                  ]}
                />
              </Row>

              {source === "sip" && makesOut(use) && (
                <Row label="Your provider's SIP address" hint="Where we send this number's outgoing calls.">
                  <Input value={terminationUri} onChange={(e) => setTerminationUri(e.target.value)} placeholder="sip:trunk.example.com:5060" className="h-9 font-mono text-sm" />
                </Row>
              )}

              {takesIncoming({ use }) && (
                <Row label="Answered by" hint="Every incoming call goes to this voice agent. Set open hours and fallback rules on the number after it's added.">
                  <Select value={agentId} onValueChange={setAgentId}>
                    <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Pick a voice agent" /></SelectTrigger>
                    <SelectContent>
                      {agents.map((a) => (
                        <SelectItem key={a.id} value={a.id} className="text-sm">
                          <span className="flex items-center gap-2">
                            <BotIcon className="h-3.5 w-3.5 text-ai" /> {a.name}
                            {a.status !== "live" && <span className="text-[11px] capitalize text-muted-foreground">({a.status})</span>}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Row>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => close(false)} className="h-8 text-xs">Cancel</Button>
              <Button size="sm" onClick={submit} className="h-8 text-xs">{source === "sip" ? "Connect number" : "Add number"}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const makesOut = (u: VoiceNumberUse) => u === "outbound" || u === "both";

function SourceCard({ icon: Icon, title, desc, onClick }: {
  icon: React.ComponentType<{ className?: string }>; title: string; desc: string; onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-start gap-2 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-foreground/30 hover:bg-accent"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-foreground">
        <Icon className="h-4 w-4" />
      </span>
      <span className="text-sm font-semibold">{title}</span>
      <span className="text-[12px] text-muted-foreground">{desc}</span>
    </button>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1.5 block text-[12.5px] font-medium">{label}</label>
      {children}
      {hint && <p className="mt-1.5 text-[11.5px] text-muted-foreground">{hint}</p>}
    </div>
  );
}
