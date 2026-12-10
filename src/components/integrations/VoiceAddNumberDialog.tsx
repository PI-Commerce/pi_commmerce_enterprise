import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Bot as BotIcon, Check, ChevronLeft, ChevronRight, Hash, Info, KeyRound, Loader2, PhoneIncoming, PhoneOutgoing,
  Plug, Server, ShieldCheck,
} from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  EMPTY_STATS, NUMBER_TYPE_LABEL, PI_SIP_IPS, PROVIDER_IDS, PROVIDER_INVENTORY, SIP_AUTH_LABEL, SIP_CARRIERS,
  SIP_TRANSPORT_LABEL, VOICE_PROVIDERS, defaultInboundRouting, formatInr, phoneDigits, takesIncoming,
  voiceAgentOptions,
  type NumberConnection, type SipAuth, type SipTransport, type VoiceNumberType, type VoiceNumberUse,
  type VoiceProviderId,
} from "@/lib/voice-numbers";
import { addVoiceNumber, connectProviderAccount, useProviderAccounts, useVoiceNumbers } from "@/lib/voice-store";
import { Segmented } from "@/components/integrations/VoiceNumberSheet";
import { ProviderMark } from "@/components/integrations/VoiceNumbers";

/** Where the dialog opens: the three ways to add a number, or straight at the provider list. */
export type AddNumberStart = "method" | "provider";

type Step =
  | { id: "method" }
  | { id: "buy" }
  | { id: "provider" }
  | { id: "connect"; provider: VoiceProviderId }
  | { id: "import"; accountId: string }
  | { id: "sip" };

/* --------------------------- Buy catalogue --------------------------- */

type Country = "IN" | "US" | "GB";

const COUNTRIES: Record<Country, {
  name: string;
  cities: { name: string; code: string }[];
  /** Toll-free prefix, when toll-free numbers are sold there. */
  tollFree?: string;
  /** Monthly rental in INR. */
  price: Record<VoiceNumberType, number>;
  /** Numbers are registered to the business (Indian DoT rules). */
  kyc: boolean;
}> = {
  IN: {
    name: "India",
    cities: [
      { name: "Bengaluru", code: "80" },
      { name: "Mumbai", code: "22" },
      { name: "Delhi", code: "11" },
      { name: "Chennai", code: "44" },
      { name: "Hyderabad", code: "40" },
      { name: "Pune", code: "20" },
      { name: "Kolkata", code: "33" },
    ],
    tollFree: "1800",
    price: { local: 750, toll_free: 2500 },
    kyc: true,
  },
  US: {
    name: "United States",
    cities: [
      { name: "San Francisco", code: "415" },
      { name: "New York", code: "212" },
      { name: "Chicago", code: "312" },
    ],
    tollFree: "888",
    price: { local: 170, toll_free: 250 },
    kyc: false,
  },
  GB: {
    name: "United Kingdom",
    cities: [
      { name: "London", code: "20" },
      { name: "Manchester", code: "161" },
    ],
    price: { local: 220, toll_free: 0 },
    kyc: false,
  },
};

const PHONE_RE = /^\+\d[\d\s-]{7,17}$/;
const SIP_RE = /^sips?:[^\s@]+(@[^\s]+)?$/i;

/** Small deterministic generator so the same search always offers the same numbers. */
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

/** Four numbers on offer for a country, type and city. */
function availableNumbers(country: Country, type: VoiceNumberType, city: string): string[] {
  const rand = seeded(`${country}:${type}:${city}`);
  const c = COUNTRIES[country];
  const code = c.cities.find((x) => x.name === city)?.code ?? c.cities[0].code;
  return Array.from({ length: 4 }, () => {
    if (country === "IN") {
      return type === "toll_free"
        ? `+91 1800 ${1 + Math.floor(rand() * 9)}${digits(rand, 2)} ${digits(rand, 4)}`
        : `+91 ${code} ${4 + Math.floor(rand() * 5)}${digits(rand, 3)} ${digits(rand, 4)}`;
    }
    if (country === "US") return `+1 ${type === "toll_free" ? c.tollFree : code} 555 01${digits(rand, 2)}`;
    return code === "20" ? `+44 20 7946 0${digits(rand, 3)}` : `+44 161 496 0${digits(rand, 3)}`;
  });
}

/* --------------------------- Dialog --------------------------- */

/**
 * Add a number to the Voice channel, three ways:
 *  - Buy a new number from Pi Commerce (India, US, UK; local or toll-free).
 *  - Import a number from a connected provider account (Exotel, Twilio, Plivo,
 *    Vonage, Telnyx). The account is connected once; we list its numbers and
 *    set up call routing on the one imported.
 *  - Connect any carrier or PBX over a SIP trunk.
 * Every path ends the same way: name the number, choose its use and, if it
 * takes incoming calls, the agent that answers. Hours and fallback rules are
 * edited on the number afterwards.
 */
export function VoiceAddNumberDialog({ open, onOpenChange, onAdded, start = "method" }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onAdded?: (id: string) => void;
  start?: AddNumberStart;
}) {
  const existing = useVoiceNumbers();
  const accounts = useProviderAccounts();
  const taken = useMemo(() => new Set(existing.map((n) => phoneDigits(n.e164))), [existing]);

  const [step, setStep] = useState<Step>({ id: "method" });

  // Buy
  const [country, setCountry] = useState<Country>("IN");
  const [type, setType] = useState<VoiceNumberType>("local");
  const [city, setCity] = useState("Bengaluru");
  const [picked, setPicked] = useState("");

  // Connect + import
  const [creds, setCreds] = useState<Record<string, string>>({});
  const [connecting, setConnecting] = useState(false);
  const connectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [listing, setListing] = useState(false);

  // SIP
  const [sipNumber, setSipNumber] = useState("");
  const [sipType, setSipType] = useState<VoiceNumberType>("local");
  const [carrier, setCarrier] = useState(SIP_CARRIERS[0]);
  const [trunkName, setTrunkName] = useState("");
  const [auth, setAuth] = useState<SipAuth>("ip");
  const [sipUser, setSipUser] = useState("");
  const [sipPass, setSipPass] = useState("");
  const [transport, setTransport] = useState<SipTransport>("tls");
  const [terminationUri, setTerminationUri] = useState("");

  // Shared details
  const [label, setLabel] = useState("");
  const [use, setUse] = useState<VoiceNumberUse>("inbound");
  const [agentId, setAgentId] = useState("");

  const reset = () => {
    if (connectTimer.current) clearTimeout(connectTimer.current);
    setStep({ id: "method" });
    setCountry("IN"); setType("local"); setCity("Bengaluru"); setPicked("");
    setCreds({}); setConnecting(false); setListing(false);
    setSipNumber(""); setSipType("local"); setCarrier(SIP_CARRIERS[0]); setTrunkName("");
    setAuth("ip"); setSipUser(""); setSipPass(""); setTransport("tls"); setTerminationUri("");
    setLabel(""); setUse("inbound"); setAgentId("");
  };

  // Open at the requested starting point.
  useEffect(() => {
    if (open) setStep(start === "provider" ? { id: "provider" } : { id: "method" });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Listing an account's numbers takes a moment, like the provider API call it stands for.
  const importAccountId = step.id === "import" ? step.accountId : null;
  useEffect(() => {
    if (!importAccountId) return;
    setPicked("");
    setListing(true);
    const t = setTimeout(() => setListing(false), 800);
    return () => clearTimeout(t);
  }, [importAccountId]);

  const close = (v: boolean) => {
    onOpenChange(v);
    if (!v) reset();
  };

  const go = (s: Step) => { setPicked(""); setStep(s); };

  const back = () => {
    if (step.id === "connect" || step.id === "import") go({ id: "provider" });
    else go({ id: "method" });
  };

  const offered = useMemo(
    () => availableNumbers(country, type, city).filter((n) => !taken.has(phoneDigits(n))),
    [country, type, city, taken],
  );

  /** Shared checks, then add the number and open it. */
  const finish = (
    base: { e164: string; type: VoiceNumberType; city: string; connection: NumberConnection },
    pathErrors: string[],
    toastTitle: string,
  ) => {
    const errs = [...pathErrors];
    if (!label.trim()) errs.push("Give the number a name.");
    if (takesIncoming({ use }) && !agentId) errs.push("Pick the agent that answers incoming calls.");
    if (errs.length) { toast.error("Can't add the number yet", { description: errs[0] }); return; }

    const id = `pn_${Date.now().toString(36)}`;
    addVoiceNumber({
      id,
      ...base,
      label: label.trim(),
      status: "activating",
      use,
      addedOn: "Today",
      inbound: defaultInboundRouting(agentId || undefined),
      reputation: "good",
      stats: EMPTY_STATS,
    });
    toast.success(toastTitle, { description: `${base.e164} goes live in a few seconds.` });
    onAdded?.(id);
    close(false);
  };

  const submitBuy = () => {
    const c = COUNTRIES[country];
    finish(
      {
        e164: picked,
        type,
        city: type === "toll_free" ? `${c.name} (national)` : city,
        connection: { kind: "pi", monthlyInr: c.price[type] },
      },
      picked ? [] : ["Pick one of the available numbers."],
      "Number bought",
    );
  };

  const submitImport = (accountId: string, provider: VoiceProviderId) => {
    const p = PROVIDER_INVENTORY[provider].find((x) => x.e164 === picked);
    finish(
      {
        e164: picked,
        type: p?.type ?? "local",
        city: p?.city ?? "",
        connection: { kind: "provider", provider, accountId },
      },
      p ? [] : ["Pick the number to import."],
      `Importing from ${VOICE_PROVIDERS[provider].name}`,
    );
  };

  const submitSip = () => {
    const e164 = sipNumber.trim();
    const errs: string[] = [];
    if (!PHONE_RE.test(e164)) errs.push("Enter the number with its country code, e.g. +91 20 7117 4400.");
    else if (taken.has(phoneDigits(e164))) errs.push("This number is already in your workspace.");
    if (!trunkName.trim()) errs.push("Name the SIP trunk.");
    if (auth === "credentials" && (!sipUser.trim() || !sipPass)) errs.push("Enter the SIP username and password your carrier gave you.");
    if (makesOut(use) && !SIP_RE.test(terminationUri.trim())) errs.push("Enter your carrier's SIP address for outgoing calls, e.g. sip:trunk.example.com:5060.");
    finish(
      {
        e164,
        type: sipType,
        city: e164.startsWith("+91") ? "India" : "International",
        connection: {
          kind: "sip",
          carrier,
          trunkName: trunkName.trim(),
          transport,
          auth,
          username: auth === "credentials" ? sipUser.trim() : undefined,
          terminationUri: makesOut(use) ? terminationUri.trim() : undefined,
        },
      },
      errs,
      "Connecting your number",
    );
  };

  const connect = (provider: VoiceProviderId) => {
    const info = VOICE_PROVIDERS[provider];
    const missing = info.fields.find((f) => !f.options && !(creds[f.key] ?? "").trim());
    if (missing) { toast.error("Can't connect yet", { description: `Enter your ${info.name} ${missing.label.toLowerCase()}.` }); return; }
    setConnecting(true);
    connectTimer.current = setTimeout(() => {
      const sid = (creds.sid ?? "").trim();
      const clusterField = info.fields.find((f) => f.options);
      const cluster = clusterField ? (creds[clusterField.key] ?? clusterField.options![0]).split(" ")[0] : "";
      const masked = info.fields[0].secret || sid.length > 10 ? `${sid.slice(0, 2)}…${sid.slice(-4)}` : sid;
      const id = `pa_${Date.now().toString(36)}`;
      connectProviderAccount({ id, provider, accountRef: cluster ? `${masked} · ${cluster}` : masked, connectedOn: "Today" });
      setConnecting(false);
      setCreds({});
      toast.success(`${info.name} account connected`);
      go({ id: "import", accountId: id });
    }, 1200);
  };

  const details = (extra?: React.ReactNode) => (
    <NumberDetails
      label={label} setLabel={setLabel}
      use={use} setUse={setUse}
      agentId={agentId} setAgentId={setAgentId}
      extra={extra}
    />
  );

  /* ---------- Per-step content ---------- */

  let title = "Add a number";
  let desc = "Buy a new number, or bring one you already have.";
  let body: React.ReactNode = null;
  let footer: React.ReactNode = null;

  if (step.id === "method") {
    body = (
      <div className="space-y-2 pt-1">
        <MethodRow
          icon={Hash}
          title="Buy a new number"
          desc="Local or toll-free numbers in India, the US and the UK. Billed on your Pi Commerce invoice."
          onClick={() => go({ id: "buy" })}
        />
        <MethodRow
          icon={Plug}
          title="Import from a provider"
          desc="Bring numbers from your Exotel, Twilio, Plivo, Vonage or Telnyx account. We set up the call routing for you."
          onClick={() => go({ id: "provider" })}
        />
        <MethodRow
          icon={Server}
          title="Connect over SIP trunk"
          desc="Any carrier or PBX, like Tata Tele, Airtel or Jio. You point the trunk at Pi Commerce."
          onClick={() => go({ id: "sip" })}
        />
      </div>
    );
  }

  if (step.id === "buy") {
    const c = COUNTRIES[country];
    const price = c.price[type];
    title = "Buy a new number";
    desc = "Pick a number. It's activated for your workspace in a few seconds.";
    body = (
      <>
        <div className="grid grid-cols-2 gap-3">
          <Row label="Country">
            <Select
              value={country}
              onValueChange={(v) => {
                const next = v as Country;
                setCountry(next);
                setCity(COUNTRIES[next].cities[0].name);
                if (!COUNTRIES[next].tollFree) setType("local");
                setPicked("");
              }}
            >
              <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(COUNTRIES) as Country[]).map((k) => (
                  <SelectItem key={k} value={k} className="text-sm">{COUNTRIES[k].name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          {type === "local" && (
            <Row label="City">
              <Select value={city} onValueChange={(v) => { setCity(v); setPicked(""); }}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {c.cities.map((x) => <SelectItem key={x.name} value={x.name} className="text-sm">{x.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </Row>
          )}
        </div>
        {c.tollFree && (
          <Row label="Type">
            <Segmented<VoiceNumberType>
              value={type}
              onChange={(t) => { setType(t); setPicked(""); }}
              options={[{ value: "local", label: "Local" }, { value: "toll_free", label: `Toll-free (${c.tollFree})` }]}
            />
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
            {formatInr(price)}/month, billed on your Pi Commerce invoice. Calls are charged per minute.
            {type === "toll_free" ? " Free for callers to dial." : ""}
          </p>
        </Row>
        {c.kyc && (
          <Note icon={ShieldCheck} tone="good">
            Indian numbers are registered to your business. We use the KYC already verified for ACME Corp, so there's nothing to upload.
          </Note>
        )}
        {details()}
      </>
    );
    footer = (
      <Button size="sm" onClick={submitBuy} className="h-8 text-xs">
        {picked ? `Buy for ${formatInr(price)}/month` : "Buy number"}
      </Button>
    );
  }

  if (step.id === "provider") {
    title = "Import from a provider";
    desc = "Pick where your numbers are today. Connect the account once, then import any of its numbers.";
    body = (
      <div className="grid grid-cols-2 gap-2 pt-1">
        {PROVIDER_IDS.map((p) => {
          const info = VOICE_PROVIDERS[p];
          const connected = accounts.filter((a) => a.provider === p);
          return (
            <button
              key={p}
              type="button"
              onClick={() => go(connected.length ? { id: "import", accountId: connected[connected.length - 1].id } : { id: "connect", provider: p })}
              className="flex items-start gap-3 rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-foreground/30 hover:bg-accent"
            >
              <ProviderMark provider={p} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[13px] font-semibold">
                  {info.name}
                  {connected.length > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded-full border border-success/30 bg-success/10 px-1.5 py-px text-[10px] font-medium text-success">
                      <Check className="h-2.5 w-2.5" /> Connected
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block text-[11.5px] text-muted-foreground">{info.blurb}</span>
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => go({ id: "sip" })}
          className="flex items-start gap-3 rounded-xl border border-dashed border-border p-3 text-left transition-colors hover:border-foreground/30 hover:bg-accent"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground">
            <Server className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-semibold">Another carrier</span>
            <span className="mt-0.5 block text-[11.5px] text-muted-foreground">Connect it over a SIP trunk</span>
          </span>
        </button>
      </div>
    );
  }

  if (step.id === "connect") {
    const info = VOICE_PROVIDERS[step.provider];
    const provider = step.provider;
    title = `Connect your ${info.name} account`;
    desc = "We use these keys to list your numbers and to set up call routing on the ones you import.";
    body = (
      <>
        {info.fields.map((f) => (
          <Row key={f.key} label={f.label}>
            {f.options ? (
              <Select value={creds[f.key] ?? f.options[0]} onValueChange={(v) => setCreds((c) => ({ ...c, [f.key]: v }))}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {f.options.map((o) => <SelectItem key={o} value={o} className="text-sm">{o}</SelectItem>)}
                </SelectContent>
              </Select>
            ) : (
              <Input
                type={f.secret ? "password" : "text"}
                autoComplete="off"
                value={creds[f.key] ?? ""}
                onChange={(e) => setCreds((c) => ({ ...c, [f.key]: e.target.value }))}
                placeholder={f.placeholder}
                className="h-9 font-mono text-sm"
              />
            )}
          </Row>
        ))}
        <Note icon={KeyRound}>
          Stored encrypted. Pi Commerce only lists your numbers and changes call routing on the numbers you import. {info.name} keeps billing those numbers.
        </Note>
      </>
    );
    footer = (
      <Button size="sm" onClick={() => connect(provider)} disabled={connecting} className="h-8 gap-1.5 text-xs">
        {connecting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        {connecting ? "Connecting" : "Connect account"}
      </Button>
    );
  }

  if (step.id === "import") {
    const account = accounts.find((a) => a.id === step.accountId);
    if (account) {
      const info = VOICE_PROVIDERS[account.provider];
      const inventory = PROVIDER_INVENTORY[account.provider];
      const accountId = account.id;
      const provider = account.provider;
      title = `Import from ${info.name}`;
      desc = "Pick a number from this account, then choose who answers it.";
      body = (
        <>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/30 px-3 py-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <ProviderMark provider={provider} small />
              <div className="min-w-0">
                <p className="truncate text-[12.5px] font-medium">{info.name} account</p>
                <p className="truncate font-mono text-[11px] text-muted-foreground">{account.accountRef}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => go({ id: "connect", provider })}
              className="shrink-0 text-[11.5px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              Use another account
            </button>
          </div>

          <Row label="Numbers in this account">
            {listing ? (
              <div className="flex items-center gap-2 rounded-lg border border-dashed border-border px-3 py-4 text-[12px] text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Fetching numbers from {info.name}
              </div>
            ) : (
              <div className="divide-y divide-border overflow-hidden rounded-lg border border-border" role="radiogroup">
                {inventory.map((p) => {
                  const inUse = taken.has(phoneDigits(p.e164));
                  const on = picked === p.e164;
                  return (
                    <button
                      key={p.e164}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      aria-label={`${p.e164}, ${NUMBER_TYPE_LABEL[p.type]}, ${p.city}${inUse ? ", already added" : ""}`}
                      disabled={inUse}
                      onClick={() => setPicked(p.e164)}
                      className={cn(
                        "flex w-full items-center gap-3 px-3 py-2 text-left transition-colors",
                        inUse ? "cursor-not-allowed opacity-60" : on ? "bg-accent" : "hover:bg-accent/50",
                      )}
                    >
                      <span className={cn("grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full border", on ? "border-foreground" : "border-muted-foreground/50")}>
                        {on && <span className="h-1.5 w-1.5 rounded-full bg-foreground" />}
                      </span>
                      <span className="font-mono text-[12.5px] tabular-nums">{p.e164}</span>
                      <span className="min-w-0 flex-1 truncate text-[11.5px] text-muted-foreground">
                        {NUMBER_TYPE_LABEL[p.type]} · {p.city}
                      </span>
                      {inUse && <span className="shrink-0 text-[11px] text-muted-foreground">Already added</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </Row>

          <Note icon={Info}>{info.setup}</Note>
          {details()}
        </>
      );
      footer = (
        <Button size="sm" onClick={() => submitImport(accountId, provider)} disabled={listing} className="h-8 text-xs">
          Import number
        </Button>
      );
    }
  }

  if (step.id === "sip") {
    title = "Connect over SIP trunk";
    desc = "Connect a number from your carrier or PBX. Once it's added, you'll get the SIP address to send its incoming calls to.";
    body = (
      <>
        <div className="grid grid-cols-[1fr_auto] items-end gap-3">
          <Row label="Phone number">
            <Input value={sipNumber} onChange={(e) => setSipNumber(e.target.value)} placeholder="+91 20 7117 4400" className="h-9 font-mono text-sm" />
          </Row>
          <Segmented<VoiceNumberType>
            value={sipType}
            onChange={setSipType}
            options={[{ value: "local", label: "Local" }, { value: "toll_free", label: "Toll-free" }]}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Row label="Carrier">
            <Select value={carrier} onValueChange={setCarrier}>
              <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                {SIP_CARRIERS.map((x) => <SelectItem key={x} value={x} className="text-sm">{x}</SelectItem>)}
              </SelectContent>
            </Select>
          </Row>
          <Row label="Trunk name">
            <Input value={trunkName} onChange={(e) => setTrunkName(e.target.value)} placeholder="e.g. Contact centre trunk" className="h-9 text-sm" />
          </Row>
        </div>
        <Row label="How your carrier authenticates us">
          <Segmented<SipAuth>
            value={auth}
            onChange={setAuth}
            options={(["ip", "credentials"] as const).map((v) => ({ value: v, label: SIP_AUTH_LABEL[v] }))}
          />
          {auth === "ip" ? (
            <p className="mt-2 text-[11.5px] text-muted-foreground">
              Allow these Pi Commerce addresses on your trunk:{" "}
              <span className="font-mono text-foreground">{PI_SIP_IPS.join(", ")}</span>
            </p>
          ) : (
            <div className="mt-2 grid grid-cols-2 gap-3">
              <Input value={sipUser} onChange={(e) => setSipUser(e.target.value)} placeholder="SIP username" autoComplete="off" className="h-9 font-mono text-sm" aria-label="SIP username" />
              <Input type="password" value={sipPass} onChange={(e) => setSipPass(e.target.value)} placeholder="SIP password" autoComplete="new-password" className="h-9 font-mono text-sm" aria-label="SIP password" />
            </div>
          )}
        </Row>
        <Row label="Transport">
          <Segmented<SipTransport>
            value={transport}
            onChange={setTransport}
            options={(["udp", "tcp", "tls"] as const).map((v) => ({ value: v, label: SIP_TRANSPORT_LABEL[v] }))}
          />
        </Row>
        {details(
          makesOut(use) && (
            <Row label="Your carrier's SIP address" hint="Where we send this number's outgoing calls.">
              <Input value={terminationUri} onChange={(e) => setTerminationUri(e.target.value)} placeholder="sip:trunk.example.com:5060" className="h-9 font-mono text-sm" />
            </Row>
          ),
        )}
      </>
    );
    footer = <Button size="sm" onClick={submitSip} className="h-8 text-xs">Connect number</Button>;
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          {step.id !== "method" && (
            <button
              type="button"
              onClick={back}
              className="mb-1 inline-flex w-fit items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Back
            </button>
          )}
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{desc}</DialogDescription>
        </DialogHeader>

        {footer ? <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">{body}</div> : body}

        {footer && (
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => close(false)} className="h-8 text-xs">Cancel</Button>
            {footer}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

const makesOut = (u: VoiceNumberUse) => u === "outbound" || u === "both";

/* --------------------------- Pieces --------------------------- */

/** Name, use and answering agent: asked at the end of every path. */
function NumberDetails({ label, setLabel, use, setUse, agentId, setAgentId, extra }: {
  label: string; setLabel: (v: string) => void;
  use: VoiceNumberUse; setUse: (v: VoiceNumberUse) => void;
  agentId: string; setAgentId: (v: string) => void;
  extra?: React.ReactNode;
}) {
  const agents = voiceAgentOptions();
  return (
    <div className="space-y-4 border-t border-border pt-4">
      <Row label="Name">
        <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Customer support line" className="h-9 text-sm" />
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
      {extra}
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
  );
}

function MethodRow({ icon: Icon, title, desc, onClick }: {
  icon: React.ComponentType<{ className?: string }>; title: string; desc: string; onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-xl border border-border bg-card p-3.5 text-left transition-colors hover:border-foreground/30 hover:bg-accent"
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent text-foreground">
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="mt-0.5 block text-[12px] text-muted-foreground">{desc}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

function Note({ icon: Icon, tone, children }: {
  icon: React.ComponentType<{ className?: string }>; tone?: "good"; children: React.ReactNode;
}) {
  return (
    <p
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2 text-[11.5px]",
        tone === "good" ? "border-success/30 bg-success/5 text-foreground/80" : "border-border bg-secondary/30 text-muted-foreground",
      )}
    >
      <Icon className={cn("mt-px h-3.5 w-3.5 shrink-0", tone === "good" ? "text-success" : "text-muted-foreground")} />
      <span>{children}</span>
    </p>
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
