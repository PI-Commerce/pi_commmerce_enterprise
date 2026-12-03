import { useEffect, useMemo, useRef, useState } from "react";
import { Sparkles, Wand2, Check, RefreshCw, Palette, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { toast } from "sonner";
import { useBrandKit, LOGO_PLACEMENTS } from "@/lib/studio-brand";
import {
  generateCandidates, estimateImageBytes, buildImagePrompt,
  type GenFormat, type GenCandidate,
} from "@/lib/studio-generate";
import {
  formatBytes, todayLabel, upsertStudioAsset, publicAssetUrl, fitsInQuota, daysFromToday,
  ASSET_POLICY, type StudioAsset, type AssetSurface,
} from "@/lib/studio-assets";
import { logStudioEvent, CURRENT_USER } from "@/lib/studio-audit";

/** A couple of starter prompts so an empty panel isn't a blank page. */
const PROMPT_SUGGESTIONS = [
  "Festive Diwali sale, warm glow",
  "Clean welcome banner for new customers",
  "Bold flash-sale background",
];

const CHANNEL_LABEL = { whatsapp: "WhatsApp", rcs: "RCS" } as const;

/**
 * The shared AI-generation surface. Used by the Assets page (via
 * {@link GenerateAssetDialog}) and inside every template builder's media field,
 * so both entry points produce identical, on-brand, channel-spec-correct images
 * from one code path.
 *
 * Governance is visible in the UI: the **On-brand** toggle applies the saved
 * Brand kit (palette, style, tone, logo safe zone, avoid list), the **format**
 * carries the channel spec, and "Prompt sent to the model" shows the exact
 * prompt. Images are text-free by design (offer copy lives in the message).
 *
 * On pick, the candidate is saved to the shared library with a public URL,
 * provenance (prompt, origin surface), the default valid-until date and an
 * audit event, then handed back via {@link onPicked}.
 */
export function AssetGeneratePanel({
  formats,
  defaultFormatId,
  tags,
  validUntil,
  surface = "assets",
  onPicked,
}: {
  /** Target sizes offered in the format select (channel-scoped by the caller). */
  formats: GenFormat[];
  /** Pre-selected format; defaults to the first in `formats`. */
  defaultFormatId?: string;
  /** Tags stamped onto any saved asset (e.g. the dialog's tag input). */
  tags?: string[];
  /** Freshness date stamped onto any saved asset (defaults to the library policy). */
  validUntil?: string;
  /** Which surface is generating (recorded as the asset's origin). */
  surface?: AssetSurface;
  /** Called after a candidate is saved to the library. */
  onPicked: (asset: StudioAsset) => void;
}) {
  const brand = useBrandKit();
  const [prompt, setPrompt] = useState("");
  const [useBrand, setUseBrand] = useState(true);
  const [formatId, setFormatId] = useState(defaultFormatId ?? formats[0]?.id ?? "");
  const [loading, setLoading] = useState(false);
  const [candidates, setCandidates] = useState<GenCandidate[]>([]);
  const [showPrompt, setShowPrompt] = useState(false);
  const reqId = useRef(0);

  const format = formats.find((f) => f.id === formatId) ?? formats[0];

  // Keep the selected format valid if the caller's format list changes.
  useEffect(() => {
    if (!formats.some((f) => f.id === formatId)) {
      setFormatId(defaultFormatId ?? formats[0]?.id ?? "");
    }
  }, [formats, formatId, defaultFormatId]);

  const assembled = useMemo(
    () => (format ? buildImagePrompt({ prompt, brand, useBrand, format }) : null),
    [prompt, brand, useBrand, format],
  );

  const run = async () => {
    const p = prompt.trim();
    if (!p) {
      toast.info("Describe the image you want to generate");
      return;
    }
    if (!format) return;
    const myReq = ++reqId.current;
    setLoading(true);
    setCandidates([]);
    const list = await generateCandidates({ prompt: p, brand, useBrand, format });
    // Ignore stale responses if the user changed inputs and re-ran.
    if (myReq !== reqId.current) return;
    setCandidates(list);
    setLoading(false);
  };

  const pick = (c: GenCandidate) => {
    const bytes = estimateImageBytes(c.width, c.height);
    if (!fitsInQuota(bytes)) {
      toast.error("Storage quota reached", { description: "Delete unused assets in Templates → Assets to free space." });
      return;
    }
    const id = `asset_gen_${Date.now().toString(36)}`;
    const name = `${slug(prompt) || "generated"}-${format?.id ?? "image"}.png`;
    const asset: StudioAsset = {
      id,
      name,
      kind: "image",
      mime: "image/png",
      sizeBytes: bytes,
      width: c.width,
      height: c.height,
      tags: tags && tags.length ? [...tags] : ["ai-generated"],
      validUntil: validUntil?.trim() || daysFromToday(ASSET_POLICY.defaultValidityDays),
      url: publicAssetUrl(id, name),
      previewUrl: c.dataUrl,
      aiGenerated: true,
      prompt: prompt.trim(),
      origin: { surface, via: "generate" },
      createdBy: CURRENT_USER,
      createdAt: todayLabel(),
    };
    upsertStudioAsset(asset);
    logStudioEvent({
      action: "created",
      entity: "asset",
      entityName: asset.name,
      detail: `AI-generated · ${format?.label ?? `${c.width}×${c.height}`}${useBrand ? " · on-brand" : ""}`,
    });
    toast.success("Added to the library", {
      description: `${format?.label ?? "Image"} · ${formatBytes(asset.sizeBytes)}`,
    });
    onPicked(asset);
  };

  const placementLabel = LOGO_PLACEMENTS.find((p) => p.value === brand.logoPlacement)?.label ?? brand.logoPlacement;

  return (
    <div className="space-y-4">
      {/* Prompt */}
      <div className="space-y-1.5">
        <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          Describe the image
        </Label>
        <Textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); run(); }
          }}
          placeholder="e.g. Festive Diwali sale banner with warm lights"
          rows={2}
          className="resize-none text-sm"
        />
        <div className="flex flex-wrap gap-1.5">
          {PROMPT_SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setPrompt(s)}
              className="rounded-full border border-border bg-secondary/50 px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Controls row */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-44 flex-1 space-y-1.5">
          <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Channel format
          </Label>
          <Select value={formatId} onValueChange={setFormatId}>
            <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {formats.map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.label} <span className="text-muted-foreground">· {f.width}×{f.height}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {format && (
            <p className="text-[11px] text-muted-foreground">
              {format.hint} · fits {format.channels.map((c) => CHANNEL_LABEL[c]).join(" and ")}
            </p>
          )}
        </div>

        <Button onClick={run} disabled={loading} className="h-9 gap-1.5">
          {loading
            ? <><RefreshCw className="h-4 w-4 animate-spin" /> Generating…</>
            : candidates.length
              ? <><RefreshCw className="h-4 w-4" /> Regenerate</>
              : <><Wand2 className="h-4 w-4" /> Generate</>}
        </Button>
      </div>

      {/* Brand toggle + what it applies */}
      <div className="rounded-lg border border-border bg-secondary/30 px-3 py-2.5">
        <div className="flex items-start gap-3">
          <Switch id="gen-use-brand" checked={useBrand} onCheckedChange={setUseBrand} className="mt-0.5" />
          <div className="min-w-0 flex-1">
            <Label htmlFor="gen-use-brand" className="flex items-center gap-1.5 text-[13px] font-medium">
              <Palette className="h-3.5 w-3.5 text-muted-foreground" />
              On-brand ({brand.brandName})
            </Label>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {useBrand
                ? `Applies your saved Brand kit: palette, ${brand.styleKeywords.slice(0, 3).join(" / ") || "style"}, ${brand.tone.toLowerCase()} mood, and your ${brand.logoUrl ? "logo" : "wordmark"} composited ${placementLabel.toLowerCase()}.`
                : "Neutral look: no palette, logo or brand style applied."}
            </p>
            {useBrand && (
              <div className="mt-1.5 flex items-center gap-1">
                {brand.palette.slice(0, 6).map((c, i) => (
                  <span
                    key={`${c}-${i}`}
                    className="h-4 w-4 rounded-full border border-border"
                    style={{ backgroundColor: c }}
                    title={c}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
        {assembled && (
          <div className="mt-2 border-t border-border/60 pt-2">
            <button
              type="button"
              onClick={() => setShowPrompt((s) => !s)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
            >
              {showPrompt ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
              Prompt sent to the model
            </button>
            {showPrompt && (
              <div className="mt-1.5 space-y-1.5">
                <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-md border border-border bg-background p-2 font-mono text-[10.5px] leading-relaxed text-muted-foreground">{assembled.prompt}</pre>
                <p className="text-[10.5px] text-muted-foreground"><span className="font-medium text-foreground">Avoid:</span> {assembled.negative}</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Candidates */}
      {loading ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="aspect-square animate-pulse rounded-lg border border-border bg-secondary/50"
            />
          ))}
        </div>
      ) : candidates.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Pick a candidate to add to the library
          </p>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {candidates.map((c) => (
              <button
                key={c.id}
                onClick={() => pick(c)}
                className="group relative overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-foreground/30 focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <span className="flex aspect-square items-center justify-center bg-secondary/40">
                  <img src={c.dataUrl} alt="Generated candidate" className="max-h-full max-w-full object-contain" />
                </span>
                <span className="absolute inset-0 hidden place-items-center bg-foreground/10 group-hover:grid">
                  <span className="inline-flex items-center gap-1 rounded-full bg-background px-2.5 py-1 text-[11px] font-medium text-foreground shadow">
                    <Check className="h-3.5 w-3.5" /> Use
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid place-items-center rounded-xl border border-dashed border-border px-4 py-10 text-center">
          <Sparkles className="mb-2 h-6 w-6 text-muted-foreground/50" />
          <p className="text-[13px] font-medium text-foreground">Generate on-brand visuals</p>
          <p className="mt-0.5 max-w-sm text-[11.5px] text-muted-foreground">
            Describe a scene and we'll compose candidates from your brand kit, sized to the exact
            channel spec. Text stays in the message; these are clean brand visuals.
          </p>
        </div>
      )}
    </div>
  );
}

/** Lowercase, hyphenated filename stub from a prompt. */
function slug(s: string): string {
  return s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
}
