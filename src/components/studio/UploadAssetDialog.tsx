import { useState } from "react";
import { X, Image as ImageIcon, Video, FileText, AlertCircle, Check } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Dropzone } from "@/components/studio/Dropzone";
import { TagInput } from "@/components/studio/TagInput";
import { ValidUntilField, defaultValidUntil } from "@/components/studio/ValidUntilField";
import {
  upsertStudioAsset, kindFromMime, formatBytes, todayLabel, publicAssetUrl, useStudioAssets,
  tagCounts, storageUsage, ASSET_KIND_META, ASSET_POLICY,
  type StudioAsset, type StudioAssetKind, type AssetSurface,
} from "@/lib/studio-assets";
import {
  LIBRARY_ACCEPT, LIBRARY_CAPS, libraryRejectReason, assetChannelFit, checkAssetForSlot,
  type MediaSlotSpec,
} from "@/lib/media-specs";
import { logStudioEvent, CURRENT_USER } from "@/lib/studio-audit";

const KIND_ICON: Record<StudioAssetKind, React.ComponentType<{ className?: string }>> = {
  image: ImageIcon,
  video: Video,
  document: FileText,
};

type Staged = {
  file: File;
  url: string;
  kind: StudioAssetKind;
  width?: number;
  height?: number;
  durationSec?: number;
};

/**
 * Upload dialog for the shared media library. Used by Templates → Assets, and by
 * every surface that takes media (template builders, Journeys, Broadcasts,
 * WhatsApp Flows), so anything uploaded anywhere lands in the one library.
 *
 * - Rejects, with the reason, any file no channel can send (format, or over the
 *   largest per-kind cap). Everything else is accepted channel-agnostically.
 * - Reads image / video dimensions and shows which channels each file fits.
 * - When opened for a specific slot (`slot`), files that don't fit that slot are
 *   still accepted, with a note; the builder's checklist flags them once added.
 * - Tags pick from existing library tags; valid-until defaults to 12 months.
 */
export function UploadAssetDialog({
  open, onOpenChange, surface = "assets", slot, multiple = true, onUploaded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Surface the upload comes from (recorded as the asset's origin). */
  surface?: AssetSurface;
  /** When set, files must also pass this channel slot. */
  slot?: MediaSlotSpec;
  multiple?: boolean;
  /** Called with the saved assets (e.g. a builder attaches the first one). */
  onUploaded?: (assets: StudioAsset[]) => void;
}) {
  const library = useStudioAssets();
  const [staged, setStaged] = useState<Staged[]>([]);
  const [rejected, setRejected] = useState<{ name: string; reason: string }[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [validUntil, setValidUntil] = useState(defaultValidUntil());

  const reset = () => {
    setStaged([]); setRejected([]); setTags([]); setValidUntil(defaultValidUntil());
  };

  const close = (next: boolean) => {
    if (!next) reset();
    onOpenChange(next);
  };

  const addFiles = (files: File[]) => {
    const ok: Staged[] = [];
    const bad: { name: string; reason: string }[] = [];
    for (const file of multiple ? files : files.slice(0, 1)) {
      const reason = libraryRejectReason({ name: file.name, type: file.type, size: file.size });
      if (reason) { bad.push({ name: file.name, reason }); continue; }
      const kind = kindFromMime(file.type || file.name);
      ok.push({ file, url: URL.createObjectURL(file), kind });
    }
    setRejected((prev) => [...prev, ...bad]);
    setStaged((prev) => (multiple ? [...prev, ...ok] : ok.slice(0, 1)));
    // Read dimensions / duration asynchronously.
    ok.forEach((item) => {
      if (item.kind === "image") {
        const img = new Image();
        img.onload = () => setStaged((prev) => prev.map((s) => (s.url === item.url ? { ...s, width: img.naturalWidth, height: img.naturalHeight } : s)));
        img.src = item.url;
      } else if (item.kind === "video") {
        const v = document.createElement("video");
        v.preload = "metadata";
        v.onloadedmetadata = () => setStaged((prev) => prev.map((s) => (s.url === item.url
          ? { ...s, width: v.videoWidth || undefined, height: v.videoHeight || undefined, durationSec: Math.round(v.duration) || undefined }
          : s)));
        v.src = item.url;
      }
    });
  };

  const removeStaged = (url: string) => setStaged((prev) => prev.filter((s) => s.url !== url));

  const totalBytes = staged.reduce((s, x) => s + x.file.size, 0);
  const usage = storageUsage(library, totalBytes);
  const overQuota = usage.ratio > 1;

  const submit = () => {
    if (staged.length === 0 || overQuota) return;
    const created = todayLabel();
    const saved: StudioAsset[] = staged.map((s, i) => {
      const id = `asset_${Date.now().toString(36)}_${i}`;
      return {
        id,
        name: s.file.name,
        kind: s.kind,
        mime: s.file.type || "application/octet-stream",
        sizeBytes: s.file.size,
        width: s.width,
        height: s.height,
        durationSec: s.durationSec,
        tags: tags.slice(0, ASSET_POLICY.maxTagsPerAsset),
        validUntil,
        url: publicAssetUrl(id, s.file.name),
        previewUrl: s.url,
        origin: { surface, via: "upload" },
        createdBy: CURRENT_USER,
        createdAt: created,
      };
    });
    for (const asset of saved) {
      upsertStudioAsset(asset);
      logStudioEvent({
        action: "uploaded",
        entity: "asset",
        entityName: asset.name,
        detail: `${ASSET_KIND_META[asset.kind].label} · ${formatBytes(asset.sizeBytes)}`,
      });
    }
    toast.success(`${saved.length} asset${saved.length > 1 ? "s" : ""} added to the library`, {
      description: surface === "assets" ? undefined : "Also available in Templates → Assets.",
    });
    onUploaded?.(saved);
    reset();
    onOpenChange(false);
  };

  const accept = slot ? slot.exts.map((e) => `.${e}`).join(",") : LIBRARY_ACCEPT;
  const hint = slot
    ? `${slot.exts.map((e) => e.toUpperCase()).join(", ")} up to ${formatBytes(slot.maxBytes)} (${slot.label})`
    : Object.values(LIBRARY_CAPS).map((c) => c.hint).join(" · ");

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{slot ? `Upload for ${slot.label}` : "Upload assets"}</DialogTitle>
          <DialogDescription>
            Files go to the shared library (Templates → Assets) with a public link, so every channel can reuse them.
            Tags and the valid-until date apply to everything in this upload.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Dropzone accept={accept} multiple={multiple} onFiles={addFiles} hint={hint} />

          {rejected.length > 0 && (
            <ul className="space-y-1 rounded-lg border border-destructive/30 bg-destructive/5 p-2.5">
              {rejected.map((r, i) => (
                <li key={`${r.name}-${i}`} className="flex items-start gap-1.5 text-[11.5px] text-destructive">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span><span className="font-medium">{r.name}</span>: {r.reason}</span>
                </li>
              ))}
            </ul>
          )}

          {staged.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {staged.length} file{staged.length > 1 ? "s" : ""} ready
              </p>
              <div className="max-h-48 space-y-1.5 overflow-y-auto">
                {staged.map((s) => {
                  const Icon = KIND_ICON[s.kind];
                  const fit = assetChannelFit({ name: s.file.name, kind: s.kind, mime: s.file.type, sizeBytes: s.file.size, width: s.width, height: s.height });
                  return (
                    <div key={s.url} className="flex items-center gap-2.5 rounded-lg border border-border bg-card px-2.5 py-2">
                      <span className={cn("grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-md border", ASSET_KIND_META[s.kind].badge)}>
                        {s.kind === "image" ? <img src={s.url} alt="" className="h-full w-full object-cover" /> : <Icon className="h-4 w-4" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-medium text-foreground">{s.file.name}</span>
                        <span className="block text-[11px] text-muted-foreground">
                          {formatBytes(s.file.size)}
                          {s.width && s.height ? ` · ${s.width}×${s.height}` : ""}
                          {s.durationSec ? ` · ${s.durationSec}s` : ""}
                        </span>
                        {slot && (() => {
                          const c = checkAssetForSlot({ name: s.file.name, kind: s.kind, mime: s.file.type, sizeBytes: s.file.size, width: s.width, height: s.height }, slot);
                          const msg = c.errors[0] ?? c.warnings[0];
                          return msg ? <span className="mt-0.5 block text-[10.5px] leading-snug text-amber-700 dark:text-amber-300">{msg}</span> : null;
                        })()}
                        <span className="mt-0.5 flex flex-wrap gap-1">
                          {fit.map((f) => (
                            <span
                              key={f.channel}
                              title={f.ok ? `Fits ${f.label} templates` : f.reason}
                              className={cn(
                                "inline-flex items-center gap-0.5 rounded-full border px-1.5 py-px text-[9.5px] font-medium",
                                f.ok ? "border-success/30 bg-success/10 text-success" : "border-border bg-secondary text-muted-foreground line-through",
                              )}
                            >
                              {f.ok && <Check className="h-2.5 w-2.5" />} {f.label}
                            </span>
                          ))}
                        </span>
                      </span>
                      <button
                        onClick={() => removeStaged(s.url)}
                        className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                        aria-label="Remove file"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Tags</label>
            <TagInput value={tags} onChange={(t) => setTags(t.slice(0, ASSET_POLICY.maxTagsPerAsset))} suggestions={tagCounts(library)} />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Valid until</label>
            <ValidUntilField value={validUntil} onChange={setValidUntil} />
          </div>

          {overQuota && (
            <p className="flex items-start gap-1.5 text-[11.5px] text-destructive">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              This upload would exceed your {formatBytes(usage.quotaBytes)} storage: {formatBytes(Math.max(0, usage.quotaBytes - (usage.usedBytes - totalBytes)))} left. Delete unused assets first.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => close(false)}>Cancel</Button>
          <Button size="sm" disabled={staged.length === 0 || overQuota} onClick={submit}>
            Upload {staged.length > 0 ? staged.length : ""} {staged.length === 1 ? "file" : "files"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
