import { useEffect, useMemo, useState } from "react";
import {
  Library, UploadCloud, Sparkles, Link2, X, Check, AlertTriangle, Ban, Copy, FileText, Video, Info, Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { AssetPicker } from "@/components/studio/AssetPicker";
import { UploadAssetDialog } from "@/components/studio/UploadAssetDialog";
import {
  formatBytes, useStudioAssets, isAssetExpired, graceEndsLabel, type StudioAsset, type AssetSurface,
} from "@/lib/studio-assets";
import {
  checkAssetForSlot, checkMediaUrlForSlot, extOf, simplifyAspect, type MediaSlotSpec,
} from "@/lib/media-specs";
import { GEN_FORMATS, type GenFormat } from "@/lib/studio-generate";

/** What a media slot holds: a library asset, or a pasted public URL. */
export type MediaValue = {
  source: "asset" | "url";
  assetId?: string;
  name: string;
  /** Public URL the channel fetches at send time. */
  url: string;
  /** Renderable URL for previews. */
  previewUrl?: string;
  mime?: string;
  sizeBytes?: number;
  width?: number;
  height?: number;
};

export function mediaFromAsset(a: StudioAsset): MediaValue {
  return {
    source: "asset", assetId: a.id, name: a.name, url: a.url, previewUrl: a.previewUrl,
    mime: a.mime, sizeBytes: a.sizeBytes, width: a.width, height: a.height,
  };
}

/** Generation presets that fit a slot (same channel; matching aspect when the slot pins one). */
export function genFormatsForSlot(slot: MediaSlotSpec): GenFormat[] {
  if (slot.kind !== "image") return [];
  const sameChannel = GEN_FORMATS.filter((f) => f.channels.includes(slot.channel));
  if (!slot.aspect) return sameChannel;
  const exact = sameChannel.filter((f) => f.aspect === slot.aspect);
  return exact.length ? exact : sameChannel;
}

type UrlProbe = { state: "idle" | "loading" | "ok" | "error"; width?: number; height?: number; message?: string };

/**
 * The media field used by every template builder (and by Journeys, Broadcasts
 * and WhatsApp Flows). Four ways in, one set of rules:
 *  - **Assets**: pick from the shared library (incompatible / expired are blocked).
 *  - **Upload**: validated against this slot, then saved to the library.
 *  - **Generate**: on-brand AI image sized for this slot, saved to the library.
 *  - **URL**: a public HTTPS link, shape-checked and actually loaded so the
 *    preview proves it renders.
 * Below the chosen media: a spec checklist (format, size, aspect, resolution)
 * and the public URL the channel will fetch.
 */
export function MediaSlotField({
  slot, value, onChange, surface = "channel-templates", allowUrl = true, invalid,
}: {
  slot: MediaSlotSpec;
  value: MediaValue | null;
  onChange: (v: MediaValue | null) => void;
  surface?: AssetSurface;
  allowUrl?: boolean;
  invalid?: boolean;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerGenerate, setPickerGenerate] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [urlMode, setUrlMode] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");
  const [probe, setProbe] = useState<UrlProbe>({ state: "idle" });
  const genFormats = useMemo(() => genFormatsForSlot(slot), [slot]);
  // A template can keep pointing at an asset that has since expired: flag it.
  const library = useStudioAssets();
  const libAsset = value?.assetId ? library.find((a) => a.id === value.assetId) : undefined;
  const expiredAsset = libAsset && isAssetExpired(libAsset.validUntil) ? libAsset : undefined;

  // If the slot changes kind under an existing value, drop it.
  useEffect(() => {
    if (value && value.mime && !value.mime.startsWith(slot.kind === "document" ? "application" : slot.kind)) onChange(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot.kind]);

  const applyUrl = () => {
    const check = checkMediaUrlForSlot(urlDraft, slot);
    if (!check.ok) { toast.error(check.error ?? "Invalid URL"); return; }
    const url = urlDraft.trim();
    const name = decodeURIComponent(url.split("/").pop()?.split("?")[0] || "media");
    onChange({ source: "url", name, url, previewUrl: url, mime: guessMime(url, slot) });
    setUrlMode(false);
  };

  // Probe pasted URLs: actually load them, so the preview proves it renders.
  useEffect(() => {
    if (!value || value.source !== "url" || /\{\{/.test(value.url)) { setProbe({ state: "idle" }); return; }
    if (slot.kind === "document") { setProbe({ state: "idle" }); return; }
    setProbe({ state: "loading" });
    let done = false;
    const finish = (p: UrlProbe) => { if (!done) { done = true; setProbe(p); } };
    const timer = setTimeout(() => finish({ state: "error", message: "Timed out loading this URL." }), 8000);
    if (slot.kind === "image") {
      const img = new Image();
      img.onload = () => { clearTimeout(timer); finish({ state: "ok", width: img.naturalWidth, height: img.naturalHeight }); };
      img.onerror = () => { clearTimeout(timer); finish({ state: "error", message: "Couldn't load an image from this URL. It must be public (no login) and return the image itself." }); };
      img.src = value.url;
    } else {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => { clearTimeout(timer); finish({ state: "ok", width: v.videoWidth, height: v.videoHeight }); };
      v.onerror = () => { clearTimeout(timer); finish({ state: "error", message: "Couldn't load a video from this URL. It must be public and serve the file directly." }); };
      v.src = value.url;
    }
    return () => { done = true; clearTimeout(timer); };
  }, [value, slot.kind]);

  const checks = useMemo(() => {
    if (!value) return null;
    const width = value.width ?? probe.width;
    const height = value.height ?? probe.height;
    const assetLike = {
      name: value.name || value.url, kind: slot.kind, mime: value.mime ?? guessMime(value.url, slot),
      sizeBytes: value.sizeBytes ?? 0, width, height,
    };
    const res = checkAssetForSlot(assetLike, slot);
    const rows: { ok: boolean | "warn"; text: string }[] = [];
    const ext = (extOf(value.name) || extOf(value.url)).toUpperCase();
    rows.push({ ok: !res.errors.some((e) => e.includes("accepts")), text: `Format ${ext || "unknown"} (${slot.exts.map((e) => e.toUpperCase()).join(", ")} allowed)` });
    if (value.sizeBytes) rows.push({ ok: value.sizeBytes <= slot.maxBytes, text: `Size ${formatBytes(value.sizeBytes)} (max ${formatBytes(slot.maxBytes)})` });
    else rows.push({ ok: "warn", text: `Size checked when the channel fetches it (max ${formatBytes(slot.maxBytes)})` });
    if (width && height) {
      const aspectWarn = res.warnings.find((w) => w.startsWith("Aspect"));
      rows.push({ ok: aspectWarn ? "warn" : true, text: `${width}×${height} (${simplifyAspect(width, height)})${slot.aspect ? `, ${slot.aspect} recommended` : ""}` });
      if (slot.maxEdgePx) rows.push({ ok: Math.max(width, height) <= slot.maxEdgePx, text: `Longest edge ${Math.max(width, height)} px (max ${slot.maxEdgePx.toLocaleString()})` });
    }
    if (value.source === "url") {
      rows.push({ ok: value.url.startsWith("https://") || /\{\{/.test(value.url) ? true : false, text: "Public HTTPS link" });
      if (probe.state === "ok") rows.push({ ok: true, text: "Loads and renders" });
      if (probe.state === "error") rows.push({ ok: false, text: probe.message ?? "Couldn't load" });
    }
    return { rows, errors: res.errors };
  }, [value, slot, probe]);

  const copy = (text: string) =>
    navigator.clipboard?.writeText(text).then(() => toast.success("Link copied"), () => toast.info("Couldn't copy"));

  return (
    <div className={cn("space-y-2", invalid && "rounded-lg ring-1 ring-destructive/50")}>
      {!value ? (
        urlMode ? (
          <div className="rounded-lg border border-dashed border-border bg-card p-3">
            <p className="mb-1.5 text-[11.5px] font-medium text-foreground">Public {slot.kind} URL</p>
            <div className="flex gap-2">
              <Input
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyUrl(); } }}
                placeholder={`https://cdn.example.com/banner.${slot.exts[0]}`}
                className="h-8 font-mono text-[12px]"
              />
              <Button size="sm" className="h-8 text-xs" onClick={applyUrl}>Use URL</Button>
              <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => setUrlMode(false)}>Cancel</Button>
            </div>
            <p className="mt-1.5 text-[10.5px] text-muted-foreground">
              Must be HTTPS, publicly reachable without a login, and end in .{slot.exts.join(" / .")}. Prefer the library: its links are permanent.
            </p>
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-border bg-card px-4 py-4 text-center">
            <p className="text-[12.5px] font-medium text-foreground">Add {slot.kind === "image" ? "an image" : slot.kind === "video" ? "a video" : "a document"}</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {slot.exts.map((e) => e.toUpperCase()).join(", ")} up to {formatBytes(slot.maxBytes)}{slot.aspect ? ` · ${slot.aspect} recommended` : ""}
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => { setPickerGenerate(false); setPickerOpen(true); }}>
                <Library className="h-3.5 w-3.5" /> Choose from Assets
              </Button>
              <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => setUploadOpen(true)}>
                <UploadCloud className="h-3.5 w-3.5" /> Upload
              </Button>
              {genFormats.length > 0 && (
                <Button size="sm" variant="outline" className="h-8 gap-1.5 border-primary/30 text-xs text-primary" onClick={() => { setPickerGenerate(true); setPickerOpen(true); }}>
                  <Sparkles className="h-3.5 w-3.5" /> Generate with AI
                </Button>
              )}
              {allowUrl && (
                <Button size="sm" variant="ghost" className="h-8 gap-1.5 text-xs" onClick={() => setUrlMode(true)}>
                  <Link2 className="h-3.5 w-3.5" /> Use a URL
                </Button>
              )}
            </div>
          </div>
        )
      ) : (
        <div className="rounded-lg border border-border bg-card p-2.5">
          <div className="flex items-start gap-2.5">
            <span className="grid h-14 w-20 shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-secondary/50">
              {slot.kind === "image" && (value.previewUrl || value.url) && probe.state !== "error" ? (
                <img src={value.previewUrl ?? value.url} alt="" className="h-full w-full object-cover" />
              ) : slot.kind === "video" ? (
                <Video className="h-5 w-5 text-muted-foreground" />
              ) : (
                <FileText className="h-5 w-5 text-muted-foreground" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 truncate text-[12.5px] font-medium text-foreground">
                {value.name}
                <span className="rounded-full border border-border bg-secondary px-1.5 py-px text-[9.5px] font-medium text-muted-foreground">
                  {value.source === "asset" ? "Library" : "URL"}
                </span>
                {probe.state === "loading" && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
              </p>
              <button type="button" onClick={() => copy(value.url)} title="Copy public link" className="mt-0.5 flex max-w-full items-center gap-1 text-[10.5px] text-muted-foreground hover:text-foreground">
                <Link2 className="h-3 w-3 shrink-0" />
                <span className="truncate font-mono">{value.url}</span>
                <Copy className="h-3 w-3 shrink-0" />
              </button>
            </div>
            <div className="flex shrink-0 gap-1">
              <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => { setPickerGenerate(false); setPickerOpen(true); }}>Change</Button>
              <button onClick={() => onChange(null)} className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-destructive" aria-label="Remove media">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          {checks && (
            <ul className="mt-2 grid gap-0.5 border-t border-border pt-2 sm:grid-cols-2">
              {checks.rows.map((r, i) => (
                <li key={i} className={cn(
                  "flex items-start gap-1.5 text-[10.5px] leading-snug",
                  r.ok === true ? "text-muted-foreground" : r.ok === "warn" ? "text-amber-700 dark:text-amber-300" : "text-destructive",
                )}>
                  {r.ok === true ? <Check className="mt-px h-3 w-3 shrink-0 text-success" /> : r.ok === "warn" ? <AlertTriangle className="mt-px h-3 w-3 shrink-0" /> : <Ban className="mt-px h-3 w-3 shrink-0" />}
                  {r.text}
                </li>
              ))}
            </ul>
          )}
          {expiredAsset && (
            <p className="mt-1.5 flex items-start gap-1.5 rounded-md bg-amber-500/10 px-2 py-1.5 text-[10.5px] leading-snug text-amber-800 dark:text-amber-200">
              <AlertTriangle className="mt-px h-3 w-3 shrink-0" />
              This asset expired on {expiredAsset.validUntil} and was removed from Assets. Its link keeps working until {graceEndsLabel(expiredAsset.validUntil)}; replace it before then.
            </p>
          )}
          {checks && checks.errors.length > 0 && (
            <p className="mt-1.5 text-[10.5px] leading-snug text-destructive">
              {slot.channel === "whatsapp"
                ? "Meta would reject this file, so the template can't be submitted with it. Replace it, or save as a draft for now."
                : "The provider would reject this file, so the template can't be submitted with it. Replace it to submit."}
            </p>
          )}
        </div>
      )}

      <details className="group text-[10.5px] text-muted-foreground">
        <summary className="flex cursor-pointer list-none items-center gap-1 hover:text-foreground">
          <Info className="h-3 w-3" /> {slot.label} spec
        </summary>
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          {slot.notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
      </details>

      <AssetPicker
        key={pickerGenerate ? "gen" : "lib"}
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        slot={slot}
        genFormats={genFormats}
        surface={surface}
        onPick={(a) => onChange(mediaFromAsset(a))}
        initialMode={pickerGenerate ? "generate" : "library"}
      />
      <UploadAssetDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        surface={surface}
        slot={slot}
        multiple={false}
        onUploaded={(saved) => { if (saved[0]) onChange(mediaFromAsset(saved[0])); }}
      />
    </div>
  );
}

/** Errors that should block saving a template with this media. */
export function mediaValueErrors(slot: MediaSlotSpec, value: MediaValue | null): string[] {
  if (!value) return [];
  if (value.source === "url") {
    const c = checkMediaUrlForSlot(value.url, slot);
    return c.ok ? [] : [c.error ?? "Invalid media URL."];
  }
  return checkAssetForSlot({
    name: value.name, kind: slot.kind, mime: value.mime ?? guessMime(value.url, slot),
    sizeBytes: value.sizeBytes ?? 0, width: value.width, height: value.height,
  }, slot).errors;
}

function guessMime(url: string, slot: MediaSlotSpec): string {
  const ext = extOf(url);
  const map: Record<string, string> = {
    jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif",
    mp4: "video/mp4", mpeg: "video/mpeg", webm: "video/webm", "3gp": "video/3gpp", pdf: "application/pdf",
  };
  return map[ext] ?? slot.mimes[0];
}
