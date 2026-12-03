import { useMemo, useState } from "react";
import {
  Save, RotateCcw, Plus, X, Palette as PaletteIcon, Type, Sparkles, Tag as TagIcon, Image as ImageIcon,
  ShieldCheck, Cpu, Copy, Ban,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Dropzone } from "@/components/studio/Dropzone";
import {
  useBrandKit, setBrandKit, resetBrandKit, SEED_BRAND,
  BRAND_FONTS, BRAND_TONES, LOGO_PLACEMENTS, IMAGERY_MODES, IMAGE_MODEL_RECS, INDEMNITY_MODEL_REC,
  type BrandKit as BrandKitType,
} from "@/lib/studio-brand";
import { buildCandidateSvg, buildImagePrompt, GEN_FORMATS, PALETTE_ROLES } from "@/lib/studio-generate";
import { COPY_MODELS } from "@/lib/studio-ai";
import { logStudioEvent } from "@/lib/studio-audit";

/** Preview scenes so the live tiles show how the kit reads across channel formats. */
const PREVIEW_SCENES = [
  { prompt: "Festive Diwali sale", formatId: "wa_header" },
  { prompt: "Welcome new customers", formatId: "square" },
  { prompt: "Flash sale 50% off", formatId: "rcs_2_1" },
];

/**
 * Templates → Brand kit. The brand context that governs on-brand AI generation
 * (and the "Brand voice" of AI copy). The page states, in plain terms, exactly
 * what the kit does to a generation when the On-brand toggle is on, shows the
 * real prompt it produces, and names the recommended models.
 *
 * Edits live in a local draft so previews update as you type; **Save** commits
 * the draft (only a saved kit feeds generation), **Reset** restores the seed.
 */
export function BrandKit() {
  const saved = useBrandKit();
  const [draft, setDraft] = useState<BrandKitType>(saved);
  const [hexDraft, setHexDraft] = useState("#");
  const [kwDraft, setKwDraft] = useState("");
  const [avoidDraft, setAvoidDraft] = useState("");
  const [refBrief, setRefBrief] = useState("Festive Diwali offer on bill payments");
  const [refFormatId, setRefFormatId] = useState("wa_header");

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);
  const patch = (p: Partial<BrandKitType>) => setDraft((d) => ({ ...d, ...p }));

  const addColor = () => {
    const hex = normalizeHex(hexDraft);
    if (!hex) { toast.error("Enter a valid hex colour like #2563EB"); return; }
    if (draft.palette.includes(hex)) { setHexDraft("#"); return; }
    if (draft.palette.length >= 6) { toast.info("Keep the palette to 6 colours; models follow 2 to 4 dominant colours best."); return; }
    patch({ palette: [...draft.palette, hex] });
    setHexDraft("#");
  };
  const removeColor = (c: string) => patch({ palette: draft.palette.filter((x) => x !== c) });
  const setColorAt = (i: number, c: string) => { const next = [...draft.palette]; next[i] = c; patch({ palette: next }); };

  const addChip = (key: "styleKeywords" | "avoid", raw: string, reset: () => void) => {
    const k = raw.trim().toLowerCase();
    if (k && !draft[key].includes(k)) patch({ [key]: [...draft[key], k] } as Partial<BrandKitType>);
    reset();
  };

  // Read the logo as a data URL so it can be composited into generated art.
  const onLogo = (files: File[]) => {
    const f = files[0];
    if (!f) return;
    if (!/image\/(png|svg\+xml)/.test(f.type)) { toast.error("Use a transparent PNG or an SVG logo."); return; }
    const reader = new FileReader();
    reader.onload = () => patch({ logoUrl: String(reader.result) });
    reader.readAsDataURL(f);
  };

  const save = () => {
    setBrandKit(draft);
    logStudioEvent({ action: "updated", entity: "asset", entityName: `Brand kit · ${draft.brandName}` });
    toast.success("Brand kit saved", { description: "New generations and AI copy use this kit." });
  };

  const reset = () => {
    resetBrandKit();
    setDraft(SEED_BRAND);
    toast.success("Brand kit reset to default");
  };

  const refFormat = GEN_FORMATS.find((f) => f.id === refFormatId) ?? GEN_FORMATS[0];
  const reference = buildImagePrompt({ prompt: refBrief, brand: draft, useBrand: true, format: refFormat });
  const modelRec = IMAGE_MODEL_RECS[draft.imageryMode];

  return (
    <div className="flex h-full min-h-0 flex-col px-8 pb-6">
      {/* Action bar */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border pb-3">
        <p className="text-[13px] text-muted-foreground">
          The brand context that governs every on-brand AI generation and the Brand voice of AI copy.
          {dirty && <span className="ml-2 text-amber-600 dark:text-amber-400">Unsaved changes (not applied until saved)</span>}
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="outline" size="sm" className="h-9 gap-1.5 text-xs" onClick={reset}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </Button>
          <Button size="sm" className="h-9 gap-1.5 text-xs" onClick={save} disabled={!dirty}>
            <Save className="h-3.5 w-3.5" /> Save kit
          </Button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 gap-6 overflow-y-auto py-5 xl:grid-cols-[minmax(0,1fr)_420px]">
        {/* ============================== Editor ============================== */}
        <div className="space-y-5">
          <Section icon={Type} title="Identity">
            <div className="grid gap-3 sm:grid-cols-2">
              <FieldLabel label="Brand name">
                <Input value={draft.brandName} onChange={(e) => patch({ brandName: e.target.value })} className="h-9 text-sm" />
              </FieldLabel>
              <FieldLabel label="Wordmark (used when no logo file)">
                <Input value={draft.logoText} onChange={(e) => patch({ logoText: e.target.value })} placeholder="e.g. ACME" className="h-9 text-sm" />
              </FieldLabel>
            </div>
            <FieldLabel label="Tagline">
              <Input value={draft.tagline ?? ""} onChange={(e) => patch({ tagline: e.target.value })} placeholder="Optional, used in copy prompts" className="h-9 text-sm" />
            </FieldLabel>
          </Section>

          <Section icon={ImageIcon} title="Logo" hint="Composited onto generated images after generation. The image model never draws it.">
            <div className="flex items-center gap-3">
              <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-[conic-gradient(#e5e7eb_25%,#fff_0_50%,#e5e7eb_0_75%,#fff_0)] bg-[length:12px_12px]">
                {draft.logoUrl
                  ? <img src={draft.logoUrl} alt="Logo" className="h-full w-full object-contain" />
                  : <span className="text-[13px] font-bold text-muted-foreground">{draft.logoText || "—"}</span>}
              </span>
              <div className="flex-1">
                <Dropzone accept=".png,.svg,image/png,image/svg+xml" multiple={false} onFiles={onLogo} hint="Transparent PNG (at least 512 px) or SVG" className="py-5" />
              </div>
              {draft.logoUrl && (
                <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => patch({ logoUrl: undefined })}>Remove</Button>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <FieldLabel label="Placement on generated images">
                <Select value={draft.logoPlacement} onValueChange={(v) => patch({ logoPlacement: v as BrandKitType["logoPlacement"] })}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {LOGO_PLACEMENTS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </FieldLabel>
              <FieldLabel label={`Logo size: ${draft.logoSizePct}% of the short side`}>
                <Slider value={[draft.logoSizePct]} min={10} max={30} step={1} onValueChange={(v) => patch({ logoSizePct: v[0] })} className="py-3" />
              </FieldLabel>
            </div>
            <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-muted-foreground">
              <li>Kept inside the area every channel crop preserves, with clear space of 25% of the logo height on each side.</li>
              <li>A light or dark version is chosen by the background behind it (minimum 3:1 contrast); never stretched, rotated or recoloured.</li>
              <li>The model is told to keep that corner plain; a check after generation rejects images where the model drew text or marks anyway.</li>
            </ul>
          </Section>

          <Section icon={PaletteIcon} title="Colour palette" hint="Most important first. Each colour gets a role in the prompt; 2 to 4 dominant colours work best.">
            <div className="flex flex-wrap items-start gap-3">
              {draft.palette.map((c, i) => (
                <div key={`${c}-${i}`} className="group relative w-16">
                  <label className="block h-12 w-12 cursor-pointer overflow-hidden rounded-lg border border-border">
                    <input
                      type="color"
                      value={safeColor(c)}
                      onChange={(e) => setColorAt(i, e.target.value.toUpperCase())}
                      className="h-full w-full cursor-pointer border-0 bg-transparent p-0"
                      style={{ appearance: "none" }}
                    />
                  </label>
                  <button
                    onClick={() => removeColor(c)}
                    className="absolute -top-1.5 left-9 hidden h-5 w-5 place-items-center rounded-full border border-border bg-background text-muted-foreground shadow group-hover:grid hover:text-destructive"
                    aria-label={`Remove ${c}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                  <span className="mt-1 block text-[9.5px] uppercase text-muted-foreground">{c}</span>
                  <span className="block text-[9px] leading-tight text-muted-foreground/80">{PALETTE_ROLES[i] ?? "accent"}</span>
                </div>
              ))}
              <div className="flex items-center gap-1.5">
                <Input
                  value={hexDraft}
                  onChange={(e) => setHexDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addColor(); } }}
                  placeholder="#2563EB"
                  className="h-9 w-28 font-mono text-xs"
                />
                <Button variant="outline" size="sm" className="h-9 gap-1" onClick={addColor}>
                  <Plus className="h-3.5 w-3.5" /> Add
                </Button>
              </div>
            </div>
          </Section>

          <Section icon={Sparkles} title="Imagery, voice and style">
            <FieldLabel label="Imagery style">
              <div className="grid gap-2 sm:grid-cols-3">
                {IMAGERY_MODES.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => patch({ imageryMode: m.value })}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-left transition-colors",
                      draft.imageryMode === m.value ? "border-primary bg-primary/5" : "border-border hover:bg-accent/50",
                    )}
                  >
                    <span className="block text-[12.5px] font-medium text-foreground">{m.label}</span>
                    <span className="mt-0.5 block text-[10.5px] leading-snug text-muted-foreground">{m.hint}</span>
                  </button>
                ))}
              </div>
            </FieldLabel>
            <div className="grid gap-3 sm:grid-cols-2">
              <FieldLabel label="Tone of voice (also AI copy's Brand voice)">
                <Select value={draft.tone} onValueChange={(v) => patch({ tone: v })}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {BRAND_TONES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                  </SelectContent>
                </Select>
              </FieldLabel>
              <div className="grid grid-cols-2 gap-2">
                <FieldLabel label="Heading font">
                  <Select value={draft.fonts.heading} onValueChange={(v) => patch({ fonts: { ...draft.fonts, heading: v } })}>
                    <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>{BRAND_FONTS.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent>
                  </Select>
                </FieldLabel>
                <FieldLabel label="Body font">
                  <Select value={draft.fonts.body} onValueChange={(v) => patch({ fonts: { ...draft.fonts, body: v } })}>
                    <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>{BRAND_FONTS.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent>
                  </Select>
                </FieldLabel>
              </div>
            </div>
            <FieldLabel label="Style keywords">
              <ChipInput
                values={draft.styleKeywords}
                draft={kwDraft}
                setDraft={setKwDraft}
                onAdd={() => addChip("styleKeywords", kwDraft, () => setKwDraft(""))}
                onRemove={(k) => patch({ styleKeywords: draft.styleKeywords.filter((x) => x !== k) })}
                placeholder="e.g. clean, vibrant, minimal"
              />
            </FieldLabel>
            <FieldLabel label="Never include (becomes the negative prompt)">
              <ChipInput
                values={draft.avoid}
                draft={avoidDraft}
                setDraft={setAvoidDraft}
                onAdd={() => addChip("avoid", avoidDraft, () => setAvoidDraft(""))}
                onRemove={(k) => patch({ avoid: draft.avoid.filter((x) => x !== k) })}
                placeholder="e.g. competitor logos, firecrackers"
                tone="destructive"
              />
            </FieldLabel>
          </Section>
        </div>

        {/* ============================== Right rail ============================== */}
        <div className="space-y-4">
          {/* Live preview */}
          <Section icon={ImageIcon} title="Live preview" hint="On-brand output with this kit, at real channel sizes. Updates as you edit.">
            <div className="space-y-2.5">
              {PREVIEW_SCENES.map((p, i) => {
                const f = GEN_FORMATS.find((x) => x.id === p.formatId)!;
                const url = buildCandidateSvg({
                  prompt: p.prompt, palette: draft.palette, logoText: draft.logoText, width: f.width, height: f.height, seed: i + 1,
                  logo: { dataUrl: draft.logoUrl, placement: draft.logoPlacement, sizePct: draft.logoSizePct },
                });
                return (
                  <div key={p.prompt} className="overflow-hidden rounded-lg border border-border bg-card">
                    <img src={url} alt={p.prompt} className="w-full object-cover" />
                    <p className="px-2.5 py-1.5 text-[10.5px] text-muted-foreground">“{p.prompt}” · {f.label} · {f.width}×{f.height}</p>
                  </div>
                );
              })}
            </div>
          </Section>

          {/* Governance */}
          <Section icon={ShieldCheck} title="How the Brand kit governs generation">
            <p className="text-[11.5px] text-muted-foreground">When <span className="font-medium text-foreground">On-brand</span> is on in Generate (it is by default), the saved kit is applied like this:</p>
            <ul className="space-y-1.5 text-[11.5px]">
              <GovRow k="Palette" v={`Each colour is written into the prompt with its role (${draft.palette.slice(0, 2).join(" primary, ")} …) and only these may be dominant. Exact brand hex is guaranteed only where we draw it ourselves (backdrops for cut-outs, overlays).`} />
              <GovRow k="Logo" v={`Never sent to the model. Composited after generation, ${LOGO_PLACEMENTS.find((p) => p.value === draft.logoPlacement)?.label.toLowerCase()}, ${draft.logoSizePct}% of the short side, with clear space; the model keeps that corner plain.`} />
              <GovRow k="Imagery style" v={`${IMAGERY_MODES.find((m) => m.value === draft.imageryMode)?.label}: sets the [STYLE] line and the recommended model below.`} />
              <GovRow k="Tone and keywords" v="Set the mood of the image and the Brand voice default in every builder's AI Assist." />
              <GovRow k="Never include" v="Added to the hard constraints and negative prompt, on top of the platform's baseline (no text, numbers, logos, currency, QR codes)." />
              <GovRow k="Fonts" v="Not used by the image model (images are text-free). Used only for text we overlay on top." />
            </ul>
            <p className="rounded-md bg-secondary/60 px-2.5 py-1.5 text-[11px] text-muted-foreground">
              Off: neutral palette, no logo, no brand style; the baseline safety constraints still apply. Only a <span className="font-medium text-foreground">saved</span> kit is used; unsaved edits never reach generation.
            </p>
          </Section>

          {/* Prompt reference */}
          <Section icon={Copy} title="Prompt reference" hint="The exact prompt this kit produces. Use it as the reference for how to brief the logo and colours.">
            <div className="flex flex-wrap gap-2">
              <Input value={refBrief} onChange={(e) => setRefBrief(e.target.value)} className="h-8 min-w-40 flex-1 text-[12px]" />
              <Select value={refFormatId} onValueChange={setRefFormatId}>
                <SelectTrigger className="h-8 w-44 text-[12px]"><SelectValue /></SelectTrigger>
                <SelectContent>{GEN_FORMATS.map((f) => <SelectItem key={f.id} value={f.id}>{f.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-md border border-border bg-background p-2.5 font-mono text-[10.5px] leading-relaxed text-muted-foreground">{reference.prompt}</pre>
            <p className="flex items-start gap-1 text-[10.5px] text-muted-foreground"><Ban className="mt-px h-3 w-3 shrink-0" /> <span><span className="font-medium text-foreground">Negative:</span> {reference.negative}</span></p>
            <Button
              variant="outline"
              size="sm"
              className="h-7 gap-1 text-[11px]"
              onClick={() => navigator.clipboard?.writeText(`${reference.prompt}\n\nNegative: ${reference.negative}`).then(() => toast.success("Prompt copied"))}
            >
              <Copy className="h-3 w-3" /> Copy prompt
            </Button>
          </Section>

          {/* Recommended models */}
          <Section icon={Cpu} title="Recommended AI models" hint="As of Dec 2026. Generation runs behind one adapter, so the model can change per merchant.">
            <ModelCard rec={modelRec} highlight />
            {(Object.values(IMAGE_MODEL_RECS).filter((r) => r.id !== modelRec.id)).map((r) => <ModelCard key={r.id} rec={r} />)}
            <ModelCard rec={INDEMNITY_MODEL_REC} />
            <div className="rounded-md border border-border p-2.5">
              <p className="text-[11.5px] font-medium text-foreground">AI copy</p>
              <p className="mt-0.5 text-[10.5px] leading-snug text-muted-foreground">
                {COPY_MODELS.inline.label} (<span className="font-mono">{COPY_MODELS.inline.id}</span>) for inline assist: fast, low cost, structured output.
                {" "}{COPY_MODELS.drafting.label} (<span className="font-mono">{COPY_MODELS.drafting.id}</span>) for multi-channel drafts and A/B variants.
              </p>
            </div>
            <p className="text-[10.5px] text-muted-foreground">Avoid building on Imagen 4 (shut down on the Gemini API in Aug 2026) or Gemini 2.5 Flash Image (retiring Mar 2027).</p>
          </Section>
        </div>
      </div>
    </div>
  );
}

/* --------------------------- Small building blocks --------------------------- */

function Section({ icon: Icon, title, hint, children }: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div>
        <h3 className="flex items-center gap-1.5 text-[13px] font-semibold">
          <Icon className="h-4 w-4 text-muted-foreground" /> {title}
        </h3>
        {hint && <p className="mt-0.5 text-[11.5px] text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function FieldLabel({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

function GovRow({ k, v }: { k: string; v: string }) {
  return (
    <li className="grid grid-cols-[92px_1fr] gap-2">
      <span className="font-medium text-foreground">{k}</span>
      <span className="text-muted-foreground">{v}</span>
    </li>
  );
}

function ModelCard({ rec, highlight }: { rec: { use: string; model: string; id: string; why: string }; highlight?: boolean }) {
  return (
    <div className={cn("rounded-md border p-2.5", highlight ? "border-primary/40 bg-primary/5" : "border-border")}>
      <p className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-medium text-foreground">
        {rec.model}
        <span className="font-mono text-[10px] text-muted-foreground">{rec.id}</span>
        {highlight && <span className="rounded-full bg-primary/15 px-1.5 py-px text-[9.5px] font-medium text-primary">For your imagery style</span>}
      </p>
      <p className="text-[10.5px] text-muted-foreground">{rec.use}</p>
      <p className="mt-0.5 text-[10.5px] leading-snug text-muted-foreground">{rec.why}</p>
    </div>
  );
}

function ChipInput({ values, draft, setDraft, onAdd, onRemove, placeholder, tone }: {
  values: string[];
  draft: string;
  setDraft: (s: string) => void;
  onAdd: () => void;
  onRemove: (v: string) => void;
  placeholder: string;
  tone?: "destructive";
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border px-2 py-1.5">
      {values.map((k) => (
        <span key={k} className={cn(
          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px]",
          tone === "destructive" ? "bg-destructive/10 text-destructive" : "bg-secondary text-muted-foreground",
        )}>
          {tone === "destructive" ? <Ban className="h-2.5 w-2.5" /> : <TagIcon className="h-2.5 w-2.5" />} {k}
          <button onClick={() => onRemove(k)} aria-label={`Remove ${k}`}>
            <X className="h-3 w-3 hover:text-foreground" />
          </button>
        </span>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") { e.preventDefault(); onAdd(); }
          if (e.key === "Backspace" && !draft && values.length) onRemove(values[values.length - 1]);
        }}
        onBlur={onAdd}
        placeholder={values.length ? "" : placeholder}
        className="min-w-24 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-muted-foreground"
      />
    </div>
  );
}

/* --------------------------- Helpers --------------------------- */

/** Accept "#RGB"/"#RRGGBB" (with or without #) → "#RRGGBB" uppercase, or null. */
function normalizeHex(s: string): string | null {
  let h = s.trim().replace(/^#/, "").toUpperCase();
  if (/^[0-9A-F]{3}$/.test(h)) h = h.split("").map((c) => c + c).join("");
  if (/^[0-9A-F]{6}$/.test(h)) return `#${h}`;
  return null;
}

/** A value the native <input type=color> accepts (#RRGGBB), falling back to black. */
function safeColor(s: string): string {
  return normalizeHex(s) ?? "#000000";
}
