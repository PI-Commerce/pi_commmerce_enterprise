import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  AlertTriangle, Bot as BotIcon, Copy, ExternalLink, Info, PhoneIncoming, PhoneOutgoing, Plug, Server, Trash2,
} from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  AFTER_HOURS_LABEL, NUMBER_TYPE_LABEL, PI_SIP_IPS, REPUTATION_LABEL, SIP_AUTH_LABEL, SIP_TRANSPORT_LABEL,
  UNAVAILABLE_LABEL, VOICE_PROVIDERS, WEEKDAYS,
  agentById, agentsCallingFrom, answerRate, formatRental, healthIssues, isPiAccount, makesOutgoing, pct,
  pickupRate, takesIncoming, voiceAgentOptions,
  type AfterHoursAction, type InboundRouting, type UnavailableAction, type VoiceNumber, type VoiceNumberUse,
} from "@/lib/voice-numbers";
import { getProviderAccount, releaseVoiceNumber, updateVoiceNumber } from "@/lib/voice-store";
import { HealthBadge, ProviderMark, TONE_BADGE } from "@/components/integrations/VoiceNumbers";

const PHONE_RE = /^\+\d[\d\s-]{7,17}$/;

/** SIP address that a bring-your-own trunk sends incoming calls to. */
export function inboundSipUri(e164: string): string {
  return `sip:${e164.replace(/[^\d+]/g, "")}@sip.picommerce.paytm.com`;
}

/** Problems that block saving, or [] when the draft is valid. */
function validate(d: VoiceNumber): string[] {
  const errs: string[] = [];
  if (!d.label.trim()) errs.push("Give the number a name.");
  if (!takesIncoming(d)) return errs;
  const r = d.inbound;
  if (!r.agentId) errs.push("Pick the agent that answers incoming calls.");
  if (!Number.isFinite(r.concurrentCalls) || r.concurrentCalls < 1 || r.concurrentCalls > 200) {
    errs.push("Calls at once must be between 1 and 200.");
  }
  if (r.hours === "custom") {
    if (r.days.length === 0) errs.push("Pick at least one open day.");
    if (!r.open || !r.close || r.open >= r.close) errs.push("Closing time must be after opening time.");
    if (r.afterHours === "message" && !r.afterHoursMessage.trim()) errs.push("Write the message callers hear outside hours.");
  }
  const forwards = (r.hours === "custom" && r.afterHours === "forward") || r.unavailable === "forward";
  if (forwards && !PHONE_RE.test(r.forwardTo.trim())) errs.push("Enter the forwarding number with its country code, e.g. +91 20 6650 1000.");
  if (r.unavailable === "queue" && (!Number.isFinite(r.maxWaitSec) || r.maxWaitSec < 10 || r.maxWaitSec > 600)) {
    errs.push("Queue wait must be between 10 and 600 seconds.");
  }
  return errs;
}

/**
 * Settings for one number: its name and use, the agent that answers incoming
 * calls, open hours, the outside-hours and agent-unavailable rules, caller ID
 * health for outgoing calls, 7-day usage, and where the number comes from
 * (bought here, imported from a provider account, or a SIP trunk).
 * Edits are held in a draft until Save.
 */
export function VoiceNumberSheet({ number, onClose }: { number: VoiceNumber | undefined; onClose: () => void }) {
  const [draft, setDraft] = useState<VoiceNumber | undefined>(number);
  const [confirmRelease, setConfirmRelease] = useState(false);

  // Reset the draft whenever a different number is opened.
  useEffect(() => { setDraft(number); }, [number?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = !!number;
  const d = draft && number && draft.id === number.id ? draft : number;

  const patch = (p: Partial<VoiceNumber>) => setDraft((cur) => (cur ? { ...cur, ...p } : cur));
  const patchIn = (p: Partial<InboundRouting>) => setDraft((cur) => (cur ? { ...cur, inbound: { ...cur.inbound, ...p } } : cur));

  const save = () => {
    if (!d || !number) return;
    const errs = validate(d);
    if (errs.length) { toast.error("Can't save yet", { description: errs[0] }); return; }
    updateVoiceNumber(d.id, { label: d.label.trim(), use: d.use, inbound: { ...d.inbound, forwardTo: d.inbound.forwardTo.trim() } });
    toast.success("Number updated", { description: `${d.e164} · ${d.label.trim()}` });
    onClose();
  };

  // A number on Pi Commerce's own account goes back to the carrier; one in your account or trunk is only disconnected.
  const bought = number ? isPiAccount(number.connection) : false;
  const releaseVerb = bought ? "Release" : "Disconnect";

  const release = () => {
    if (!number) return;
    releaseVoiceNumber(number.id);
    toast.success(bought ? "Number released" : "Number disconnected", { description: number.e164 });
    setConfirmRelease(false);
    onClose();
  };

  return (
    <>
      <Sheet open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
        <SheetContent className="flex w-[600px] flex-col gap-0 p-0 sm:max-w-[600px]">
          {d && (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                <Header n={d} saved={number!} />

                <div className="mt-6 space-y-7">
                  {/* Name + use */}
                  <Block title="Number">
                    <Field label="Name" hint="Shown across Pi Commerce so your team knows what this line is for.">
                      <Input value={d.label} onChange={(e) => patch({ label: e.target.value })} className="h-9 text-sm" />
                    </Field>
                    <Field label="Use">
                      <Segmented<VoiceNumberUse>
                        value={d.use}
                        onChange={(use) => patch({ use })}
                        options={[
                          { value: "inbound", label: "Incoming", icon: PhoneIncoming },
                          { value: "outbound", label: "Outgoing", icon: PhoneOutgoing },
                          { value: "both", label: "Both" },
                        ]}
                      />
                    </Field>
                  </Block>

                  {takesIncoming(d) && <IncomingBlock r={d.inbound} patchIn={patchIn} />}
                  {makesOutgoing(d) && <OutgoingBlock n={d} />}
                  <UsageBlock n={number!} />
                  <ConnectionBlock n={d} />
                </div>
              </div>

              {/* Footer */}
              <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border bg-background px-6 py-3">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmRelease(true)}
                  className="h-8 gap-1.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" /> {bought ? "Release number" : "Disconnect"}
                </Button>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={onClose} className="h-8 text-xs">Cancel</Button>
                  <Button size="sm" onClick={save} className="h-8 text-xs">Save changes</Button>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <AlertDialog open={confirmRelease} onOpenChange={setConfirmRelease}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{releaseVerb} {number?.e164}?</AlertDialogTitle>
            <AlertDialogDescription>
              {bought
                ? "The number goes back to the carrier and stops taking or making calls. Its monthly rental stops, and you may not get the same number back."
                : `Calls on this number stop reaching your agents. The number stays with ${number ? connectionOwner(number) : "your provider"}, and you can add it again later.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={release} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {releaseVerb}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/* --------------------------- Header --------------------------- */

function Header({ n, saved }: { n: VoiceNumber; saved: VoiceNumber }) {
  // Health reflects what is live now, not unsaved edits.
  const issues = healthIssues(saved);
  return (
    <div className="pr-8">
      <SheetTitle className="font-mono text-[20px] tabular-nums tracking-tight">{n.e164}</SheetTitle>
      <SheetDescription className="mt-1 text-[12.5px]">
        {NUMBER_TYPE_LABEL[n.type]} · {n.city} · {VOICE_PROVIDERS[n.connection.provider].name} · Added {n.addedOn}{n.test ? " · Test line" : ""}
      </SheetDescription>
      {issues.length === 0 ? (
        <div className="mt-3"><HealthBadge tone="good" label="Healthy" /></div>
      ) : (
        <ul className="mt-3 space-y-2">
          {issues.map((i) => (
            <li key={i.label} className={cn("flex items-start gap-2 rounded-lg border px-3 py-2 text-[12px]", TONE_BADGE[i.tone])}>
              {i.tone === "muted" ? <Info className="mt-px h-3.5 w-3.5 shrink-0" /> : <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />}
              <span><span className="font-semibold">{i.label}.</span> <span className="text-foreground/80">{i.detail}</span></span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* --------------------------- Incoming --------------------------- */

function IncomingBlock({ r, patchIn }: { r: InboundRouting; patchIn: (p: Partial<InboundRouting>) => void }) {
  const agents = voiceAgentOptions();
  const agent = agentById(r.agentId);
  const forwardShown = (r.hours === "custom" && r.afterHours === "forward") || r.unavailable === "forward";

  return (
    <Block title="Incoming calls" icon={PhoneIncoming}>
      <Field label="Answered by" hint="One voice agent picks up every incoming call on this number.">
        <div className="flex items-center gap-2">
          <Select value={r.agentId ?? ""} onValueChange={(agentId) => patchIn({ agentId })}>
            <SelectTrigger className="h-9 flex-1 text-sm"><SelectValue placeholder="Pick a voice agent" /></SelectTrigger>
            <SelectContent>
              {agents.map((a) => (
                <SelectItem key={a.id} value={a.id} className="text-sm">
                  <span className="flex items-center gap-2">
                    <BotIcon className="h-3.5 w-3.5 text-ai" />
                    {a.name}
                    {a.status !== "live" && <span className="text-[11px] capitalize text-muted-foreground">({a.status})</span>}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {agent && (
            <Button asChild variant="outline" size="sm" className="h-9 gap-1.5 text-xs">
              <Link to="/agents/$id" params={{ id: agent.id }}>
                Open <ExternalLink className="h-3 w-3" />
              </Link>
            </Button>
          )}
        </div>
        {agent && agent.status !== "live" && (
          <p className="mt-1.5 flex items-start gap-1.5 text-[11.5px] text-warning">
            <AlertTriangle className="mt-px h-3 w-3 shrink-0" />
            This agent is {agent.status}. Until it is live, every call follows the "agent can't answer" rule below.
          </p>
        )}
      </Field>

      <Field label="Calls at once" hint={'Calls the agent can take on this number at the same time. Callers beyond this follow the "agent can\'t answer" rule.'}>
        <Input
          type="number"
          min={1}
          max={200}
          value={Number.isFinite(r.concurrentCalls) ? r.concurrentCalls : ""}
          onChange={(e) => patchIn({ concurrentCalls: e.target.valueAsNumber })}
          className="h-9 w-28 text-sm tabular-nums"
        />
      </Field>

      <Field label="Open hours">
        <Segmented<InboundRouting["hours"]>
          value={r.hours}
          onChange={(hours) => patchIn({ hours })}
          options={[
            { value: "always", label: "24x7" },
            { value: "custom", label: "Set hours" },
          ]}
        />
        {r.hours === "custom" && (
          <div className="mt-3 space-y-3 rounded-lg border border-border bg-secondary/20 p-3">
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((day) => {
                const on = r.days.includes(day.id);
                return (
                  <button
                    key={day.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => patchIn({ days: on ? r.days.filter((x) => x !== day.id) : [...r.days, day.id] })}
                    className={cn(
                      "h-8 w-11 rounded-md border text-[12px] font-medium transition-colors",
                      on ? "border-foreground bg-foreground text-background" : "border-border bg-background text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {day.short}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
              <Input type="time" value={r.open} onChange={(e) => patchIn({ open: e.target.value })} className="h-9 w-32 text-sm" aria-label="Opens at" />
              to
              <Input type="time" value={r.close} onChange={(e) => patchIn({ close: e.target.value })} className="h-9 w-32 text-sm" aria-label="Closes at" />
              <span className="text-[11.5px]">IST (UTC+5:30)</span>
            </div>
          </div>
        )}
      </Field>

      {r.hours === "custom" && (
        <Field label="Outside hours">
          <ChoiceList<AfterHoursAction>
            value={r.afterHours}
            onChange={(afterHours) => patchIn({ afterHours })}
            options={(["voicemail", "message", "forward"] as const).map((v) => ({ value: v, label: AFTER_HOURS_LABEL[v] }))}
          />
          {r.afterHours === "message" && (
            <Textarea
              value={r.afterHoursMessage}
              onChange={(e) => patchIn({ afterHoursMessage: e.target.value })}
              rows={3}
              className="mt-2 text-sm"
              placeholder="What callers hear before the call ends"
            />
          )}
        </Field>
      )}

      <Field label="When the agent can't answer" hint="Applies when every line is busy, or the agent is not live.">
        <ChoiceList<UnavailableAction>
          value={r.unavailable}
          onChange={(unavailable) => patchIn({ unavailable })}
          options={(["queue", "voicemail", "forward"] as const).map((v) => ({ value: v, label: UNAVAILABLE_LABEL[v] }))}
        />
        {r.unavailable === "queue" && (
          <div className="mt-2 flex items-center gap-2 text-[12.5px] text-muted-foreground">
            Wait up to
            <Input
              type="number"
              min={10}
              max={600}
              value={Number.isFinite(r.maxWaitSec) ? r.maxWaitSec : ""}
              onChange={(e) => patchIn({ maxWaitSec: e.target.valueAsNumber })}
              className="h-8 w-20 text-sm tabular-nums"
              aria-label="Longest queue wait in seconds"
            />
            seconds, then take a voicemail.
          </div>
        )}
      </Field>

      {forwardShown && (
        <Field label="Forward to" hint="Your team's phone number or contact centre. Used by every rule set to forward.">
          <Input
            value={r.forwardTo}
            onChange={(e) => patchIn({ forwardTo: e.target.value })}
            placeholder="+91 20 6650 1000"
            className="h-9 font-mono text-sm"
          />
        </Field>
      )}
    </Block>
  );
}

/* --------------------------- Outgoing --------------------------- */

function OutgoingBlock({ n }: { n: VoiceNumber }) {
  const callers = agentsCallingFrom(n.id);
  const rate = pickupRate(n.stats);
  return (
    <Block title="Outgoing calls" icon={PhoneOutgoing}>
      <div className="grid grid-cols-2 gap-3">
        <Readout label="Caller ID customers see" value={n.e164} mono />
        <div className="rounded-lg border border-border bg-card px-3 py-2.5">
          <p className="text-[11px] text-muted-foreground">Caller ID reputation</p>
          <div className="mt-1 flex items-center gap-2">
            <HealthBadge
              tone={n.reputation === "good" ? "good" : n.reputation === "at_risk" ? "warn" : "bad"}
              label={REPUTATION_LABEL[n.reputation]}
            />
            {rate !== undefined && <span className="text-[11.5px] tabular-nums text-muted-foreground">{pct(rate)} picked up</span>}
          </div>
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-[12px] font-medium">Agents calling from this number</p>
        {callers.length === 0 ? (
          <p className="text-[12px] text-muted-foreground">No voice agent uses this number as its caller ID yet.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {callers.map((a) => (
              <Link
                key={a.id}
                to="/agents/$id"
                params={{ id: a.id }}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 py-1 text-[12px] font-medium text-foreground hover:bg-accent"
              >
                <BotIcon className="h-3.5 w-3.5 text-ai" /> {a.name}
                {a.status !== "live" && <span className="text-[11px] capitalize text-muted-foreground">({a.status})</span>}
              </Link>
            ))}
          </div>
        )}
      </div>
    </Block>
  );
}

/* --------------------------- Usage --------------------------- */

function UsageBlock({ n }: { n: VoiceNumber }) {
  const s = n.stats;
  const max = Math.max(1, ...s.daily);
  const rate = answerRate(s);
  const pick = pickupRate(s);
  return (
    <Block title="Last 7 days">
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="flex h-16 items-end gap-1.5" aria-label="Calls per day, last 7 days">
          {s.daily.map((v, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-1">
              <div
                className="w-full rounded-sm bg-foreground/70"
                style={{ height: `${Math.max(2, Math.round((v / max) * 52))}px` }}
                title={`${v.toLocaleString()} calls`}
              />
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
          <span>7 days ago</span><span>Today</span>
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-x-4 gap-y-3 text-[12px]">
          {takesIncoming(n) && (
            <>
              <Metric label="Incoming" value={s.inbound.toLocaleString()} />
              <Metric label="Answered by agent" value={pct(rate)} />
              <Metric label="Missed in hours" value={s.missed.toLocaleString()} />
              <Metric label="Outside hours" value={s.afterHours.toLocaleString()} />
            </>
          )}
          {makesOutgoing(n) && (
            <>
              <Metric label="Outgoing" value={s.outbound.toLocaleString()} />
              <Metric label="Picked up" value={pct(pick)} />
            </>
          )}
          <Metric label="Talk time" value={`${s.minutes.toLocaleString()} min`} />
        </dl>
      </div>
    </Block>
  );
}

/* --------------------------- Connection --------------------------- */

/** Who the number stays with when it is removed from Pi Commerce. */
function connectionOwner(n: VoiceNumber): string {
  const c = n.connection;
  const account = getProviderAccount(c.accountId);
  if (c.provider === "sip") return account?.trunk?.carrier && account.trunk.carrier !== "Other" ? account.trunk.carrier : "your carrier";
  return account ? account.name : `your ${VOICE_PROVIDERS[c.provider].name} account`;
}

/**
 * Where the number comes from: the provider, the telephony account it lives in
 * (Pi Commerce's own account or one of yours), the rental and who bills it.
 * SIP numbers also show their trunk and the address to send incoming calls to.
 */
function ConnectionBlock({ n }: { n: VoiceNumber }) {
  const c = n.connection;
  const info = VOICE_PROVIDERS[c.provider];
  const onPi = isPiAccount(c);
  const account = getProviderAccount(c.accountId);
  const trunk = account?.trunk;

  if (c.provider !== "sip") {
    const billedBy = onPi ? "Pi Commerce" : info.name;
    return (
      <Block title="Connection" icon={Plug}>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex min-w-0 items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2.5">
            <ProviderMark provider={c.provider} small />
            <div className="min-w-0">
              <p className="text-[11px] text-muted-foreground">Provider</p>
              <p className="truncate text-[13px] font-medium">{info.name}</p>
            </div>
          </div>
          <Readout label="Account" value={onPi ? "Pi Commerce" : account?.name ?? "Disconnected"} />
          <Readout label="Rental" value={c.rental ? formatRental(c.rental) : "None from Pi Commerce"} />
          <Readout label="Billed by" value={billedBy} />
        </div>
        <p className="text-[11.5px] text-muted-foreground">
          {onPi
            ? `Bought on Pi Commerce's ${info.name} account and billed on your Pi Commerce invoice, with calls charged per minute. Releasing the number stops the rental.`
            : `${c.rental ? "Bought in" : "Imported from"} ${account?.name ?? `your ${info.name} account`}. ${info.setup} ${info.name} bills the number and its call minutes.`}
        </p>
      </Block>
    );
  }

  const uri = inboundSipUri(n.e164);
  const copy = () => {
    void navigator.clipboard?.writeText(uri).then(
      () => toast.success("SIP address copied"),
      () => toast.error("Couldn't copy. Select the address and copy it instead."),
    );
  };
  return (
    <Block title="SIP trunk" icon={Server}>
      <div className="grid grid-cols-2 gap-3">
        <Readout label="Trunk" value={account?.name ?? "Disconnected"} />
        <Readout label="Carrier" value={trunk?.carrier ?? "-"} />
        <Readout
          label="Authentication"
          value={trunk ? (trunk.auth === "credentials" && trunk.username ? `${SIP_AUTH_LABEL[trunk.auth]} (${trunk.username})` : SIP_AUTH_LABEL[trunk.auth]) : "-"}
        />
        <Readout label="Transport" value={trunk ? SIP_TRANSPORT_LABEL[trunk.transport] : "-"} />
        {makesOutgoing(n) && (
          <div className="col-span-2">
            <Readout label="Outgoing calls go to" value={trunk?.terminationUri ?? "Not set"} mono />
          </div>
        )}
      </div>
      <div>
        <p className="mb-1.5 text-[12px] font-medium">Send incoming calls to</p>
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-md border border-border bg-secondary/40 px-3 py-2 font-mono text-[12px]">{uri}</code>
          <Button variant="outline" size="sm" onClick={copy} className="h-9 gap-1.5 text-xs"><Copy className="h-3.5 w-3.5" /> Copy</Button>
        </div>
        <p className="mt-1.5 text-[11.5px] text-muted-foreground">
          Point this number's incoming route on your trunk at this address. Your carrier bills the number and its call minutes.
          {trunk?.auth === "ip" && <> Allow <span className="font-mono text-foreground">{PI_SIP_IPS.join(", ")}</span> on the trunk.</>}
        </p>
      </div>
    </Block>
  );
}

/* --------------------------- Primitives --------------------------- */

function Block({ title, icon: Icon, children }: { title: string; icon?: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h3 className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
        {Icon && <Icon className="h-3.5 w-3.5" />} {title}
      </h3>
      {children}
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1.5 block text-[12.5px] font-medium">{label}</label>
      {children}
      {hint && <p className="mt-1.5 text-[11.5px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Readout({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-card px-3 py-2.5">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={cn("mt-0.5 truncate text-[13px] font-medium", mono && "font-mono tabular-nums")} title={value}>{value}</p>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-[13px] font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon?: React.ComponentType<{ className?: string }> }[];
}) {
  return (
    <div className="inline-flex items-center gap-1 rounded-lg bg-secondary/60 p-1" role="radiogroup">
      {options.map((o) => {
        const active = o.value === value;
        const OIcon = o.icon;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] transition-colors",
              active ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {OIcon && <OIcon className="h-3.5 w-3.5" />} {o.label}
          </button>
        );
      })}
    </div>
  );
}

function ChoiceList<T extends string>({ value, onChange, options }: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="space-y-1.5" role="radiogroup">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-[12.5px] transition-colors",
              active ? "border-foreground/40 bg-accent font-medium text-foreground" : "border-border text-muted-foreground hover:bg-accent/50 hover:text-foreground",
            )}
          >
            <span className={cn("grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full border", active ? "border-foreground" : "border-muted-foreground/50")}>
              {active && <span className="h-1.5 w-1.5 rounded-full bg-foreground" />}
            </span>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
