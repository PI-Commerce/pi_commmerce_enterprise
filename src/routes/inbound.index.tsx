import { useState } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ArrowRight, ChevronRight, FileStack, GitBranch, Plus } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { PageTabs } from "@/components/app/Tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { takesIncoming } from "@/lib/voice-numbers";
import { FLOW_TEMPLATES, allSteps, makeStep, newId, type FlowTemplate } from "@/lib/voice-flows";
import { numbersUsingFlow, saveFlow, useFlows, useVoiceNumbers } from "@/lib/voice-store";
import { AnswerCell } from "@/components/integrations/VoiceNumbers";
import { PhaseLegend, PhaseSwitch, PhaseTag, Section } from "@/components/integrations/VoiceParts";

export const Route = createFileRoute("/inbound/")({
  component: InboundPage,
  head: () => ({ meta: [{ title: "Inbound · Pi Commerce Enterprise" }] }),
});

type Tab = "flows" | "numbers";

/**
 * Engage -> Inbound. What happens when customers call. A number can go
 * straight to an AI agent (set on the number), or through a call flow: a menu
 * IVR with language choice, open hours, digit checks, lookups, and hand-offs
 * to agents, your team, a queue or voicemail.
 */
function InboundPage() {
  const flows = useFlows();
  const numbers = useVoiceNumbers();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("flows");
  const [newOpen, setNewOpen] = useState(false);
  const incoming = numbers.filter(takesIncoming);

  const create = (t: FlowTemplate | null, name: string) => {
    const id = newId("fl");
    saveFlow({
      id, name: name || t?.name || "New call flow", description: t?.desc ?? "", status: "draft",
      root: t ? t.build() : makeStep("play"), languages: ["en-IN"], updatedOn: "Today", testNumbers: [],
    });
    toast.success("Call flow created", { description: "It's a draft until you publish it." });
    setNewOpen(false);
    void navigate({ to: "/inbound/$id", params: { id } });
  };

  return (
    <AppShell bare>
      <div className="flex h-full flex-col">
        <div className="shrink-0 px-8 pt-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="flex items-center gap-2 text-[22px] font-semibold tracking-tight">Inbound <PhaseTag phase="end" /></h1>
              <p className="mt-1 text-sm text-muted-foreground">
                What happens when customers call: straight to an AI agent, or through a call flow with a menu, open hours and hand-offs to your team.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <PhaseSwitch />
              <Button size="sm" onClick={() => setNewOpen(true)} className="h-8 gap-1.5 text-xs"><Plus className="h-3.5 w-3.5" /> New call flow</Button>
            </div>
          </div>
          <PhaseLegend />
          <div className="mt-6">
            <PageTabs<Tab> value={tab} onChange={setTab} tabs={[{ id: "flows", label: "Call flows", count: flows.length }, { id: "numbers", label: "Numbers", count: incoming.length }]} />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-8 pb-10 pt-6">
          {tab === "flows" ? (
            <div className="space-y-8">
              <div className="overflow-x-auto rounded-xl border border-border bg-card">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-secondary/30 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-2.5 text-left font-medium">Call flow</th>
                      <th className="px-4 py-2.5 text-left font-medium">Numbers</th>
                      <th className="px-4 py-2.5 text-left font-medium">Status</th>
                      <th className="px-4 py-2.5 text-right font-medium">Calls (7d)</th>
                      <th className="px-4 py-2.5 text-right font-medium">Handled by AI</th>
                      <th className="px-4 py-2.5 text-right font-medium">To a person</th>
                      <th className="w-10 px-2 py-2.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {flows.map((f) => {
                      const used = numbersUsingFlow(numbers, f.id);
                      const steps = allSteps(f.root);
                      return (
                        <tr key={f.id} onClick={() => void navigate({ to: "/inbound/$id", params: { id: f.id } })} className="cursor-pointer align-top transition-colors hover:bg-accent/40">
                          <td className="px-4 py-3">
                            <p className="flex items-center gap-1.5 text-[13px] font-medium"><GitBranch className="h-3.5 w-3.5 text-violet-600 dark:text-violet-300" /> {f.name}</p>
                            <p className="mt-0.5 max-w-md text-[11.5px] text-muted-foreground">{f.description}</p>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">{steps.length} steps · {steps.filter((s) => s.kind === "agent").length} agent hand-offs · edited {f.updatedOn}</p>
                          </td>
                          <td className="px-4 py-3">
                            {used.length ? used.map((n) => <p key={n.id} className="whitespace-nowrap font-mono text-[12px] tabular-nums">{n.e164}</p>) : <span className="text-[12px] text-muted-foreground">None</span>}
                          </td>
                          <td className="px-4 py-3">
                            <span className={cn("whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium", f.status === "live" ? (f.dirty ? "border-warning/30 bg-warning/10 text-warning" : "border-success/30 bg-success/10 text-success") : "border-border bg-secondary text-muted-foreground")}>
                              {f.status === "live" ? (f.dirty ? "Live · unpublished changes" : `Live v${f.versions?.[0]?.version ?? 1}`) : "Draft"}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right text-[12.5px] tabular-nums">{f.stats ? f.stats.calls.toLocaleString() : "-"}</td>
                          <td className="px-4 py-3 text-right text-[12.5px] tabular-nums">{f.stats ? `${Math.round((f.stats.handledByAi / f.stats.calls) * 100)}%` : "-"}</td>
                          <td className="px-4 py-3 text-right text-[12.5px] tabular-nums">{f.stats ? `${Math.round((f.stats.toPerson / f.stats.calls) * 100)}%` : "-"}</td>
                          <td className="px-2 py-3 text-muted-foreground"><ChevronRight className="h-4 w-4" /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <Section title="Start from a template" desc="Each one is a working flow. Change the agents, numbers and wording, then publish.">
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {FLOW_TEMPLATES.map((t) => (
                    <button key={t.id} type="button" onClick={() => create(t, t.name)} className="flex flex-col items-start rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-foreground/30 hover:bg-accent/40">
                      <span className="flex items-center gap-2 text-[13px] font-semibold"><FileStack className="h-4 w-4 text-muted-foreground" /> {t.name}</span>
                      <span className="mt-1 text-[12px] text-muted-foreground">{t.desc}</span>
                      <span className="mt-2 flex flex-wrap gap-1">{t.tags.map((g) => <span key={g} className="rounded bg-secondary px-1.5 py-0.5 text-[10.5px]">{g}</span>)}</span>
                      <span className="mt-3 inline-flex items-center gap-1 text-[12px] font-medium">Use template <ArrowRight className="h-3 w-3" /></span>
                    </button>
                  ))}
                </div>
              </Section>
            </div>
          ) : (
            <Section title="How each number is answered" desc="Change a number's agent or call flow, hours and team-first ringing from Channels, Voice.">
              <div className="overflow-x-auto rounded-xl border border-border bg-card">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-secondary/30 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-2.5 text-left font-medium">Number</th>
                      <th className="px-4 py-2.5 text-left font-medium">Answered by</th>
                      <th className="w-24 px-4 py-2.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {incoming.map((n) => (
                      <tr key={n.id}>
                        <td className="px-4 py-3">
                          <p className="whitespace-nowrap font-mono text-[13px] tabular-nums">{n.e164}</p>
                          <p className="text-[11.5px] text-muted-foreground">{n.label}</p>
                        </td>
                        <td className="px-4 py-3"><AnswerCell n={n} /></td>
                        <td className="px-4 py-3 text-right">
                          <Link to="/channels/voice" search={{ number: n.id }} className="text-[12px] font-medium underline-offset-2 hover:underline">Change</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
          )}
        </div>
      </div>

      <NewFlowDialog open={newOpen} onOpenChange={setNewOpen} onCreate={create} />
    </AppShell>
  );
}

function NewFlowDialog({ open, onOpenChange, onCreate }: { open: boolean; onOpenChange: (v: boolean) => void; onCreate: (t: FlowTemplate | null, name: string) => void }) {
  const [name, setName] = useState("");
  const [pick, setPick] = useState<string>("menu_agents");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl gap-0 p-0">
        <div className="border-b border-border px-6 pb-4 pt-5">
          <DialogTitle className="pr-8 text-[16px] font-semibold">New call flow</DialogTitle>
          <DialogDescription className="mt-1 text-[12.5px]">Start from a template, or a blank flow with one message.</DialogDescription>
        </div>
        <div className="max-h-[60vh] space-y-4 overflow-y-auto px-6 py-5">
          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium">Name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Support helpline" className="h-9 text-sm" />
          </div>
          <div className="space-y-2">
            {[...FLOW_TEMPLATES.map((t) => ({ id: t.id, name: t.name, desc: t.desc })), { id: "blank", name: "Blank", desc: "One message to start. Add steps from there." }].map((t) => (
              <button key={t.id} type="button" onClick={() => setPick(t.id)} className={cn("w-full rounded-lg border px-3 py-2.5 text-left", pick === t.id ? "border-foreground/40 bg-accent" : "border-border hover:bg-accent/50")}>
                <p className="text-[12.5px] font-medium">{t.name}</p>
                <p className="text-[11.5px] text-muted-foreground">{t.desc}</p>
              </button>
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-6 py-3">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} className="h-8 text-xs">Cancel</Button>
          <Button size="sm" onClick={() => onCreate(FLOW_TEMPLATES.find((t) => t.id === pick) ?? null, name.trim())} className="h-8 text-xs">Create and open</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
