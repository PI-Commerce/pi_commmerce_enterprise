import { useMemo, useState } from "react";
import { Bot as BotIcon, FlaskConical, GitBranch, PhoneIncoming, PhoneOutgoing, Smartphone, Undo2, Users, Voicemail } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  OUTCOME_LABEL, OUTCOME_TONE, agentById, callTimeLabel, fmtDuration,
  type VoiceCallRow, type VoiceNumber,
} from "@/lib/voice-numbers";
import { getFlow, getVoiceCalls, getVoiceConnection } from "@/lib/voice-store";
import { TONE_BADGE } from "@/components/integrations/VoiceParts";

type Direction = "all" | "in" | "out";
const APP = "__app";

/**
 * Channels -> Voice -> Calls. Recent calls on every number and app scenario,
 * newest first: answered by an agent, connected by your dialer, or rejected
 * before answering (with the SIP code) so your IVR or app took it.
 */
export function VoiceCallLog({ numbers }: { numbers: VoiceNumber[] }) {
  const [line, setLine] = useState("all");
  const [direction, setDirection] = useState<Direction>("all");
  const [showTests, setShowTests] = useState(true);

  const byId = useMemo(() => new Map(numbers.map((n) => [n.id, n])), [numbers]);
  const rows = useMemo(
    () => getVoiceCalls()
      .filter((c) => (line === "all" || (line === APP ? !!c.scenario : c.numberId === line)) && (direction === "all" || c.direction === direction) && (showTests || !c.test))
      .sort((a, b) => a.minutesAgo - b.minutesAgo),
    [line, direction, showTests],
  );

  return (
    <div className="h-full overflow-y-auto px-8 pb-6">
      <div className="pb-10">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[12px] text-muted-foreground">
            Last 48 hours · {rows.length} {rows.length === 1 ? "call" : "calls"}
          </p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setShowTests(!showTests)} className={cn("h-8 rounded-md border px-2.5 text-xs", showTests ? "border-foreground/40 bg-accent" : "border-border text-muted-foreground")}>
              {showTests ? "✓ " : ""}Test calls
            </button>
            <Select value={line} onValueChange={setLine}>
              <SelectTrigger className="h-8 w-[220px] text-xs" aria-label="Filter by number"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All numbers and apps</SelectItem>
                <SelectItem value={APP} className="text-xs">App and web calls</SelectItem>
                {numbers.map((n) => (
                  <SelectItem key={n.id} value={n.id} className="text-xs">{n.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={direction} onValueChange={(v) => setDirection(v as Direction)}>
              <SelectTrigger className="h-8 w-[140px] text-xs" aria-label="Filter by direction"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All calls</SelectItem>
                <SelectItem value="in" className="text-xs">Incoming</SelectItem>
                <SelectItem value="out" className="text-xs">Outgoing</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card/40 px-6 py-10 text-center text-[13px] text-muted-foreground">
            No calls match these filters.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-secondary/30 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-2.5 text-left font-medium">Time</th>
                  <th className="px-4 py-2.5 text-left font-medium">Customer</th>
                  <th className="px-4 py-2.5 text-left font-medium">Number or app</th>
                  <th className="px-4 py-2.5 text-left font-medium">Handled by</th>
                  <th className="px-4 py-2.5 text-left font-medium">Outcome</th>
                  <th className="px-4 py-2.5 text-right font-medium">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((c) => <CallRow key={c.id} c={c} n={c.numberId ? byId.get(c.numberId) : undefined} />)}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function CallRow({ c, n }: { c: VoiceCallRow; n?: VoiceNumber }) {
  const agent = agentById(c.agentId);
  const DirIcon = c.direction === "in" ? PhoneIncoming : PhoneOutgoing;
  const failover = n ? getVoiceConnection(n.connectionId)?.failover.label : c.scenario ? "In-app fallback" : undefined;
  return (
    <tr className="align-top">
      <td className="whitespace-nowrap px-4 py-3">
        <div className="flex items-center gap-2">
          <DirIcon className={cn("h-3.5 w-3.5 shrink-0", c.direction === "in" ? "text-ai" : "text-muted-foreground")} />
          <span className="text-[12.5px] text-foreground">{callTimeLabel(c.minutesAgo)}</span>
        </div>
        <p className="mt-0.5 flex items-center gap-1 pl-[22px] text-[11px] text-muted-foreground">
          {c.direction === "in" ? "Incoming" : "Outgoing"}
          {c.test && <span className="inline-flex items-center gap-0.5 rounded-full border border-border bg-secondary px-1.5 text-[10px] font-medium"><FlaskConical className="h-2.5 w-2.5" /> Test</span>}
        </p>
      </td>
      <td className="px-4 py-3">
        <p className="text-[12.5px] font-medium text-foreground">{c.customer ?? "Unknown caller"}</p>
        <p className="mt-0.5 whitespace-nowrap font-mono text-[11.5px] tabular-nums text-muted-foreground">{c.counterpart}</p>
      </td>
      <td className="px-4 py-3">
        {c.scenario ? (
          <>
            <p className="flex items-center gap-1.5 text-[12.5px] text-foreground"><Smartphone className="h-3.5 w-3.5 text-muted-foreground" /> App call</p>
            <p className="mt-0.5 font-mono text-[11.5px] text-muted-foreground">{c.scenario}</p>
          </>
        ) : (
          <>
            <p className="text-[12.5px] text-foreground">{n?.label ?? "Removed number"}</p>
            {n && <p className="mt-0.5 whitespace-nowrap font-mono text-[11.5px] tabular-nums text-muted-foreground">{n.e164}</p>}
            {c.flowId && (
              <p className="mt-1 flex items-start gap-1 text-[11px] text-muted-foreground">
                <GitBranch className="mt-px h-3 w-3 shrink-0 text-violet-600 dark:text-violet-300" />
                <span>{getFlow(c.flowId)?.name}{c.path ? `: ${c.path}` : ""}</span>
              </p>
            )}
          </>
        )}
      </td>
      <td className="px-4 py-3">
        {agent ? (
          <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-foreground">
            <BotIcon className="h-3.5 w-3.5 shrink-0 text-ai" /> {agent.name}
          </span>
        ) : c.outcome === "transferred" ? (
          <span className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground"><Users className="h-3.5 w-3.5 shrink-0" /> {c.reason ?? "Your team"}</span>
        ) : c.outcome === "voicemail" ? (
          <span className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground"><Voicemail className="h-3.5 w-3.5 shrink-0" /> Voicemail</span>
        ) : c.outcome === "failed_over" ? (
          <span className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
            <Undo2 className="h-3.5 w-3.5 shrink-0" /> {failover ?? "Your fallback"}
          </span>
        ) : (
          <span className="text-[12.5px] text-muted-foreground">No one</span>
        )}
      </td>
      <td className="px-4 py-3">
        <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium", TONE_BADGE[OUTCOME_TONE[c.outcome]])}>
          {OUTCOME_LABEL[c.outcome]}
          {c.sipCode && <span className="font-mono">· {c.sipCode}</span>}
        </span>
        {c.reason && <p className="mt-1 text-[11px] text-muted-foreground">{c.reason}</p>}
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-right text-[12.5px] tabular-nums text-foreground">
        {c.durationSec === 0 ? <span className="text-muted-foreground">-</span> : fmtDuration(c.durationSec)}
      </td>
    </tr>
  );
}
