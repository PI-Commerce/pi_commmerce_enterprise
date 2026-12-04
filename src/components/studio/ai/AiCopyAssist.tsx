import { useMemo, useRef, useState } from "react";
import {
  Sparkles, Wand2, RefreshCw, Check, AlertTriangle, Ban, ChevronDown, ChevronUp, ChevronLeft, ChevronRight,
  Copy, RotateCcw, CornerDownLeft, Loader2, PenLine, Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useBrandKit } from "@/lib/studio-brand";
import {
  improveCopy, fixCopy, copyGuardrails, variablesIn, changedWords,
  AI_TONES, AI_IMPROVE_OPS, COPY_MODELS,
  type AiTone, type AiImproveOp, type CopyIssue,
} from "@/lib/studio-ai";
import type { StudioChannel } from "@/lib/studio-model";

/** What a drafter returns: the copy, an optional card title, and the variable names behind positional slots. */
export type CopySuggestion = { title?: string; body: string; varNames?: string[] };

type Version = CopySuggestion & {
  id: string;
  /** Where it came from, e.g. "Option 2" or "Shorter, from Option 2". */
  label: string;
  /** The text it was derived from (Improve / Fix), for change highlighting. */
  base?: string;
  /** Variables it must keep (those of its base). */
  baseVars?: string[];
};

type LastAction =
  | { kind: "write" }
  | { kind: "improve"; op: AiImproveOp; tone?: AiTone; instruction?: string };

/** Simulated model round-trip so the prototype behaves like the on-demand call. */
const MODEL_LATENCY_MS = 650;

const OP_LABEL: Record<AiImproveOp, string> = {
  rephrase: "Rephrased", shorter: "Shorter", longer: "Longer", tone: "Tone", gsm: "GSM-7 safe", instruction: "Edited", fix: "Fixed",
};

/**
 * AI Assist inside every channel builder (Sprinklr-style writing assistant).
 *
 * Two modes, one result card:
 *  - **Write**: a brief and a tone produce 3 options in one call.
 *  - **Improve**: act on the option you are viewing (or on your current copy):
 *    Rephrase, Shorter, Longer, Change tone, channel extras, or a free-text
 *    instruction. Every action adds a version; nothing is overwritten.
 *
 * The result card pages through versions (‹ ›), highlights what changed,
 * shows length, variables and guardrail issues, and offers Fix issues, Use
 * this, Copy, Retry and Restart. Improve never drops variables; if a version
 * would, it is blocked. Each action is a separate on-demand model call.
 */
export function AiCopyAssist({
  channel, current, limit, category, emojiMax, draft, onAccept, extraChecks, placeholder, footer, defaultOpen = true,
}: {
  channel: StudioChannel;
  /** The copy currently in the field (Improve works on it when no version is selected). */
  current: string;
  /** Character limit of the target field. */
  limit: number;
  category?: string;
  emojiMax?: number;
  /** Channel drafter: brief + tone + variant → suggestion. */
  draft: (args: { prompt: string; tone: AiTone; brandTone: string; variant: number }) => CopySuggestion;
  onAccept: (s: CopySuggestion) => void;
  /** Channel-specific checks (e.g. DLT rules for SMS). */
  extraChecks?: (body: string) => CopyIssue[];
  placeholder?: string;
  /** Channel-specific extras under the version (e.g. SMS DLT registration text). */
  footer?: (s: CopySuggestion) => React.ReactNode;
  defaultOpen?: boolean;
}) {
  const brand = useBrandKit();
  const [open, setOpen] = useState(defaultOpen);
  const [mode, setMode] = useState<"write" | "improve">(current.trim() ? "improve" : "write");
  const [prompt, setPrompt] = useState("");
  const [tone, setTone] = useState<AiTone>("Brand voice");
  const [instruction, setInstruction] = useState("");
  const [versions, setVersions] = useState<Version[]>([]);
  const versionsRef = useRef<Version[]>([]);
  const commit = (next: Version[]) => { versionsRef.current = next; setVersions(next); };
  const [idx, setIdx] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [applied, setApplied] = useState<string | null>(null);
  const last = useRef<LastAction | null>(null);
  const batch = useRef(0);
  const retries = useRef(0);

  const active = versions[idx];
  const working = active
    ? { text: active.body, title: active.title, varNames: active.varNames, label: `version ${idx + 1}` }
    : current.trim()
      ? { text: current, title: undefined, varNames: undefined, label: "your current copy" }
      : null;

  /** Run an action after the simulated model latency; push its versions and select the first new one. */
  const run = (label: string, make: () => Version[]) => {
    setBusy(label);
    setTimeout(() => {
      const prev = versionsRef.current;
      const made = make().filter((v) => v.body.trim());
      setBusy(null);
      // Drop duplicates (within the batch and against existing versions).
      const fresh = made.filter((v, i) =>
        !prev.some((p) => p.body === v.body && p.title === v.title)
        && made.findIndex((m) => m.body === v.body && m.title === v.title) === i);
      if (!fresh.length) { toast.info("That gives the same text as an existing version. Try an instruction instead."); return; }
      commit([...prev, ...fresh.map((v, i) => (/^Option \d+$/.test(v.label) ? { ...v, label: `Option ${prev.length + i + 1}` } : v))]);
      setIdx(prev.length);
    }, MODEL_LATENCY_MS);
  };

  const write = () => {
    if (!prompt.trim()) { toast.info("Describe the message you want first"); return; }
    last.current = { kind: "write" };
    const b = batch.current++;
    run("Writing 3 options", () => {
      const a = draft({ prompt, tone, brandTone: brand.tone, variant: b * 2 });
      const c = draft({ prompt, tone, brandTone: brand.tone, variant: b * 2 + 1 });
      const third = { ...a, body: improveCopy({ text: a.body, op: "rephrase", channel, variant: b + 1 }) };
      return [a, c, third].map((s, i) => ({ ...s, id: `v${Date.now()}_${i}`, label: `Option ${i + 1}` }));
    });
  };

  const improve = (op: AiImproveOp, extra?: { tone?: AiTone; instruction?: string }) => {
    if (!working) { toast.info("Write something in the field, or generate options first"); return; }
    last.current = { kind: "improve", op, ...extra };
    const base = working;
    const variant = retries.current;
    const what = op === "tone" ? `${extra?.tone} tone` : op === "instruction" ? `"${extra?.instruction}"` : OP_LABEL[op];
    run(op === "instruction" ? "Applying your instruction" : `Making it ${what.toLowerCase()}`, () => {
      const body = op === "fix"
        ? fixCopy({ text: base.text, channel, limit, category, emojiMax })
        : improveCopy({ text: base.text, op, channel, tone: extra?.tone, brandTone: brand.tone, instruction: extra?.instruction, variant });
      return [{
        id: `v${Date.now()}`,
        title: base.title,
        body,
        varNames: base.varNames,
        base: base.text,
        baseVars: op === "fix" ? undefined : variablesIn(base.text),
        label: `${op === "tone" ? `${extra?.tone} tone` : OP_LABEL[op]}, from ${base.label}`,
      }];
    });
  };

  const retry = () => {
    const a = last.current;
    if (!a) return;
    retries.current += 1;
    if (a.kind === "write") write();
    else improve(a.op, { tone: a.tone, instruction: a.instruction });
  };

  const restart = () => {
    commit([]); setIdx(0); setPrompt(""); setInstruction(""); setApplied(null);
    last.current = null; batch.current = 0; retries.current = 0;
    setMode(current.trim() ? "improve" : "write");
  };

  const issues = useMemo(() => {
    if (!active) return [];
    return [
      ...copyGuardrails({ channel, text: active.body, limit, category, emojiMax, baseVars: active.baseVars }),
      ...(extraChecks ? extraChecks(active.body) : []),
    ];
  }, [active, channel, limit, category, emojiMax, extraChecks]);
  const blocking = issues.some((i) => i.level === "error");
  const fixable = issues.some((i) => !i.text.startsWith("This version dropped"));
  const vars = active ? variablesIn(`${active.title ?? ""} ${active.body}`) : [];
  const improveOps = AI_IMPROVE_OPS.filter((o) => !o.channels || o.channels.includes(channel));

  const use = () => {
    if (!active) return;
    onAccept({ title: active.title, body: active.body, varNames: active.varNames });
    setApplied(active.id);
    toast.success("Applied to the template");
  };

  return (
    <div className="rounded-lg border border-primary/25 bg-primary/[0.04]">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 px-3 py-2 text-left">
        <Sparkles className="h-3.5 w-3.5 text-primary" />
        <span className="text-[12px] font-semibold uppercase tracking-wide text-primary">AI Assist</span>
        <span className="rounded-full border border-primary/20 bg-background px-1.5 py-px text-[9.5px] font-medium text-muted-foreground">
          {COPY_MODELS.inline.label}
        </span>
        <span className="ml-auto truncate text-[10.5px] text-muted-foreground">Brand voice: {brand.tone}</span>
        {open ? <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />}
      </button>

      {open && (
        <div className="space-y-2.5 border-t border-primary/15 px-3 pb-3 pt-2.5">
          {/* Mode */}
          <div className="inline-flex items-center gap-0.5 rounded-md border border-border bg-background p-0.5">
            <ModeTab active={mode === "write"} onClick={() => setMode("write")}><Wand2 className="h-3 w-3" /> Write new</ModeTab>
            <ModeTab active={mode === "improve"} onClick={() => setMode("improve")}><PenLine className="h-3 w-3" /> Improve</ModeTab>
          </div>

          {mode === "write" ? (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); write(); } }}
                placeholder={placeholder ?? "Describe your message, e.g. 'Diwali offer on bill payments, ends Friday'"}
                className="h-8 min-w-48 flex-1 bg-background text-[12.5px]"
              />
              <Select value={tone} onValueChange={(v) => setTone(v as AiTone)}>
                <SelectTrigger className="h-8 w-36 bg-background text-[12px]"><SelectValue /></SelectTrigger>
                <SelectContent>{AI_TONES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
              </Select>
              <Button size="sm" className="h-8 gap-1.5 text-[12px]" onClick={write} disabled={!!busy}>
                <Wand2 className="h-3.5 w-3.5" /> Write 3 options
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-[10.5px] text-muted-foreground">
                {working ? <>Working on <span className="font-medium text-foreground">{working.label}</span>. Each action adds a new version.</> : "Write something in the field, or generate options first."}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                {improveOps.map(({ op, label }) => (
                  <Chip key={op} disabled={!working || !!busy} onClick={() => improve(op)}>{label}</Chip>
                ))}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild disabled={!working || !!busy}>
                    <button type="button" className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground disabled:opacity-50">
                      Change tone <ChevronDown className="h-3 w-3" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-44">
                    {AI_TONES.map((t) => (
                      <DropdownMenuItem key={t} onSelect={() => improve("tone", { tone: t })} className="text-[12px]">{t}</DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && instruction.trim()) { e.preventDefault(); improve("instruction", { instruction }); setInstruction(""); } }}
                  placeholder="Tell AI what to change, e.g. 'mention free delivery' or 'more formal'"
                  disabled={!working}
                  className="h-8 flex-1 bg-background text-[12.5px]"
                />
                <Button
                  size="sm" variant="outline" className="h-8 gap-1 text-[12px]"
                  disabled={!working || !instruction.trim() || !!busy}
                  onClick={() => { improve("instruction", { instruction }); setInstruction(""); }}
                >
                  <CornerDownLeft className="h-3.5 w-3.5" /> Apply
                </Button>
              </div>
            </div>
          )}

          {/* Result card */}
          {busy ? (
            <div className="rounded-md border border-border bg-background p-2.5">
              <p className="mb-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" /> {busy} with {COPY_MODELS.inline.label}…
              </p>
              <div className="space-y-1.5">
                <div className="h-3 w-11/12 animate-pulse rounded bg-secondary" />
                <div className="h-3 w-4/5 animate-pulse rounded bg-secondary" />
                <div className="h-3 w-2/3 animate-pulse rounded bg-secondary" />
              </div>
            </div>
          ) : active ? (
            <div className="rounded-md border border-border bg-background p-2.5">
              <div className="mb-1.5 flex items-center gap-1.5">
                <button type="button" onClick={() => setIdx((i) => Math.max(0, i - 1))} disabled={idx === 0} className="grid h-6 w-6 place-items-center rounded text-muted-foreground hover:bg-accent disabled:opacity-30" aria-label="Previous version">
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="text-[11px] font-medium tabular-nums text-foreground">{idx + 1} / {versions.length}</span>
                <button type="button" onClick={() => setIdx((i) => Math.min(versions.length - 1, i + 1))} disabled={idx >= versions.length - 1} className="grid h-6 w-6 place-items-center rounded text-muted-foreground hover:bg-accent disabled:opacity-30" aria-label="Next version">
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <span className="truncate text-[10.5px] text-muted-foreground">{active.label}</span>
                {applied === active.id && <span className="rounded-full bg-success/10 px-1.5 py-px text-[9.5px] font-medium text-success">Applied</span>}
                <button type="button" onClick={restart} className="ml-auto inline-flex items-center gap-1 text-[10.5px] text-muted-foreground hover:text-foreground">
                  <RotateCcw className="h-3 w-3" /> Restart
                </button>
              </div>

              {active.title && <p className="mb-1 text-[12.5px] font-semibold text-foreground"><Rendered text={active.title} /></p>}
              <p className="whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-foreground">
                <Rendered text={active.body} base={active.base} />
              </p>

              <div className="mt-1.5 flex flex-wrap gap-x-3 text-[10.5px] text-muted-foreground">
                <span className={cn(active.body.length > limit && "font-medium text-destructive")}>{active.body.length}/{limit} characters</span>
                <span>{vars.length ? `${vars.length} variable${vars.length > 1 ? "s" : ""}: ${vars.join(" ")}` : "No variables"}</span>
                {active.base && <span className="text-emerald-700 dark:text-emerald-300">Highlighted: what changed</span>}
              </div>

              {issues.length > 0 && (
                <div className="mt-1.5 rounded-md border border-border bg-secondary/40 p-2">
                  <ul className="space-y-0.5">
                    {issues.map((i) => (
                      <li key={i.text} className={cn("flex items-start gap-1.5 text-[10.5px] leading-snug", i.level === "error" ? "text-destructive" : "text-amber-700 dark:text-amber-300")}>
                        {i.level === "error" ? <Ban className="mt-px h-3 w-3 shrink-0" /> : <AlertTriangle className="mt-px h-3 w-3 shrink-0" />}
                        {i.text}
                      </li>
                    ))}
                  </ul>
                  {fixable && (
                    <Button size="sm" variant="outline" className="mt-1.5 h-6 gap-1 text-[11px]" onClick={() => improve("fix")} disabled={!!busy}>
                      <Wrench className="h-3 w-3" /> Fix issues
                    </Button>
                  )}
                </div>
              )}

              {footer?.(active)}

              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Button size="sm" className="h-7 gap-1 text-[11.5px]" disabled={blocking} onClick={use}>
                  <Check className="h-3.5 w-3.5" /> Use this
                </Button>
                <Button
                  size="sm" variant="outline" className="h-7 gap-1 text-[11.5px]"
                  onClick={() => navigator.clipboard?.writeText(active.title ? `${active.title}\n${active.body}` : active.body).then(() => toast.success("Copied"))}
                >
                  <Copy className="h-3.5 w-3.5" /> Copy
                </Button>
                <Button size="sm" variant="ghost" className="h-7 gap-1 text-[11.5px]" onClick={retry} disabled={!last.current}>
                  <RefreshCw className="h-3.5 w-3.5" /> Retry
                </Button>
                {blocking && <span className="text-[10.5px] text-destructive">Fix the errors above to use this version.</span>}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

function ModeTab({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11.5px] font-medium transition-colors",
        active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function Chip({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground disabled:opacity-50"
    >
      {children}
    </button>
  );
}

/** Copy with variables as chips and, when derived from a base, changed words highlighted. */
function Rendered({ text, base }: { text: string; base?: string }) {
  const changed = base ? changedWords(base, text) : null;
  const tokens = text.split(/(\s+)/);
  let w = 0;
  return (
    <>
      {tokens.map((tok, i) => {
        if (/^\s+$/.test(tok) || tok === "") return <span key={i}>{tok}</span>;
        const isChanged = changed ? changed[w] : false;
        w++;
        const parts = tok.split(/(\{\{\s*[\w.]+\s*\}\}|\{#\w+#\})/g).filter(Boolean);
        return (
          <span key={i} className={cn(isChanged && "rounded-sm bg-emerald-500/15 text-emerald-900 dark:text-emerald-200")}>
            {parts.map((p, j) =>
              /^\{\{|^\{#/.test(p)
                ? <span key={j} className="rounded bg-primary/10 px-0.5 font-mono text-[11.5px] text-primary">{p}</span>
                : <span key={j}>{p}</span>,
            )}
          </span>
        );
      })}
    </>
  );
}
