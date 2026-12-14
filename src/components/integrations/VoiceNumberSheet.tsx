import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  AlertTriangle, Bot as BotIcon, ChevronRight, ExternalLink, Info, PhoneIncoming, PhoneOutgoing, Server, Trash2, Undo2,
} from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  NUMBER_TYPE_LABEL, REPUTATION_LABEL, agentById, agentsCallingFrom, answerRate, compactE164, connectionSummary,
  healthIssues, makesOutgoing, pct, takesIncoming, voiceAgentOptions,
  type VoiceConnection, type VoiceNumber, type VoiceNumberUse,
} from "@/lib/voice-numbers";
import { getVoiceConnection, removeVoiceNumber, updateVoiceNumber } from "@/lib/voice-store";
import {
  Block, ConnectionMark, ConnectionStatusBadge, CopyBox, Field, HealthBadge, Note, Readout, Segmented, TONE_BADGE,
} from "@/components/integrations/VoiceParts";

/** The Diversion header your SBC sends so Pi Commerce knows which number was dialed. */
export function diversionHeader(n: VoiceNumber, conn?: VoiceConnection): string {
  const host = conn?.sip?.sbcIps[0] ?? "<your SBC IP>";
  return `Diversion: <sip:${compactE164(n.e164)}@${host}>;reason=unconditional`;
}

/**
 * One number: its name and use, the agent its incoming calls are mapped to,
 * the header your SBC sends for it, what happens when the agent can't take a
 * call (Pi Commerce rejects it and your IVR fails over), caller ID health for
 * your dialer, 7-day usage, and the trunk it uses. Edits are held in a draft
 * until Save.
 */
export function VoiceNumberSheet({ number, onClose, onOpenConnection }: {
  number: VoiceNumber | undefined;
  onClose: () => void;
  onOpenConnection: (id: string) => void;
}) {
  const [draft, setDraft] = useState<VoiceNumber | undefined>(number);
  const [confirmRemove, setConfirmRemove] = useState(false);

  // Reset the draft whenever a different number is opened.
  useEffect(() => { setDraft(number); }, [number?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = !!number;
  const d = draft && number && draft.id === number.id ? draft : number;
  const conn = getVoiceConnection(number?.connectionId);

  const patch = (p: Partial<VoiceNumber>) => setDraft((cur) => (cur ? { ...cur, ...p } : cur));

  const save = () => {
    if (!d || !number) return;
    if (!d.label.trim()) { toast.error("Can't save yet", { description: "Give the number a name." }); return; }
    if (takesIncoming(d) && !d.agentId) { toast.error("Can't save yet", { description: "Pick the agent that answers incoming calls." }); return; }
    updateVoiceNumber(d.id, { label: d.label.trim(), use: d.use, agentId: d.agentId });
    toast.success("Number updated", { description: `${d.e164} · ${d.label.trim()}` });
    onClose();
  };

  const remove = () => {
    if (!number) return;
    removeVoiceNumber(number.id);
    toast.success("Number removed", { description: `${number.e164}. Make sure your IVR stops sending its calls.` });
    setConfirmRemove(false);
    onClose();
  };

  return (
    <>
      <Sheet open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
        <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-[600px]">
          {d && (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                <Header n={d} saved={number!} conn={conn} />

                <div className="mt-6 space-y-7">
                  <Block title="Number">
                    <Field label="Name" hint="Shown across Pi Commerce so your team knows what this line is for.">
                      <Input value={d.label} onChange={(e) => patch({ label: e.target.value })} className="h-9 text-sm" />
                    </Field>
                    <Field label="Use" hint="Incoming: your IVR sends this helpline's calls to an agent. Outgoing: your dialer calls customers from it.">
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

                  {takesIncoming(d) && <IncomingBlock n={d} conn={conn} onAgent={(agentId) => patch({ agentId })} />}
                  {makesOutgoing(d) && <OutgoingBlock n={d} />}
                  <UsageBlock n={number!} />
                  {conn && <TrunkBlock conn={conn} onOpen={() => onOpenConnection(conn.id)} />}
                </div>
              </div>

              <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border bg-background px-6 py-3">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmRemove(true)}
                  className="h-8 gap-1.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove number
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

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {number?.e164}?</AlertDialogTitle>
            <AlertDialogDescription>
              Pi Commerce stops answering this number. Calls your IVR still sends for it are rejected with 403 and fail over
              to your fallback queue, so stop sending them first. The number stays with your carrier, and you can add it again later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={remove} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Header({ n, saved, conn }: { n: VoiceNumber; saved: VoiceNumber; conn?: VoiceConnection }) {
  // Health reflects what is live now, not unsaved edits.
  const issues = healthIssues(saved, conn);
  return (
    <div className="pr-8">
      <SheetTitle className="font-mono text-[20px] tabular-nums tracking-tight">{n.e164}</SheetTitle>
      <SheetDescription className="mt-1 text-[12.5px]">
        {NUMBER_TYPE_LABEL[n.type]} · {n.city} · {conn?.name ?? "No trunk"} · Added {n.addedOn}{n.test ? " · Test line" : ""}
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

function IncomingBlock({ n, conn, onAgent }: { n: VoiceNumber; conn?: VoiceConnection; onAgent: (id: string) => void }) {
  const agents = voiceAgentOptions();
  const agent = agentById(n.agentId);
  return (
    <Block title="Incoming calls" icon={PhoneIncoming}>
      <Field label="Answered by" hint="Pi Commerce matches the number your caller dialed to this agent.">
        <div className="flex items-center gap-2">
          <Select value={n.agentId ?? ""} onValueChange={onAgent}>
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
            This agent is {agent.status}. Until it is live, Pi Commerce rejects this number's calls with 503 and your IVR fails them over.
          </p>
        )}
      </Field>

      <CopyBox
        label="Your SBC sends"
        value={diversionHeader(n, conn)}
        hint="On every call for this number, with the caller's number in From. Pi Commerce reads the dialed number from Diversion."
      />

      <div className="rounded-lg border border-border bg-card px-3 py-2.5">
        <p className="flex items-center gap-1.5 text-[12px] font-medium"><Undo2 className="h-3.5 w-3.5 text-muted-foreground" /> When the agent can't take a call</p>
        <p className="mt-1 text-[11.5px] text-muted-foreground">
          Pi Commerce rejects it before answering (503 if the agent isn't live, 500 if it has no free capacity), so callers never hear dead air.
          Your IVR then sends the call to {conn ? <span className="font-medium text-foreground">{conn.failover.label} ({conn.failover.target})</span> : "your fallback queue"}.
        </p>
      </div>
      <Note icon={Info}>
        Your IVR decides which calls come here, and when. For example, send calls only in business hours, and keep the rest on your own menu.
      </Note>
    </Block>
  );
}

function OutgoingBlock({ n }: { n: VoiceNumber }) {
  const callers = agentsCallingFrom(n.id);
  return (
    <Block title="Outgoing calls" icon={PhoneOutgoing}>
      <div className="grid grid-cols-2 gap-3">
        <Readout label="Caller ID your dialer shows" value={n.e164} mono />
        <div className="rounded-lg border border-border bg-card px-3 py-2.5">
          <p className="text-[11px] text-muted-foreground">Caller ID reputation</p>
          <div className="mt-1">
            <HealthBadge
              tone={n.reputation === "good" ? "good" : n.reputation === "at_risk" ? "warn" : "bad"}
              label={REPUTATION_LABEL[n.reputation]}
            />
          </div>
        </div>
      </div>
      <p className="text-[11.5px] text-muted-foreground">
        Your dialer calls customers from this number. When one answers, it connects them to Pi Commerce with the call's reference in the User-to-User header.
      </p>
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

function UsageBlock({ n }: { n: VoiceNumber }) {
  const s = n.stats;
  const max = Math.max(1, ...s.daily);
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
              <Metric label="Answered by agent" value={pct(answerRate(s))} />
              <Metric label="Failed over" value={s.failedOver.toLocaleString()} />
            </>
          )}
          {makesOutgoing(n) && <Metric label="Outgoing connected" value={s.outbound.toLocaleString()} />}
          <Metric label="Talk time" value={`${s.minutes.toLocaleString()} min`} />
        </dl>
      </div>
    </Block>
  );
}

function TrunkBlock({ conn, onOpen }: { conn: VoiceConnection; onOpen: () => void }) {
  return (
    <Block title="Trunk" icon={Server}>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 text-left transition-colors hover:bg-accent/40"
      >
        <ConnectionMark kind={conn.kind} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium">{conn.name}</p>
          <p className="truncate text-[11.5px] text-muted-foreground">{connectionSummary(conn)}</p>
        </div>
        <ConnectionStatusBadge c={conn} />
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>
      {conn.platform?.sipIp && conn.platform.dnis && (
        <CopyBox label="Your SBC sends calls to" value={`sip:${conn.platform.dnis}@${conn.platform.sipIp}:5061`} hint="SIP over UDP, from your allowlisted SBC IPs on port 5060." />
      )}
    </Block>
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
