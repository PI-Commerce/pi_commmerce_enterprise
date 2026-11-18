import { useEffect, useMemo, useState } from "react";
import {
  Sparkles, Wand2, Plus, Trash2, ShieldCheck,
  Image as ImageIcon, Video, FileText, Phone, ExternalLink, CornerUpLeft,
  GalleryHorizontalEnd,
} from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { CHANNEL_META, type StudioChannel, type StudioTemplate } from "@/lib/studio-model";
import { draftCopy, refineCopy, AI_TONES, AI_REFINE_OPS, type AiTone } from "@/lib/studio-ai";
import { todayLabel, type StudioAsset } from "@/lib/studio-assets";
import { logStudioEvent } from "@/lib/studio-audit";
import { AssetPicker } from "@/components/studio/AssetPicker";
import { genFormatsByIds } from "@/lib/studio-generate";
// WhatsApp
import {
  fillVariables, bodyEdgeVariable, buttonFieldErrors, buttonRuleErrors,
  carouselCardErrors, emptyCarouselCard,
  TEMPLATE_CATEGORIES, TEMPLATE_LANGUAGES, TEMPLATE_LIMITS, MAX_TEMPLATE_BUTTONS,
  MIN_CAROUSEL_CARDS, MAX_CAROUSEL_CARDS, MAX_CARD_BUTTONS,
  TEMPLATE_BUTTON_TYPES, BUTTON_TYPE_LABELS,
  type WaTemplate, type TemplateCategory, type TemplateFormat, type TemplateStatus,
  type TemplateButton, type TemplateButtonType, type TemplateCarouselCard,
} from "@/lib/waba-templates";
import { upsertWaTemplate } from "@/lib/waba-templates-store";
import { useAllWabas } from "@/lib/waba-store";
// RCS
import {
  validateRcsTemplate, fillRcsVariables, templatePlaceholders,
  RCS_TEMPLATE_TYPES, RCS_BUTTON_TYPES, RCS_BUTTON_LABELS, MAX_BUTTONS,
  RCS_CARD_ORIENTATIONS, offeredOrientations, orientationSpec, mediaFormatsHint,
  mediaAspectHint, reconcileCardMedia, defaultCardMedia,
  type RcsTemplate, type RcsTemplateType, type RcsButton, type RcsButtonType, type RcsMedia,
  type RcsMediaType, type RcsCardOrientation, type RcsMediaHeight, type RcsAlignment,
} from "@/lib/rcs-templates";
import { upsertRcsTemplate, useRcsConfig } from "@/lib/rcs-store";
import {
  agentById, brandById, agentsForBrand, brandForAgent, providerLabel,
  type RcsProvider,
} from "@/lib/rcs-config";
// SMS
import {
  validateSmsTemplate, fillSmsVariables, smsPlaceholders, smsSegments,
  SMS_TYPES, SMS_CATEGORIES,
  type SmsTemplate, type SmsType, type SmsCategory,
} from "@/lib/sms-templates";
import { upsertSmsTemplate, useSmsConfig } from "@/lib/sms-store";
import { sendersForEntityCategory } from "@/lib/sms-config";

/** New WhatsApp templates land under the retail WABA so they also show in
 *  Channels → WhatsApp (literal, mirroring waba-templates.ts seed buckets). */
const WABA_RETAIL_ID = "104882190034771";

export type EditorMode = "create" | "edit" | "clone";

/* --------------------------- Sample values (preview) --------------------------- */

export const WA_SAMPLES = ["Aarav", "PC2381", "₹499", "Fri 6 PM", "20", "SAVE20", "30 Nov", "10", "2", "picomm.in/x"];
const SAMPLE_NAMED: Record<string, string> = {
  name: "Aarav", first_name: "Aarav", order_id: "PC2381", amount: "₹499", eta: "Fri 6 PM",
  discount: "20", code: "SAVE20", coupon: "SAVE20", expiry_date: "30 Nov", due_date: "30 Nov",
  otp: "482913", minutes: "10", product: "Nike Air", item: "Nike Air", brand: "ACME",
  reward: "500", plan: "Pro", policy: "Health", link: "picomm.in/x", festival: "Diwali",
  message: "we have an update for you", hours: "24", days: "3",
};
export function namedValues(names: string[]): Record<string, string> {
  const v: Record<string, string> = {};
  for (const n of names) v[n] = SAMPLE_NAMED[n] ?? "sample";
  return v;
}

/* =========================================================================
 * Outer shell
 * ========================================================================= */

/**
 * Channel-aware template editor. Create / edit / clone a WhatsApp, RCS or SMS
 * template from one surface, with a live channel-styled preview, AI copy assist,
 * and media picked from the shared asset library. Writes to the channel's shared
 * store (so Channels pages + the campaign builder see it too) and records an
 * audit event.
 */
export function StudioTemplateEditor({
  open, onOpenChange, channel, existing, mode,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  channel: StudioChannel;
  existing?: StudioTemplate;
  mode: EditorMode;
}) {
  const verb = mode === "create" ? "New" : mode === "clone" ? "Duplicate" : "Edit";
  const close = () => onOpenChange(false);
  const isSms = channel === "sms";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Full-screen editor: creating/editing a template takes the whole viewport so
          a stray click outside can't dismiss it and lose progress. Outside-click is
          prevented; the header's X (and Cancel) are the deliberate ways out. */}
      <DialogContent
        className="inset-0 flex h-screen w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 p-0 sm:rounded-none"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader className="shrink-0 space-y-1 border-b border-border px-8 py-5 text-left">
          <DialogTitle>
            {isSms ? "Import SMS template from DLT" : `${verb} ${CHANNEL_META[channel].label} template`}
          </DialogTitle>
          <DialogDescription>
            {isSms
              ? "Bring in a template already registered and approved on your operator's DLT portal. Content must match the DLT registration."
              : "Design the message, preview it as the recipient will see it, and submit it for approval."}
          </DialogDescription>
        </DialogHeader>
        {open && channel === "whatsapp" && <WhatsAppEditor existing={existing} mode={mode} onClose={close} />}
        {open && channel === "rcs" && <RcsEditor existing={existing} mode={mode} onClose={close} />}
        {open && channel === "sms" && <SmsEditor existing={existing} mode={mode} onClose={close} />}
      </DialogContent>
    </Dialog>
  );
}

/* =========================================================================
 * Shared bits
 * ========================================================================= */

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</label>
      {children}
      {hint && <p className="text-[10.5px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function AiAssistPanel({ channel, body, onApply }: {
  channel: StudioChannel;
  body: string;
  onApply: (next: string) => void;
}) {
  const [prompt, setPrompt] = useState("");
  const [tone, setTone] = useState<AiTone>("Friendly");

  const generate = () => {
    if (!prompt.trim()) { toast.info("Describe the message you want first"); return; }
    onApply(draftCopy({ prompt, channel, tone }));
    toast.success("Draft generated");
  };
  const refine = (op: (typeof AI_REFINE_OPS)[number]["op"]) => {
    if (!body.trim()) { toast.info("Write or generate some copy first"); return; }
    onApply(refineCopy(body, op));
  };

  return (
    <div className="space-y-2 rounded-lg border border-dashed border-primary/30 bg-primary/5 p-3">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-primary">
        <Sparkles className="h-3.5 w-3.5" /> AI assist
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); generate(); } }}
          placeholder="Describe your message, e.g. 'Diwali 20% off, ends Friday'"
          className="h-8 min-w-48 flex-1 text-[12.5px]"
        />
        <Select value={tone} onValueChange={(v) => setTone(v as AiTone)}>
          <SelectTrigger className="h-8 w-32 text-[12px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            {AI_TONES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button size="sm" className="h-8 gap-1.5 text-[12px]" onClick={generate}>
          <Wand2 className="h-3.5 w-3.5" /> Generate
        </Button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <span className="self-center text-[10.5px] text-muted-foreground">Refine:</span>
        {AI_REFINE_OPS.map(({ op, label }) => (
          <button
            key={op}
            type="button"
            onClick={() => refine(op)}
            className="rounded-full border border-border bg-background px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

export type EditorAction = { label: string; onClick: () => void; variant?: "default" | "outline" };

/** Human label for the "in review" state Meta/providers return. */
export const IN_REVIEW = "In review";

/** Audit detail string for a status transition on save. */
function statusDetail(prev: string | undefined, next: string): string | undefined {
  if (next === "Pending") return prev && prev !== "Pending" ? `${prev} → ${IN_REVIEW}` : "Submitted for approval";
  if (next === "Draft") return "Saved as draft";
  if (next === "Approved" && prev && prev !== "Approved") return `${prev} → Approved`;
  return undefined;
}

/**
 * Governance banner — the visible explanation of what submitting / editing does
 * to a template under its channel's approval regime. `warn` tone for the "this
 * resubmits for approval" cases, `info` otherwise.
 */
export function GovernanceBanner({ tone = "info", children }: { tone?: "info" | "warn"; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2 text-[12px] leading-snug",
        tone === "warn"
          ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
          : "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
      )}
    >
      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

function EditorLayout({ form, preview, errors, onClose, actions, banner }: {
  form: React.ReactNode;
  preview: React.ReactNode;
  errors: string[];
  onClose: () => void;
  actions: EditorAction[];
  banner?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Scrollable body — form on the left, a sticky phone preview on the right. */}
      <div className="min-h-0 flex-1 overflow-y-auto px-8 py-6">
        {banner && <div className="mx-auto mb-4 max-w-5xl">{banner}</div>}
        <div className="mx-auto grid max-w-5xl gap-6 md:grid-cols-[1fr_340px]">
          <div className="space-y-4">{form}</div>
          <div className="space-y-2 md:sticky md:top-0 md:self-start">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Preview</p>
            {preview}
          </div>
        </div>
      </div>
      {/* Pinned footer — always visible so the primary action never scrolls away. */}
      <DialogFooter className="shrink-0 items-center border-t border-border bg-background px-8 py-4">
        {errors.length > 0 && (
          <p className="mr-auto text-[11.5px] text-destructive">{errors[0]}</p>
        )}
        <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
        {actions.map((a, i) => (
          <Button key={i} variant={a.variant ?? "default"} size="sm" disabled={errors.length > 0} onClick={a.onClick}>
            {a.label}
          </Button>
        ))}
      </DialogFooter>
    </div>
  );
}

export function PhoneScreen({ children, caption }: { children: React.ReactNode; caption?: string }) {
  return (
    <div className="rounded-xl border border-border bg-[linear-gradient(to_bottom,theme(colors.emerald.50),theme(colors.emerald.100/0.4))] p-3 dark:bg-[linear-gradient(to_bottom,theme(colors.zinc.900),theme(colors.zinc.800))]">
      {children}
      {caption && <p className="mt-2 text-center text-[10px] text-muted-foreground">{caption}</p>}
    </div>
  );
}

/* =========================================================================
 * WhatsApp
 * ========================================================================= */

function WhatsAppEditor({ existing, mode, onClose }: { existing?: StudioTemplate; mode: EditorMode; onClose: () => void }) {
  const t0 = existing?.raw.channel === "whatsapp" ? existing.raw.template : undefined;
  const wabas = useAllWabas();
  const [name, setName] = useState(t0 ? (mode === "clone" ? `${t0.name}_copy` : t0.name) : "");
  const [wabaId, setWabaId] = useState(t0?.wabaId ?? wabas[0]?.id ?? WABA_RETAIL_ID);
  const [category, setCategory] = useState<TemplateCategory>(t0?.category ?? "Marketing");
  const [language, setLanguage] = useState(t0?.language ?? "en");
  const [format, setFormat] = useState<TemplateFormat>(t0?.format ?? "TEXT");
  const [header, setHeader] = useState(t0?.header ?? "");
  const [body, setBody] = useState(t0?.body ?? "");
  const [footer, setFooter] = useState(t0?.footer ?? "");
  const [buttons, setButtons] = useState<TemplateButton[]>(t0?.buttons ? t0.buttons.map((b) => ({ ...b })) : []);
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaName, setMediaName] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  // Carousel state. Seed two empty cards so a fresh carousel meets the minimum.
  const [cards, setCards] = useState<TemplateCarouselCard[]>(
    t0?.cards?.length
      ? t0.cards.map((c) => ({ ...c, buttons: c.buttons.map((b) => ({ ...b })) }))
      : [emptyCarouselCard(), emptyCarouselCard()],
  );
  const [cardMediaKind, setCardMediaKind] = useState<"image" | "video">(t0?.cards?.[0]?.mediaKind ?? "image");
  const [cardPickerIndex, setCardPickerIndex] = useState<number | null>(null);

  const isCarousel = format === "CAROUSEL";

  const errors = useMemo(() => {
    const e: string[] = [];
    if (!name.trim()) e.push("Template name is required.");
    else if (!/^[a-z0-9_]+$/.test(name.trim())) e.push("Name must be lowercase letters, numbers and underscores.");
    if (!body.trim()) e.push(isCarousel ? "Add the message text shown above the cards." : "Message body is required.");
    else if (body.length > TEMPLATE_LIMITS.bodyMax) e.push(`Body exceeds ${TEMPLATE_LIMITS.bodyMax} characters.`);
    else if (bodyEdgeVariable(body)) e.push("Body can't start or end with a variable.");
    if (isCarousel) {
      e.push(...carouselCardErrors(cards));
    } else {
      e.push(...buttonFieldErrors(buttons));
      e.push(...buttonRuleErrors(buttons));
    }
    return e;
  }, [name, body, buttons, isCarousel, cards]);

  // Governance: editing an Approved/Rejected template resubmits it to Meta.
  const requiresReapproval = mode === "edit" && (t0?.status === "Approved" || t0?.status === "Rejected");
  // Meta forbids changing the category of an approved template.
  const lockCategory = mode === "edit" && t0?.status === "Approved";

  const commit = (status: TemplateStatus) => {
    if (errors.length) { toast.error(errors[0]); return; }
    const prev = t0?.status;
    const normalizedCards: TemplateCarouselCard[] = cards.map((c) => ({
      mediaKind: cardMediaKind,
      mediaUrl: c.mediaUrl,
      mediaName: c.mediaName,
      body: c.body.trim(),
      buttons: c.buttons.map((b) => ({ ...b })),
    }));
    const t: WaTemplate = {
      id: mode === "edit" && t0 ? t0.id : `wa_${Date.now().toString(36)}`,
      name: name.trim(),
      category, language, format,
      status,
      createdAt: mode === "edit" && t0 ? t0.createdAt : todayLabel(),
      header: !isCarousel && format === "TEXT" ? (header.trim() || undefined) : undefined,
      body: body.trim(),
      footer: isCarousel ? undefined : (footer.trim() || undefined),
      buttons: isCarousel ? undefined : (buttons.length ? buttons : undefined),
      cards: isCarousel ? normalizedCards : undefined,
      wabaId,
    };
    upsertWaTemplate(t);
    logStudioEvent({
      action: mode === "clone" ? "cloned" : mode === "edit" ? "updated" : "created",
      entity: "template", entityName: t.name, channel: "whatsapp",
      detail: statusDetail(mode === "edit" ? prev : undefined, status),
    });
    const verb = status === "Pending"
      ? (mode === "edit" ? "resubmitted for approval" : "submitted for approval")
      : "saved as draft";
    toast.success(`${t.name} ${verb}`);
    onClose();
  };

  const actions: EditorAction[] = requiresReapproval
    ? [{ label: "Save & resubmit", onClick: () => commit("Pending") }]
    : [
        { label: "Save as draft", variant: "outline", onClick: () => commit("Draft") },
        { label: "Submit for approval", onClick: () => commit("Pending") },
      ];

  const banner = requiresReapproval ? (
    <GovernanceBanner tone="warn">
      Editing an approved template resubmits it to <strong>Meta</strong> for review — it will show as <strong>{IN_REVIEW}</strong> until approved, and the category can't be changed.
    </GovernanceBanner>
  ) : mode === "clone" ? (
    <GovernanceBanner>
      Duplicating creates a new draft. Submit it to <strong>Meta</strong> for approval when it's ready.
    </GovernanceBanner>
  ) : (
    <GovernanceBanner>
      New templates are reviewed by <strong>Meta</strong>. Save as a draft to keep editing, or submit for approval.
    </GovernanceBanner>
  );

  const mediaKind = format === "VIDEO" ? "video" : format === "DOCUMENT" ? "document" : "image";

  return (
    <EditorLayout
      errors={errors}
      onClose={onClose}
      actions={actions}
      banner={banner}
      form={
        <>
          <Field label="WhatsApp Business Account" hint="Templates are approved per WABA — new templates land under the account you pick here.">
            <Select value={wabaId} onValueChange={setWabaId}>
              <SelectTrigger className="h-9"><SelectValue placeholder="Select a WABA" /></SelectTrigger>
              <SelectContent>
                {wabas.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}{w.phones[0]?.display ? ` · ${w.phones[0].display}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Template name" hint="lowercase_with_underscores">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="order_confirmation" className="h-9" />
            </Field>
            <Field label="Category" hint={lockCategory ? "Locked — Meta doesn't allow changing an approved template's category" : undefined}>
              <Select value={category} onValueChange={(v) => setCategory(v as TemplateCategory)} disabled={lockCategory}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TEMPLATE_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Language">
              <Select value={language} onValueChange={setLanguage}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TEMPLATE_LANGUAGES.map((l) => <SelectItem key={l.code} value={l.code}>{l.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Format">
              <Select value={format} onValueChange={(v) => setFormat(v as TemplateFormat)}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="TEXT">Text</SelectItem>
                  <SelectItem value="IMAGE">Image header</SelectItem>
                  <SelectItem value="VIDEO">Video header</SelectItem>
                  <SelectItem value="DOCUMENT">Document header</SelectItem>
                  <SelectItem value="CAROUSEL">Carousel</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>

          {!isCarousel && (format === "TEXT" ? (
            <Field label="Header text (optional)" hint={`Max ${TEMPLATE_LIMITS.headerMax} chars, up to one variable`}>
              <Input value={header} onChange={(e) => setHeader(e.target.value)} maxLength={TEMPLATE_LIMITS.headerMax} className="h-9" placeholder="Order {{1}} confirmed" />
            </Field>
          ) : (
            <Field label="Header media" hint="Picked from the asset library; preview only in this prototype">
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5" onClick={() => setPickerOpen(true)}>
                  <ImageIcon className="h-4 w-4" /> {mediaName ? "Change" : "Pick media"}
                </Button>
                {mediaName && <span className="truncate text-[12px] text-muted-foreground">{mediaName}</span>}
              </div>
            </Field>
          ))}

          <AiAssistPanel channel="whatsapp" body={body} onApply={setBody} />

          <Field
            label={isCarousel ? "Message bubble" : "Body"}
            hint={isCarousel
              ? `Text shown above the cards · ${body.length}/${TEMPLATE_LIMITS.bodyMax}`
              : `Use {{1}}, {{2}}… for variables · ${body.length}/${TEMPLATE_LIMITS.bodyMax}`}
          >
            <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={isCarousel ? 3 : 5} placeholder={isCarousel ? "Check out our latest picks, {{1}} 👇" : "Hi {{1}}, your order {{2}} is confirmed and arrives by {{3}}."} />
          </Field>

          {isCarousel ? (
            <CarouselCards
              cards={cards}
              setCards={setCards}
              cardMediaKind={cardMediaKind}
              setCardMediaKind={setCardMediaKind}
              onPickMedia={setCardPickerIndex}
            />
          ) : (
            <>
              <Field label="Footer (optional)" hint={`Max ${TEMPLATE_LIMITS.footerMax} chars, no variables`}>
                <Input value={footer} onChange={(e) => setFooter(e.target.value)} maxLength={TEMPLATE_LIMITS.footerMax} className="h-9" placeholder="Paytm Commerce" />
              </Field>

              <WaButtons buttons={buttons} setButtons={setButtons} />
            </>
          )}

          <AssetPicker
            open={pickerOpen}
            onOpenChange={setPickerOpen}
            kinds={[mediaKind]}
            genFormats={format === "IMAGE" ? genFormatsByIds(["wa_header", "square"]) : undefined}
            onPick={(a: StudioAsset) => { setMediaUrl(a.url ?? ""); setMediaName(a.name); }}
          />

          {/* Per-card media picker for carousel cards (AI generation enabled for images). */}
          <AssetPicker
            open={cardPickerIndex !== null}
            onOpenChange={(o) => { if (!o) setCardPickerIndex(null); }}
            kinds={[cardMediaKind]}
            genFormats={cardMediaKind === "image" ? genFormatsByIds(["square", "wa_header"]) : undefined}
            onPick={(a: StudioAsset) => {
              setCards((prev) => prev.map((c, i) =>
                i === cardPickerIndex
                  ? { ...c, mediaKind: cardMediaKind, mediaUrl: a.url ?? "", mediaName: a.name }
                  : c,
              ));
              setCardPickerIndex(null);
            }}
          />
        </>
      }
      preview={
        <PhoneScreen caption={isCarousel ? "WhatsApp carousel preview" : "WhatsApp preview with sample values"}>
          {isCarousel ? (
            <>
              <div className="rounded-lg rounded-tl-sm bg-white px-3 py-2.5 text-[13px] shadow-sm dark:bg-zinc-700">
                <p className="whitespace-pre-wrap text-zinc-800 dark:text-zinc-100">
                  {body.trim() ? fillVariables(body, WA_SAMPLES) : <span className="text-muted-foreground">Your message text appears here…</span>}
                </p>
                <p className="pt-0.5 text-right text-[10px] text-muted-foreground">11:30 AM</p>
              </div>
              <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                {cards.map((c, i) => (
                  <div key={i} className="w-36 shrink-0 overflow-hidden rounded-lg bg-white text-[12px] shadow-sm dark:bg-zinc-700">
                    <div className="flex h-20 items-center justify-center bg-black/5 dark:bg-white/5">
                      {c.mediaKind === "image" && c.mediaUrl
                        ? <img src={c.mediaUrl} alt="" className="h-full w-full object-cover" />
                        : <span className="flex flex-col items-center gap-0.5 text-muted-foreground">
                            {c.mediaKind === "video" ? <Video className="h-5 w-5" /> : <ImageIcon className="h-5 w-5" />}
                            <span className="text-[9px] uppercase">{c.mediaKind}</span>
                          </span>}
                    </div>
                    <div className="px-2 py-1.5">
                      <p className="whitespace-pre-wrap text-zinc-800 dark:text-zinc-100">
                        {c.body.trim() ? fillVariables(c.body, WA_SAMPLES) : <span className="text-muted-foreground">Card text…</span>}
                      </p>
                    </div>
                    {c.buttons.length > 0 && (
                      <div className="divide-y divide-black/5 border-t border-black/5 dark:divide-white/10 dark:border-white/10">
                        {c.buttons.map((b, bi) => (
                          <div key={bi} className="flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium text-sky-600 dark:text-sky-400">
                            <WaButtonIcon type={b.type} /> {b.text || "Button"}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          ) : (
          <div className="overflow-hidden rounded-lg rounded-tl-sm bg-white text-[13px] shadow-sm dark:bg-zinc-700">
            {format !== "TEXT" && (
              <div className="flex h-24 items-center justify-center bg-black/5 dark:bg-white/5">
                {format === "IMAGE" && mediaUrl
                  ? <img src={mediaUrl} alt="" className="h-full w-full object-cover" />
                  : <span className="flex flex-col items-center gap-1 text-muted-foreground">
                      {format === "VIDEO" ? <Video className="h-6 w-6" /> : format === "DOCUMENT" ? <FileText className="h-6 w-6" /> : <ImageIcon className="h-6 w-6" />}
                      <span className="text-[10px] uppercase">{format} header</span>
                    </span>}
              </div>
            )}
            <div className="space-y-1.5 px-3 py-2.5">
              {format === "TEXT" && header.trim() && (
                <p className="font-semibold text-foreground dark:text-white">{fillVariables(header, WA_SAMPLES)}</p>
              )}
              <p className="whitespace-pre-wrap text-zinc-800 dark:text-zinc-100">
                {body.trim() ? fillVariables(body, WA_SAMPLES) : <span className="text-muted-foreground">Your message preview appears here…</span>}
              </p>
              {footer.trim() && <p className="text-[11px] text-muted-foreground">{footer}</p>}
              <p className="pt-0.5 text-right text-[10px] text-muted-foreground">11:30 AM</p>
            </div>
            {buttons.length > 0 && (
              <div className="divide-y divide-black/5 border-t border-black/5 dark:divide-white/10 dark:border-white/10">
                {buttons.map((b, i) => (
                  <div key={i} className="flex items-center justify-center gap-1.5 py-2 text-[12.5px] font-medium text-sky-600 dark:text-sky-400">
                    <WaButtonIcon type={b.type} /> {b.text || "Button"}
                  </div>
                ))}
              </div>
            )}
          </div>
          )}
        </PhoneScreen>
      }
    />
  );
}

export function WaButtonIcon({ type }: { type: TemplateButtonType }) {
  if (type === "URL" || type === "Link Flow") return <ExternalLink className="h-3.5 w-3.5" />;
  if (type === "Phone Number") return <Phone className="h-3.5 w-3.5" />;
  return <CornerUpLeft className="h-3.5 w-3.5" />;
}

function WaButtons({ buttons, setButtons, max = MAX_TEMPLATE_BUTTONS, label = "Buttons" }: {
  buttons: TemplateButton[];
  setButtons: (b: TemplateButton[]) => void;
  max?: number;
  label?: string;
}) {
  const update = (i: number, patch: Partial<TemplateButton>) =>
    setButtons(buttons.map((b, idx) => (idx === i ? { ...b, ...patch } : b)));
  const add = () => setButtons([...buttons, { type: "Quick Reply", text: "" }]);
  const remove = (i: number) => setButtons(buttons.filter((_, idx) => idx !== i));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</label>
        <Button type="button" variant="outline" size="sm" className="h-7 gap-1 text-[11px]" disabled={buttons.length >= max} onClick={add}>
          <Plus className="h-3.5 w-3.5" /> Add
        </Button>
      </div>
      {buttons.map((b, i) => (
        <div key={i} className="flex items-center gap-2 rounded-lg border border-border p-2">
          <Select value={b.type} onValueChange={(v) => update(i, { type: v as TemplateButtonType })}>
            <SelectTrigger className="h-8 w-32 text-[12px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              {TEMPLATE_BUTTON_TYPES.map((t) => <SelectItem key={t} value={t}>{BUTTON_TYPE_LABELS[t]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Input value={b.text} onChange={(e) => update(i, { text: e.target.value })} placeholder="Button text" className="h-8 flex-1 text-[12px]" />
          {b.type === "URL" && (
            <Input value={b.url ?? ""} onChange={(e) => update(i, { url: e.target.value })} placeholder="https://…" className="h-8 flex-1 text-[12px]" />
          )}
          {b.type === "Phone Number" && (
            <Input value={b.phone ?? ""} onChange={(e) => update(i, { phone: e.target.value })} placeholder="Phone" className="h-8 w-32 text-[12px]" />
          )}
          <button type="button" onClick={() => remove(i)} aria-label="Remove button" className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

/**
 * Carousel card editor. A carousel is a text bubble (edited as the Body above)
 * followed by 2–10 cards, each with its own media header, body copy and up to two
 * buttons. The media type is uniform across the carousel (Meta's rule), so it's a
 * carousel-level toggle; each card's image can be picked from the library or
 * generated inline. `onPickMedia(index)` asks the parent to open the shared
 * {@link AssetPicker} scoped to that card.
 */
function CarouselCards({ cards, setCards, cardMediaKind, setCardMediaKind, onPickMedia }: {
  cards: TemplateCarouselCard[];
  setCards: React.Dispatch<React.SetStateAction<TemplateCarouselCard[]>>;
  cardMediaKind: "image" | "video";
  setCardMediaKind: (k: "image" | "video") => void;
  onPickMedia: (index: number) => void;
}) {
  const updateCard = (i: number, patch: Partial<TemplateCarouselCard>) =>
    setCards((prev) => prev.map((c, idx) => (idx === i ? { ...c, ...patch } : c)));
  const addCard = () => setCards((prev) => [...prev, emptyCarouselCard()]);
  const removeCard = (i: number) => setCards((prev) => prev.filter((_, idx) => idx !== i));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          <GalleryHorizontalEnd className="h-3.5 w-3.5" /> Cards ({cards.length}/{MAX_CAROUSEL_CARDS})
        </div>
        <div className="flex items-center gap-2">
          <Select value={cardMediaKind} onValueChange={(v) => setCardMediaKind(v as "image" | "video")}>
            <SelectTrigger className="h-7 w-28 text-[11px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="image">Image cards</SelectItem>
              <SelectItem value="video">Video cards</SelectItem>
            </SelectContent>
          </Select>
          <Button type="button" variant="outline" size="sm" className="h-7 gap-1 text-[11px]" disabled={cards.length >= MAX_CAROUSEL_CARDS} onClick={addCard}>
            <Plus className="h-3.5 w-3.5" /> Add card
          </Button>
        </div>
      </div>
      <p className="text-[10.5px] text-muted-foreground">
        A carousel needs {MIN_CAROUSEL_CARDS}–{MAX_CAROUSEL_CARDS} cards. Every card shares the same media type and the same number of buttons.
      </p>

      {cards.map((c, i) => (
        <div key={i} className="space-y-2 rounded-lg border border-border p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-foreground">Card {i + 1}</span>
            <button
              type="button"
              onClick={() => removeCard(i)}
              disabled={cards.length <= MIN_CAROUSEL_CARDS}
              aria-label={`Remove card ${i + 1}`}
              className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-[12px]" onClick={() => onPickMedia(i)}>
              {cardMediaKind === "video" ? <Video className="h-3.5 w-3.5" /> : <ImageIcon className="h-3.5 w-3.5" />}
              {c.mediaName ? "Change media" : `Pick ${cardMediaKind}`}
            </Button>
            {c.mediaName && <span className="truncate text-[11.5px] text-muted-foreground">{c.mediaName}</span>}
          </div>

          <Textarea
            value={c.body}
            onChange={(e) => updateCard(i, { body: e.target.value })}
            rows={2}
            maxLength={TEMPLATE_LIMITS.cardBodyMax}
            placeholder="Up to 20% off this collection"
            className="text-[12.5px]"
          />

          <WaButtons
            buttons={c.buttons}
            setButtons={(b) => updateCard(i, { buttons: b })}
            max={MAX_CARD_BUTTONS}
            label="Card buttons"
          />
        </div>
      ))}
    </div>
  );
}

/* =========================================================================
 * RCS
 * ========================================================================= */

function RcsEditor({ existing, mode, onClose }: { existing?: StudioTemplate; mode: EditorMode; onClose: () => void }) {
  const config = useRcsConfig();
  const t0 = existing?.raw.channel === "rcs" ? existing.raw.template : undefined;

  const [name, setName] = useState(t0 ? (mode === "clone" ? `${t0.name}_copy` : t0.name) : "");
  // Brand gates the agent list and, crucially, the provider — which drives the
  // rich-card media options (JIO vs Netcore-VI accept different shapes).
  const [brandId, setBrandId] = useState(
    () => brandForAgent(config, t0?.agentId)?.id ?? config.brands[0]?.id ?? "",
  );
  const agents = useMemo(() => agentsForBrand(config, brandId), [config, brandId]);
  const [agentId, setAgentId] = useState(t0?.agentId ?? agents[0]?.id ?? "");
  const [type, setType] = useState<RcsTemplateType>(t0?.type ?? "TEXT");
  const [title, setTitle] = useState(t0?.title ?? "");
  const [body, setBody] = useState(t0?.body ?? "");
  const [media, setMedia] = useState<RcsMedia | undefined>(t0?.media);
  const [buttons, setButtons] = useState<RcsButton[]>(t0?.buttons ? t0.buttons.map((b) => ({ ...b })) : []);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [thumbPickerOpen, setThumbPickerOpen] = useState(false);

  const provider = brandById(config, brandId)?.provider;
  const agentName = agentById(config, agentId)?.name ?? "RCS agent";

  // Switching brand may change the provider: move to that brand's first agent and
  // re-clamp any chosen media to the new provider's accepted shapes.
  const onBrandChange = (nextBrandId: string) => {
    setBrandId(nextBrandId);
    const nextAgents = agentsForBrand(config, nextBrandId);
    setAgentId(nextAgents[0]?.id ?? "");
    const nextProvider = brandById(config, nextBrandId)?.provider;
    if (nextProvider && media) setMedia(reconcileCardMedia(nextProvider, media));
  };

  // A rich card always needs a (valid) media object so its options can render
  // before a file is picked. Seed one as soon as the provider is known.
  useEffect(() => {
    if (type === "RICH_CARD" && provider && !media) setMedia(defaultCardMedia(provider));
  }, [type, provider, media]);

  const errors = useMemo(
    () => validateRcsTemplate(
      { name, agentId, type, body, title: type === "RICH_CARD" ? title : undefined, media: type === "RICH_CARD" ? media : undefined, buttons },
      [],
    ),
    [name, agentId, type, title, body, media, buttons],
  );

  // Governance: RCS is approved by the carrier/provider. JIO approves instantly;
  // Vi (Netcore) reviews asynchronously. Any edit re-enters that flow.
  const requiresReapproval = mode === "edit" && (t0?.approvalStatus === "Approved" || t0?.approvalStatus === "Rejected");
  const providerStatus: RcsTemplate["approvalStatus"] = provider === "JIO" ? "Approved" : "Pending";

  const commit = () => {
    if (errors.length) { toast.error(errors[0]); return; }
    const prev = t0?.approvalStatus;
    const t: RcsTemplate = {
      id: mode === "edit" && t0 ? t0.id : `rcs_tpl_${Date.now().toString(36)}`,
      name: name.trim(), agentId, type,
      approvalStatus: providerStatus,
      body: body.trim(),
      title: type === "RICH_CARD" ? title.trim() : undefined,
      media: type === "RICH_CARD" ? media : undefined,
      buttons,
      createdAt: mode === "edit" && t0 ? t0.createdAt : todayLabel(),
    };
    upsertRcsTemplate(t);
    logStudioEvent({
      action: mode === "clone" ? "cloned" : mode === "edit" ? "updated" : "created",
      entity: "template", entityName: t.name, channel: "rcs",
      detail: statusDetail(mode === "edit" ? prev : undefined, providerStatus),
    });
    toast.success(
      providerStatus === "Approved"
        ? `${t.name} ${requiresReapproval ? "resubmitted" : "submitted"} — approved by JIO`
        : `${t.name} ${requiresReapproval ? "resubmitted" : "submitted"} for Vi approval`,
    );
    onClose();
  };

  const actions: EditorAction[] = [
    { label: requiresReapproval ? "Save & resubmit" : "Submit for approval", onClick: commit },
  ];

  const banner = requiresReapproval ? (
    <GovernanceBanner tone="warn">
      Editing resubmits this template to <strong>{provider ? providerLabel(provider) : "your RCS provider"}</strong>.{" "}
      {provider === "JIO" ? "JIO re-approves instantly." : `Vi (Netcore) reviews it asynchronously, so it will show as ${IN_REVIEW}.`}
    </GovernanceBanner>
  ) : (
    <GovernanceBanner>
      Approved by <strong>{provider ? providerLabel(provider) : "your RCS provider"}</strong>.{" "}
      {provider === "Netcore-VI" ? `Vi reviews submissions asynchronously (${IN_REVIEW} until cleared).` : "JIO approves submissions instantly."}
    </GovernanceBanner>
  );

  const vars = templatePlaceholders({ body, title });
  const sample = namedValues(vars);

  return (
    <EditorLayout
      errors={errors}
      onClose={onClose}
      actions={actions}
      banner={banner}
      form={
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Brand" hint={provider ? providerLabel(provider) : "Registered under one provider"}>
              <Select value={brandId} onValueChange={onBrandChange}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Select brand" /></SelectTrigger>
                <SelectContent>
                  {config.brands.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Agent" hint={agents.length ? undefined : "Select a brand first"}>
              <Select value={agentId} onValueChange={setAgentId} disabled={!agents.length}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Select agent" /></SelectTrigger>
                <SelectContent>
                  {agents.map((a) => <SelectItem key={a.id} value={a.id}>{a.name} · {a.type}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Template name">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="order_shipped_card" className="h-9" />
            </Field>
            <Field label="Type">
              <Select value={type} onValueChange={(v) => setType(v as RcsTemplateType)}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {RCS_TEMPLATE_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          </div>

          {type === "RICH_CARD" && (
            <>
              <Field label="Card title" hint="Supports {{named}} variables">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Your order is on its way" className="h-9" />
              </Field>
              <RcsCardMedia
                provider={provider}
                media={media}
                setMedia={setMedia}
                onPickMedia={() => setPickerOpen(true)}
                onPickThumbnail={() => setThumbPickerOpen(true)}
              />
            </>
          )}

          <AiAssistPanel channel="rcs" body={body} onApply={setBody} />

          <Field label={type === "RICH_CARD" ? "Card description" : "Body"} hint="Use {{named}} variables, e.g. {{name}}">
            <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={5} placeholder="Hi {{name}}, order {{order_id}} has shipped and arrives by {{eta}}." />
          </Field>

          <RcsButtons buttons={buttons} setButtons={setButtons} />

          <AssetPicker
            open={pickerOpen}
            onOpenChange={setPickerOpen}
            kinds={[media?.mediaType === "VIDEO" ? "video" : "image"]}
            genFormats={media?.mediaType === "IMAGE"
              ? genFormatsByIds([media.orientation === "HORIZONTAL" ? "rcs_card_h" : "rcs_card_v"])
              : undefined}
            onPick={(a: StudioAsset) => provider && setMedia((prev) => reconcileCardMedia(provider, {
              ...(prev ?? defaultCardMedia(provider)),
              mediaType: a.kind === "video" ? "VIDEO" : "IMAGE",
              source: "url",
              url: a.url,
              fileName: a.name,
            }))}
          />
          <AssetPicker
            open={thumbPickerOpen}
            onOpenChange={setThumbPickerOpen}
            kinds={["image"]}
            onPick={(a: StudioAsset) => setMedia((prev) => prev ? { ...prev, thumbnail: { source: "url", url: a.url, fileName: a.name } } : prev)}
          />
        </>
      }
      preview={
        <PhoneScreen caption={`RCS · ${agentName}`}>
          <div className="overflow-hidden rounded-lg rounded-tl-sm bg-white text-[13px] shadow-sm dark:bg-zinc-700">
            {type === "RICH_CARD" && (
              <div className={cn(
                "flex items-center justify-center overflow-hidden bg-black/5 dark:bg-white/5",
                media?.orientation === "HORIZONTAL" ? "h-20" : "h-36",
              )}>
                {media?.mediaType === "IMAGE" && media.url
                  ? <img src={media.url} alt="" className="h-full w-full object-cover" />
                  : media?.mediaType === "VIDEO" && media.thumbnail?.url
                    ? <img src={media.thumbnail.url} alt="" className="h-full w-full object-cover" />
                    : <span className="flex flex-col items-center gap-1 text-muted-foreground">
                        {media?.mediaType === "VIDEO" ? <Video className="h-6 w-6" /> : <ImageIcon className="h-6 w-6" />}
                        <span className="text-[10px] uppercase">{media ? media.mediaType : "card media"}</span>
                      </span>}
              </div>
            )}
            <div className="space-y-1 px-3 py-2.5">
              {type === "RICH_CARD" && title.trim() && (
                <p className="font-semibold text-foreground dark:text-white">{fillRcsVariables(title, sample)}</p>
              )}
              <p className="whitespace-pre-wrap text-zinc-800 dark:text-zinc-100">
                {body.trim() ? fillRcsVariables(body, sample) : <span className="text-muted-foreground">Your message preview appears here…</span>}
              </p>
            </div>
          </div>
          {buttons.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {buttons.map((b, i) => (
                <span key={i} className="inline-flex items-center gap-1 rounded-full border border-sky-500/40 bg-white px-2.5 py-1 text-[11.5px] font-medium text-sky-700 dark:bg-zinc-700 dark:text-sky-300">
                  <RcsButtonIcon type={b.type} /> {b.text || "Suggestion"}
                </span>
              ))}
            </div>
          )}
        </PhoneScreen>
      }
    />
  );
}

export function RcsButtonIcon({ type }: { type: RcsButtonType }) {
  if (type === "URL") return <ExternalLink className="h-3 w-3" />;
  if (type === "DIALER") return <Phone className="h-3 w-3" />;
  return <CornerUpLeft className="h-3 w-3" />;
}

function RcsButtons({ buttons, setButtons }: { buttons: RcsButton[]; setButtons: (b: RcsButton[]) => void }) {
  const update = (i: number, patch: Partial<RcsButton>) =>
    setButtons(buttons.map((b, idx) => (idx === i ? { ...b, ...patch } : b)));
  const add = () => setButtons([...buttons, { type: "REPLY", text: "" }]);
  const remove = (i: number) => setButtons(buttons.filter((_, idx) => idx !== i));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Suggestions</label>
        <Button type="button" variant="outline" size="sm" className="h-7 gap-1 text-[11px]" disabled={buttons.length >= MAX_BUTTONS} onClick={add}>
          <Plus className="h-3.5 w-3.5" /> Add
        </Button>
      </div>
      {buttons.map((b, i) => (
        <div key={i} className="flex items-center gap-2 rounded-lg border border-border p-2">
          <Select value={b.type} onValueChange={(v) => update(i, { type: v as RcsButtonType })}>
            <SelectTrigger className="h-8 w-32 text-[12px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              {RCS_BUTTON_TYPES.map((t) => <SelectItem key={t} value={t}>{RCS_BUTTON_LABELS[t]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Input value={b.text} onChange={(e) => update(i, { text: e.target.value })} placeholder="Label" className="h-8 flex-1 text-[12px]" />
          {b.type === "URL" && (
            <Input value={b.url ?? ""} onChange={(e) => update(i, { url: e.target.value })} placeholder="https://…" className="h-8 flex-1 text-[12px]" />
          )}
          {b.type === "DIALER" && (
            <Input value={b.phone ?? ""} onChange={(e) => update(i, { phone: e.target.value })} placeholder="+91…" className="h-8 w-32 text-[12px]" />
          )}
          <button type="button" onClick={() => remove(i)} aria-label="Remove suggestion" className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

/**
 * Provider-driven rich-card media. The accepted shapes differ between JIO and
 * Netcore-VI (orientation, height, alignment, and whether a video needs a
 * thumbnail), so every control is read off {@link RCS_MEDIA_SPECS} via the
 * selected brand's provider, and {@link reconcileCardMedia} keeps the selection
 * valid as the type/orientation change — a merchant can only build a shape the
 * provider will actually accept. Mirrors the production "Media" control, which
 * loads "its provider's media options" once a brand is chosen.
 */
function RcsCardMedia({
  provider, media, setMedia, onPickMedia, onPickThumbnail,
}: {
  provider: RcsProvider | undefined;
  media: RcsMedia | undefined;
  setMedia: React.Dispatch<React.SetStateAction<RcsMedia | undefined>>;
  onPickMedia: () => void;
  onPickThumbnail: () => void;
}) {
  if (!provider) {
    return (
      <Field label="Media">
        <div className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-[12px] text-muted-foreground">
          Select a brand to load its provider's media options.
        </div>
      </Field>
    );
  }

  const m = media ?? defaultCardMedia(provider);
  const orientations = offeredOrientations(provider, m.mediaType);
  const spec = orientationSpec(provider, m.mediaType, m.orientation);
  const aspect = mediaAspectHint(provider, m);
  const patch = (p: Partial<RcsMedia>) =>
    setMedia((prev) => reconcileCardMedia(provider, { ...(prev ?? m), ...p }));

  return (
    <div className="space-y-3 rounded-xl border border-border p-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Media</span>
        <span className="text-[10.5px] text-muted-foreground">{providerLabel(provider)} spec</span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Media type">
          <Select value={m.mediaType} onValueChange={(v) => patch({ mediaType: v as RcsMediaType })}>
            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="IMAGE">Image</SelectItem>
              <SelectItem value="VIDEO">Video</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field label="Orientation">
          <Select value={m.orientation} onValueChange={(v) => patch({ orientation: v as RcsCardOrientation })}>
            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              {orientations.map((o) => (
                <SelectItem key={o} value={o}>{RCS_CARD_ORIENTATIONS.find((x) => x.value === o)?.label ?? o}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      {(spec?.heights?.length || spec?.alignments?.length) ? (
        <div className="grid grid-cols-2 gap-3">
          {spec?.heights?.length ? (
            <Field label="Media height">
              <Select value={m.height ?? spec.heights[0].key} onValueChange={(v) => patch({ height: v as RcsMediaHeight })}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {spec.heights.map((h) => (
                    <SelectItem key={h.key} value={h.key}>{h.label}{h.aspect ? ` · ${h.aspect}` : ""}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : <div />}
          {spec?.alignments?.length ? (
            <Field label="Image alignment">
              <Select value={m.alignment ?? spec.alignments[0].key} onValueChange={(v) => patch({ alignment: v as RcsAlignment })}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {spec.alignments.map((a) => <SelectItem key={a.key} value={a.key}>{a.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          ) : null}
        </div>
      ) : null}

      <Field
        label={m.mediaType === "VIDEO" ? "Video file" : "Image"}
        hint={`${mediaFormatsHint(m.mediaType)}${aspect ? ` · recommended ${aspect}` : ""}`}
      >
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5" onClick={onPickMedia}>
            {m.mediaType === "VIDEO" ? <Video className="h-4 w-4" /> : <ImageIcon className="h-4 w-4" />}
            {m.url || m.fileName ? "Change" : `Pick ${m.mediaType === "VIDEO" ? "video" : "image"}`}
          </Button>
          {m.fileName && <span className="truncate text-[12px] text-muted-foreground">{m.fileName}</span>}
        </div>
      </Field>

      {m.mediaType === "VIDEO" && (
        <Field label="Thumbnail" hint="Poster image shown before the video plays.">
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5" onClick={onPickThumbnail}>
              <ImageIcon className="h-4 w-4" /> {m.thumbnail?.url || m.thumbnail?.fileName ? "Change" : "Pick thumbnail"}
            </Button>
            {m.thumbnail?.fileName && <span className="truncate text-[12px] text-muted-foreground">{m.thumbnail.fileName}</span>}
          </div>
        </Field>
      )}
    </div>
  );
}

/* =========================================================================
 * SMS
 * ========================================================================= */

function SmsEditor({ existing, mode, onClose }: { existing?: StudioTemplate; mode: EditorMode; onClose: () => void }) {
  const config = useSmsConfig();
  const t0 = existing?.raw.channel === "sms" ? existing.raw.template : undefined;

  const [name, setName] = useState(t0 ? (mode === "clone" ? `${t0.name}_copy` : t0.name) : "");
  const [smsType, setSmsType] = useState<SmsType>(t0?.smsType ?? "Text");
  const [category, setCategory] = useState<SmsCategory>(t0?.category ?? "Transactional");
  const [peId, setPeId] = useState(t0?.peId ?? config.principalEntities[0]?.id ?? "");
  const [senderId, setSenderId] = useState(t0?.senderId ?? "");
  const [dltId, setDltId] = useState(mode === "clone" ? "" : t0?.id ?? "");
  const [content, setContent] = useState(t0?.content ?? "");

  const senderOptions = useMemo(
    () => sendersForEntityCategory(config, peId, category),
    [config, peId, category],
  );
  // Keep the selected sender valid as PE / category change.
  useEffect(() => {
    if (!senderOptions.some((s) => s.id === senderId)) setSenderId(senderOptions[0]?.id ?? "");
  }, [senderOptions, senderId]);

  const errors = useMemo(
    () => validateSmsTemplate({ smsType, peId, category, senderId, name, id: dltId, content }, []),
    [smsType, peId, category, senderId, name, dltId, content],
  );

  // SMS templates are authored + approved on the DLT portal — Pi Studio only
  // imports the approved record (its DLT Template ID + exact content).
  const importTemplate = () => {
    if (errors.length) { toast.error(errors[0]); return; }
    const t: SmsTemplate = {
      id: dltId.trim(),
      name: name.trim(), smsType, category, peId, senderId,
      content: content.trim(),
      createdAt: mode === "edit" && t0 ? t0.createdAt : todayLabel(),
    };
    upsertSmsTemplate(t);
    logStudioEvent({
      action: "created",
      entity: "template", entityName: t.name, channel: "sms",
      detail: "Imported from DLT",
    });
    toast.success(`${t.name} imported from DLT`);
    onClose();
  };

  const actions: EditorAction[] = [{ label: "Import template", onClick: importTemplate }];

  const banner = (
    <GovernanceBanner>
      This imports a template already registered and approved on your <strong>DLT portal</strong> (JIO / Vi / Airtel). The content and DLT Template ID must match the registration exactly — Pi Studio doesn't author or approve SMS templates.
    </GovernanceBanner>
  );

  const sample = namedValues(smsPlaceholders(content));
  const filled = fillSmsVariables(content, sample);
  const seg = smsSegments(filled || content, smsType);

  return (
    <EditorLayout
      errors={errors}
      onClose={onClose}
      actions={actions}
      banner={banner}
      form={
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Template name">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="order_confirm_txn" className="h-9" />
            </Field>
            <Field label="DLT Template ID" hint="The 19-digit ID issued by your DLT portal">
              <Input value={dltId} onChange={(e) => setDltId(e.target.value)} placeholder="1107161234567890123" className="h-9" disabled={mode === "edit"} />
            </Field>
            <Field label="SMS type">
              <Select value={smsType} onValueChange={(v) => setSmsType(v as SmsType)}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SMS_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Category">
              <Select value={category} onValueChange={(v) => setCategory(v as SmsCategory)}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SMS_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Principal Entity">
              <Select value={peId} onValueChange={setPeId}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Select PE" /></SelectTrigger>
                <SelectContent>
                  {config.principalEntities.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Sender ID" hint={senderOptions.length === 0 ? "No sender approved for this category" : undefined}>
              <Select value={senderId} onValueChange={setSenderId}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Select sender" /></SelectTrigger>
                <SelectContent>
                  {senderOptions.map((s) => <SelectItem key={s.id} value={s.id}>{s.id}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <Field
            label="DLT-approved content"
            hint={`Must match the DLT registration exactly · ${seg.segments} SMS · ${seg.encoding} · ${seg.length} chars`}
          >
            <Textarea value={content} onChange={(e) => setContent(e.target.value)} rows={5} placeholder="Hi {{name}}, your order {{order_id}} is confirmed. Track: {{link}} - PICOMM" />
          </Field>
        </>
      }
      preview={
        <PhoneScreen caption={`SMS · ${senderId || "SENDER"}`}>
          <div className="rounded-lg rounded-tl-sm bg-white px-3 py-2.5 text-[13px] shadow-sm dark:bg-zinc-700">
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{senderId || "SENDER"}</p>
            <p className="whitespace-pre-wrap text-zinc-800 dark:text-zinc-100">
              {content.trim() ? filled : <span className="text-muted-foreground">Your message preview appears here…</span>}
            </p>
          </div>
          <p className="mt-2 text-center text-[10px] text-muted-foreground">
            {seg.segments} SMS · {seg.encoding} · {seg.length} chars
          </p>
        </PhoneScreen>
      }
    />
  );
}
