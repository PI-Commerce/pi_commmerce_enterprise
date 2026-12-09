import { useEffect, useMemo, useState } from "react";
import {
  FlaskConical, X, Plus, Info, AlertTriangle, Clock, Check, CheckCheck, XCircle, Zap, Loader2,
} from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { MediaSlotField, type MediaValue } from "@/components/studio/MediaSlotField";
import type { MediaSlotSpec } from "@/lib/media-specs";
import {
  TEST_DAILY_LIMIT, TEST_MAX_RECIPIENTS, cooldownLeft, formatTestNumber, inPromoSmsWindow,
  liveSendOn, normalizeTestNumber, saveTestNumbers, sendTest, useTestState,
  type TestGate, type TestStep, type TestTarget,
} from "@/lib/template-test";

export type TestPreviewInput = {
  values: Record<string, string>;
  media: MediaValue | null;
  senderId: string;
};

/**
 * Send test: one dialog for WhatsApp, SMS and RCS. The caller passes a
 * channel-agnostic {@link TestTarget} plus its own phone preview, so the test
 * shows exactly the builder's preview, filled with the values being sent.
 *
 * Form → Send → live per-number status (Queued, Sent, Delivered, Read or Failed
 * with the channel's reason). Tests are free up to a daily limit and are kept out
 * of analytics, Inbox and webhooks.
 */
export function SendTestDialog({
  target, open, onOpenChange, renderPreview, mediaSlot, defaultMedia,
}: {
  target: TestTarget | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  renderPreview: (input: TestPreviewInput) => React.ReactNode;
  /** WhatsApp media header slot, when the template has one. */
  mediaSlot?: MediaSlotSpec | null;
  /** The template's saved header media (default for the test). */
  defaultMedia?: MediaValue | null;
}) {
  const st = useTestState();
  const [senderId, setSenderId] = useState("");
  const [recipients, setRecipients] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState<string | null>(null);
  const [saveNew, setSaveNew] = useState(true);
  const [values, setValues] = useState<Record<string, string>>({});
  const [media, setMedia] = useState<MediaValue | null>(null);
  const [results, setResults] = useState<Record<string, TestStep[]> | null>(null);
  const [now, setNow] = useState(Date.now());

  // Fresh state each time the dialog opens on a template.
  useEffect(() => {
    if (!open || !target) return;
    const usable = target.senders.filter((s) => !s.disabledReason);
    const preferred = target.channel === "whatsapp" && st.lastWaSender && usable.some((s) => s.id === st.lastWaSender)
      ? st.lastWaSender
      : usable[0]?.id ?? "";
    setSenderId(preferred);
    setRecipients(st.lastRecipients.slice(0, TEST_MAX_RECIPIENTS));
    setDraft("");
    setDraftError(null);
    setSaveNew(true);
    setValues(Object.fromEntries(target.variables.map((v) => [v.key, v.sample])));
    setMedia(defaultMedia ?? null);
    setResults(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, target?.templateId, target?.channel]);

  // Tick for cooldowns and the delivery timeline.
  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [open]);

  const [sentAt, setSentAt] = useState(0);

  if (!target) return null;

  const left = Math.max(0, TEST_DAILY_LIMIT - st.usedToday);
  const sender = target.senders.find((s) => s.id === senderId);
  const live = senderId ? liveSendOn(senderId) : undefined;
  const savedSet = new Set(st.saved.map((s) => s.e164));
  const unsavedPicked = recipients.filter((r) => !savedSet.has(r));

  const addDraft = () => {
    const parsed = normalizeTestNumber(draft);
    if (!parsed.e164) { setDraftError(parsed.error ?? "Invalid number"); return; }
    if (recipients.includes(parsed.e164)) { setDraft(""); setDraftError(null); return; }
    if (recipients.length >= TEST_MAX_RECIPIENTS) { setDraftError(`A test goes to at most ${TEST_MAX_RECIPIENTS} numbers.`); return; }
    setRecipients((r) => [...r, parsed.e164!]);
    setDraft("");
    setDraftError(null);
  };
  const toggleSaved = (e164: string) =>
    setRecipients((r) => (r.includes(e164) ? r.filter((x) => x !== e164) : r.length >= TEST_MAX_RECIPIENTS ? r : [...r, e164]));

  // Everything that stops the send, in plain words.
  const blockers: string[] = [];
  if (!senderId) blockers.push(target.senders.length ? `Pick a number to send from.` : "No sender is connected for this channel.");
  if (recipients.length === 0) blockers.push("Add at least one number to send the test to.");
  if (recipients.length > left) blockers.push(left === 0 ? `You've used all ${TEST_DAILY_LIMIT} free tests for today. The limit resets at midnight.` : `Only ${left} test${left === 1 ? "" : "s"} left today. Remove ${recipients.length - left} number${recipients.length - left === 1 ? "" : "s"}.`);
  const cooling = recipients.map((r) => [r, cooldownLeft(r, now)] as const).filter(([, s]) => s > 0);
  for (const [r, s] of cooling) blockers.push(`${formatTestNumber(r)} was just tested. Try again in ${s}s.`);
  const missing = target.variables.filter((v) => !values[v.key]?.trim());
  if (missing.length) blockers.push(`Fill in ${missing.map((m) => m.label).join(", ")}. Empty values are rejected by the channel.`);
  const tooLong = target.variables.filter((v) => v.maxLength && (values[v.key]?.length ?? 0) > v.maxLength);
  if (tooLong.length) blockers.push(`${tooLong.map((v) => v.label).join(", ")} ${tooLong.length === 1 ? "is" : "are"} longer than DLT allows.`);
  if (target.media && !media) blockers.push(`Add a header ${target.media.kind} for this test.`);
  const promoSmsClosed = target.channel === "sms" && target.promotional && !inPromoSmsWindow(new Date(now));
  if (promoSmsClosed) blockers.push("Promotional SMS is only delivered between 9 AM and 9 PM IST. Test again then, or test a transactional template.");

  // Heads-ups that don't block.
  const notes: { tone: "info" | "warn"; text: string }[] = [];
  if (live) notes.push({ tone: "info", text: `This sender is also working through ${live.name} (${live.pct}% sent). Your test goes ahead of it in the queue and doesn't pause it.` });
  if (sender?.warning) notes.push({ tone: "warn", text: sender.warning });
  if (target.channel === "whatsapp" && target.promotional) notes.push({ tone: "info", text: "Marketing template: WhatsApp caps how many marketing messages one person gets. Testing the same number many times can block it for 24 hours." });
  if (target.channel === "sms" && target.promotional && !promoSmsClosed) notes.push({ tone: "info", text: "Promotional SMS doesn't reach numbers on DND, and only delivers between 9 AM and 9 PM." });
  if (target.channel === "rcs") notes.push({ tone: "info", text: "The phone needs RCS turned on (Google Messages). If it can't receive RCS from this agent, the test fails and isn't sent as SMS." });

  const send = () => {
    if (blockers.length) return;
    if (saveNew && unsavedPicked.length) saveTestNumbers(unsavedPicked);
    setSentAt(Date.now());
    setResults(sendTest(target, recipients, senderId));
  };

  const channelName = target.channel === "whatsapp" ? "WhatsApp" : target.channel === "sms" ? "SMS" : "RCS";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-[920px] overflow-y-auto p-0">
        <div className="grid md:grid-cols-[minmax(0,1fr)_320px]">
          {/* Left: form or results */}
          <div className="flex min-w-0 flex-col gap-4 p-6">
            <DialogHeader className="space-y-1.5 text-left">
              <DialogTitle className="flex items-center gap-2 text-base">
                <FlaskConical className="h-4 w-4 text-primary" /> Send a test message
              </DialogTitle>
              <DialogDescription className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-mono text-foreground">{target.templateName}</span>
                <span className="rounded-full border border-success/30 bg-success/10 px-1.5 py-px text-[10px] font-medium text-success">{target.statusLabel}</span>
                <span className="rounded-full border border-border bg-secondary px-1.5 py-px text-[10px] font-medium text-muted-foreground">{channelName}</span>
                {target.categoryLabel && <span className="text-muted-foreground">· {target.categoryLabel}</span>}
              </DialogDescription>
            </DialogHeader>

            {results ? (
              <TestResults results={results} sentAt={sentAt} now={now} />
            ) : (
              <>
                {/* Sender */}
                <Section label={target.senderLabel}>
                  {target.senders.length > 1 ? (
                    <Select value={senderId} onValueChange={setSenderId}>
                      <SelectTrigger className="h-auto min-h-9 py-1.5 text-left">
                        <SelectValue placeholder="Pick a number" />
                      </SelectTrigger>
                      <SelectContent>
                        {target.senders.map((s) => (
                          <SelectItem key={s.id} value={s.id} disabled={!!s.disabledReason}>
                            <span className="flex flex-col">
                              <span className="text-[12.5px]">{s.label}</span>
                              <span className="text-[10.5px] text-muted-foreground">{s.disabledReason ?? s.detail}</span>
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : sender ? (
                    <div className="rounded-lg border border-border bg-secondary/40 px-3 py-2">
                      <p className="font-mono text-[12.5px] text-foreground">{sender.label}</p>
                      {sender.detail && <p className="text-[10.5px] text-muted-foreground">{sender.detail}</p>}
                    </div>
                  ) : (
                    <p className="text-[12px] text-destructive">No sender is connected for this channel.</p>
                  )}
                </Section>

                {/* Recipients */}
                <Section label="Send to" aside={`${recipients.length}/${TEST_MAX_RECIPIENTS} numbers`}>
                  {recipients.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {recipients.map((r) => {
                        const saved = st.saved.find((s) => s.e164 === r);
                        return (
                          <span key={r} className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 py-0.5 pl-2.5 pr-1 text-[12px] text-foreground">
                            <span className="font-mono">{formatTestNumber(r)}</span>
                            {saved?.label && <span className="text-[10.5px] text-muted-foreground">{saved.label}</span>}
                            <button type="button" aria-label={`Remove ${formatTestNumber(r)}`} onClick={() => setRecipients((x) => x.filter((n) => n !== r))} className="grid h-4 w-4 place-items-center rounded-full text-muted-foreground hover:bg-background hover:text-foreground">
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <Input
                      value={draft}
                      onChange={(e) => { setDraft(e.target.value); setDraftError(null); }}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addDraft(); } }}
                      placeholder="Type a number, e.g. 98100 12345"
                      disabled={recipients.length >= TEST_MAX_RECIPIENTS}
                      className={cn("h-9 font-mono text-[12.5px]", draftError && "border-destructive")}
                    />
                    <Button type="button" variant="outline" size="sm" className="h-9 gap-1 text-xs" onClick={addDraft} disabled={!draft.trim()}>
                      <Plus className="h-3.5 w-3.5" /> Add
                    </Button>
                  </div>
                  {draftError ? (
                    <p className="mt-1 text-[11px] text-destructive">{draftError}</p>
                  ) : (
                    <p className="mt-1 text-[11px] text-muted-foreground">India (+91) by default. Add the country code for other countries.</p>
                  )}
                  {st.saved.length > 0 && (
                    <div className="mt-3">
                      <p className="mb-1.5 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">Saved test numbers</p>
                      <div className="flex flex-wrap gap-1.5">
                        {st.saved.map((s) => {
                          const on = recipients.includes(s.e164);
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => toggleSaved(s.e164)}
                              disabled={!on && recipients.length >= TEST_MAX_RECIPIENTS}
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] transition-colors disabled:opacity-40",
                                on ? "border-primary/40 bg-primary/10 text-foreground" : "border-border bg-background text-muted-foreground hover:border-foreground/25 hover:text-foreground",
                              )}
                            >
                              {on ? <Check className="h-3 w-3 text-primary" /> : <Plus className="h-3 w-3" />}
                              <span className="font-mono">{formatTestNumber(s.e164)}</span>
                              {s.label && <span className="text-[10.5px] opacity-70">{s.label}</span>}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {unsavedPicked.length > 0 && (
                    <label className="mt-2.5 flex items-center gap-2 text-[11.5px] text-muted-foreground">
                      <Checkbox checked={saveNew} onCheckedChange={(v) => setSaveNew(v === true)} />
                      Save {unsavedPicked.length === 1 ? "this number" : "these numbers"} for next time
                    </label>
                  )}
                </Section>

                {/* Media (WhatsApp header) */}
                {target.media && mediaSlot && (
                  <Section label={`Header ${target.media.kind}`} aside={target.media.saved ? "The template's saved media" : "Not saved on the template"}>
                    <MediaSlotField slot={mediaSlot} value={media} onChange={setMedia} />
                  </Section>
                )}

                {/* Values */}
                {target.variables.length > 0 && (
                  <Section label="Values for this test" aside="Pre-filled with sample values">
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {target.variables.map((v) => {
                        const val = values[v.key] ?? "";
                        const over = !!v.maxLength && val.length > v.maxLength;
                        return (
                          <div key={v.key} className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <label className="truncate font-mono text-[11px] text-muted-foreground">{v.label}</label>
                              {v.maxLength && (
                                <span className={cn("text-[10px] tabular-nums", over ? "text-destructive" : "text-muted-foreground/70")}>{val.length}/{v.maxLength}</span>
                              )}
                            </div>
                            <Input
                              value={val}
                              onChange={(e) => setValues((p) => ({ ...p, [v.key]: e.target.value }))}
                              className={cn("h-8 text-[12.5px]", (over || !val.trim()) && "border-destructive/60")}
                            />
                            {v.hint && <p className="truncate text-[10.5px] text-muted-foreground/80">{v.hint}</p>}
                          </div>
                        );
                      })}
                    </div>
                  </Section>
                )}

                {/* Heads-ups */}
                {notes.length > 0 && (
                  <ul className="space-y-1.5">
                    {notes.map((n) => (
                      <li key={n.text} className={cn("flex items-start gap-2 rounded-lg px-3 py-2 text-[11.5px] leading-snug", n.tone === "warn" ? "bg-warning/10 text-amber-800 dark:text-amber-300" : "bg-secondary/60 text-muted-foreground")}>
                        {n.tone === "warn" ? <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" /> : live && n.text.startsWith("This sender") ? <Zap className="mt-px h-3.5 w-3.5 shrink-0 text-primary" /> : <Info className="mt-px h-3.5 w-3.5 shrink-0" />}
                        <span>{n.text}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}

            {/* Footer */}
            <div className="mt-auto flex flex-wrap items-center gap-3 border-t border-border pt-4">
              <p className="mr-auto text-[11px] text-muted-foreground">
                <span className="font-medium text-foreground tabular-nums">{left}</span> of {TEST_DAILY_LIMIT} free tests left today
                <span className="block text-[10.5px] text-muted-foreground/80">Tests aren't counted in analytics and don't reach Inbox or webhooks.</span>
              </p>
              {results ? (
                <>
                  <Button variant="outline" size="sm" className="h-9 text-xs" onClick={() => setResults(null)}>Send another</Button>
                  <Button size="sm" className="h-9 text-xs" onClick={() => onOpenChange(false)}>Done</Button>
                </>
              ) : (
                <>
                  <Button variant="ghost" size="sm" className="h-9 text-xs" onClick={() => onOpenChange(false)}>Cancel</Button>
                  <Button size="sm" className="h-9 gap-1.5 text-xs" disabled={blockers.length > 0} onClick={send}>
                    <FlaskConical className="h-3.5 w-3.5" />
                    {recipients.length > 1 ? `Send test to ${recipients.length} numbers` : "Send test"}
                  </Button>
                </>
              )}
            </div>
            {!results && blockers.length > 0 && (recipients.length > 0 || missing.length > 0 || promoSmsClosed) && (
              <p className="-mt-2 flex items-start gap-1.5 text-[11px] text-destructive">
                <AlertTriangle className="mt-px h-3 w-3 shrink-0" /> {blockers[0]}
              </p>
            )}
          </div>

          {/* Right: what the recipient gets */}
          <div className="border-t border-border bg-secondary/30 p-5 md:border-l md:border-t-0">
            <p className="mb-3 text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              What {recipients.length > 1 ? "each number" : "the phone"} receives
            </p>
            {renderPreview({ values, media, senderId })}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Section({ label, aside, children }: { label: string; aside?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <p className="text-[12px] font-medium text-foreground">{label}</p>
        {aside && <p className="text-[10.5px] text-muted-foreground">{aside}</p>}
      </div>
      {children}
    </div>
  );
}

/* --------------------------------- Results --------------------------------- */

const STATUS_META = {
  queued: { label: "Queued", icon: Clock, tone: "text-muted-foreground" },
  sent: { label: "Sent", icon: Check, tone: "text-muted-foreground" },
  delivered: { label: "Delivered", icon: CheckCheck, tone: "text-foreground" },
  read: { label: "Read", icon: CheckCheck, tone: "text-sky-600 dark:text-sky-400" },
  failed: { label: "Failed", icon: XCircle, tone: "text-destructive" },
} as const;

function TestResults({ results, sentAt, now }: { results: Record<string, TestStep[]>; sentAt: number; now: number }) {
  const elapsed = now - sentAt;
  const rows = Object.entries(results).map(([n, steps]) => {
    const reached = steps.filter((s) => s.atMs <= elapsed);
    const current = reached[reached.length - 1] ?? steps[0];
    const done = current === steps[steps.length - 1];
    return { n, steps, current, done };
  });
  const allDone = rows.every((r) => r.done);
  return (
    <div className="space-y-3">
      <p className="text-[12px] text-muted-foreground">
        {allDone ? "Finished. Each number's final status is below." : "Sending now. Statuses update as the channel reports them."}
      </p>
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
        {rows.map(({ n, steps, current, done }) => {
          const meta = STATUS_META[current.status];
          const Icon = meta.icon;
          const terminal = steps[steps.length - 1].status;
          return (
            <li key={n} className="px-3 py-2.5">
              <div className="flex items-center gap-3">
                <span className="font-mono text-[12.5px] text-foreground">{formatTestNumber(n)}</span>
                <span className={cn("ml-auto inline-flex items-center gap-1.5 text-[12px] font-medium", meta.tone)}>
                  {!done ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Icon className="h-3.5 w-3.5" />}
                  {meta.label}
                </span>
              </div>
              {/* Step trail */}
              <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10.5px] text-muted-foreground">
                {steps.map((s, i) => {
                  const hit = s.atMs <= elapsed;
                  return (
                    <span key={s.status} className={cn("inline-flex items-center gap-1", hit ? (s.status === "failed" ? "text-destructive" : "text-foreground") : "opacity-40")}>
                      {i > 0 && <span className="opacity-50">→</span>}
                      {STATUS_META[s.status].label}
                    </span>
                  );
                })}
              </div>
              {done && terminal === "failed" && current.reason && (
                <p className="mt-1.5 text-[11.5px] leading-snug text-destructive">
                  {current.reason} {current.code && <span className="font-mono text-[10.5px] opacity-80">({current.code})</span>}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ------------------------- Builder: "Test on a phone" ---------------------- */

/**
 * The Send test entry under a builder's phone preview. Enabled only when the
 * template can be sent; otherwise greyed out with the reason.
 */
export function SendTestPanel({ gate, onSend, note }: { gate: TestGate; onSend: () => void; note: string }) {
  const st = useTestState();
  const left = Math.max(0, TEST_DAILY_LIMIT - st.usedToday);
  return (
    <div className={cn("mx-auto mt-4 w-full max-w-[320px] rounded-xl border p-3", gate.ok ? "border-primary/25 bg-primary/[0.04]" : "border-dashed border-border bg-muted/20")}>
      <div className="flex items-start gap-2.5">
        <span className={cn("mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg", gate.ok ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}>
          <FlaskConical className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn("text-[12.5px] font-medium", gate.ok ? "text-foreground" : "text-muted-foreground")}>Test on a phone</p>
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
            {gate.ok ? `${note} ${left} of ${TEST_DAILY_LIMIT} free tests left today.` : gate.reason}
          </p>
        </div>
      </div>
      <Button size="sm" variant={gate.ok ? "default" : "outline"} className="mt-2.5 h-8 w-full gap-1.5 text-xs" disabled={!gate.ok} onClick={onSend}>
        <FlaskConical className="h-3.5 w-3.5" /> Send test
      </Button>
    </div>
  );
}
