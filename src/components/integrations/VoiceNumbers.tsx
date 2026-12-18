import { useMemo, useState } from "react";
import {
  ArrowRight, Bot as BotIcon, Check, CheckCircle2, ChevronRight, FlaskConical, GitBranch, Hash, PhoneForwarded, PhoneIncoming, Plus, Search, ShieldAlert, Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  NUMBER_TYPE_LABEL, agentById, answerRate, capabilities, healthIssues, makesOutgoing, pct, sourceLabel, takesIncoming,
  type VoiceNumber,
} from "@/lib/voice-numbers";
import { getFlow, getVoiceConnection, usePools, useTests } from "@/lib/voice-store";
import { CapabilityBadges, ConnectionMark, HealthBadge, PhaseTag, Section } from "@/components/integrations/VoiceParts";
import { VoicePools } from "@/components/integrations/VoicePools";

type Filter = "all" | "incoming" | "outgoing" | "attention";

/**
 * Channels -> Voice -> Numbers. A setup guide while setup is incomplete,
 * then every number in the workspace, wherever it comes from: what answers
 * it, what it can do, which pools dial from it, health and volume. Caller ID
 * pools sit below. Clicking a row opens the number.
 */
export function VoiceNumbers({ numbers, onOpen, onAdd, onTest }: {
  numbers: VoiceNumber[];
  onOpen: (id: string) => void;
  onAdd: () => void;
  onTest: () => void;
}) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const totals = useMemo(() => {
    let inbound = 0, answered = 0, failedOver = 0, outbound = 0;
    for (const n of numbers) { inbound += n.stats.inbound; answered += n.stats.answered; failedOver += n.stats.failedOver; outbound += n.stats.outbound; }
    return { inbound, outbound, failedOver, answerRate: inbound > 0 ? answered / inbound : undefined };
  }, [numbers]);

  const needsAttention = (n: VoiceNumber) => healthIssues(n, getVoiceConnection(n.connectionId), flowLive(n)).some((i) => i.tone === "bad" || i.tone === "warn");

  const rows = numbers.filter((n) => {
    if (filter === "incoming" && !takesIncoming(n)) return false;
    if (filter === "outgoing" && !makesOutgoing(n)) return false;
    if (filter === "attention" && !needsAttention(n)) return false;
    const s = q.trim().toLowerCase();
    return !s || n.e164.replace(/\s/g, "").includes(s.replace(/\s/g, "")) || n.label.toLowerCase().includes(s);
  });

  return (
    <div className="h-full overflow-y-auto px-8 pb-6">
      <div className="space-y-8 pb-10">
        <SetupGuide numbers={numbers} onAdd={onAdd} onTest={onTest} onShowUnanswered={() => setFilter("attention")} />
        <Section title="Last 7 days" desc="Across every number in this workspace.">
          <div className="grid grid-cols-2 gap-x-6 gap-y-6 rounded-xl border border-border bg-card px-6 py-5 sm:grid-cols-4">
            <Stat icon={Hash} label="Numbers" value={`${numbers.length}`} sub={`${numbers.filter(takesIncoming).length} take calls · ${numbers.filter(makesOutgoing).length} call out`} />
            <Stat icon={PhoneIncoming} label="Incoming calls" value={totals.inbound.toLocaleString()} sub={`${totals.outbound.toLocaleString()} outgoing connected`} />
            <Stat icon={CheckCircle2} label="Handled without a person" value={pct(totals.answerRate)} sub="By agents and call flows" />
            <Stat icon={Undo2} label="Went to a person or fallback" value={totals.failedOver.toLocaleString()} sub="Transfers, queues, voicemail, IVR fallback" />
          </div>
        </Section>

        <Section
          title="Phone numbers"
          desc="Each number shows what answers it. Open one to change its agent or call flow, hours, team-first ringing and caller ID use."
          action={
            <Button size="sm" onClick={onAdd} className="h-7 gap-1 text-[11.5px]">
              <Plus className="h-3 w-3" /> Add number
            </Button>
          }
        >
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search numbers" className="h-8 w-56 pl-8 text-xs" />
            </div>
            {([["all", "All"], ["incoming", "Take calls"], ["outgoing", "Call out"], ["attention", "Needs attention"]] as [Filter, string][]).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={cn("h-8 rounded-md border px-2.5 text-xs", filter === id ? "border-foreground/40 bg-accent font-medium" : "border-border text-muted-foreground hover:text-foreground")}
              >
                {label}
                {id === "attention" && <span className="ml-1 tabular-nums">{numbers.filter(needsAttention).length}</span>}
              </button>
            ))}
          </div>
          {rows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card/40 px-6 py-10 text-center text-[13px] text-muted-foreground">
              {numbers.length === 0 ? "No numbers yet. Get one to start taking calls." : "No numbers match."}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-secondary/30 text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-2.5 text-left font-medium">Number</th>
                    <th className="px-4 py-2.5 text-left font-medium">Comes from</th>
                    <th className="px-4 py-2.5 text-left font-medium">Answered by</th>
                    <th className="px-4 py-2.5 text-left font-medium">Calls out for</th>
                    <th className="px-4 py-2.5 text-left font-medium">Health</th>
                    <th className="px-4 py-2.5 text-right font-medium">Calls (7d)</th>
                    <th className="w-10 px-2 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((n) => <NumberRow key={n.id} n={n} onOpen={() => onOpen(n.id)} />)}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        <VoicePools numbers={numbers} embedded />
      </div>
    </div>
  );
}

/** Four steps to a working number. Shown only until all four are done. */
function SetupGuide({ numbers, onAdd, onTest, onShowUnanswered }: {
  numbers: VoiceNumber[]; onAdd: () => void; onTest: () => void; onShowUnanswered: () => void;
}) {
  const tests = useTests();
  const incoming = numbers.filter(takesIncoming);
  const unanswered = incoming.filter((n) => n.answer.mode === "none").length;
  const live = incoming.filter((n) => n.status === "active" && n.answer.mode !== "none").length;
  const steps = [
    { done: numbers.length > 0, label: "Add a number", cta: "Add number", go: onAdd },
    { done: incoming.length > 0 && unanswered === 0, label: unanswered ? `Choose who answers (${unanswered} left)` : "Choose who answers", cta: "Show them", go: onShowUnanswered },
    { done: tests.length > 0, label: "Place a test call", cta: "Test call", go: onTest },
    { done: live > 0, label: "Go live", cta: "Add number", go: onAdd },
  ];
  if (steps.every((x) => x.done)) return null;
  const next = steps.find((x) => !x.done)!;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-xl border border-border bg-card px-4 py-3">
      <p className="text-[12.5px] font-semibold">Set up voice</p>
      {steps.map((x, i) => (
        <span key={x.label} className={cn("inline-flex items-center gap-1.5 text-[12px]", x.done ? "text-muted-foreground" : "text-foreground")}>
          <span className={cn("grid h-4 w-4 place-items-center rounded-full border text-[9.5px]", x.done ? "border-success bg-success text-white" : "border-foreground/40")}>
            {x.done ? <Check className="h-2.5 w-2.5" /> : i + 1}
          </span>
          {x.label}
        </span>
      ))}
      <Button size="sm" onClick={next.go} className="ml-auto h-7 gap-1 text-[11.5px]">{next.cta} <ArrowRight className="h-3 w-3" /></Button>
    </div>
  );
}

const flowLive = (n: VoiceNumber) => (n.answer.mode === "flow" ? getFlow(n.answer.flowId)?.status === "live" : undefined);

function NumberRow({ n, onOpen }: { n: VoiceNumber; onOpen: () => void }) {
  const pools = usePools();
  const conn = getVoiceConnection(n.connectionId);
  const issues = healthIssues(n, conn, flowLive(n));
  const top = issues[0];
  const rate = answerRate(n.stats);
  const inPools = pools.filter((p) => p.numberIds.includes(n.id));

  return (
    <tr
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(); } }}
      tabIndex={0}
      className="cursor-pointer align-top transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none"
    >
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="whitespace-nowrap font-mono text-[13px] font-medium tabular-nums text-foreground">{n.e164}</span>
          {n.test && <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"><FlaskConical className="h-2.5 w-2.5" /> Test</span>}
        </div>
        <p className="mt-0.5 text-[12px] text-foreground/80">{n.label}</p>
        <p className="mb-1.5 text-[11.5px] text-muted-foreground">{NUMBER_TYPE_LABEL[n.type]} · {n.city}</p>
        <CapabilityBadges caps={capabilities(n, conn)} compact />
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <ConnectionMark conn={conn} small />
          <div className="min-w-0">
            <p className="truncate text-[12.5px] font-medium text-foreground">{sourceLabel(n, conn)}</p>
            <p className="truncate text-[11px] text-muted-foreground">
              {n.rental ? `Renews ${n.rental.renewsOn}` : conn?.kind === "private_sip" ? "Private SIP trunk" : conn?.kind === "sip" ? "SIP trunk" : ""}
            </p>
          </div>
        </div>
      </td>
      <td className="px-4 py-3"><AnswerCell n={n} /></td>
      <td className="px-4 py-3">
        {makesOutgoing(n) ? (
          inPools.length ? (
            <div className="space-y-0.5">
              {inPools.map((p) => <p key={p.id} className="text-[12px]"><span className="font-medium">{p.name}</span> <span className="text-muted-foreground">pool</span></p>)}
            </div>
          ) : <span className="text-[12px] text-muted-foreground">Not in a pool</span>
        ) : <span className="text-[12px] text-muted-foreground">-</span>}
      </td>
      <td className="px-4 py-3">
        {top ? (
          <div className="flex items-center gap-1.5" title={top.detail}>
            <HealthBadge tone={top.tone} label={top.label} spin={top.label === "Activating"} />
            {issues.length > 1 && <span className="text-[11px] text-muted-foreground">+{issues.length - 1}</span>}
          </div>
        ) : <HealthBadge tone="good" label="Healthy" />}
      </td>
      <td className="px-4 py-3 text-right">
        <p className="text-[12.5px] tabular-nums text-foreground">{(n.stats.inbound + n.stats.outbound).toLocaleString()}</p>
        {takesIncoming(n) && rate !== undefined && <p className="mt-0.5 whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">{pct(rate)} handled</p>}
      </td>
      <td className="px-2 py-3 text-muted-foreground"><ChevronRight className="h-4 w-4" /></td>
    </tr>
  );
}

/** What answers a number, in one line. */
export function AnswerCell({ n }: { n: VoiceNumber }) {
  if (!takesIncoming(n)) return <span className="text-[12px] text-muted-foreground">Outgoing only</span>;
  const a = n.answer;
  if (a.backup) {
    return <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-warning"><ShieldAlert className="h-3.5 w-3.5" /> Backup mode: {a.backupNumber}</span>;
  }
  if (a.mode === "agent") {
    const agent = agentById(a.agentId);
    return (
      <div>
        <div className="flex items-center gap-1.5">
          <BotIcon className="h-3.5 w-3.5 shrink-0 text-ai" />
          <span className="truncate text-[12.5px] font-medium">{agent?.name ?? "No agent"}</span>
          {agent && agent.status !== "live" && <span className="rounded-full border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[10px] font-medium capitalize text-warning">{agent.status}</span>}
        </div>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          {a.teamFirst !== "never" ? "Your team rings first" : a.hours === "always" ? "24x7" : `${a.open} to ${a.close}`}
        </p>
      </div>
    );
  }
  if (a.mode === "flow") {
    const f = getFlow(a.flowId);
    return (
      <div>
        <div className="flex items-center gap-1.5">
          <GitBranch className="h-3.5 w-3.5 shrink-0 text-violet-600 dark:text-violet-300" />
          <span className="truncate text-[12.5px] font-medium">{f?.name ?? "Missing flow"}</span>
          <PhaseTag phase="end" />
        </div>
        <p className="mt-0.5 text-[11px] text-muted-foreground">Call flow{f?.status === "draft" ? " · draft" : ""}</p>
      </div>
    );
  }
  if (a.mode === "forward") {
    return <span className="inline-flex items-center gap-1.5 text-[12.5px]"><PhoneForwarded className="h-3.5 w-3.5 text-muted-foreground" /> Forwards to {a.forwardTo}</span>;
  }
  return <span className="text-[12.5px] font-medium text-destructive">Not answered</span>;
}

function Stat({ icon: Icon, label, value, sub }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; sub?: string }) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent text-muted-foreground"><Icon className="h-4 w-4" /></span>
      <div className="min-w-0">
        <p className="text-[11px] text-muted-foreground">{label}</p>
        <p className="mt-0.5 text-[16px] font-semibold leading-snug tabular-nums text-foreground">{value}</p>
        {sub && <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p>}
      </div>
    </div>
  );
}

export function UsePills({ n }: { n: Pick<VoiceNumber, "use"> }) {
  return <span className="text-[12px] text-muted-foreground">{takesIncoming(n) && makesOutgoing(n) ? "Incoming and outgoing" : takesIncoming(n) ? "Incoming" : "Outgoing"}</span>;
}
