import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ArrowRight, Bot as BotIcon, Check, CheckCircle2, ChevronLeft, Clock, FileUp, Info, Loader2, Network, PhoneIncoming, PhoneOutgoing,
  Search, ShieldCheck, Smartphone, Store, Workflow,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  EMPTY_STATS, KYC_DOCUMENTS, KYC_ENTITY_LABEL, PI_CONNECTION, RENEWAL_GRACE_DAYS, RENT_REGIONS, RENT_TYPES, agentById, daysFromToday,
  defaultAnswer, formatInr, phoneDigits, rentType, voiceAgentOptions,
  type KycEntity, type VoiceNumberType,
} from "@/lib/voice-numbers";
import { FLOW_TEMPLATES, newId } from "@/lib/voice-flows";
import {
  addRequest, addVoiceNumbers, saveFlow, submitKyc, updateVoiceNumber, useFlows, useKyc, usePools, useVoiceNumbers, savePool,
} from "@/lib/voice-store";
import { CheckRow, Field, Note, PhaseTag } from "@/components/integrations/VoiceParts";

/** How the dialog was opened: straight into renting, or at the choice. */
export type GetNumberPath = "rent";
type Kind = GetNumberPath | "choose";

const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/* ------------------------------------------------------------------ */
/* Catalogue                                                           */
/* ------------------------------------------------------------------ */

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
const dg = (r: () => number, n: number) => Array.from({ length: n }, () => Math.floor(r() * 10)).join("");

type Offer = { e164: string; type: VoiceNumberType; city: string; priceInr: number };

/** Numbers on offer for a type and city (deterministic, so the list is stable). */
function catalogue(type: VoiceNumberType, cityCode: string, query: string, taken: Set<string>): Offer[] {
  const r = seeded(`${type}:${cityCode}`);
  const city = RENT_REGIONS.flatMap((x) => x.cities).find((c) => c.code === cityCode)?.name ?? "India";
  const price = rentType(type).priceInr;
  const out: Offer[] = [];
  for (let i = 0; i < 9; i++) {
    let e164 = "";
    if (type === "local") e164 = `+91 ${cityCode} ${4 + Math.floor(r() * 5)}${dg(r, 3)} ${dg(r, 4)}`;
    if (type === "mobile") e164 = `+91 ${7 + Math.floor(r() * 3)}${dg(r, 4)} ${dg(r, 5)}`;
    if (type === "toll_free") e164 = `+91 1800 ${1 + Math.floor(r() * 8)}${dg(r, 2)} ${dg(r, 4)}`;
    // A few "easy to remember" numbers cost more.
    const fancy = /(\d)\1{2}/.test(phoneDigits(e164).slice(-4));
    out.push({ e164, type, city: type === "local" ? city : "India", priceInr: fancy ? price * 3 : price });
  }
  const q = phoneDigits(query);
  return out.filter((o) => !taken.has(phoneDigits(o.e164)) && (!q || phoneDigits(o.e164).includes(q)));
}

/* ------------------------------------------------------------------ */
/* Dialog                                                              */
/* ------------------------------------------------------------------ */

type Step = "kyc" | "pick" | "answer" | "done";

const STEP_TITLE: Record<Step, string> = {
  kyc: "Business KYC",
  pick: "Pick a number",
  answer: "Who answers calls",
  done: "Test it",
};

/**
 * Add a number, the way Sarvam and Bolna do it: two choices.
 *  - Rent a number from Pi Commerce: business KYC once, pick a type, city and
 *    number (140, 1600 and 1601 are requested from the telco), choose who
 *    answers, then a test call.
 *  - Bring your own telephony: keep your numbers and carrier, and connect
 *    over a SIP trunk (internet or private link) or a WebSocket (your app,
 *    website or softphone). This hands over to the connection setup.
 */
export function VoiceGetNumberDialog({ open, onOpenChange, start, onOpenConnect, onOpenNumber, onTest }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  start?: GetNumberPath;
  onOpenConnect: (kind: "sip" | "app") => void;
  onOpenNumber: (id: string) => void;
  onTest: (numberId: string) => void;
}) {
  const kyc = useKyc();
  const existing = useVoiceNumbers();
  const taken = useMemo(() => new Set(existing.map((n) => phoneDigits(n.e164))), [existing]);

  const [kind, setKind] = useState<Kind>("choose");
  const [step, setStep] = useState<Step>("pick");
  const [added, setAdded] = useState<string[]>([]);
  /** KYC was needed when renting started, so it stays in the steps once done. */
  const [withKyc, setWithKyc] = useState(false);
  const [rentT, setRentT] = useState<VoiceNumberType>("local");
  const [city, setCity] = useState("22");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Offer | null>(null);
  const [reqQty, setReqQty] = useState("1");
  const [reqFields, setReqFields] = useState<Record<string, string>>({});

  const reset = () => {
    setKind("choose"); setStep("pick"); setAdded([]); setWithKyc(false);
    setRentT("local"); setCity("22"); setQuery(""); setPicked(null); setReqQty("1"); setReqFields({});
  };
  const close = (v: boolean) => { onOpenChange(v); if (!v) reset(); };

  const steps: Step[] = [...(withKyc ? (["kyc"] as Step[]) : []), "pick", "answer", "done"];

  const rentStart = () => {
    setKind("rent");
    const needKyc = kyc.status !== "verified";
    setWithKyc(needKyc);
    setStep(needKyc ? "kyc" : "pick");
  };

  useEffect(() => { if (open && start === "rent") rentStart(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // KYC finishing moves on by itself.
  useEffect(() => { if (step === "kyc" && kyc.status === "verified") setStep("pick"); }, [kyc.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const idx = steps.indexOf(step);
  const back = () => {
    if (idx <= 0) { setKind("choose"); return; }
    setStep(steps[idx - 1]);
  };

  const rent = () => {
    if (!picked) { toast.error("Pick a number first"); return; }
    const t = rentType(picked.type);
    const id = newId("pn");
    addVoiceNumbers([{
      id, e164: picked.e164, label: `${picked.city === "India" ? t.title : picked.city} line`, type: picked.type, city: picked.city,
      status: "activating", use: t.incoming && t.outgoing ? "both" : t.incoming ? "inbound" : "outbound",
      connectionId: PI_CONNECTION, answer: defaultAnswer(), rental: { amountInr: picked.priceInr, renewsOn: daysFromToday(30) },
      addedOn: "Today", reputation: "good", stats: EMPTY_STATS,
    }]);
    setAdded([id]);
    toast.success("Number rented", { description: `${picked.e164} · ${formatInr(picked.priceInr)} a month on your Pi Commerce invoice` });
    setStep(t.incoming ? "answer" : "done");
  };

  const sendRequest = () => {
    const t = rentType(rentT);
    const missing = (t.needs ?? []).find((n) => !(reqFields[n] ?? "").trim());
    if (missing) { toast.error("Fill in the request", { description: `Add: ${missing}.` }); return; }
    const qty = Math.max(1, Math.min(50, Number(reqQty) || 1));
    addRequest({ type: rentT, quantity: qty, detail: (t.needs ?? []).map((n) => reqFields[n]).filter(Boolean).slice(0, 2).join(" · ") });
    toast.success("Request sent", { description: `${qty} ${t.title} ${qty === 1 ? "number" : "numbers"}. Usually ${t.lead}; we'll email you when they're allotted.` });
    close(false);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className={cn("flex flex-col gap-0 overflow-hidden p-0", kind === "choose" ? "max-w-2xl" : "h-[min(720px,92vh)] max-w-4xl sm:max-w-4xl sm:flex-row")}>
        {kind === "choose" ? (
          <Choose onRent={rentStart} onConnect={(k) => { close(false); onOpenConnect(k); }} />
        ) : (
          <>
            <aside className="flex shrink-0 gap-1 overflow-x-auto border-b border-border bg-secondary/20 px-4 py-3 sm:w-52 sm:flex-col sm:border-b-0 sm:border-r sm:px-3 sm:py-5">
              <DialogTitle className="hidden px-2 pb-3 text-[13px] font-semibold sm:block">Rent a number</DialogTitle>
              {steps.map((s, i) => (
                <div key={s} className={cn("flex shrink-0 items-center gap-2 rounded-md px-2 py-1.5 text-[12.5px]", s === step ? "bg-background font-medium text-foreground shadow-sm" : i < idx ? "text-foreground" : "text-muted-foreground")}>
                  <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[10px]", i < idx ? "border-success bg-success text-white" : s === step ? "border-foreground" : "border-border")}>
                    {i < idx ? <Check className="h-3 w-3" /> : i + 1}
                  </span>
                  {STEP_TITLE[s]}
                </div>
              ))}
            </aside>

            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <div className="shrink-0 border-b border-border px-6 pb-3 pt-5">
                {step !== "done" && (
                  <button type="button" onClick={back} className="mb-1 inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground">
                    <ChevronLeft className="h-3.5 w-3.5" /> Back
                  </button>
                )}
                <p className="pr-8 text-[15px] font-semibold">{STEP_TITLE[step]}</p>
                <DialogDescription className="sr-only">Rent a number from Pi Commerce</DialogDescription>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                {step === "kyc" && <KycStep />}
                {step === "pick" && (
                  <PickStep
                    type={rentT} setType={(t) => { setRentT(t); setPicked(null); }}
                    city={city} setCity={(c) => { setCity(c); setPicked(null); }}
                    query={query} setQuery={setQuery}
                    offers={catalogue(rentT, city, query, taken)}
                    picked={picked} setPicked={setPicked}
                    qty={reqQty} setQty={setReqQty} fields={reqFields} setFields={setReqFields}
                  />
                )}
                {step === "answer" && <AnswerStep numberIds={added} />}
                {step === "done" && <DoneStep numberIds={added} onTest={(id) => { close(false); onTest(id); }} />}
              </div>

              <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-6 py-3">
                {step === "done" ? (
                  <>
                    {added[0] && <Button variant="outline" size="sm" onClick={() => { const id = added[0]; close(false); onOpenNumber(id); }} className="h-8 text-xs">Open number</Button>}
                    <Button size="sm" onClick={() => close(false)} className="h-8 text-xs">Done</Button>
                  </>
                ) : (
                  <>
                    <Button variant="outline" size="sm" onClick={() => close(false)} className="h-8 text-xs">Cancel</Button>
                    {step === "pick" && (rentType(rentT).request
                      ? <Button size="sm" onClick={sendRequest} className="h-8 text-xs">Send request</Button>
                      : <Button size="sm" onClick={rent} disabled={!picked} className="h-8 text-xs">{picked ? `Rent for ${formatInr(picked.priceInr)} a month` : "Rent number"}</Button>)}
                    {step === "answer" && <Button size="sm" onClick={() => setStep("done")} className="h-8 gap-1.5 text-xs">Continue <ArrowRight className="h-3.5 w-3.5" /></Button>}
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* The two choices                                                     */
/* ------------------------------------------------------------------ */

function Choose({ onRent, onConnect }: { onRent: () => void; onConnect: (k: "sip" | "app") => void }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-border px-6 pb-4 pt-5">
        <DialogTitle className="pr-8 text-[16px] font-semibold">Add a number</DialogTitle>
        <DialogDescription className="mt-1 text-[12.5px]">Rent one from Pi Commerce, or bring the telephony you already have.</DialogDescription>
      </div>
      <div className="space-y-3 px-6 py-5">
        <button type="button" onClick={onRent} className="flex w-full items-start gap-3 rounded-xl border border-border px-4 py-4 text-left transition-colors hover:border-foreground/30 hover:bg-accent/40">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary"><Store className="h-4 w-4" /></span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2"><span className="text-[14px] font-semibold">Rent a number</span><PhaseTag phase="end" /></span>
            <span className="mt-1 block text-[12.5px] text-muted-foreground">Local, toll-free or mobile numbers from Pi Commerce, ready in minutes after a one-time business KYC. Billed monthly.</span>
          </span>
          <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />
        </button>

        <div className="rounded-xl border border-border px-4 py-4">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary"><Workflow className="h-4 w-4" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold">Bring your own telephony</p>
              <p className="mt-1 text-[12.5px] text-muted-foreground">Keep your numbers, carrier and IVR. Connect them to Pi Commerce:</p>
            </div>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <button type="button" onClick={() => onConnect("sip")} className="flex items-start gap-2.5 rounded-lg border border-border px-3 py-3 text-left transition-colors hover:border-foreground/30 hover:bg-accent/40">
              <Network className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0">
                <span className="block text-[13px] font-medium">SIP trunk</span>
                <span className="mt-0.5 block text-[11.5px] text-muted-foreground">From your carrier, IVR or dialer. Over the internet, or a private IPsec tunnel or leased line.</span>
              </span>
            </button>
            <button type="button" onClick={() => onConnect("app")} className="flex items-start gap-2.5 rounded-lg border border-border px-3 py-3 text-left transition-colors hover:border-foreground/30 hover:bg-accent/40">
              <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0">
                <span className="block text-[13px] font-medium">WebSocket</span>
                <span className="mt-0.5 block text-[11.5px] text-muted-foreground">From your app, website or softphone, over secure WebSocket. No phone number needed.</span>
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* KYC                                                                 */
/* ------------------------------------------------------------------ */

/** Business KYC: details, instant PAN and GSTIN checks, documents, then review. */
export function KycStep() {
  const kyc = useKyc();
  const [entity, setEntity] = useState<KycEntity>(kyc.entity);
  const [legalName, setLegalName] = useState(kyc.legalName || "ACME Finance Private Limited");
  const [pan, setPan] = useState(kyc.pan);
  const [gstin, setGstin] = useState(kyc.gstin);
  const [cin, setCin] = useState(kyc.cin);
  const [signatory, setSignatory] = useState(kyc.signatory);
  const [email, setEmail] = useState(kyc.email);
  const [docs, setDocs] = useState<string[]>(kyc.documents);
  const [checked, setChecked] = useState<{ pan: boolean; gst: boolean }>({ pan: false, gst: false });
  const [checking, setChecking] = useState(false);

  if (kyc.status === "in_review") {
    return (
      <div className="flex flex-col items-center px-6 py-10 text-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        <p className="mt-3 text-[14px] font-medium">KYC under review</p>
        <p className="mt-1 max-w-sm text-[12px] text-muted-foreground">
          {kyc.legalName} · PAN {kyc.pan}. Telecom rules need us to check your documents before a number is allotted. Usually within one working day; we'll email {kyc.email}.
        </p>
        <p className="mt-3 text-[11.5px] text-muted-foreground">This page moves on by itself once you're verified.</p>
      </div>
    );
  }

  const required = KYC_DOCUMENTS[entity];
  const verifyIds = () => {
    if (!PAN_RE.test(pan.trim().toUpperCase())) { toast.error("Check the PAN", { description: "A PAN has 10 characters, like AAACA1234F." }); return; }
    if (!GSTIN_RE.test(gstin.trim().toUpperCase())) { toast.error("Check the GSTIN", { description: "A GSTIN has 15 characters, like 27AAACA1234F1Z5." }); return; }
    setChecking(true);
    setTimeout(() => { setChecking(false); setChecked({ pan: true, gst: true }); toast.success("PAN and GSTIN match", { description: legalName }); }, 900);
  };

  const submit = () => {
    if (!checked.pan || !checked.gst) { toast.error("Check PAN and GSTIN first"); return; }
    if (!signatory.trim() || !/^\S+@\S+\.\S+$/.test(email.trim())) { toast.error("Add the signatory and an email for updates"); return; }
    const missing = required.filter((d) => !docs.includes(d));
    if (missing.length) { toast.error("Upload the remaining documents", { description: missing.join(", ") }); return; }
    submitKyc({ entity, legalName: legalName.trim(), pan: pan.trim().toUpperCase(), gstin: gstin.trim().toUpperCase(), cin: cin.trim(), signatory: signatory.trim(), email: email.trim(), documents: docs });
  };

  return (
    <div className="space-y-5">
      <Note icon={ShieldCheck}>
        Indian telecom rules need every business number registered to a verified business. You do this once for the whole workspace.
        {kyc.status === "rejected" && kyc.note && <span className="mt-1 block text-destructive">Last attempt was rejected: {kyc.note}</span>}
      </Note>
      <Field label="Business type">
        <Select value={entity} onValueChange={(v) => { setEntity(v as KycEntity); setDocs([]); }}>
          <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
          <SelectContent>{(Object.keys(KYC_ENTITY_LABEL) as KycEntity[]).map((k) => <SelectItem key={k} value={k} className="text-sm">{KYC_ENTITY_LABEL[k]}</SelectItem>)}</SelectContent>
        </Select>
      </Field>
      <Field label="Legal name, as on PAN"><Input value={legalName} onChange={(e) => setLegalName(e.target.value)} className="h-9 text-sm" /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="PAN">
          <div className="relative">
            <Input value={pan} onChange={(e) => { setPan(e.target.value); setChecked({ pan: false, gst: false }); }} placeholder="AAACA1234F" className="h-9 pr-8 font-mono text-sm uppercase" />
            {checked.pan && <Check className="absolute right-2.5 top-2.5 h-4 w-4 text-success" />}
          </div>
        </Field>
        <Field label="GSTIN">
          <div className="relative">
            <Input value={gstin} onChange={(e) => { setGstin(e.target.value); setChecked({ pan: false, gst: false }); }} placeholder="27AAACA1234F1Z5" className="h-9 pr-8 font-mono text-sm uppercase" />
            {checked.gst && <Check className="absolute right-2.5 top-2.5 h-4 w-4 text-success" />}
          </div>
        </Field>
      </div>
      <Button variant="outline" size="sm" onClick={verifyIds} disabled={checking} className="h-8 gap-1.5 text-xs">
        {checking ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking with the tax department…</> : checked.pan ? <><CheckCircle2 className="h-3.5 w-3.5 text-success" /> Verified</> : "Verify PAN and GSTIN"}
      </Button>
      {(entity === "company" || entity === "llp") && (
        <Field label={entity === "company" ? "CIN" : "LLPIN"} hint="Optional. Speeds up review.">
          <Input value={cin} onChange={(e) => setCin(e.target.value)} placeholder="U65999MH2016PTC123456" className="h-9 font-mono text-sm" />
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Authorised signatory"><Input value={signatory} onChange={(e) => setSignatory(e.target.value)} placeholder="Full name" className="h-9 text-sm" /></Field>
        <Field label="Email for KYC updates"><Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="compliance@acme.in" className="h-9 text-sm" /></Field>
      </div>
      <Field label="Documents" hint="PDF, JPG or PNG, up to 5 MB each.">
        <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
          {required.map((d) => {
            const done = docs.includes(d);
            return (
              <div key={d} className="flex items-center gap-3 px-3 py-2">
                <span className="min-w-0 flex-1 text-[12.5px]">{d}</span>
                {done ? (
                  <span className="inline-flex items-center gap-1 text-[11.5px] text-success"><Check className="h-3.5 w-3.5" /> {d.toLowerCase().replace(/[^a-z]+/g, "_")}.pdf</span>
                ) : (
                  <Button variant="outline" size="sm" onClick={() => setDocs([...docs, d])} className="h-7 gap-1 text-[11.5px]"><FileUp className="h-3 w-3" /> Upload</Button>
                )}
              </div>
            );
          })}
        </div>
      </Field>
      <Button size="sm" onClick={submit} className="h-8 text-xs">Submit for review</Button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Pick a number                                                       */
/* ------------------------------------------------------------------ */

function PickStep({ type, setType, city, setCity, query, setQuery, offers, picked, setPicked, qty, setQty, fields, setFields }: {
  type: VoiceNumberType; setType: (t: VoiceNumberType) => void;
  city: string; setCity: (c: string) => void;
  query: string; setQuery: (q: string) => void;
  offers: Offer[]; picked: Offer | null; setPicked: (o: Offer) => void;
  qty: string; setQty: (v: string) => void;
  fields: Record<string, string>; setFields: (v: Record<string, string>) => void;
}) {
  const t = rentType(type);
  return (
    <div className="space-y-5">
      <Field label="Type of number">
        <div className="grid gap-2 sm:grid-cols-2">
          {RENT_TYPES.map((r) => (
            <button
              key={r.type}
              type="button"
              onClick={() => setType(r.type)}
              className={cn("rounded-lg border px-3 py-2.5 text-left transition-colors", type === r.type ? "border-foreground/40 bg-accent" : "border-border hover:bg-accent/50")}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-medium">{r.title}</span>
                <span className="text-[11.5px] tabular-nums text-muted-foreground">from {formatInr(r.priceInr)}/mo</span>
              </span>
              <span className="mt-0.5 block text-[11.5px] text-muted-foreground">{r.desc}</span>
              <span className="mt-1.5 flex flex-wrap gap-1">
                <span className={cn("inline-flex items-center gap-1 rounded px-1.5 text-[10.5px]", r.request ? "bg-warning/10 text-warning" : "bg-success/10 text-success")}><Clock className="h-2.5 w-2.5" /> {r.lead}</span>
                {r.incoming && <span className="inline-flex items-center gap-1 rounded bg-secondary px-1.5 text-[10.5px]"><PhoneIncoming className="h-2.5 w-2.5" /> Incoming</span>}
                {r.outgoing && <span className="inline-flex items-center gap-1 rounded bg-secondary px-1.5 text-[10.5px]"><PhoneOutgoing className="h-2.5 w-2.5" /> Outgoing</span>}
              </span>
            </button>
          ))}
        </div>
      </Field>
      {t.rule && <Note icon={Info} tone="warn">{t.rule}</Note>}
      {t.request ? (
        <div className="space-y-4 rounded-xl border border-border p-4">
          <p className="text-[12.5px] font-medium">Request {t.title} numbers</p>
          <p className="-mt-2 text-[11.5px] text-muted-foreground">The telco allots these after checking your details. Usually {t.lead}. Pi Commerce registers as your telemarketer and files the AI-calling declaration for you.</p>
          <Field label="How many">
            <Input type="number" min={1} max={50} value={qty} onChange={(e) => setQty(e.target.value)} className="h-9 w-24 text-sm tabular-nums" />
          </Field>
          {(t.needs ?? []).map((n) => (
            <Field key={n} label={n}>
              <Input value={fields[n] ?? ""} onChange={(e) => setFields({ ...fields, [n]: e.target.value })} className="h-9 text-sm" />
            </Field>
          ))}
        </div>
      ) : <>
      <div className="grid gap-3 sm:grid-cols-2">
        {type === "local" && (
          <Field label="City">
            <Select value={city} onValueChange={setCity}>
              <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                {RENT_REGIONS.flatMap((r) => r.cities.map((c) => (
                  <SelectItem key={c.code} value={c.code} className="text-sm">{c.name} (0{c.code})</SelectItem>
                )))}
              </SelectContent>
            </Select>
          </Field>
        )}
        <Field label="Contains digits">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. 2200" className="h-9 pl-8 font-mono text-sm" />
          </div>
        </Field>
      </div>
      {offers.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-[12px] text-muted-foreground">No numbers match. Try other digits.</div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-3">
          {offers.map((o) => (
            <button
              key={o.e164}
              type="button"
              role="radio"
              aria-checked={picked?.e164 === o.e164}
              onClick={() => setPicked(o)}
              className={cn("rounded-lg border px-3 py-2 text-left transition-colors", picked?.e164 === o.e164 ? "border-foreground bg-accent" : "border-border hover:bg-accent/50")}
            >
              <span className="block whitespace-nowrap font-mono text-[13px] tabular-nums">{o.e164}</span>
              <span className="mt-0.5 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>{o.city}</span>
                <span className={cn("tabular-nums", o.priceInr > t.priceInr && "font-medium text-foreground")}>{formatInr(o.priceInr)}/mo</span>
              </span>
            </button>
          ))}
        </div>
      )}
      {picked && (
        <div className="rounded-xl border border-border bg-secondary/20 p-3 text-[12px]">
          <p className="font-medium">{picked.e164} · {t.title}</p>
          <p className="mt-0.5 text-muted-foreground">
            {formatInr(picked.priceInr)} a month on your Pi Commerce invoice, renewing every 30 days. Calls are charged per minute.
            If a renewal fails, the number keeps working for {RENEWAL_GRACE_DAYS} days before it's released. You can release it any time.
            Pi Commerce files the AI-calling declaration for it with the telco.
          </p>
        </div>
      )}
      </>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Who answers                                                         */
/* ------------------------------------------------------------------ */

function AnswerStep({ numberIds }: { numberIds: string[] }) {
  const numbers = useVoiceNumbers();
  const flows = useFlows();
  const pools = usePools();
  const mine = numbers.filter((n) => numberIds.includes(n.id));
  const incoming = mine.filter((n) => n.use !== "outbound");
  const [choice, setChoice] = useState<"agent" | "flow" | "later">("agent");
  const [agentId, setAgentId] = useState("a_support_voice");
  const [flowPick, setFlowPick] = useState<string>(flows[0]?.id ?? "");
  const [poolId, setPoolId] = useState<string>("");

  const apply = (c: typeof choice, a = agentId, f = flowPick) => {
    for (const n of incoming) {
      if (c === "agent") updateVoiceNumber(n.id, { answer: { ...n.answer, mode: "agent", agentId: a } });
      else if (c === "flow" && f.startsWith("tpl:")) {
        const t = FLOW_TEMPLATES.find((x) => x.id === f.slice(4))!;
        const id = newId("fl");
        saveFlow({ id, name: `${t.name} · ${n.e164}`, description: t.desc, status: "draft", root: t.build(), languages: ["en-IN"], updatedOn: "Today" });
        updateVoiceNumber(n.id, { answer: { ...n.answer, mode: "flow", flowId: id } });
      } else if (c === "flow" && f) updateVoiceNumber(n.id, { answer: { ...n.answer, mode: "flow", flowId: f } });
      else updateVoiceNumber(n.id, { answer: { ...n.answer, mode: "none" } });
    }
  };

  // Default: the support agent answers, so the number works straight away.
  useEffect(() => { apply("agent"); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-5">
      <p className="text-[12.5px] text-muted-foreground">
        {incoming.length === 1 ? `When someone calls ${incoming[0].e164}:` : `When someone calls these ${incoming.length} numbers:`}
      </p>
      <div className="space-y-2">
        <CheckRow checked={choice === "agent"} onChange={() => { setChoice("agent"); apply("agent"); }} title="An AI agent answers" desc="Simplest. The agent picks up every call. You can add open hours and a team-first option later." />
        {choice === "agent" && (
          <div className="pl-7">
            <Select value={agentId} onValueChange={(v) => { setAgentId(v); apply("agent", v); }}>
              <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                {voiceAgentOptions().map((a) => (
                  <SelectItem key={a.id} value={a.id} className="text-sm">
                    <span className="flex items-center gap-2"><BotIcon className="h-3.5 w-3.5 text-ai" />{a.name}{a.status !== "live" && <span className="text-[11px] capitalize text-muted-foreground">({a.status})</span>}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="flex items-start gap-2">
          <div className="flex-1">
            <CheckRow checked={choice === "flow"} onChange={() => { setChoice("flow"); apply("flow"); }} title="A call flow answers first" desc="A menu (press 1, press 2), open hours or a digit check, then an agent or your team." />
          </div>
          <PhaseTag phase="end" className="mt-3" />
        </div>
        {choice === "flow" && (
          <div className="pl-7">
            <Select value={flowPick} onValueChange={(v) => { setFlowPick(v); apply("flow", agentId, v); }}>
              <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Pick a call flow" /></SelectTrigger>
              <SelectContent>
                {flows.map((f) => <SelectItem key={f.id} value={f.id} className="text-sm">{f.name}{f.status === "draft" ? " (draft)" : ""}</SelectItem>)}
                {FLOW_TEMPLATES.map((t) => <SelectItem key={t.id} value={`tpl:${t.id}`} className="text-sm">New from template: {t.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="mt-1.5 text-[11.5px] text-muted-foreground">New flows start as drafts. Finish and publish them in Inbound, Call flows.</p>
          </div>
        )}
        <CheckRow checked={choice === "later"} onChange={() => { setChoice("later"); apply("later"); }} title="Decide later" desc="The number won't answer calls until you choose." />
      </div>
      {mine.some((n) => n.use !== "inbound") && (
        <Field label="Use for outgoing calls too" hint="Add it to a pool so campaigns rotate between numbers and skip ones flagged as spam.">
          <Select value={poolId} onValueChange={(v) => { setPoolId(v); const p = pools.find((x) => x.id === v); if (p) savePool({ ...p, numberIds: Array.from(new Set([...p.numberIds, ...numberIds])) }); }}>
            <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Don't add to a pool" /></SelectTrigger>
            <SelectContent>{pools.map((p) => <SelectItem key={p.id} value={p.id} className="text-sm">{p.name} ({p.numberIds.length} numbers)</SelectItem>)}</SelectContent>
          </Select>
        </Field>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Done                                                                */
/* ------------------------------------------------------------------ */

function DoneStep({ numberIds, onTest }: { numberIds: string[]; onTest: (id: string) => void }) {
  const numbers = useVoiceNumbers();
  const flows = useFlows();
  const mine = numbers.filter((n) => numberIds.includes(n.id));
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-xl border border-success/30 bg-success/5 p-4">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" />
        <div className="min-w-0 space-y-1.5">
          {mine.map((n) => {
            const who = n.answer.mode === "agent" ? `answered by ${agentById(n.answer.agentId)?.name}` : n.answer.mode === "flow" ? `answered by the "${flows.find((f) => f.id === n.answer.flowId)?.name}" flow` : n.use === "outbound" ? "ready for outgoing calls" : "not answering calls yet";
            return (
              <p key={n.id} className="text-[12.5px]">
                <span className="font-mono font-medium tabular-nums">{n.e164}</span> is {n.status === "activating" ? "activating (about a minute)" : "live"}, {who}.
              </p>
            );
          })}
        </div>
      </div>
      {mine[0] && mine[0].use !== "outbound" && (
        <div className="rounded-xl border border-border p-4">
          <p className="text-[13px] font-medium">Try it now</p>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            Call <span className="font-mono text-foreground">{mine[0].e164}</span> from your phone, or have Pi Commerce call you.
          </p>
          <Button size="sm" variant="outline" onClick={() => onTest(mine[0].id)} className="mt-3 h-8 text-xs">Call me</Button>
        </div>
      )}
    </div>
  );
}
