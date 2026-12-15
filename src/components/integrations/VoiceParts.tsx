import { useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeftRight, Check, Copy, Grid3x3, Loader2, Lock, Map as MapIcon, Network, PhoneIncoming, PhoneOutgoing, Server, Smartphone, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  PROVIDERS, STATUS_LABEL, gatesPassed, GATES,
  type Capabilities, type ConnectionKind, type HealthTone, type ProviderId, type VoiceConnection,
} from "@/lib/voice-numbers";
import { PHASE_LABEL, setPhaseLabels, usePhaseLabels, type Phase } from "@/lib/voice-phases";

/* Shared building blocks for Channels -> Voice: badges, copy boxes, fields. */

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

export function HealthBadge({ tone, label, spin }: { tone: HealthTone; label: string; spin?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium", TONE_BADGE[tone])}>
      {spin ? <Loader2 className="h-3 w-3 animate-spin" /> : <span className={cn("h-1.5 w-1.5 rounded-full", TONE_DOT[tone])} />}
      {label}
    </span>
  );
}

/** Live, or how far along setup is ("Go-live tests · 3 of 6"). */
export function ConnectionStatusBadge({ c }: { c: VoiceConnection }) {
  if (c.status === "live") return <HealthBadge tone="good" label="Live" />;
  if (c.status === "certifying") return <HealthBadge tone="warn" label={`Go-live tests · ${gatesPassed(c)} of ${GATES.length}`} />;
  return <HealthBadge tone="muted" label={STATUS_LABEL[c.status]} />;
}

/** Monogram tile for a telephony provider. */
export function ProviderMark({ provider, small }: { provider: ProviderId; small?: boolean }) {
  const p = PROVIDERS[provider];
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-lg font-semibold", p.tint, small ? "h-6 w-6 text-[10px]" : "h-8 w-8 text-[12px]")} aria-hidden>
      {p.name.slice(0, 2)}
    </span>
  );
}

const KIND_ICON: Record<ConnectionKind, React.ComponentType<{ className?: string }>> = {
  pi: Grid3x3,
  provider: Server,
  sip: Network,
  private_sip: Lock,
  app_wss: Smartphone,
};

const KIND_TINT: Record<ConnectionKind, string> = {
  pi: "bg-foreground text-background",
  provider: "bg-secondary text-foreground",
  sip: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  private_sip: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
  app_wss: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
};

/** Icon tile for a connection. Provider accounts show the provider's monogram. */
export function ConnectionMark({ kind, conn, small }: { kind?: ConnectionKind; conn?: VoiceConnection; small?: boolean }) {
  const k = conn?.kind ?? kind ?? "sip";
  if (k === "provider" && conn?.account) return <ProviderMark provider={conn.account.provider} small={small} />;
  const Icon = KIND_ICON[k];
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-lg", KIND_TINT[k], small ? "h-6 w-6" : "h-8 w-8")} aria-hidden>
      <Icon className={small ? "h-3.5 w-3.5" : "h-4 w-4"} />
    </span>
  );
}

/* ------------------------------ Roadmap labels ------------------------------ */

const PHASE_STYLE: Record<Phase, string> = {
  now: "border-success/40 bg-success/10 text-success",
  instant: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  next: "border-warning/40 bg-warning/10 text-warning",
  end: "border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300",
};

/** Which phase a feature belongs to. Shown only while roadmap labels are on. */
export function PhaseTag({ phase, className }: { phase: Phase; className?: string }) {
  const on = usePhaseLabels();
  if (!on) return null;
  return (
    <span className={cn("inline-flex shrink-0 items-center whitespace-nowrap rounded-md border px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide", PHASE_STYLE[phase], className)}>
      {PHASE_LABEL[phase]}
    </span>
  );
}

/** Turns roadmap labels on and off across Voice and Inbound. */
export function PhaseSwitch() {
  const on = usePhaseLabels();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => setPhaseLabels(!on)}
      className={cn(
        "inline-flex h-8 items-center gap-2 rounded-md border px-2.5 text-xs transition-colors",
        on ? "border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300" : "border-border text-muted-foreground hover:text-foreground",
      )}
      title="Show which phase each feature belongs to"
    >
      <MapIcon className="h-3.5 w-3.5" />
      Roadmap labels
      <span className={cn("relative h-4 w-7 rounded-full transition-colors", on ? "bg-violet-500" : "bg-muted-foreground/30")}>
        <span className={cn("absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all", on ? "left-3.5" : "left-0.5")} />
      </span>
    </button>
  );
}

/** A legend of the four phases, shown under page headers while labels are on. */
export function PhaseLegend() {
  const on = usePhaseLabels();
  if (!on) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
      {(Object.keys(PHASE_LABEL) as Phase[]).map((p) => <PhaseTag key={p} phase={p} />)}
      <span>Each feature shows the phase it ships in.</span>
    </div>
  );
}

/* ------------------------------ Capabilities ------------------------------ */

/** What a number can do: incoming, outgoing, keypad input, transfer to a person. */
export function CapabilityBadges({ caps, compact }: { caps: Capabilities; compact?: boolean }) {
  const items: { on: boolean; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { on: caps.incoming, label: "Incoming", icon: PhoneIncoming },
    { on: caps.outgoing, label: "Outgoing", icon: PhoneOutgoing },
    { on: caps.keypad, label: "Keypad", icon: Grid3x3 },
    { on: caps.transfer, label: "Transfer", icon: ArrowLeftRight },
  ];
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((i) => (
        <span
          key={i.label}
          title={`${i.label}: ${i.on ? "supported" : "not supported on this number"}`}
          className={cn(
            "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10.5px] font-medium",
            i.on ? "border-border bg-secondary text-foreground" : "border-dashed border-border text-muted-foreground/60 line-through",
          )}
        >
          <i.icon className="h-2.5 w-2.5" />
          {!compact && i.label}
        </span>
      ))}
    </div>
  );
}

export function copyText(value: string, what = "Copied") {
  void navigator.clipboard?.writeText(value).then(
    () => toast.success(what),
    () => toast.error("Couldn't copy. Select the text and copy it instead."),
  );
}

/** A value to paste somewhere else, with a copy button. */
export function CopyBox({ label, value, hint }: { label?: string; value: string; hint?: React.ReactNode }) {
  const [done, setDone] = useState(false);
  return (
    <div className="min-w-0">
      {label && <p className="mb-1 text-[11.5px] font-medium text-muted-foreground">{label}</p>}
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded-md border border-border bg-secondary/40 px-3 py-2 font-mono text-[12px] leading-relaxed">{value}</code>
        <Button
          variant="outline"
          size="sm"
          onClick={() => { copyText(value, `${label ?? "Value"} copied`); setDone(true); setTimeout(() => setDone(false), 1500); }}
          className="h-8 shrink-0 gap-1.5 text-xs"
          aria-label={`Copy ${label ?? "value"}`}
        >
          {done ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        </Button>
      </div>
      {hint && <p className="mt-1 text-[11.5px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** A labelled value. `wrap` lets long values run onto more lines instead of cutting off. */
export function Readout({ label, value, mono, wrap }: { label: string; value: string; mono?: boolean; wrap?: boolean }) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-card px-3 py-2.5">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={cn("mt-0.5 text-[13px] font-medium", wrap ? "break-words" : "truncate", mono && "font-mono tabular-nums")} title={value}>{value}</p>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1.5 block text-[12.5px] font-medium">{label}</label>
      {children}
      {hint && <p className="mt-1.5 text-[11.5px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Block({ title, icon: Icon, action, children }: {
  title: string; icon?: React.ComponentType<{ className?: string }>; action?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
          {Icon && <Icon className="h-3.5 w-3.5" />} {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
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

export function Note({ icon: Icon, tone, children }: {
  icon: React.ComponentType<{ className?: string }>; tone?: "warn"; children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2 text-[11.5px]",
        tone === "warn" ? "border-warning/30 bg-warning/5 text-foreground/80" : "border-border bg-secondary/30 text-muted-foreground",
      )}
    >
      <Icon className={cn("mt-px h-3.5 w-3.5 shrink-0", tone === "warn" ? "text-warning" : "text-muted-foreground")} />
      <div>{children}</div>
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon?: React.ComponentType<{ className?: string }> }[];
}) {
  return (
    <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-secondary/60 p-1" role="radiogroup">
      {options.map((o) => {
        const active = o.value === value;
        const OIcon = o.icon;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] transition-colors",
              active ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {OIcon && <OIcon className="h-3.5 w-3.5" />} {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** A checkbox row with a title and a line of explanation. */
export function CheckRow({ checked, onChange, title, desc }: {
  checked: boolean; onChange: (v: boolean) => void; title: string; desc?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        "flex w-full items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors",
        checked ? "border-foreground/40 bg-accent" : "border-border hover:bg-accent/50",
      )}
    >
      <span className={cn("mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded border", checked ? "border-foreground bg-foreground text-background" : "border-muted-foreground/50")}>
        {checked && <Check className="h-3 w-3" />}
      </span>
      <span className="min-w-0">
        <span className="block text-[12.5px] font-medium text-foreground">{title}</span>
        {desc && <span className="mt-0.5 block text-[11.5px] text-muted-foreground">{desc}</span>}
      </span>
    </button>
  );
}

/** A list of values (IPs, subnets) added one at a time and shown as removable chips. */
export function ListInput({ values, onChange, placeholder, validate, max, invalidMessage, addLabel = "Add" }: {
  values: string[];
  onChange: (v: string[]) => void;
  placeholder: string;
  validate: (s: string) => boolean;
  max?: number;
  invalidMessage: string;
  addLabel?: string;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const v = draft.trim();
    if (!v) return;
    if (!validate(v)) { toast.error("Check the value", { description: invalidMessage }); return; }
    if (values.includes(v)) { setDraft(""); return; }
    if (max && values.length >= max) { toast.error(`Up to ${max} entries`); return; }
    onChange([...values, v]);
    setDraft("");
  };
  return (
    <div>
      <div className="flex items-center gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          placeholder={placeholder}
          className="h-9 font-mono text-sm"
        />
        <Button type="button" variant="outline" size="sm" onClick={add} className="h-9 shrink-0 text-xs">{addLabel}</Button>
      </div>
      {values.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {values.map((v) => (
            <span key={v} className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary px-2 py-1 font-mono text-[11.5px]">
              {v}
              <button
                type="button"
                onClick={() => onChange(values.filter((x) => x !== v))}
                className="text-muted-foreground hover:text-foreground"
                aria-label={`Remove ${v}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
