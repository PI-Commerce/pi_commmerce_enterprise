import { useMemo, useState } from "react";
import { Bot as BotIcon, PhoneForwarded, PhoneIncoming, PhoneOutgoing, Voicemail } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  OUTCOME_LABEL, OUTCOME_TONE, agentById, callTimeLabel, fmtDuration,
  type VoiceCallRow, type VoiceNumber,
} from "@/lib/voice-numbers";
import { getVoiceCalls } from "@/lib/voice-store";
import { TONE_BADGE } from "@/components/integrations/VoiceNumbers";

type Direction = "all" | "in" | "out";

/**
 * Channels -> Voice -> Calls. Recent calls on every number, newest first, so
 * you can see where each incoming call went: answered by the number's agent,
 * held then missed, sent to voicemail, or forwarded outside hours.
 */
export function VoiceCallLog({ numbers }: { numbers: VoiceNumber[] }) {
  const [line, setLine] = useState("all");
  const [direction, setDirection] = useState<Direction>("all");

  const byId = useMemo(() => new Map(numbers.map((n) => [n.id, n])), [numbers]);
  const rows = useMemo(
    () => getVoiceCalls()
      .filter((c) => (line === "all" || c.numberId === line) && (direction === "all" || c.direction === direction))
      .sort((a, b) => a.minutesAgo - b.minutesAgo),
    [line, direction],
  );

  return (
    <div className="h-full overflow-y-auto px-8 pb-6">
      <div className="pb-10">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[12px] text-muted-foreground">
            Last 48 hours · {rows.length} {rows.length === 1 ? "call" : "calls"}
          </p>
          <div className="flex items-center gap-2">
            <Select value={line} onValueChange={setLine}>
              <SelectTrigger className="h-8 w-[220px] text-xs" aria-label="Filter by number"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All numbers</SelectItem>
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
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-secondary/30 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-2.5 text-left font-medium">Time</th>
                  <th className="px-4 py-2.5 text-left font-medium">Customer</th>
                  <th className="px-4 py-2.5 text-left font-medium">Our number</th>
                  <th className="px-4 py-2.5 text-left font-medium">Handled by</th>
                  <th className="px-4 py-2.5 text-left font-medium">Outcome</th>
                  <th className="px-4 py-2.5 text-right font-medium">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((c) => <CallRow key={c.id} c={c} n={byId.get(c.numberId)} />)}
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
  return (
    <tr className="align-top">
      <td className="whitespace-nowrap px-4 py-3">
        <div className="flex items-center gap-2">
          <DirIcon className={cn("h-3.5 w-3.5 shrink-0", c.direction === "in" ? "text-ai" : "text-muted-foreground")} />
          <span className="text-[12.5px] text-foreground">{callTimeLabel(c.minutesAgo)}</span>
        </div>
        <p className="mt-0.5 pl-[22px] text-[11px] text-muted-foreground">{c.direction === "in" ? "Incoming" : "Outgoing"}</p>
      </td>
      <td className="px-4 py-3">
        <p className="text-[12.5px] font-medium text-foreground">{c.customer ?? "Unknown caller"}</p>
        <p className="mt-0.5 font-mono text-[11.5px] tabular-nums text-muted-foreground">{c.counterpart}</p>
      </td>
      <td className="px-4 py-3">
        <p className="text-[12.5px] text-foreground">{n?.label ?? "Released number"}</p>
        {n && <p className="mt-0.5 font-mono text-[11.5px] tabular-nums text-muted-foreground">{n.e164}</p>}
      </td>
      <td className="px-4 py-3">
        <HandledBy c={c} agentName={agent?.name} forwardTo={n?.inbound.forwardTo} />
      </td>
      <td className="px-4 py-3">
        <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium", TONE_BADGE[OUTCOME_TONE[c.outcome]])}>
          {OUTCOME_LABEL[c.outcome]}
        </span>
        {c.reason && <p className="mt-1 text-[11px] text-muted-foreground">{c.reason}</p>}
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-right text-[12.5px] tabular-nums text-foreground">
        {c.durationSec === 0 ? <span className="text-muted-foreground">-</span> : fmtDuration(c.durationSec)}
        {c.outcome === "missed" && <p className="mt-0.5 text-[11px] text-muted-foreground">in queue</p>}
      </td>
    </tr>
  );
}

function HandledBy({ c, agentName, forwardTo }: { c: VoiceCallRow; agentName?: string; forwardTo?: string }) {
  if (agentName) {
    return (
      <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-foreground">
        <BotIcon className="h-3.5 w-3.5 shrink-0 text-ai" /> {agentName}
      </span>
    );
  }
  if (c.outcome === "voicemail") {
    return (
      <span className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
        <Voicemail className="h-3.5 w-3.5 shrink-0" /> Voicemail
      </span>
    );
  }
  if (c.outcome === "forwarded") {
    return (
      <span className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
        <PhoneForwarded className="h-3.5 w-3.5 shrink-0" />
        <span className="font-mono tabular-nums">{forwardTo || "Forwarding number"}</span>
      </span>
    );
  }
  return <span className="text-[12.5px] text-muted-foreground">No one</span>;
}
