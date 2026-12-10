/**
 * Building blocks for showing a {@link JourneyBrief}: channel chips, the setup
 * checklist, the audience schema and the step-by-step flow. Shared by the
 * Explore workflow preview panel and Ask Pi's "Journey brief" message so the two
 * always read the same.
 */
import { useState } from "react";
import {
  ChevronRight, MessageCircle, MessageSquare, MessageSquareText, Phone, Bot,
  ListChecks, Users, Waypoints, Radio, CornerDownRight, Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { NODE_ICONS } from "@/components/workflow/nodes";
import { CHANNEL_LABEL, type BriefChannel, type BriefStep, type JourneyBrief } from "@/lib/journey-brief";

const CHANNEL_ICON: Record<BriefChannel, React.ComponentType<{ className?: string }>> = {
  whatsapp: MessageCircle,
  sms: MessageSquare,
  rcs: MessageSquareText,
  voice: Phone,
  chat: Bot,
};

export function BriefHeading({ icon: Icon, label, count }: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  count?: number;
}) {
  return (
    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
      <Icon className="h-3.5 w-3.5" /> {label}{count != null && <span className="font-medium"> · {count}</span>}
    </div>
  );
}

export function ChannelChips({ channels }: { channels: BriefChannel[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {channels.map((c) => {
        const Icon = CHANNEL_ICON[c];
        return (
          <span key={c} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-[12px] text-foreground">
            <Icon className="h-3.5 w-3.5 text-muted-foreground" /> {CHANNEL_LABEL[c]}
          </span>
        );
      })}
    </div>
  );
}

export function SetupList({ brief, done }: { brief: JourneyBrief; done?: Set<string> }) {
  return (
    <ol className="space-y-1.5">
      {brief.setup.map((s, i) => (
        <li key={s.id} className="flex items-start gap-2.5 text-[12.5px] leading-snug text-foreground">
          <span className={cn(
            "mt-px grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border text-[10px] tabular-nums",
            done?.has(s.id) ? "border-success/40 bg-success/15 text-success" : "border-border text-muted-foreground",
          )}>{i + 1}</span>
          <span className={cn(done?.has(s.id) && "text-muted-foreground line-through")}>{s.label}</span>
        </li>
      ))}
    </ol>
  );
}

export function SchemaTable({ brief }: { brief: JourneyBrief }) {
  const used = new Set(brief.attributesUsed);
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      {brief.audience.fields.map((f, i) => (
        <div key={f.name} className={cn("flex items-center justify-between gap-2 px-3 py-1.5 text-[12px]", i > 0 && "border-t border-border")}>
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-mono text-foreground">{f.name}</span>
            {f.name === brief.audience.phoneField && (
              <span className="rounded bg-accent px-1 text-[9.5px] font-medium text-muted-foreground">phone</span>
            )}
            {used.has(f.name) && f.name !== brief.audience.phoneField && (
              <span className="rounded bg-ai/10 px-1 text-[9.5px] font-medium text-ai" title="Read by a step in this journey">used</span>
            )}
          </span>
          <span className="shrink-0 text-muted-foreground">{f.type}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Every step in flow order. A row expands to what the step does, its rules or
 * example content, and where each branch leads. `onFocus` lets the host
 * highlight that node on its graph.
 */
export function StepList({ brief, focusedId, onFocus, compact }: {
  brief: JourneyBrief;
  focusedId?: string | null;
  onFocus?: (id: string) => void;
  compact?: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const steps = brief.steps.filter((s) => s.kind !== "start");
  return (
    <div className="space-y-1">
      {steps.map((s) => (
        <StepRow
          key={s.id}
          step={s}
          open={open === s.id}
          focused={focusedId === s.id}
          compact={compact}
          onToggle={() => {
            setOpen((o) => (o === s.id ? null : s.id));
            onFocus?.(s.id);
          }}
        />
      ))}
    </div>
  );
}

function StepRow({ step, open, focused, compact, onToggle }: {
  step: BriefStep;
  open: boolean;
  focused: boolean;
  compact?: boolean;
  onToggle: () => void;
}) {
  const Icon = NODE_ICONS[step.kind] ?? Sparkles;
  const ex = step.example;
  return (
    <div className={cn("rounded-lg border transition-colors", focused ? "border-ai/40 bg-ai/[0.04]" : "border-transparent hover:border-border")}>
      <button onClick={onToggle} className="flex w-full items-start gap-2.5 px-2 py-1.5 text-left">
        <span className="mt-0.5 w-5 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">{step.n}</span>
        <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12.5px] font-medium text-foreground">{step.title}</span>
          {!open && !compact && <span className="line-clamp-1 text-[11.5px] text-muted-foreground">{step.summary}</span>}
        </span>
        <ChevronRight className={cn("mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
      </button>
      {open && (
        <div className="space-y-2 pb-2.5 pl-[52px] pr-3 text-[12px] leading-relaxed">
          <p className="text-foreground">{step.summary}</p>
          {step.details.length > 0 && (
            <ul className="space-y-0.5 text-muted-foreground">
              {step.details.map((d) => <li key={d}>{d}</li>)}
            </ul>
          )}
          {ex?.body && (
            <p className="whitespace-pre-wrap rounded-md border border-border bg-secondary/40 px-2.5 py-1.5 text-[11.5px] text-foreground">{ex.body}</p>
          )}
          {step.needs && (
            <p className="text-[11.5px] text-muted-foreground"><span className="font-medium text-foreground">You'll need:</span> {step.needs}</p>
          )}
          {step.outputs.length > 0 && (
            <div className="space-y-0.5">
              {step.outputs.map((o, i) => (
                <div key={`${o.label}-${i}`} className="flex items-start gap-1.5 text-[11.5px]">
                  <CornerDownRight className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground" />
                  <span className="text-muted-foreground">
                    <span className="text-foreground">{o.label}</span>
                    {" -> "}
                    {o.toN ? <>{o.toN}. {o.toTitle}</> : <span className="italic">not connected</span>}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The full brief, section by section (Explore panel and the expanded brief card). */
export function BriefBody({ brief, focusedId, onFocus }: {
  brief: JourneyBrief;
  focusedId?: string | null;
  onFocus?: (id: string) => void;
}) {
  return (
    <div className="space-y-5">
      {brief.whoFor && (
        <div className="space-y-1.5">
          <BriefHeading icon={Users} label="Who it's for" />
          <p className="text-[12.5px] leading-relaxed text-foreground">{brief.whoFor}</p>
        </div>
      )}
      {brief.channels.length > 0 && (
        <div className="space-y-2">
          <BriefHeading icon={Radio} label="Channels" />
          <ChannelChips channels={brief.channels} />
        </div>
      )}
      <div className="space-y-2">
        <BriefHeading icon={ListChecks} label="Setup before launch" count={brief.setup.length} />
        <SetupList brief={brief} />
      </div>
      {brief.audience.fields.length > 0 && (
        <div className="space-y-2">
          <BriefHeading icon={Users} label="Audience schema" count={brief.audience.fields.length} />
          <SchemaTable brief={brief} />
        </div>
      )}
      <div className="space-y-2">
        <BriefHeading icon={Waypoints} label="How it flows" count={brief.steps.length - 1} />
        <StepList brief={brief} focusedId={focusedId} onFocus={onFocus} />
      </div>
    </div>
  );
}
