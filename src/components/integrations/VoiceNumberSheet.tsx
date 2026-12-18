import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  AlertTriangle, Bot as BotIcon, ChevronDown, ChevronRight, ExternalLink, GitBranch, Info, PhoneCall, PhoneForwarded, PhoneIncoming, PhoneOutgoing,
  ShieldAlert, Trash2, Users,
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
  NUMBER_TYPE_LABEL, OUTSIDE_LABEL, PROVIDERS, RENEWAL_GRACE_DAYS, REPUTATION_LABEL, WEEKDAYS, agentById, agentsCallingFrom, answerRate,
  capabilities, compactE164, connectionSummary, formatDays, formatInr, healthIssues, makesOutgoing, pct, sourceLabel, takesIncoming, voiceAgentOptions,
  type AnswerMode, type NumberAnswer, type OutsideHours, type VoiceConnection, type VoiceNumber, type VoiceNumberUse,
} from "@/lib/voice-numbers";
import {
  getVoiceConnection, numberBlockers, removeVoiceNumber, savePool, updateVoiceNumber, useFlows, usePools,
} from "@/lib/voice-store";
import {
  Block, CapabilityBadges, ConnectionMark, CopyBox, Field, HealthBadge, Note, PhaseTag, Readout, Segmented, TONE_BADGE,
} from "@/components/integrations/VoiceParts";

const PHONE_RE = /^\+\d[\d\s-]{7,17}$/;

/** The Diversion header a private-trunk SBC sends so Pi Commerce knows which number was dialed. */
export function diversionHeader(n: VoiceNumber, conn?: VoiceConnection): string {
  return `Diversion: <sip:${compactE164(n.e164)}@${conn?.sip?.sbcIps[0] ?? "<your SBC IP>"}>;reason=unconditional`;
}

function validate(d: VoiceNumber): string | undefined {
  if (!d.label.trim()) return "Give the number a name.";
  if (!takesIncoming(d)) return undefined;
  const a = d.answer;
  if (a.backup && !PHONE_RE.test((a.backupNumber ?? "").trim())) return "Enter the backup number with its country code.";
  if (a.mode === "agent") {
    if (!a.agentId) return "Pick the agent that answers.";
    if (a.teamFirst !== "never" && !PHONE_RE.test((a.teamNumber ?? "").trim())) return "Enter your team's number with its country code.";
    if (a.hours === "custom" && (a.days.length === 0 || a.open >= a.close)) return "Pick open days, and a closing time after the opening time.";
    if (a.hours === "custom" && a.outside === "forward" && !PHONE_RE.test((a.forwardTo ?? "").trim())) return "Enter the outside-hours forwarding number.";
  }
  if (a.mode === "flow" && !a.flowId) return "Pick a call flow.";
  if (a.mode === "forward" && !PHONE_RE.test((a.forwardTo ?? "").trim())) return "Enter the number to forward to, with its country code.";
  return undefined;
}

/**
 * One number, as the routing hub: what answers it (an AI agent with open
 * hours, team-first ringing and an outside-hours rule; a call flow; or a
 * forward), a backup-mode kill switch, outgoing use (pools, caller ID health,
 * agents calling from it), 7-day usage, and where it comes from. Edits are
 * held in a draft until Save. Release is blocked while something uses it.
 */
export function VoiceNumberSheet({ number, onClose, onOpenConnection, onTest }: {
  number: VoiceNumber | undefined;
  onClose: () => void;
  onOpenConnection: (id: string) => void;
  onTest: (id: string) => void;
}) {
  const [draft, setDraft] = useState<VoiceNumber | undefined>(number);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { setDraft(number); }, [number?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const d = draft && number && draft.id === number.id ? draft : number;
  const conn = getVoiceConnection(number?.connectionId);
  const caps = d ? capabilities(d, conn) : undefined;
  const patch = (p: Partial<VoiceNumber>) => setDraft((c) => (c ? { ...c, ...p } : c));
  const patchA = (p: Partial<NumberAnswer>) => setDraft((c) => (c ? { ...c, answer: { ...c.answer, ...p } } : c));

  const save = () => {
    if (!d) return;
    const err = validate(d);
    if (err) { toast.error("Can't save yet", { description: err }); return; }
    updateVoiceNumber(d.id, { label: d.label.trim(), use: d.use, answer: d.answer });
    toast.success("Number updated", { description: `${d.e164} · ${d.label.trim()}` });
    onClose();
  };

  const rented = !!number?.rental;
  const blockers = number ? numberBlockers(number.id) : [];

  const release = () => {
    if (!number) return;
    removeVoiceNumber(number.id);
    toast.success(rented ? "Number released" : "Number removed", { description: number.e164 });
    setConfirm(false);
    onClose();
  };

  return (
    <>
      <Sheet open={!!number} onOpenChange={(v) => { if (!v) onClose(); }}>
        <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-[620px]">
          {d && caps && (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                <Header n={d} saved={number!} conn={conn} onTest={() => onTest(d.id)} />

                <div className="mt-6 space-y-7">
                  <Block title="Number">
                    <Field label="Name"><Input value={d.label} onChange={(e) => patch({ label: e.target.value })} className="h-9 text-sm" /></Field>
                    <Field label="Use">
                      <Segmented<VoiceNumberUse>
                        value={d.use}
                        onChange={(use) => patch({ use })}
                        options={[
                          ...(caps.incoming ? [{ value: "inbound" as const, label: "Incoming", icon: PhoneIncoming }] : []),
                          ...(caps.outgoing ? [{ value: "outbound" as const, label: "Outgoing", icon: PhoneOutgoing }] : []),
                          ...(caps.incoming && caps.outgoing ? [{ value: "both" as const, label: "Both" }] : []),
                        ]}
                      />
                    </Field>
                  </Block>

                  {takesIncoming(d) && <AnswerBlock key={d.id} n={d} conn={conn} patchA={patchA} transfer={caps.transfer} />}
                  {makesOutgoing(d) && <OutgoingBlock n={d} />}
                  <UsageBlock n={number!} />
                  <SourceBlock n={d} conn={conn} onOpen={() => conn && onOpenConnection(conn.id)} />
                </div>
              </div>

              <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border bg-background px-6 py-3">
                <Button variant="ghost" size="sm" onClick={() => setConfirm(true)} className="h-8 gap-1.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive">
                  <Trash2 className="h-3.5 w-3.5" /> {rented ? "Release number" : "Remove number"}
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

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{blockers.length ? `${number?.e164} is still in use` : `${rented ? "Release" : "Remove"} ${number?.e164}?`}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div>
                {blockers.length ? (
                  <>
                    <p>Stop using it in these places first, so no calls fail:</p>
                    <ul className="mt-2 list-disc pl-5">{blockers.map((b) => <li key={b}>{b}</li>)}</ul>
                  </>
                ) : rented ? (
                  <p>The number goes back to the carrier and stops taking or making calls. Its monthly rent stops, and you may not get it back.</p>
                ) : (
                  <p>Pi Commerce stops answering and calling from this number. It stays with {conn ? sourceLabel(number!, conn) : "your provider"}, and you can add it again later.</p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{blockers.length ? "OK" : "Keep it"}</AlertDialogCancel>
            {!blockers.length && (
              <AlertDialogAction onClick={release} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">{rented ? "Release" : "Remove"}</AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Header({ n, saved, conn, onTest }: { n: VoiceNumber; saved: VoiceNumber; conn?: VoiceConnection; onTest: () => void }) {
  const flows = useFlows();
  const flowLive = saved.answer.mode === "flow" ? flows.find((f) => f.id === saved.answer.flowId)?.status === "live" : undefined;
  const issues = healthIssues(saved, conn, flowLive);
  return (
    <div className="pr-8">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <SheetTitle className="font-mono text-[20px] tabular-nums tracking-tight">{n.e164}</SheetTitle>
          <SheetDescription className="mt-1 text-[12.5px]">
            {NUMBER_TYPE_LABEL[n.type]} · {n.city} · {sourceLabel(n, conn)} · Added {n.addedOn}{n.test ? " · Test line" : ""}
          </SheetDescription>
        </div>
        {takesIncoming(n) && (
          <Button variant="outline" size="sm" onClick={onTest} className="h-8 shrink-0 gap-1.5 text-xs"><PhoneCall className="h-3.5 w-3.5" /> Test call</Button>
        )}
      </div>
      <div className="mt-2"><CapabilityBadges caps={capabilities(n, conn)} /></div>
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

/* ------------------------------ When someone calls ------------------------------ */

function AnswerBlock({ n, conn, patchA, transfer }: { n: VoiceNumber; conn?: VoiceConnection; patchA: (p: Partial<NumberAnswer>) => void; transfer: boolean }) {
  const a = n.answer;
  const flows = useFlows();
  const agent = agentById(a.agentId);
  const flow = flows.find((f) => f.id === a.flowId);
  const [more, setMore] = useState(a.teamFirst !== "never" || a.hours === "custom" || a.backup);
  const handlingSummary = [
    a.mode === "agent" ? (a.hours === "always" ? "Open 24x7" : `Open ${formatDays(a.days)}, ${a.open} to ${a.close}`) : null,
    a.mode === "agent" ? (a.teamFirst === "never" ? "Agent answers first" : "Your team rings first") : null,
    a.backup ? `Backup on: ${a.backupNumber || "no number yet"}` : "Backup off",
  ].filter(Boolean).join(" · ");
  return (
    <Block title="When someone calls" icon={PhoneIncoming}>
      <Segmented<AnswerMode>
        value={a.mode}
        onChange={(mode) => patchA({ mode })}
        options={[
          { value: "agent", label: "AI agent", icon: BotIcon },
          { value: "flow", label: "Call flow", icon: GitBranch },
          { value: "forward", label: "Forward", icon: PhoneForwarded },
          { value: "none", label: "Nothing yet" },
        ]}
      />

      {a.mode === "agent" && (
        <div className="space-y-5">
          <Field label="Answered by">
            <div className="flex items-center gap-2">
              <Select value={a.agentId ?? ""} onValueChange={(agentId) => patchA({ agentId })}>
                <SelectTrigger className="h-9 flex-1 text-sm"><SelectValue placeholder="Pick a voice agent" /></SelectTrigger>
                <SelectContent>
                  {voiceAgentOptions().map((x) => (
                    <SelectItem key={x.id} value={x.id} className="text-sm">
                      <span className="flex items-center gap-2"><BotIcon className="h-3.5 w-3.5 text-ai" />{x.name}{x.status !== "live" && <span className="text-[11px] capitalize text-muted-foreground">({x.status})</span>}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {agent && <Button asChild variant="outline" size="sm" className="h-9 gap-1.5 text-xs"><Link to="/agents/$id" params={{ id: agent.id }}>Open <ExternalLink className="h-3 w-3" /></Link></Button>}
              <PhaseTag phase="now" />
            </div>
          </Field>

        </div>
      )}

      {a.mode === "flow" && (
        <Field label="Call flow" hint="Menus, open hours, digit checks and transfers. Build and test flows in Inbound.">
          <div className="flex items-center gap-2">
            <Select value={a.flowId ?? ""} onValueChange={(flowId) => patchA({ flowId })}>
              <SelectTrigger className="h-9 flex-1 text-sm"><SelectValue placeholder="Pick a call flow" /></SelectTrigger>
              <SelectContent>{flows.map((f) => <SelectItem key={f.id} value={f.id} className="text-sm">{f.name}{f.status === "draft" ? " (draft)" : ""}</SelectItem>)}</SelectContent>
            </Select>
            {flow && <Button asChild variant="outline" size="sm" className="h-9 gap-1.5 text-xs"><Link to="/inbound/$id" params={{ id: flow.id }}>Open <ExternalLink className="h-3 w-3" /></Link></Button>}
            <PhaseTag phase="end" />
          </div>
          {flow?.status === "draft" && <p className="mt-1.5 text-[11.5px] text-warning">This flow is a draft. Publish it so the number starts using it.</p>}
        </Field>
      )}

      {a.mode === "forward" && (
        <Field label="Forward every call to" hint="A person's phone or your team's line. No agent is involved.">
          <div className="flex items-center gap-2">
            <Input value={a.forwardTo ?? ""} onChange={(e) => patchA({ forwardTo: e.target.value })} placeholder="+91 22 6140 9000" className="h-9 font-mono text-sm" />
            <PhaseTag phase="next" />
          </div>
        </Field>
      )}

      {a.mode === "none" && <Note icon={Info}>Calls to this number aren't answered. Pick an agent or a call flow.</Note>}

      <div className="rounded-xl border border-border">
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left">
          <span className="min-w-0">
            <span className="block text-[12.5px] font-medium">More call handling</span>
            <span className="block truncate text-[11.5px] text-muted-foreground">{handlingSummary}</span>
          </span>
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", more && "rotate-180")} />
        </button>
        {more && (
          <div className="space-y-5 border-t border-border p-3">
            {a.mode === "agent" && (
              <>
                  <div className="rounded-xl border border-border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="flex items-center gap-1.5 text-[12.5px] font-medium"><Users className="h-3.5 w-3.5 text-muted-foreground" /> Your team answers first</p>
                      <PhaseTag phase="next" />
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-muted-foreground">Ring your team's phone first. If nobody picks up, the agent answers.</p>
                    {transfer ? (
                      <div className="mt-3 space-y-3">
                        <Segmented<NumberAnswer["teamFirst"]>
                          value={a.teamFirst}
                          onChange={(teamFirst) => patchA({ teamFirst })}
                          options={[{ value: "never", label: "Never" }, { value: "hours", label: "In open hours" }, { value: "always", label: "Always" }]}
                        />
                        {a.teamFirst !== "never" && (
                          <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted-foreground">
                            Ring <Input value={a.teamNumber ?? ""} onChange={(e) => patchA({ teamNumber: e.target.value })} placeholder="+91 22 6140 9000" className="h-8 w-44 font-mono text-sm" />
                            for <Input type="number" min={10} max={60} value={a.ringSec} onChange={(e) => patchA({ ringSec: e.target.valueAsNumber })} className="h-8 w-16 text-sm tabular-nums" /> seconds
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="mt-2 text-[11.5px] text-warning">Not available on {conn ? connectionSummary(conn) : "this connection"}: it can't hand calls to a person.</p>
                    )}
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center gap-2"><p className="text-[12.5px] font-medium">Open hours</p><PhaseTag phase="next" /></div>
                    <Segmented<NumberAnswer["hours"]> value={a.hours} onChange={(hours) => patchA({ hours })} options={[{ value: "always", label: "24x7" }, { value: "custom", label: "Set hours" }]} />
                    {a.hours === "custom" && (
                      <div className="space-y-3 rounded-lg border border-border bg-secondary/20 p-3">
                        <div className="flex flex-wrap gap-1.5">
                          {WEEKDAYS.map((day) => {
                            const on = a.days.includes(day.id);
                            return (
                              <button key={day.id} type="button" aria-pressed={on} onClick={() => patchA({ days: on ? a.days.filter((x) => x !== day.id) : [...a.days, day.id] })}
                                className={cn("h-8 w-11 rounded-md border text-[12px] font-medium", on ? "border-foreground bg-foreground text-background" : "border-border bg-background text-muted-foreground")}>
                                {day.short}
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
                          <Input type="time" value={a.open} onChange={(e) => patchA({ open: e.target.value })} className="h-9 w-32 text-sm" aria-label="Opens at" /> to
                          <Input type="time" value={a.close} onChange={(e) => patchA({ close: e.target.value })} className="h-9 w-32 text-sm" aria-label="Closes at" />
                          <span className="text-[11.5px]">IST</span>
                        </div>
                        <Field label="Outside open hours">
                          <Select value={a.outside} onValueChange={(v) => patchA({ outside: v as OutsideHours })}>
                            <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                            <SelectContent>{(Object.keys(OUTSIDE_LABEL) as OutsideHours[]).map((k) => <SelectItem key={k} value={k} className="text-sm">{OUTSIDE_LABEL[k]}</SelectItem>)}</SelectContent>
                          </Select>
                          {a.outside === "message" && <Textarea value={a.outsideMessage} onChange={(e) => patchA({ outsideMessage: e.target.value })} rows={2} className="mt-2 text-sm" />}
                          {a.outside === "forward" && <Input value={a.forwardTo ?? ""} onChange={(e) => patchA({ forwardTo: e.target.value })} placeholder="+91 22 6140 9000" className="mt-2 h-9 font-mono text-sm" />}
                        </Field>
                      </div>
                    )}
                  </div>
              </>
            )}
            <div className={cn("rounded-xl border p-3", a.backup ? "border-warning/40 bg-warning/5" : "border-border")}>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[12.5px] font-medium"><ShieldAlert className="h-3.5 w-3.5 text-muted-foreground" /> Backup mode <PhaseTag phase="next" /></p>
                  <p className="mt-0.5 text-[11.5px] text-muted-foreground">If something goes wrong, send every call straight to a backup number, skipping the agent and flow.</p>
                </div>
                <button type="button" role="switch" aria-checked={a.backup} onClick={() => patchA({ backup: !a.backup })}
                  className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors", a.backup ? "bg-warning" : "bg-muted-foreground/30")}>
                  <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all", a.backup ? "left-[18px]" : "left-0.5")} />
                </button>
              </div>
              {a.backup && <Input value={a.backupNumber ?? ""} onChange={(e) => patchA({ backupNumber: e.target.value })} placeholder="+91 22 6140 9000" className="mt-3 h-9 font-mono text-sm" />}
            </div>
          </div>
        )}
      </div>

      {conn?.kind === "private_sip" && (
        <div className="space-y-3">
          <CopyBox label="Your SBC sends" value={diversionHeader(n, conn)} hint="On every call for this number. Pi Commerce reads the dialed number from Diversion." />
          <Note icon={Info}>On this private trunk, calls Pi Commerce can't take are rejected before answering and your IVR sends them to {conn.failover.label} ({conn.failover.target}).</Note>
        </div>
      )}
    </Block>
  );
}

/* ------------------------------ Outgoing ------------------------------ */

function OutgoingBlock({ n }: { n: VoiceNumber }) {
  const pools = usePools();
  const callers = agentsCallingFrom(n.id);
  return (
    <Block title="Outgoing calls" icon={PhoneOutgoing}>
      <div className="grid grid-cols-2 gap-3">
        <Readout label="Caller ID customers see" value={n.e164} mono />
        <div className="rounded-lg border border-border bg-card px-3 py-2.5">
          <p className="text-[11px] text-muted-foreground">Spam reputation</p>
          <div className="mt-1"><HealthBadge tone={n.reputation === "good" ? "good" : n.reputation === "at_risk" ? "warn" : "bad"} label={REPUTATION_LABEL[n.reputation]} /></div>
        </div>
      </div>
      <div>
        <div className="mb-1.5 flex items-center gap-2"><p className="text-[12px] font-medium">Pools</p><PhaseTag phase="end" /></div>
        <div className="flex flex-wrap gap-1.5">
          {pools.map((p) => {
            const on = p.numberIds.includes(n.id);
            return (
              <button key={p.id} type="button" onClick={() => { savePool({ ...p, numberIds: on ? p.numberIds.filter((x) => x !== n.id) : [...p.numberIds, n.id] }); toast.success(on ? `Removed from ${p.name}` : `Added to ${p.name}`); }}
                className={cn("rounded-full border px-2.5 py-1 text-[12px]", on ? "border-foreground/40 bg-accent font-medium" : "border-dashed border-border text-muted-foreground hover:text-foreground")}>
                {on ? "✓ " : "+ "}{p.name}
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-[11.5px] text-muted-foreground">Campaigns dialing from a pool take turns between its numbers and skip any flagged as spam.</p>
      </div>
      <div>
        <p className="mb-1.5 text-[12px] font-medium">Agents calling from this number</p>
        {callers.length === 0 ? <p className="text-[12px] text-muted-foreground">None yet.</p> : (
          <div className="flex flex-wrap gap-1.5">
            {callers.map((x) => (
              <Link key={x.id} to="/agents/$id" params={{ id: x.id }} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 py-1 text-[12px] font-medium hover:bg-accent">
                <BotIcon className="h-3.5 w-3.5 text-ai" /> {x.name}
              </Link>
            ))}
          </div>
        )}
      </div>
    </Block>
  );
}

/* ------------------------------ Usage ------------------------------ */

function UsageBlock({ n }: { n: VoiceNumber }) {
  const s = n.stats;
  const max = Math.max(1, ...s.daily);
  return (
    <Block title="Last 7 days">
      <div className="rounded-lg border border-border bg-card p-4">
        <div className="flex h-16 items-end gap-1.5" aria-label="Calls per day, last 7 days">
          {s.daily.map((v, i) => (
            <div key={i} className="flex flex-1 flex-col items-center"><div className="w-full rounded-sm bg-foreground/70" style={{ height: `${Math.max(2, Math.round((v / max) * 52))}px` }} title={`${v.toLocaleString()} calls`} /></div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-muted-foreground"><span>7 days ago</span><span>Today</span></div>
        <dl className="mt-4 grid grid-cols-3 gap-x-4 gap-y-3 text-[12px]">
          {takesIncoming(n) && (
            <>
              <Metric label="Incoming" value={s.inbound.toLocaleString()} />
              <Metric label="Handled without a person" value={pct(answerRate(s))} />
              <Metric label="To a person or fallback" value={s.failedOver.toLocaleString()} />
            </>
          )}
          {makesOutgoing(n) && <Metric label="Outgoing connected" value={s.outbound.toLocaleString()} />}
          <Metric label="Talk time" value={`${s.minutes.toLocaleString()} min`} />
        </dl>
      </div>
    </Block>
  );
}

/* ------------------------------ Source ------------------------------ */

function SourceBlock({ n, conn, onOpen }: { n: VoiceNumber; conn?: VoiceConnection; onOpen: () => void }) {
  if (!conn) return null;
  return (
    <Block title="Where it comes from">
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 text-left transition-colors hover:bg-accent/40">
        <ConnectionMark conn={conn} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium">{conn.name}</p>
          <p className="truncate text-[11.5px] text-muted-foreground">{connectionSummary(conn)}</p>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>
      {n.rental && (
        <div className="grid grid-cols-2 gap-3">
          <Readout label="Monthly rent" value={`${formatInr(n.rental.amountInr)} on your Pi Commerce invoice`} wrap />
          <Readout label="Renews on" value={`${n.rental.renewsOn} (${RENEWAL_GRACE_DAYS}-day grace if it fails)`} wrap />
        </div>
      )}
      {conn.kind === "provider" && conn.account && (
        <p className="text-[11.5px] text-muted-foreground">
          The number stays in your {PROVIDERS[conn.account.provider].name} account, which bills it and its minutes. {conn.account.setupDone ? "Its calls point at Pi Commerce." : "Finish the setup steps on the connection so its calls reach Pi Commerce."}
        </p>
      )}
      {conn.kind === "sip" && conn.trunk && (
        <p className="text-[11.5px] text-muted-foreground">The number stays with {conn.trunk.carrier}, which bills it and its minutes. Pi Commerce charges for agent minutes only.</p>
      )}
      {conn.kind === "private_sip" && conn.platform?.sipIp && (
        <CopyBox label="Your SBC sends calls to" value={`sip:${conn.platform.dnis}@${conn.platform.sipIp}:5061`} />
      )}
    </Block>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-[11px] text-muted-foreground">{label}</dt><dd className="mt-0.5 text-[13px] font-semibold tabular-nums">{value}</dd></div>;
}
