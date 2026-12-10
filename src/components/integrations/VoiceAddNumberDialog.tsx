import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Bot as BotIcon, Check, ChevronLeft, Globe, Info, KeyRound, LayoutGrid, Loader2, MapPin, PhoneIncoming,
  PhoneOutgoing, Plus, Settings2, ShieldCheck,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  EMPTY_STATS, NUMBER_TYPE_LABEL, PI_ACCOUNT, PI_SIP_IPS, PROVIDER_IDS, PROVIDER_INVENTORY, SIP_AUTH_LABEL,
  SIP_CARRIERS, SIP_TRANSPORT_LABEL, VOICE_COUNTRIES, VOICE_PROVIDERS, defaultInboundRouting, formatRental,
  phoneDigits, rentalFor, takesIncoming, voiceAgentOptions,
  type Rental, type SipAuth, type SipTransport, type VoiceCountry, type VoiceNumberType, type VoiceNumberUse,
  type VoiceProviderId,
} from "@/lib/voice-numbers";
import {
  addVoiceNumber, connectProviderAccount, numbersInAccount, useProviderAccounts, useVoiceNumbers,
} from "@/lib/voice-store";
import { Segmented } from "@/components/integrations/VoiceNumberSheet";
import { ProviderMark } from "@/components/integrations/VoiceNumbers";

/** Where the dialog opens: the number list, or a provider's account settings. */
export type AddNumberStart = "numbers" | "configure";

type Tab = "buy" | "import" | "manual";
type Mode = Tab;

/** A number picked from a list (or typed in), on its way to the review step. */
type Picked = {
  e164: string;
  type: VoiceNumberType;
  city: string;
  region: string;
  mode: Mode;
  rental?: Rental;
};

type View = { id: "numbers" } | { id: "configure" } | { id: "review"; picked: Picked };

const TAB_LABEL: Record<Tab, string> = { buy: "Buy new", import: "Import your own", manual: "Add manually" };
const CONNECT = "__connect";
const ALL = "all";
const NATIONAL = "National";
const PHONE_RE = /^\+\d[\d\s-]{7,17}$/;
const SIP_RE = /^sips?:[^\s@]+(@[^\s]+)?$/i;

/* --------------------------- Buy catalogue --------------------------- */

/** Small deterministic generator so the same filters always offer the same numbers. */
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

type Offer = { e164: string; type: VoiceNumberType; city: string; region: string };

/** Numbers on offer from a provider account in a country, optionally one region. */
function buyInventory(provider: VoiceProviderId, accountId: string, country: VoiceCountry, region: string): Offer[] {
  const rand = seeded(`${provider}:${accountId}:${country}`);
  const c = VOICE_COUNTRIES[country];
  const out: Offer[] = [];
  for (const r of c.regions) {
    for (const city of r.cities) {
      for (let i = 0; i < 2; i++) {
        const e164 =
          country === "IN" ? `+91 ${city.code} ${4 + Math.floor(rand() * 5)}${digits(rand, 3)} ${digits(rand, 4)}`
          : country === "US" ? `+1 ${city.code} 555 01${digits(rand, 2)}`
          : city.code === "20" ? `+44 20 7946 0${digits(rand, 3)}` : `+44 161 496 0${digits(rand, 3)}`;
        if (region === ALL || region === r.name) out.push({ e164, type: "local", city: city.name, region: r.name });
      }
    }
  }
  if (c.tollFree && (region === ALL || region === NATIONAL)) {
    for (let i = 0; i < 2; i++) {
      const e164 = country === "IN"
        ? `+91 1800 ${1 + Math.floor(rand() * 9)}${digits(rand, 2)} ${digits(rand, 4)}`
        : `+1 ${c.tollFree} 555 01${digits(rand, 2)}`;
      out.push({ e164, type: "toll_free", city: `${c.name} (national)`, region: NATIONAL });
    }
  }
  const seen = new Set<string>();
  return out.filter((o) => (seen.has(o.e164) ? false : (seen.add(o.e164), true)));
}

function countryOf(e164: string): string {
  if (e164.startsWith("+91")) return "India";
  if (e164.startsWith("+1")) return "United States";
  if (e164.startsWith("+44")) return "United Kingdom";
  return "International";
}

/* --------------------------- Dialog --------------------------- */

/**
 * Add a number, provider first (the way Ringg and similar platforms do it):
 *  - Pick the provider on the left: Exotel, Plivo, Ozonetel, Tata Tele,
 *    Knowlarity, Mcube, Twilio, Telnyx, Vonage, or a SIP trunk.
 *  - Pick the telephony account: "Pi Commerce" buys on Pi Commerce's own account
 *    with that provider (Pi Commerce bills the rental); one of your connected
 *    accounts buys or imports on your account (the provider bills you).
 *  - Tabs follow the account: Buy new; Import your own (your account, providers
 *    that list numbers); Add manually (providers that don't, and SIP trunks).
 *  - The gear connects accounts (provider credentials, or a SIP trunk).
 * Every path ends on a review step: name, use and the answering agent.
 */
export function VoiceAddNumberDialog({ open, onOpenChange, onAdded, start = "numbers" }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onAdded?: (id: string) => void;
  start?: AddNumberStart;
}) {
  const existing = useVoiceNumbers();
  const accounts = useProviderAccounts();
  const taken = useMemo(() => new Set(existing.map((n) => phoneDigits(n.e164))), [existing]);

  const [provider, setProvider] = useState<VoiceProviderId>("exotel");
  const [accountId, setAccountId] = useState<string | null>(PI_ACCOUNT);
  const [country, setCountry] = useState<VoiceCountry>("IN");
  const [region, setRegion] = useState<string>(ALL);
  const [tab, setTab] = useState<Tab>("buy");
  const [view, setView] = useState<View>({ id: "numbers" });
  const [listing, setListing] = useState(false);

  // Add manually
  const [manualNumber, setManualNumber] = useState("");
  const [manualType, setManualType] = useState<VoiceNumberType>("local");

  // Review details
  const [label, setLabel] = useState("");
  const [use, setUse] = useState<VoiceNumberUse>("inbound");
  const [agentId, setAgentId] = useState("");

  // Configure: provider credentials or SIP trunk
  const [accName, setAccName] = useState("");
  const [creds, setCreds] = useState<Record<string, string>>({});
  const [carrier, setCarrier] = useState(SIP_CARRIERS[0]);
  const [auth, setAuth] = useState<SipAuth>("ip");
  const [sipUser, setSipUser] = useState("");
  const [sipPass, setSipPass] = useState("");
  const [transport, setTransport] = useState<SipTransport>("tls");
  const [terminationUri, setTerminationUri] = useState("");
  const [saving, setSaving] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const info = VOICE_PROVIDERS[provider];
  const myAccounts = accounts.filter((a) => a.provider === provider);
  const account = accountId && accountId !== PI_ACCOUNT ? accounts.find((a) => a.id === accountId) : undefined;
  const onPi = accountId === PI_ACCOUNT;

  const tabs: Tab[] = !accountId ? [] : onPi ? ["buy"] : info.lists ? ["buy", "import"] : ["manual"];
  const activeTab: Tab | undefined = tabs.includes(tab) ? tab : tabs[0];

  const resetConfigure = () => {
    setAccName(""); setCreds({}); setCarrier(SIP_CARRIERS[0]); setAuth("ip");
    setSipUser(""); setSipPass(""); setTransport("tls"); setTerminationUri(""); setSaving(false);
  };

  const resetDetails = () => { setLabel(""); setUse("inbound"); setAgentId(""); };

  /** Switch provider: default to Pi Commerce's account when it sells there, else your first account. */
  const chooseProvider = (p: VoiceProviderId, keepView = false) => {
    const pInfo = VOICE_PROVIDERS[p];
    const mine = accounts.filter((a) => a.provider === p);
    setProvider(p);
    setAccountId(pInfo.piSells ? PI_ACCOUNT : mine[0]?.id ?? null);
    setCountry(pInfo.countries[0]);
    setRegion(ALL);
    setTab("buy");
    setManualNumber(""); setManualType("local");
    resetConfigure();
    if (!keepView) setView({ id: "numbers" });
  };

  const reset = () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    chooseProvider("exotel");
    resetDetails();
  };

  useEffect(() => {
    if (open) setView(start === "configure" ? { id: "configure" } : { id: "numbers" });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Listing your own account's numbers takes a moment, like the provider API call it stands for.
  const importKey = activeTab === "import" && view.id === "numbers" ? accountId : null;
  useEffect(() => {
    if (!importKey) return;
    setListing(true);
    const t = setTimeout(() => setListing(false), 700);
    return () => clearTimeout(t);
  }, [importKey]);

  const close = (v: boolean) => {
    onOpenChange(v);
    if (!v) reset();
  };

  const offers = useMemo(
    () => (accountId && activeTab === "buy"
      ? buyInventory(provider, accountId, country, region).filter((o) => !taken.has(phoneDigits(o.e164)))
      : []),
    [provider, accountId, country, region, activeTab, taken],
  );

  const ownInventory = useMemo(() => {
    const list = PROVIDER_INVENTORY[provider] ?? [];
    const prefix = country === "IN" ? "+91" : country === "US" ? "+1" : "+44";
    return list.filter((p) => p.e164.startsWith(prefix) && (region === ALL || region === p.region));
  }, [provider, country, region]);

  const pick = (p: Picked) => { resetDetails(); setView({ id: "review", picked: p }); };

  const continueManual = () => {
    const e164 = manualNumber.trim();
    if (!PHONE_RE.test(e164)) { toast.error("Check the number", { description: "Enter it with its country code, e.g. +91 20 7117 4400." }); return; }
    if (taken.has(phoneDigits(e164))) { toast.error("Already added", { description: "This number is already in your workspace." }); return; }
    pick({ e164, type: manualType, city: countryOf(e164), region: "-", mode: "manual" });
  };

  const submit = (p: Picked) => {
    const errs: string[] = [];
    if (!label.trim()) errs.push("Give the number a name.");
    if (takesIncoming({ use }) && !agentId) errs.push("Pick the agent that answers incoming calls.");
    if (provider === "sip" && use !== "inbound" && !account?.trunk?.terminationUri) {
      errs.push("This trunk has no SIP address for outgoing calls. Add one in the trunk settings, or set the number to incoming only.");
    }
    if (errs.length) { toast.error("Can't add the number yet", { description: errs[0] }); return; }
    if (!accountId) return;

    const id = `pn_${Date.now().toString(36)}`;
    addVoiceNumber({
      id,
      e164: p.e164,
      label: label.trim(),
      type: p.type,
      city: p.city,
      status: "activating",
      use,
      connection: { provider, accountId, rental: p.mode === "buy" ? p.rental : undefined },
      addedOn: "Today",
      inbound: defaultInboundRouting(agentId || undefined),
      reputation: "good",
      stats: EMPTY_STATS,
    });
    const where = onPi ? `Pi Commerce's ${info.name} account` : account?.name ?? info.name;
    toast.success(
      p.mode === "buy" ? "Number bought" : p.mode === "import" ? `Importing from ${info.name}` : "Adding your number",
      { description: `${p.e164} on ${where}. It goes live in a few seconds.` },
    );
    onAdded?.(id);
    close(false);
  };

  const saveAccount = () => {
    const errs: string[] = [];
    if (!accName.trim()) errs.push(provider === "sip" ? "Name the trunk." : "Name this account, e.g. Exotel Mumbai.");
    if (provider === "sip") {
      if (auth === "credentials" && (!sipUser.trim() || !sipPass)) errs.push("Enter the SIP username and password your carrier gave you.");
      if (terminationUri.trim() && !SIP_RE.test(terminationUri.trim())) errs.push("The outgoing SIP address should look like sip:trunk.example.com:5060.");
    } else {
      const missing = info.fields.find((f) => !f.options && !(creds[f.key] ?? "").trim());
      if (missing) errs.push(`Enter your ${info.name} ${missing.label.toLowerCase()}.`);
    }
    if (errs.length) { toast.error("Can't save yet", { description: errs[0] }); return; }

    setSaving(true);
    saveTimer.current = setTimeout(() => {
      const id = `pa_${Date.now().toString(36)}`;
      if (provider === "sip") {
        connectProviderAccount({
          id, provider, name: accName.trim(), connectedOn: "Today",
          accountRef: `${carrier} · ${SIP_TRANSPORT_LABEL[transport]}`,
          trunk: {
            carrier, transport, auth,
            username: auth === "credentials" ? sipUser.trim() : undefined,
            terminationUri: terminationUri.trim() || undefined,
          },
        });
      } else {
        const sid = (creds.sid ?? "").trim();
        const optField = info.fields.find((f) => f.options);
        const host = optField ? (creds[optField.key] ?? optField.options![0]).split(" ")[0] : "";
        const masked = info.fields[0].secret || sid.length > 10 ? `${sid.slice(0, 2)}…${sid.slice(-4)}` : sid;
        connectProviderAccount({ id, provider, name: accName.trim(), connectedOn: "Today", accountRef: host ? `${masked} · ${host}` : masked });
      }
      toast.success(provider === "sip" ? "SIP trunk saved" : `${info.name} account connected`, { description: accName.trim() });
      resetConfigure();
      setAccountId(id);
      setTab(info.lists ? "buy" : "manual");
      setView({ id: "numbers" });
    }, 1100);
  };

  /* ---------- Right pane ---------- */

  let pane: React.ReactNode;

  if (view.id === "review") {
    pane = (
      <ReviewPane
        picked={view.picked}
        provider={provider}
        accountName={onPi ? "Pi Commerce" : account?.name ?? "-"}
        onPi={onPi}
        country={country}
        label={label} setLabel={setLabel}
        use={use} setUse={setUse}
        agentId={agentId} setAgentId={setAgentId}
        onBack={() => setView({ id: "numbers" })}
        onCancel={() => close(false)}
        onSubmit={() => submit(view.picked)}
      />
    );
  } else if (view.id === "configure") {
    pane = (
      <div className="flex min-h-0 flex-1 flex-col">
        <PaneHeader provider={provider} onBack={() => { resetConfigure(); setView({ id: "numbers" }); }}>
          {provider === "sip" ? "SIP trunks" : `${info.name} accounts`}
        </PaneHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-4">
          {myAccounts.length > 0 && (
            <div>
              <p className="mb-1.5 text-[12px] font-medium">{provider === "sip" ? "Your trunks" : "Connected"}</p>
              <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                {myAccounts.map((a) => {
                  const count = numbersInAccount(existing, a.id).length;
                  return (
                    <div key={a.id} className="flex items-center gap-3 px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-medium">{a.name}</p>
                        <p className="truncate font-mono text-[11px] text-muted-foreground">{a.accountRef}</p>
                      </div>
                      <span className="shrink-0 text-[11.5px] tabular-nums text-muted-foreground">
                        {count} {count === 1 ? "number" : "numbers"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-4 rounded-xl border border-border bg-card p-4">
            <p className="text-[13px] font-semibold">{provider === "sip" ? "Add a SIP trunk" : `Connect your ${info.name} account`}</p>
            <Row label={provider === "sip" ? "Trunk name" : "Account name"}>
              <Input
                value={accName}
                onChange={(e) => setAccName(e.target.value)}
                placeholder={provider === "sip" ? "e.g. Chennai PBX trunk" : `e.g. ${info.name} Mumbai`}
                className="h-9 text-sm"
              />
            </Row>

            {provider === "sip" ? (
              <>
                <Row label="Carrier">
                  <Select value={carrier} onValueChange={setCarrier}>
                    <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {SIP_CARRIERS.map((x) => <SelectItem key={x} value={x} className="text-sm">{x}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Row>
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
                <Row label="Your carrier's SIP address for outgoing calls" hint="Leave empty if numbers on this trunk only take incoming calls.">
                  <Input value={terminationUri} onChange={(e) => setTerminationUri(e.target.value)} placeholder="sip:trunk.example.com:5060" className="h-9 font-mono text-sm" />
                </Row>
              </>
            ) : (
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
                  Stored encrypted. We test the keys before saving, then use them only to {info.lists ? "list, buy and route numbers in this account" : "route calls on the numbers you add from this account"}. {info.name} bills numbers in your account directly.
                </Note>
              </>
            )}
          </div>
        </div>
        <PaneFooter>
          <Button variant="outline" size="sm" onClick={() => { resetConfigure(); setView({ id: "numbers" }); }} className="h-8 text-xs">Cancel</Button>
          <Button size="sm" onClick={saveAccount} disabled={saving} className="h-8 gap-1.5 text-xs">
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {saving ? "Testing" : provider === "sip" ? "Save trunk" : "Test and save"}
          </Button>
        </PaneFooter>
      </div>
    );
  } else {
    const regions = VOICE_COUNTRIES[country].regions.map((r) => r.name);
    const regionOptions = VOICE_COUNTRIES[country].tollFree ? [...regions, NATIONAL] : regions;
    const billedBy = onPi ? "Pi Commerce, on your invoice" : info.name;

    pane = (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="shrink-0 border-b border-border px-6 pt-5">
          <div className="flex items-center gap-2.5 pr-8">
            <ProviderMark provider={provider} />
            <div className="min-w-0">
              <p className="text-[15px] font-semibold leading-tight">{info.name}</p>
              <p className="text-[11.5px] text-muted-foreground">{info.blurb}</p>
            </div>
          </div>

          {/* Toolbar */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Select
              value={accountId ?? undefined}
              onValueChange={(v) => {
                if (v === CONNECT) { setView({ id: "configure" }); return; }
                setAccountId(v);
                setTab("buy");
              }}
            >
              <SelectTrigger className="h-8 w-auto min-w-[150px] gap-2 text-[12.5px]" aria-label="Telephony account">
                <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <SelectValue placeholder="No account yet" />
              </SelectTrigger>
              <SelectContent>
                {info.piSells && <SelectItem value={PI_ACCOUNT} className="text-sm">Pi Commerce</SelectItem>}
                {myAccounts.map((a) => <SelectItem key={a.id} value={a.id} className="text-sm">{a.name}</SelectItem>)}
                {(info.piSells || myAccounts.length > 0) && <SelectSeparator />}
                <SelectItem value={CONNECT} className="text-sm">
                  {provider === "sip" ? "Add a SIP trunk" : `Connect your ${info.name} account`}
                </SelectItem>
              </SelectContent>
            </Select>

            {activeTab !== "manual" && accountId && (
              <>
                <Select value={country} onValueChange={(v) => { setCountry(v as VoiceCountry); setRegion(ALL); }}>
                  <SelectTrigger className="h-8 w-auto min-w-[120px] gap-2 text-[12.5px]" aria-label="Country">
                    <Globe className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {info.countries.map((k) => <SelectItem key={k} value={k} className="text-sm">{VOICE_COUNTRIES[k].name}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={region} onValueChange={setRegion}>
                  <SelectTrigger className="h-8 w-auto min-w-[120px] gap-2 text-[12.5px]" aria-label="Region">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL} className="text-sm">All regions</SelectItem>
                    {regionOptions.map((r) => (
                      <SelectItem key={r} value={r} className="text-sm">{r === NATIONAL ? "National (toll-free)" : r}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </>
            )}

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setView({ id: "configure" })}
              className="ml-auto h-8 w-8 p-0 text-muted-foreground"
              title={provider === "sip" ? "Manage SIP trunks" : `Configure ${info.name}`}
              aria-label={provider === "sip" ? "Manage SIP trunks" : `Configure ${info.name}`}
            >
              <Settings2 className="h-4 w-4" />
            </Button>
          </div>

          {/* Tabs */}
          {tabs.length > 0 ? (
            <div className="mt-3 flex gap-5" role="tablist">
              {tabs.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === t}
                  onClick={() => setTab(t)}
                  className={cn(
                    "-mb-px border-b-2 pb-2 text-[13px] transition-colors",
                    activeTab === t ? "border-foreground font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {TAB_LABEL[t]}
                </button>
              ))}
            </div>
          ) : (
            <div className="h-4" />
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          {!accountId ? (
            <EmptyAccount provider={provider} onConnect={() => setView({ id: "configure" })} />
          ) : activeTab === "buy" ? (
            <>
              <p className="mb-2 text-[11.5px] text-muted-foreground">
                {onPi
                  ? <>Bought on Pi Commerce's {info.name} account. Rental is billed by <span className="font-medium text-foreground">Pi Commerce, on your invoice</span>.</>
                  : <>Bought in <span className="font-medium text-foreground">{account?.name}</span>. Rental is billed by <span className="font-medium text-foreground">{billedBy}</span>.</>}
              </p>
              <NumberTable
                rows={offers.map((o) => {
                  const rental = rentalFor(country, o.type, onPi);
                  return {
                    key: o.e164,
                    e164: o.e164,
                    sub: `${NUMBER_TYPE_LABEL[o.type]} · ${o.type === "toll_free" ? NATIONAL : `${o.city}, ${o.region}`}`,
                    rate: formatRental(rental),
                    action: (
                      <Button size="sm" className="h-7 px-3 text-[11.5px]" onClick={() => pick({ ...o, mode: "buy", rental })}>
                        Buy number
                      </Button>
                    ),
                  };
                })}
                empty="No numbers available for this region right now. Try another region."
              />
            </>
          ) : activeTab === "import" ? (
            <>
              <p className="mb-2 text-[11.5px] text-muted-foreground">
                Numbers already in <span className="font-medium text-foreground">{account?.name}</span>. Importing is free; {info.name} keeps billing them.
              </p>
              {listing ? (
                <div className="flex items-center gap-2 rounded-lg border border-dashed border-border px-3 py-6 text-[12px] text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Fetching numbers from {info.name}
                </div>
              ) : (
                <NumberTable
                  rateHeader="Billed by"
                  rows={ownInventory.map((p) => {
                    const inUse = taken.has(phoneDigits(p.e164));
                    return {
                      key: p.e164,
                      e164: p.e164,
                      sub: `${NUMBER_TYPE_LABEL[p.type]} · ${p.type === "toll_free" ? NATIONAL : `${p.city}, ${p.region}`}`,
                      rate: info.name,
                      action: inUse ? (
                        <span className="inline-flex items-center gap-1 text-[11.5px] text-muted-foreground"><Check className="h-3 w-3" /> Already added</span>
                      ) : (
                        <Button size="sm" variant="outline" className="h-7 px-3 text-[11.5px]" onClick={() => pick({ ...p, mode: "import" })}>
                          Import
                        </Button>
                      ),
                    };
                  })}
                  empty={`No ${VOICE_COUNTRIES[country].name} numbers in this account for this region.`}
                />
              )}
            </>
          ) : (
            <div className="space-y-4">
              <p className="text-[11.5px] text-muted-foreground">
                {provider === "sip"
                  ? <>Add a number that reaches Pi Commerce over <span className="font-medium text-foreground">{account?.name}</span>.</>
                  : <>{info.name} doesn't share its number list, so add the number as it appears in <span className="font-medium text-foreground">{account?.name}</span>.</>}
              </p>
              <div className="grid grid-cols-[1fr_auto] items-end gap-3">
                <Row label="Phone number">
                  <Input
                    value={manualNumber}
                    onChange={(e) => setManualNumber(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") continueManual(); }}
                    placeholder="+91 20 7117 4400"
                    className="h-9 font-mono text-sm"
                  />
                </Row>
                <Segmented<VoiceNumberType>
                  value={manualType}
                  onChange={setManualType}
                  options={[{ value: "local", label: "Local" }, { value: "toll_free", label: "Toll-free" }]}
                />
              </div>
              <Button size="sm" onClick={continueManual} className="h-8 text-xs">Continue</Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="flex h-[min(680px,92vh)] max-w-5xl flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl sm:flex-row">
        {/* Provider list: a rail on wider screens, a scrolling strip on narrow ones */}
        <aside className="flex shrink-0 flex-col border-b border-border bg-secondary/20 sm:w-44 sm:border-b-0 sm:border-r lg:w-52">
          <div className="px-4 pb-2 pt-4 sm:pb-3 sm:pt-5">
            <DialogTitle className="text-[15px]">Add numbers</DialogTitle>
            <DialogDescription className="mt-0.5 text-[11.5px]">Pick a provider</DialogDescription>
          </div>
          <nav
            className="flex min-h-0 flex-1 gap-1 overflow-x-auto px-2 pb-2 sm:block sm:space-y-0.5 sm:overflow-y-auto sm:overflow-x-visible sm:pb-3"
            aria-label="Providers"
          >
            {PROVIDER_IDS.map((p) => {
              const active = p === provider;
              const connected = accounts.some((a) => a.provider === p);
              return (
                <button
                  key={p}
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => chooseProvider(p, view.id === "configure")}
                  className={cn(
                    "flex shrink-0 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors sm:w-full",
                    active ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:bg-background/60 hover:text-foreground",
                    p === "sip" && "sm:mt-2",
                  )}
                >
                  <ProviderMark provider={p} small />
                  <span className="min-w-0 flex-1 truncate">{VOICE_PROVIDERS[p].name}</span>
                  {connected && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-success" title="Account connected" />}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Right pane */}
        <section className="flex min-w-0 flex-1 flex-col">{pane}</section>
      </DialogContent>
    </Dialog>
  );
}

/* --------------------------- Review --------------------------- */

function ReviewPane({
  picked, provider, accountName, onPi, country, label, setLabel, use, setUse, agentId, setAgentId, onBack, onCancel, onSubmit,
}: {
  picked: Picked;
  provider: VoiceProviderId;
  accountName: string;
  onPi: boolean;
  country: VoiceCountry;
  label: string; setLabel: (v: string) => void;
  use: VoiceNumberUse; setUse: (v: VoiceNumberUse) => void;
  agentId: string; setAgentId: (v: string) => void;
  onBack: () => void;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  const info = VOICE_PROVIDERS[provider];
  const agents = voiceAgentOptions();
  const verb = picked.mode === "buy" ? "Buy" : picked.mode === "import" ? "Import" : "Add";
  const billedBy = onPi ? "Pi Commerce" : provider === "sip" ? "Your carrier" : info.name;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PaneHeader provider={provider} onBack={onBack} backLabel="Back to numbers">
        {verb} <span className="font-mono tabular-nums">{picked.e164}</span>
      </PaneHeader>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-border bg-card p-4 text-[12.5px] sm:grid-cols-3">
          <Fact label="Provider" value={info.name} />
          <Fact label="Account" value={accountName} />
          <Fact label="Type" value={NUMBER_TYPE_LABEL[picked.type]} />
          <Fact label="Location" value={picked.region === "-" || picked.region === NATIONAL ? picked.city : `${picked.city}, ${picked.region}`} />
          <Fact label="Rental" value={picked.mode === "buy" && picked.rental ? formatRental(picked.rental) : "None from Pi Commerce"} />
          <Fact label="Billed by" value={billedBy} />
        </dl>

        {picked.mode === "buy" && onPi && country === "IN" && (
          <Note icon={ShieldCheck} tone="good">
            Indian numbers are registered to your business. We use the KYC already verified for ACME Corp, so there's nothing to upload.
          </Note>
        )}
        {!onPi && <Note icon={Info}>{info.setup}</Note>}

        <div className="space-y-4">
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
      </div>
      <PaneFooter>
        <Button variant="outline" size="sm" onClick={onCancel} className="h-8 text-xs">Cancel</Button>
        <Button size="sm" onClick={onSubmit} className="h-8 text-xs">
          {picked.mode === "buy" && picked.rental ? `Buy for ${formatRental(picked.rental)}` : picked.mode === "import" ? "Import number" : "Add number"}
        </Button>
      </PaneFooter>
    </div>
  );
}

/* --------------------------- Pieces --------------------------- */

function NumberTable({ rows, empty, rateHeader = "Rental rate" }: {
  rows: { key: string; e164: string; sub: string; rate: string; action: React.ReactNode }[];
  empty: string;
  rateHeader?: string;
}) {
  if (rows.length === 0) {
    return <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-[12px] text-muted-foreground">{empty}</div>;
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-secondary/30 text-[11px] uppercase tracking-wider text-muted-foreground">
            <th className="px-4 py-2 text-left font-medium">Number</th>
            <th className="px-4 py-2 text-left font-medium">{rateHeader}</th>
            <th className="px-4 py-2 text-right font-medium">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="px-4 py-2.5">
                <p className="whitespace-nowrap font-mono text-[13px] tabular-nums">{r.e164}</p>
                <p className="text-[11px] text-muted-foreground">{r.sub}</p>
              </td>
              <td className="whitespace-nowrap px-4 py-2.5 text-[12.5px] tabular-nums">{r.rate}</td>
              <td className="px-4 py-2.5 text-right">{r.action}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EmptyAccount({ provider, onConnect }: { provider: VoiceProviderId; onConnect: () => void }) {
  const info = VOICE_PROVIDERS[provider];
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-border px-6 py-10 text-center">
      <ProviderMark provider={provider} />
      <p className="mt-3 text-[13px] font-medium">
        {provider === "sip" ? "No SIP trunks yet" : `Connect your ${info.name} account`}
      </p>
      <p className="mt-1 max-w-sm text-[12px] text-muted-foreground">
        {provider === "sip"
          ? "Add a trunk from your carrier or PBX, then add the numbers that reach Pi Commerce over it."
          : `Pi Commerce doesn't sell ${info.name} numbers directly. Connect your own account to ${info.lists ? "buy new numbers or import the ones you have" : "add the numbers you have"}.`}
      </p>
      <Button size="sm" onClick={onConnect} className="mt-4 h-8 gap-1.5 text-xs">
        <Plus className="h-3.5 w-3.5" /> {provider === "sip" ? "Add a SIP trunk" : `Connect ${info.name}`}
      </Button>
    </div>
  );
}

function PaneHeader({ provider, onBack, backLabel = "Back", children }: {
  provider: VoiceProviderId; onBack: () => void; backLabel?: string; children: React.ReactNode;
}) {
  return (
    <div className="shrink-0 border-b border-border px-6 pb-3 pt-5">
      <button
        type="button"
        onClick={onBack}
        className="mb-2 inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-3.5 w-3.5" /> {backLabel}
      </button>
      <div className="flex items-center gap-2.5 pr-8">
        <ProviderMark provider={provider} />
        <p className="min-w-0 truncate text-[15px] font-semibold">{children}</p>
      </div>
    </div>
  );
}

function PaneFooter({ children }: { children: React.ReactNode }) {
  return <div className="flex shrink-0 justify-end gap-2 border-t border-border px-6 py-3">{children}</div>;
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate font-medium" title={value}>{value}</dd>
    </div>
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
