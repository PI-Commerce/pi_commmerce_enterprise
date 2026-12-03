import { useMemo, useState } from "react";
import { Sparkles, Wand2, RefreshCw, Check, X, AlertTriangle, Ban, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useBrandKit } from "@/lib/studio-brand";
import {
  refineCopy, copyGuardrails, AI_TONES, AI_REFINE_OPS, COPY_MODELS,
  type AiTone, type AiRefineOp, type CopyIssue,
} from "@/lib/studio-ai";
import type { StudioChannel } from "@/lib/studio-model";

export type CopySuggestion = { title?: string; body: string };

/**
 * The shared AI Assist panel inside every channel builder. Each channel wraps it
 * with its own drafter and rules (WhatsApp / RCS / SMS sub-stories), so the
 * concept is identical everywhere:
 *
 *  1. Describe the message, pick a tone (defaults to the Brand kit's voice).
 *  2. Generate: the draft appears as a *suggestion*, never straight in the field.
 *  3. See its length against the field limit, its variables, and every guardrail
 *     issue (errors block "Use this"; warnings explain).
 *  4. Use this / Regenerate / Discard. Refine chips rework the suggestion (or the
 *     current copy) into a new suggestion.
 */
export function AiCopyAssist({
  channel, current, limit, category, emojiMax, draft, onAccept, extraChecks, placeholder, footer, defaultOpen = true,
}: {
  channel: StudioChannel;
  /** The copy currently in the field (refine works on it when there's no suggestion). */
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
  /** Channel-specific extras under the suggestion (e.g. SMS DLT registration text). */
  footer?: (s: CopySuggestion | null) => React.ReactNode;
  defaultOpen?: boolean;
}) {
  const brand = useBrandKit();
  const [open, setOpen] = useState(defaultOpen);
  const [prompt, setPrompt] = useState("");
  const [tone, setTone] = useState<AiTone>("Brand voice");
  const [variant, setVariant] = useState(0);
  const [suggestion, setSuggestion] = useState<CopySuggestion | null>(null);

  const run = (v = variant) => {
    if (!prompt.trim()) { toast.info("Describe the message you want first"); return; }
    setSuggestion(draft({ prompt, tone, brandTone: brand.tone, variant: v }));
  };

  const refine = (op: AiRefineOp) => {
    const base = suggestion?.body ?? current;
    if (!base.trim()) { toast.info("Write or generate some copy first"); return; }
    setSuggestion({ title: suggestion?.title, body: refineCopy(base, op) });
  };

  const issues = useMemo(() => {
    if (!suggestion) return [];
    return [
      ...copyGuardrails({ channel, text: suggestion.body, limit, category, emojiMax }),
      ...(extraChecks ? extraChecks(suggestion.body) : []),
    ];
  }, [suggestion, channel, limit, category, emojiMax, extraChecks]);
  const blocking = issues.some((i) => i.level === "error");
  const vars = suggestion ? [...new Set([...suggestion.body.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]))] : [];
  const refineOps = AI_REFINE_OPS.filter((o) => !o.channels || o.channels.includes(channel));

  return (
    <div className="rounded-lg border border-primary/25 bg-primary/[0.04]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
      >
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
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setVariant(0); run(0); } }}
              placeholder={placeholder ?? "Describe your message, e.g. 'Diwali offer on bill payments, ends Friday'"}
              className="h-8 min-w-48 flex-1 bg-background text-[12.5px]"
            />
            <Select value={tone} onValueChange={(v) => setTone(v as AiTone)}>
              <SelectTrigger className="h-8 w-36 bg-background text-[12px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                {AI_TONES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button size="sm" className="h-8 gap-1.5 text-[12px]" onClick={() => { setVariant(0); run(0); }}>
              <Wand2 className="h-3.5 w-3.5" /> Generate
            </Button>
          </div>

          {suggestion && (
            <div className="rounded-md border border-border bg-background p-2.5">
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Suggestion</p>
              {suggestion.title && <p className="mb-1 text-[12.5px] font-semibold text-foreground"><Highlighted text={suggestion.title} /></p>}
              <p className="whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-foreground"><Highlighted text={suggestion.body} /></p>
              <div className="mt-1.5 flex flex-wrap gap-x-3 text-[10.5px] text-muted-foreground">
                <span className={cn(suggestion.body.length > limit && "font-medium text-destructive")}>{suggestion.body.length}/{limit} characters</span>
                {vars.length > 0 && <span>{vars.length} variable{vars.length > 1 ? "s" : ""}: {vars.join(", ")}</span>}
              </div>
              {issues.length > 0 && (
                <ul className="mt-1.5 space-y-0.5">
                  {issues.map((i) => (
                    <li key={i.text} className={cn("flex items-start gap-1.5 text-[10.5px] leading-snug", i.level === "error" ? "text-destructive" : "text-amber-700 dark:text-amber-300")}>
                      {i.level === "error" ? <Ban className="mt-px h-3 w-3 shrink-0" /> : <AlertTriangle className="mt-px h-3 w-3 shrink-0" />}
                      {i.text}
                    </li>
                  ))}
                </ul>
              )}
              {footer?.(suggestion)}
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Button size="sm" className="h-7 gap-1 text-[11.5px]" disabled={blocking} onClick={() => { onAccept(suggestion); setSuggestion(null); toast.success("Applied to the template"); }}>
                  <Check className="h-3.5 w-3.5" /> Use this
                </Button>
                <Button size="sm" variant="outline" className="h-7 gap-1 text-[11.5px]" onClick={() => { const v = variant + 1; setVariant(v); run(v); }}>
                  <RefreshCw className="h-3.5 w-3.5" /> Regenerate
                </Button>
                <Button size="sm" variant="ghost" className="h-7 gap-1 text-[11.5px]" onClick={() => setSuggestion(null)}>
                  <X className="h-3.5 w-3.5" /> Discard
                </Button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10.5px] text-muted-foreground">Refine {suggestion ? "suggestion" : "current copy"}:</span>
            {refineOps.map(({ op, label }) => (
              <button
                key={op}
                type="button"
                onClick={() => refine(op)}
                className="rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
              >
                {label}
              </button>
            ))}
          </div>
          {!suggestion && footer?.(null)}
        </div>
      )}
    </div>
  );
}

/** Copy with `{{variables}}` highlighted. */
function Highlighted({ text }: { text: string }) {
  const parts = text.split(/(\{\{\s*[\w.]+\s*\}\}|\{#\w+#\})/g);
  return (
    <>
      {parts.map((p, i) =>
        /^\{\{|^\{#/.test(p)
          ? <span key={i} className="rounded bg-primary/10 px-0.5 font-mono text-[11.5px] text-primary">{p}</span>
          : <span key={i}>{p}</span>,
      )}
    </>
  );
}
