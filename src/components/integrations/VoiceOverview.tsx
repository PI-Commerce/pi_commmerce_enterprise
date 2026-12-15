import { Link } from "@tanstack/react-router";
import {
  ArrowRight, Check, GitBranch, Headphones, PhoneCall, PhoneForwarded, Repeat, Rocket, Server, ShieldCheck, Store,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  CONNECTION_KIND_LABEL, isLive, takesIncoming, type ConnectionKind, type VoiceConnection, type VoiceNumber,
} from "@/lib/voice-numbers";
import { useFlows, useKyc, usePools, useTests } from "@/lib/voice-store";
import { ConnectionMark, PhaseTag, Section } from "@/components/integrations/VoiceParts";
import type { GetNumberPath } from "@/components/integrations/VoiceGetNumberDialog";

/**
 * Channels -> Voice -> Overview. A four-step guide anyone can follow (get a
 * number, choose who answers, test, go live), what's connected, and
 * ready-made setups for common goals.
 */
export function VoiceOverview({ numbers, connections, onGetNumber, onOpenTab, onTest }: {
  numbers: VoiceNumber[];
  connections: VoiceConnection[];
  onGetNumber: (path?: GetNumberPath) => void;
  onOpenTab: (tab: "numbers" | "connections" | "pools") => void;
  onTest: () => void;
}) {
  const kyc = useKyc();
  const tests = useTests();
  const flows = useFlows();
  const pools = usePools();
  const incoming = numbers.filter(takesIncoming);
  const unanswered = incoming.filter((n) => n.answer.mode === "none");
  const liveCount = incoming.filter((n) => n.status === "active" && n.answer.mode !== "none").length;

  const steps = [
    { done: numbers.length > 0, title: "Get a number", desc: "Rent one, use one from your provider, forward your existing number, or connect your phone system.", cta: "Get a number", onClick: () => onGetNumber() },
    { done: incoming.length > 0 && unanswered.length === 0, title: "Choose who answers", desc: unanswered.length ? `${unanswered.length} number${unanswered.length === 1 ? "" : "s"} still need an agent or call flow.` : "Every number has an AI agent or a call flow.", cta: "Open numbers", onClick: () => onOpenTab("numbers") },
    { done: tests.length > 0, title: "Test it", desc: "Have a number call your phone, or talk to it from your browser.", cta: "Test call", onClick: onTest },
    { done: liveCount > 0, title: "Go live", desc: liveCount ? `${liveCount} number${liveCount === 1 ? " is" : "s are"} live and answering.` : "Numbers go live once they're active and answered.", cta: "See numbers", onClick: () => onOpenTab("numbers") },
  ];
  const done = steps.filter((s) => s.done).length;

  const kinds: ConnectionKind[] = ["pi", "provider", "sip", "private_sip", "app_wss"];

  return (
    <div className="h-full overflow-y-auto px-8 pb-6">
      <div className="space-y-8 pb-10">
        <Section title="Set up voice" desc={`${done} of 4 done`}>
          <ol className="grid gap-3 lg:grid-cols-4">
            {steps.map((s, i) => (
              <li key={s.title} className={cn("flex flex-col rounded-xl border p-4", s.done ? "border-success/30 bg-success/5" : "border-border bg-card")}>
                <span className={cn("grid h-6 w-6 place-items-center rounded-full border text-[11px] font-semibold", s.done ? "border-success bg-success text-white" : "border-foreground/40")}>
                  {s.done ? <Check className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <p className="mt-2 text-[13.5px] font-semibold">{s.title}</p>
                <p className="mt-1 flex-1 text-[12px] text-muted-foreground">{s.desc}</p>
                <Button variant={s.done ? "ghost" : "outline"} size="sm" onClick={s.onClick} className="mt-3 h-8 w-fit gap-1 px-2.5 text-xs">{s.cta} <ArrowRight className="h-3 w-3" /></Button>
              </li>
            ))}
          </ol>
        </Section>

        <Section title="Ready-made setups" desc="Common goals, and the quickest way to each.">
          <div className="grid gap-3 md:grid-cols-2">
            <Recipe icon={PhoneForwarded} phase="next" title="AI picks up your missed calls" desc="Keep your business number. Forward unanswered and busy calls to an agent with a code." onClick={() => onGetNumber("forward")} cta="Forward my number" />
            <Recipe icon={Store} phase="end" title="A new helpline number" desc="Rent a toll-free or local number and have an agent answer it, 24x7." onClick={() => onGetNumber("rent")} cta="Get a new number" />
            <Recipe icon={GitBranch} phase="end" title="Press 1, press 2 menu with AI agents" desc="Language choice, open hours, a menu, a loan lookup, then the right agent or your team." to="/inbound" cta="Build a call flow" />
            <Recipe icon={Repeat} phase="end" title="Outgoing campaigns that stay off spam lists" desc="Rotate caller IDs from a pool and skip any number flagged as spam." onClick={() => onOpenTab("pools")} cta="Set up a pool" />
            <Recipe icon={Server} phase="now" title="AI inside your contact centre" desc="Your IVR sends chosen calls to agents over a private trunk and takes back any we can't handle." onClick={() => onOpenTab("connections")} cta="See connections" />
            <Recipe icon={Headphones} phase="now" title="Talk to us, inside your app" desc="A call button in your app connects to an agent over the internet. No phone number." onClick={() => onOpenTab("connections")} cta="See app calling" />
          </div>
        </Section>

        <Section title="What's connected">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {kinds.map((k) => {
              const list = connections.filter((c) => c.kind === k);
              const nums = numbers.filter((n) => list.some((c) => c.id === n.connectionId));
              return (
                <button key={k} type="button" onClick={() => onOpenTab("connections")} className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:bg-accent/40">
                  <ConnectionMark kind={k} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium">{CONNECTION_KIND_LABEL[k]}</p>
                    <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                      {k === "pi"
                        ? kyc.status === "verified" ? `${nums.length} rented · KYC verified` : kyc.status === "in_review" ? "KYC under review" : "KYC not started"
                        : list.length === 0 ? "None yet"
                        : `${list.length} · ${list.filter(isLive).length} live${k !== "app_wss" ? ` · ${nums.length} numbers` : ""}`}
                    </p>
                  </div>
                  {k === "pi" && kyc.status === "verified" && <ShieldCheck className="h-4 w-4 text-success" />}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-[12px] text-muted-foreground">
            <span><GitBranch className="mr-1 inline h-3.5 w-3.5" />{flows.length} call flows ({flows.filter((f) => f.status === "live").length} live)</span>
            <span><Repeat className="mr-1 inline h-3.5 w-3.5" />{pools.length} number pools</span>
            <span><PhoneCall className="mr-1 inline h-3.5 w-3.5" />{tests.length} test calls</span>
            <span><Rocket className="mr-1 inline h-3.5 w-3.5" />{liveCount} numbers answering</span>
          </div>
        </Section>
      </div>
    </div>
  );
}

function Recipe({ icon: Icon, title, desc, cta, onClick, to, phase }: {
  icon: React.ComponentType<{ className?: string }>; title: string; desc: string; cta: string; onClick?: () => void; to?: "/inbound";
  phase: "now" | "instant" | "next" | "end";
}) {
  const body = (
    <>
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary"><Icon className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2"><span className="text-[13px] font-semibold">{title}</span><PhaseTag phase={phase} /></span>
        <span className="mt-0.5 block text-[12px] text-muted-foreground">{desc}</span>
        <span className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium">{cta} <ArrowRight className="h-3 w-3" /></span>
      </span>
    </>
  );
  const cls = "flex items-start gap-3 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-foreground/30 hover:bg-accent/40";
  return to ? <Link to={to} className={cls}>{body}</Link> : <button type="button" onClick={onClick} className={cls}>{body}</button>;
}
