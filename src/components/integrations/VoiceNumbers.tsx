import { useMemo } from "react";
import { toast } from "sonner";
import {
  Bot as BotIcon, ChevronRight, Clock, Hash, PhoneIncoming, PhoneOutgoing, Plus, Timer, CheckCircle2, FlaskConical, Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  NUMBER_TYPE_LABEL, VOICE_PROVIDERS, agentById, agentsCallingFrom, answerRate, connectionLabel, formatHours,
  healthIssues, makesOutgoing, pct, takesIncoming, type HealthTone, type VoiceNumber, type VoiceProviderId,
} from "@/lib/voice-numbers";
import { disconnectProviderAccount, useProviderAccounts } from "@/lib/voice-store";

/**
 * Channels -> Voice -> Numbers. A 7-day summary strip, then one row per number
 * showing how it is used, the agent that answers incoming calls, open hours,
 * health and volume. Clicking a row opens the number's settings. Below, the
 * provider accounts (Exotel, Twilio, ...) that numbers are imported from.
 */
export function VoiceNumbers({ numbers, onOpen, onConnectAccount }: {
  numbers: VoiceNumber[];
  onOpen: (id: string) => void;
  onConnectAccount: () => void;
}) {
  const totals = useMemo(() => {
    let inbound = 0, inHours = 0, answered = 0, outbound = 0, minutes = 0;
    for (const n of numbers) {
      inbound += n.stats.inbound;
      inHours += n.stats.inbound - n.stats.afterHours;
      answered += n.stats.answered;
      outbound += n.stats.outbound;
      minutes += n.stats.minutes;
    }
    return {
      incomingLines: numbers.filter(takesIncoming).length,
      inbound, outbound, minutes,
      answerRate: inHours > 0 ? answered / inHours : undefined,
    };
  }, [numbers]);

  return (
    <div className="h-full overflow-y-auto px-8 pb-6">
      <div className="space-y-8 pb-10">
        <Section title="Last 7 days" desc="Across every number in this workspace.">
          <div className="grid grid-cols-2 gap-x-6 gap-y-6 rounded-xl border border-border bg-card px-6 py-5 sm:grid-cols-4">
            <Stat icon={Hash} label="Numbers" value={`${numbers.length}`} sub={`${totals.incomingLines} take incoming calls`} />
            <Stat icon={PhoneIncoming} label="Incoming calls" value={totals.inbound.toLocaleString()} sub={`${totals.outbound.toLocaleString()} outgoing`} />
            <Stat icon={CheckCircle2} label="Answered by an agent" value={pct(totals.answerRate)} sub="Of incoming calls in open hours" />
            <Stat icon={Timer} label="Talk time" value={`${totals.minutes.toLocaleString()} min`} sub="Incoming and outgoing" />
          </div>
        </Section>

        <Section
          title="Phone numbers"
          desc="Each number that takes incoming calls is answered by one voice agent. Open a number to change its agent, hours and fallback rules."
        >
          {numbers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card/40 px-6 py-10 text-center text-[13px] text-muted-foreground">
              No numbers yet. Add one to start taking calls.
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-secondary/30 text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-2.5 text-left font-medium">Number</th>
                    <th className="px-4 py-2.5 text-left font-medium">Use</th>
                    <th className="px-4 py-2.5 text-left font-medium">Answered by</th>
                    <th className="px-4 py-2.5 text-left font-medium">Open hours</th>
                    <th className="px-4 py-2.5 text-left font-medium">Health</th>
                    <th className="px-4 py-2.5 text-right font-medium">Calls (7d)</th>
                    <th className="w-10 px-2 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {numbers.map((n) => <NumberRow key={n.id} n={n} onOpen={() => onOpen(n.id)} />)}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        <ProviderAccounts numbers={numbers} onConnect={onConnectAccount} />
      </div>
    </div>
  );
}

/** Connected provider accounts and how many numbers came from each. */
function ProviderAccounts({ numbers, onConnect }: { numbers: VoiceNumber[]; onConnect: () => void }) {
  const accounts = useProviderAccounts();
  return (
    <Section
      title="Provider accounts"
      desc="Accounts you import numbers from. Pi Commerce routes their calls; each provider keeps billing its own numbers."
      action={
        <Button variant="outline" size="sm" onClick={onConnect} className="h-7 gap-1 text-[11.5px]">
          <Plus className="h-3 w-3" /> Connect account
        </Button>
      }
    >
      {accounts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card/40 px-6 py-6 text-center text-[12.5px] text-muted-foreground">
          No provider accounts connected. Connect Exotel, Twilio, Plivo, Vonage or Telnyx to import numbers you already have.
        </div>
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {accounts.map((a) => {
            const info = VOICE_PROVIDERS[a.provider];
            const count = numbers.filter((n) => n.connection.kind === "provider" && n.connection.accountId === a.id).length;
            return (
              <div key={a.id} className="flex items-center gap-3 px-4 py-3">
                <ProviderMark provider={a.provider} />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium">{info.name}</p>
                  <p className="truncate font-mono text-[11.5px] text-muted-foreground">{a.accountRef}</p>
                </div>
                <div className="hidden text-right sm:block">
                  <p className="text-[12.5px] tabular-nums">{count} {count === 1 ? "number" : "numbers"} imported</p>
                  <p className="text-[11px] text-muted-foreground">Connected {a.connectedOn}</p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={count > 0}
                  title={count > 0 ? "Disconnect this account's numbers first" : undefined}
                  onClick={() => {
                    disconnectProviderAccount(a.id);
                    toast.success(`${info.name} account disconnected`, { description: a.accountRef });
                  }}
                  className="h-7 text-[11.5px] text-muted-foreground"
                >
                  Disconnect
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

function NumberRow({ n, onOpen }: { n: VoiceNumber; onOpen: () => void }) {
  const issues = healthIssues(n);
  const top = issues[0];
  const agent = agentById(n.inbound.agentId);
  const incoming = takesIncoming(n);
  const callers = makesOutgoing(n) ? agentsCallingFrom(n.id) : [];
  const rate = answerRate(n.stats);

  return (
    <tr
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); } }}
      tabIndex={0}
      className="cursor-pointer align-top transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none"
    >
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[13px] font-medium tabular-nums text-foreground">{n.e164}</span>
          {n.test && (
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              <FlaskConical className="h-2.5 w-2.5" /> Test
            </span>
          )}
        </div>
        <p className="mt-0.5 text-[12px] text-foreground/80">{n.label}</p>
        <p className="text-[11.5px] text-muted-foreground">
          {NUMBER_TYPE_LABEL[n.type]} · {n.city} · {connectionLabel(n.connection)}
        </p>
      </td>
      <td className="px-4 py-3">
        <UsePills n={n} />
      </td>
      <td className="px-4 py-3">
        {incoming ? (
          agent ? (
            <div className="flex items-center gap-1.5">
              <BotIcon className="h-3.5 w-3.5 shrink-0 text-ai" />
              <span className="truncate text-[12.5px] font-medium text-foreground">{agent.name}</span>
              {agent.status !== "live" && (
                <span className="rounded-full border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[10px] font-medium capitalize text-warning">
                  {agent.status}
                </span>
              )}
            </div>
          ) : (
            <span className="text-[12.5px] font-medium text-destructive">No agent</span>
          )
        ) : (
          <span className="text-[12px] text-muted-foreground">Outgoing only</span>
        )}
        {callers.length > 0 && (
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Calls out: {callers.map((a) => a.name).join(", ")}
          </p>
        )}
      </td>
      <td className="px-4 py-3">
        {incoming ? (
          <span className="flex items-center gap-1.5 text-[12.5px] text-foreground">
            <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> {formatHours(n.inbound)}
          </span>
        ) : (
          <span className="text-[12px] text-muted-foreground">-</span>
        )}
      </td>
      <td className="px-4 py-3">
        {top ? (
          <div className="flex items-center gap-1.5" title={top.detail}>
            <HealthBadge tone={top.tone} label={top.label} />
            {issues.length > 1 && <span className="text-[11px] text-muted-foreground">+{issues.length - 1}</span>}
          </div>
        ) : (
          <HealthBadge tone="good" label="Healthy" />
        )}
      </td>
      <td className="px-4 py-3 text-right">
        <p className="text-[12.5px] tabular-nums text-foreground">
          {(n.stats.inbound + n.stats.outbound).toLocaleString()}
        </p>
        {incoming && rate !== undefined && (
          <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">{pct(rate)} answered</p>
        )}
      </td>
      <td className="px-2 py-3 text-muted-foreground">
        <ChevronRight className="h-4 w-4" />
      </td>
    </tr>
  );
}

/* --------------------------- Shared bits --------------------------- */

export const TONE_BADGE: Record<HealthTone, string> = {
  good: "border-success/30 bg-success/10 text-success",
  warn: "border-warning/30 bg-warning/10 text-warning",
  bad: "border-destructive/30 bg-destructive/10 text-destructive",
  muted: "border-border bg-secondary text-muted-foreground",
};

const TONE_DOT: Record<HealthTone, string> = {
  good: "bg-success",
  warn: "bg-warning",
  bad: "bg-destructive",
  muted: "bg-muted-foreground/50",
};

export function HealthBadge({ tone, label }: { tone: HealthTone; label: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium", TONE_BADGE[tone])}>
      {label === "Activating" ? <Loader2 className="h-3 w-3 animate-spin" /> : <span className={cn("h-1.5 w-1.5 rounded-full", TONE_DOT[tone])} />}
      {label}
    </span>
  );
}

/** Monogram tile for a telephony provider. */
export function ProviderMark({ provider, small }: { provider: VoiceProviderId; small?: boolean }) {
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-lg border border-border bg-background font-semibold text-foreground",
        small ? "h-7 w-7 text-[11px]" : "h-8 w-8 text-[12px]",
      )}
      aria-hidden
    >
      {VOICE_PROVIDERS[provider].name.slice(0, 2)}
    </span>
  );
}

export function UsePills({ n }: { n: Pick<VoiceNumber, "use"> }) {
  return (
    <div className="flex flex-wrap gap-1">
      {takesIncoming(n) && (
        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-foreground">
          <PhoneIncoming className="h-3 w-3" /> Incoming
        </span>
      )}
      {makesOutgoing(n) && (
        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-foreground">
          <PhoneOutgoing className="h-3 w-3" /> Outgoing
        </span>
      )}
    </div>
  );
}

export function Section({ title, desc, action, children }: {
  title: string; desc?: string; action?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-3 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>
          {desc && <p className="mt-0.5 text-[12px] text-muted-foreground/80">{desc}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </section>
  );
}

function Stat({ icon: Icon, label, value, sub }: {
  icon: React.ComponentType<{ className?: string }>; label: string; value: string; sub?: string;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent text-muted-foreground">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] text-muted-foreground">{label}</p>
        <p className="mt-0.5 text-[16px] font-semibold leading-snug tabular-nums text-foreground">{value}</p>
        {sub && <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p>}
      </div>
    </div>
  );
}
