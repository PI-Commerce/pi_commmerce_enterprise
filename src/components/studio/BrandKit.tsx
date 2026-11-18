import { useMemo, useState } from "react";
import {
  Save, RotateCcw, Plus, X, Palette as PaletteIcon, Type, Sparkles, Tag as TagIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Dropzone } from "@/components/studio/Dropzone";
import {
  useBrandKit, setBrandKit, resetBrandKit,
  BRAND_FONTS, BRAND_TONES, type BrandKit as BrandKitType,
} from "@/lib/studio-brand";
import { buildCandidateSvg } from "@/lib/studio-generate";
import { logStudioEvent } from "@/lib/studio-audit";

/** Preview scenes so the live tiles show how the kit reads across motifs. */
const PREVIEW_PROMPTS = [
  { prompt: "Festive Diwali sale", w: 1200, h: 628 },
  { prompt: "Welcome new customers", w: 1080, h: 1080 },
  { prompt: "Flash sale 50% off", w: 1080, h: 1350 },
];

/**
 * Pi Studio → Brand kit. The merchant-level context that makes AI generation
 * *on-brand* rather than generic: logo/wordmark, colour palette, fonts, tone of
 * voice and visual style keywords. This is the product's differentiator (the
 * image model is a commodity; the brand wrapper is the moat), so edits here feed
 * {@link file://../../lib/studio-generate.ts} and visibly change every candidate.
 *
 * Edits live in a local draft so the live preview updates as you type; **Save**
 * commits the draft to the shared store (which the generators read), **Reset**
 * restores the seeded kit.
 */
export function BrandKit() {
  const saved = useBrandKit();
  const [draft, setDraft] = useState<BrandKitType>(saved);
  const [hexDraft, setHexDraft] = useState("#");
  const [kwDraft, setKwDraft] = useState("");

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);

  const patch = (p: Partial<BrandKitType>) => setDraft((d) => ({ ...d, ...p }));

  const addColor = () => {
    const hex = normalizeHex(hexDraft);
    if (!hex) { toast.info("Enter a hex colour like #2563EB"); return; }
    if (draft.palette.includes(hex)) { setHexDraft("#"); return; }
    patch({ palette: [...draft.palette, hex] });
    setHexDraft("#");
  };

  const removeColor = (c: string) =>
    patch({ palette: draft.palette.filter((x) => x !== c) });

  const setColorAt = (i: number, c: string) => {
    const next = [...draft.palette];
    next[i] = c;
    patch({ palette: next });
  };

  const addKeyword = () => {
    const k = kwDraft.trim().toLowerCase();
    if (k && !draft.styleKeywords.includes(k)) patch({ styleKeywords: [...draft.styleKeywords, k] });
    setKwDraft("");
  };

  const onLogo = (files: File[]) => {
    const f = files[0];
    if (!f) return;
    patch({ logoUrl: URL.createObjectURL(f) });
  };

  const save = () => {
    setBrandKit(draft);
    logStudioEvent({ action: "updated", entity: "asset", entityName: `Brand kit · ${draft.brandName}` });
    toast.success("Brand kit saved", { description: "New generations will use this kit." });
  };

  const reset = () => {
    resetBrandKit();
    // resetBrandKit mutates the store to seed; mirror it into the draft.
    setDraft((_) => structuredCloneSafe(SEED_MIRROR));
    toast.success("Brand kit reset to default");
  };

  return (
    <div className="flex h-full min-h-0 flex-col px-8 pb-6">
      {/* Action bar */}
      <div className="flex shrink-0 items-center justify-between border-b border-border pb-3">
        <p className="text-[13px] text-muted-foreground">
          The brand context every AI generation draws from — palette, wordmark, fonts and tone.
          {dirty && <span className="ml-2 text-amber-600 dark:text-amber-400">Unsaved changes</span>}
        </p>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="h-9 gap-1.5 text-xs" onClick={reset}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </Button>
          <Button size="sm" className="h-9 gap-1.5 text-xs" onClick={save} disabled={!dirty}>
            <Save className="h-3.5 w-3.5" /> Save kit
          </Button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 gap-6 overflow-y-auto py-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* Editor */}
        <div className="space-y-6">
          {/* Identity */}
          <Section icon={Type} title="Identity">
            <div className="grid gap-3 sm:grid-cols-2">
              <FieldLabel label="Brand name">
                <Input
                  value={draft.brandName}
                  onChange={(e) => patch({ brandName: e.target.value })}
                  className="h-9 text-sm"
                />
              </FieldLabel>
              <FieldLabel label="Wordmark (drawn on art)">
                <Input
                  value={draft.logoText}
                  onChange={(e) => patch({ logoText: e.target.value })}
                  placeholder="e.g. ACME"
                  className="h-9 text-sm"
                />
              </FieldLabel>
            </div>
            <FieldLabel label="Tagline">
              <Input
                value={draft.tagline ?? ""}
                onChange={(e) => patch({ tagline: e.target.value })}
                placeholder="Optional — used in copy prompts"
                className="h-9 text-sm"
              />
            </FieldLabel>
            <FieldLabel label="Logo">
              <div className="flex items-center gap-3">
                <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-secondary/50">
                  {draft.logoUrl
                    ? <img src={draft.logoUrl} alt="Logo" className="h-full w-full object-contain" />
                    : <span className="text-[13px] font-bold text-muted-foreground">{draft.logoText || "—"}</span>}
                </span>
                <div className="flex-1">
                  <Dropzone accept="image/*" multiple={false} onFiles={onLogo} hint="PNG or SVG, transparent background" className="py-5" />
                </div>
              </div>
            </FieldLabel>
          </Section>

          {/* Palette */}
          <Section icon={PaletteIcon} title="Colour palette" hint="Most important first — the generator draws from these.">
            <div className="flex flex-wrap items-center gap-2">
              {draft.palette.map((c, i) => (
                <div key={`${c}-${i}`} className="group relative">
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
                    className="absolute -right-1.5 -top-1.5 hidden h-5 w-5 place-items-center rounded-full border border-border bg-background text-muted-foreground shadow group-hover:grid hover:text-destructive"
                    aria-label={`Remove ${c}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                  <span className="mt-1 block text-center text-[9.5px] uppercase text-muted-foreground">{c}</span>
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

          {/* Fonts */}
          <Section icon={Type} title="Fonts">
            <div className="grid gap-3 sm:grid-cols-2">
              <FieldLabel label="Heading">
                <Select value={draft.fonts.heading} onValueChange={(v) => patch({ fonts: { ...draft.fonts, heading: v } })}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {BRAND_FONTS.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}
                  </SelectContent>
                </Select>
              </FieldLabel>
              <FieldLabel label="Body">
                <Select value={draft.fonts.body} onValueChange={(v) => patch({ fonts: { ...draft.fonts, body: v } })}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {BRAND_FONTS.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}
                  </SelectContent>
                </Select>
              </FieldLabel>
            </div>
          </Section>

          {/* Voice & style */}
          <Section icon={Sparkles} title="Voice & style" hint="Fed to copy and image prompts.">
            <FieldLabel label="Tone of voice">
              <Select value={draft.tone} onValueChange={(v) => patch({ tone: v })}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {BRAND_TONES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </FieldLabel>
            <FieldLabel label="Style keywords">
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border px-2 py-1.5">
                {draft.styleKeywords.map((k) => (
                  <span key={k} className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">
                    <TagIcon className="h-2.5 w-2.5" /> {k}
                    <button onClick={() => patch({ styleKeywords: draft.styleKeywords.filter((x) => x !== k) })} aria-label={`Remove ${k}`}>
                      <X className="h-3 w-3 hover:text-foreground" />
                    </button>
                  </span>
                ))}
                <input
                  value={kwDraft}
                  onChange={(e) => setKwDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addKeyword(); }
                    if (e.key === "Backspace" && !kwDraft && draft.styleKeywords.length) {
                      patch({ styleKeywords: draft.styleKeywords.slice(0, -1) });
                    }
                  }}
                  onBlur={addKeyword}
                  placeholder={draft.styleKeywords.length ? "" : "e.g. clean, vibrant, minimal"}
                  className="min-w-24 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-muted-foreground"
                />
              </div>
            </FieldLabel>
          </Section>
        </div>

        {/* Live preview */}
        <div className="space-y-3 lg:sticky lg:top-0">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Live preview
          </p>
          <p className="text-[11.5px] text-muted-foreground">
            How on-brand generations read with this kit. Updates as you edit — Save to apply everywhere.
          </p>
          <div className="space-y-3">
            {PREVIEW_PROMPTS.map((p, i) => {
              const url = buildCandidateSvg({
                prompt: p.prompt,
                palette: draft.palette,
                logoText: draft.logoText,
                width: p.w,
                height: p.h,
                seed: i + 1,
              });
              return (
                <div key={p.prompt} className="overflow-hidden rounded-xl border border-border bg-card">
                  <img src={url} alt={p.prompt} className="w-full object-cover" />
                  <p className="px-3 py-2 text-[11.5px] text-muted-foreground">
                    “{p.prompt}” · {p.w}×{p.h}
                  </p>
                </div>
              );
            })}
          </div>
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

/* --------------------------- Helpers --------------------------- */

/** The seeded kit, mirrored for Reset (store's resetBrandKit is the source of truth). */
const SEED_MIRROR: BrandKitType = {
  brandName: "ACME Corp",
  tagline: "Everyday commerce, delightfully done",
  logoText: "ACME",
  palette: ["#2563EB", "#7C3AED", "#F59E0B", "#0EA5E9", "#0F172A"],
  fonts: { heading: "Poppins", body: "Inter" },
  tone: "Warm, concise, upbeat",
  styleKeywords: ["clean", "vibrant", "modern"],
};

function structuredCloneSafe<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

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
