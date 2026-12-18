import { useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Repeat, ShieldOff, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { REPUTATION_LABEL, makesOutgoing, type NumberPool, type VoiceNumber } from "@/lib/voice-numbers";
import { newId } from "@/lib/voice-flows";
import { deletePool, savePool, usePools } from "@/lib/voice-store";
import { CheckRow, Field, HealthBadge, Note, PhaseTag, Section, Segmented } from "@/components/integrations/VoiceParts";

/**
 * Channels -> Voice -> Pools. Groups of caller IDs that outgoing campaigns
 * take turns with, so no single number is overused. Numbers flagged as spam
 * are skipped, and can be replaced automatically.
 */
export function VoicePools({ numbers, embedded }: { numbers: VoiceNumber[]; embedded?: boolean }) {
  const pools = usePools();
  const [editing, setEditing] = useState<NumberPool | null>(null);
  const byId = new Map(numbers.map((n) => [n.id, n]));

  return (
    <div className={embedded ? undefined : "h-full overflow-y-auto px-8 pb-6"}>
      <div className={embedded ? undefined : "space-y-6 pb-10"}>
        <Section
          title="Caller ID pools"
          desc="Outgoing calls take turns between a pool's numbers and skip any flagged as spam, which keeps pick-up rates up."
          action={
            <div className="flex items-center gap-2">
              <PhaseTag phase="end" />
              <Button size="sm" onClick={() => setEditing({ id: newId("pool"), name: "", numberIds: [], rotation: "round_robin", skipSpam: true, autoReplace: false, usedBy: [] })} className="h-7 gap-1 text-[11.5px]">
                <Plus className="h-3 w-3" /> New pool
              </Button>
            </div>
          }
        >
          <div className="grid gap-3 lg:grid-cols-2">
            {pools.map((p) => {
              const list = p.numberIds.map((id) => byId.get(id)).filter(Boolean) as VoiceNumber[];
              const flagged = list.filter((n) => n.reputation === "flagged").length;
              return (
                <div key={p.id} className="rounded-xl border border-border bg-card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 text-[14px] font-semibold">{p.name}{p.isDefault && <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">Default</span>}</p>
                      <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                        {list.length} numbers · {p.rotation === "round_robin" ? "Take turns" : "Random"}{p.skipSpam ? " · Skips spam" : ""}{p.autoReplace ? " · Auto-replaces flagged" : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setEditing(p)} className="h-7 w-7 p-0" aria-label={`Edit ${p.name}`}><Pencil className="h-3.5 w-3.5" /></Button>
                      {!p.isDefault && (
                        <Button variant="ghost" size="sm" disabled={p.usedBy.length > 0} title={p.usedBy.length ? "Used by campaigns" : undefined} onClick={() => { deletePool(p.id); toast.success("Pool deleted"); }} className="h-7 w-7 p-0 text-muted-foreground" aria-label={`Delete ${p.name}`}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                  <ul className="mt-3 divide-y divide-border overflow-hidden rounded-lg border border-border">
                    {list.map((n) => (
                      <li key={n.id} className={cn("flex items-center gap-3 px-3 py-2", n.reputation === "flagged" && p.skipSpam && "opacity-60")}>
                        <span className="min-w-0 flex-1">
                          <span className="block whitespace-nowrap font-mono text-[12.5px] tabular-nums">{n.e164}</span>
                          <span className="block text-[11px] text-muted-foreground">{n.label}</span>
                        </span>
                        {n.reputation === "flagged" && p.skipSpam ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-destructive" title="Caller ID apps label calls from this number as spam."><ShieldOff className="h-3 w-3" /> Skipped: spam</span>
                        ) : (
                          <HealthBadge tone={n.reputation === "good" ? "good" : n.reputation === "at_risk" ? "warn" : "bad"} label={REPUTATION_LABEL[n.reputation]} />
                        )}
                      </li>
                    ))}
                  </ul>
                  {flagged > 0 && p.autoReplace && (
                    <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-muted-foreground"><Repeat className="h-3 w-3" /> Renting a replacement for {flagged} flagged {flagged === 1 ? "number" : "numbers"}.</p>
                  )}
                  <p className="mt-2 text-[11.5px] text-muted-foreground">{p.usedBy.length ? `Used by ${p.usedBy.join(", ")}` : "Not used by a campaign yet"}</p>
                </div>
              );
            })}
          </div>
        </Section>
      </div>
      {editing && <PoolDialog pool={editing} numbers={numbers.filter(makesOutgoing)} onClose={() => setEditing(null)} />}
    </div>
  );
}

function PoolDialog({ pool, numbers, onClose }: { pool: NumberPool; numbers: VoiceNumber[]; onClose: () => void }) {
  const [p, setP] = useState<NumberPool>(pool);
  const save = () => {
    if (!p.name.trim()) { toast.error("Give the pool a name"); return; }
    if (p.numberIds.length < 2) { toast.error("Add at least two numbers", { description: "A pool takes turns between numbers." }); return; }
    savePool({ ...p, name: p.name.trim() });
    toast.success("Pool saved", { description: `${p.name.trim()} · ${p.numberIds.length} numbers` });
    onClose();
  };
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-lg gap-0 p-0">
        <div className="border-b border-border px-6 pb-4 pt-5">
          <DialogTitle className="pr-8 text-[16px] font-semibold">{pool.name ? `Edit ${pool.name}` : "New pool"}</DialogTitle>
          <DialogDescription className="mt-1 text-[12.5px]">Numbers that outgoing calls take turns with.</DialogDescription>
        </div>
        <div className="max-h-[60vh] space-y-5 overflow-y-auto px-6 py-5">
          <Field label="Name"><Input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} placeholder="e.g. Collections callers" className="h-9 text-sm" /></Field>
          <Field label="Numbers">
            <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
              {numbers.map((n) => {
                const on = p.numberIds.includes(n.id);
                return (
                  <label key={n.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-accent/40">
                    <input type="checkbox" checked={on} onChange={() => setP({ ...p, numberIds: on ? p.numberIds.filter((x) => x !== n.id) : [...p.numberIds, n.id] })} className="h-4 w-4 accent-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block whitespace-nowrap font-mono text-[12.5px] tabular-nums">{n.e164}</span>
                      <span className="block text-[11px] text-muted-foreground">{n.label}</span>
                    </span>
                    {n.reputation !== "good" && <HealthBadge tone={n.reputation === "at_risk" ? "warn" : "bad"} label={REPUTATION_LABEL[n.reputation]} />}
                  </label>
                );
              })}
            </div>
          </Field>
          <Field label="Order">
            <Segmented<NumberPool["rotation"]> value={p.rotation} onChange={(rotation) => setP({ ...p, rotation })} options={[{ value: "round_robin", label: "Take turns" }, { value: "random", label: "Random" }]} />
          </Field>
          <div className="space-y-2">
            <CheckRow checked={p.skipSpam} onChange={(skipSpam) => setP({ ...p, skipSpam })} title="Skip numbers flagged as spam" desc="Calls never go out from a number caller ID apps label as spam." />
            <CheckRow checked={p.autoReplace} onChange={(autoReplace) => setP({ ...p, autoReplace })} title="Replace flagged numbers automatically" desc="Rent a new number of the same type and city from Pi Commerce, at its monthly rent." />
          </div>
          {p.autoReplace && <Note icon={Repeat}>Replacements need business KYC and appear on your Pi Commerce invoice.</Note>}
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-6 py-3">
          <Button variant="outline" size="sm" onClick={onClose} className="h-8 text-xs">Cancel</Button>
          <Button size="sm" onClick={save} className="h-8 text-xs">Save pool</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
