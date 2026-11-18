import { useState } from "react";
import { X, Image as ImageIcon, Video, FileText, Tag as TagIcon } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Dropzone } from "@/components/studio/Dropzone";
import {
  upsertStudioAsset, kindFromMime, formatBytes, todayLabel,
  type StudioAsset, type StudioAssetKind,
} from "@/lib/studio-assets";
import { logStudioEvent, CURRENT_USER } from "@/lib/studio-audit";
import { ASSET_KIND_META } from "@/lib/studio-assets";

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
};

/**
 * Upload dialog for the Studio asset library. Accepts real files (images /
 * video / PDFs), reads their metadata (size, kind, image dimensions), and
 * captures the fields a *messaging* DAM needs — tags and an optional "valid
 * until" freshness date — before adding them to the shared asset store and
 * logging an audit event. (No copyright/licence field: merchants upload their
 * own brand creative, so the useful guardrail is staleness, not rights.)
 */
export function UploadAssetDialog({
  open, onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [staged, setStaged] = useState<Staged[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");
  const [validUntil, setValidUntil] = useState("");

  const reset = () => {
    setStaged([]); setTags([]); setTagDraft(""); setValidUntil("");
  };

  const close = (next: boolean) => {
    if (!next) reset();
    onOpenChange(next);
  };

  const addFiles = (files: File[]) => {
    const items: Staged[] = files.map((file) => ({
      file,
      url: URL.createObjectURL(file),
      kind: kindFromMime(file.type || file.name),
    }));
    setStaged((prev) => [...prev, ...items]);
    // Read image dimensions asynchronously.
    items.forEach((item) => {
      if (item.kind !== "image") return;
      const img = new Image();
      img.onload = () => {
        setStaged((prev) =>
          prev.map((s) => (s.url === item.url ? { ...s, width: img.naturalWidth, height: img.naturalHeight } : s)),
        );
      };
      img.src = item.url;
    });
  };

  const removeStaged = (url: string) => {
    setStaged((prev) => prev.filter((s) => s.url !== url));
  };

  const addTag = () => {
    const t = tagDraft.trim().toLowerCase();
    if (t && !tags.includes(t)) setTags((prev) => [...prev, t]);
    setTagDraft("");
  };

  const submit = () => {
    if (staged.length === 0) return;
    const created = todayLabel();
    staged.forEach((s, i) => {
      const asset: StudioAsset = {
        id: `asset_${Date.now().toString(36)}_${i}`,
        name: s.file.name,
        kind: s.kind,
        mime: s.file.type || "application/octet-stream",
        sizeBytes: s.file.size,
        width: s.width,
        height: s.height,
        tags: [...tags],
        validUntil: validUntil.trim() || undefined,
        url: s.url,
        createdBy: CURRENT_USER,
        createdAt: created,
      };
      upsertStudioAsset(asset);
      logStudioEvent({
        action: "uploaded",
        entity: "asset",
        entityName: asset.name,
        detail: `${ASSET_KIND_META[asset.kind].label} · ${formatBytes(asset.sizeBytes)}`,
      });
    });
    toast.success(`${staged.length} asset${staged.length > 1 ? "s" : ""} added to the library`);
    reset();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Upload assets</DialogTitle>
          <DialogDescription>
            Add images, video or PDFs to the shared library. Tags and the valid-until date apply to everything in this upload.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Dropzone */}
          <Dropzone
            accept="image/*,video/*,application/pdf,.pdf"
            onFiles={addFiles}
            hint="PNG, JPG, GIF, MP4, WEBM or PDF"
          />

          {/* Staged files */}
          {staged.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {staged.length} file{staged.length > 1 ? "s" : ""} ready
              </p>
              <div className="max-h-40 space-y-1.5 overflow-y-auto">
                {staged.map((s) => {
                  const Icon = KIND_ICON[s.kind];
                  return (
                    <div key={s.url} className="flex items-center gap-2.5 rounded-lg border border-border bg-card px-2.5 py-2">
                      <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-md border", ASSET_KIND_META[s.kind].badge)}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-medium text-foreground">{s.file.name}</span>
                        <span className="block text-[11px] text-muted-foreground">
                          {formatBytes(s.file.size)}
                          {s.width && s.height ? ` · ${s.width}×${s.height}` : ""}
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

          {/* Tags */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Tags</label>
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border px-2 py-1.5">
              {tags.map((t) => (
                <span key={t} className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">
                  <TagIcon className="h-2.5 w-2.5" /> {t}
                  <button onClick={() => setTags((prev) => prev.filter((x) => x !== t))} aria-label={`Remove ${t}`}>
                    <X className="h-3 w-3 hover:text-foreground" />
                  </button>
                </span>
              ))}
              <input
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(); }
                  if (e.key === "Backspace" && !tagDraft && tags.length) setTags((prev) => prev.slice(0, -1));
                }}
                onBlur={addTag}
                placeholder={tags.length ? "" : "Add tags…"}
                className="min-w-24 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-muted-foreground"
              />
            </div>
          </div>

          {/* Valid until — content-freshness guardrail */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Valid until</label>
            <Input
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
              placeholder="e.g. 31 Dec 2026 — leave blank for evergreen"
              className="h-9 text-sm"
            />
            <p className="text-[11px] text-muted-foreground">
              Optional. After this date the library flags the asset as stale and warns before it's attached to a new send. Use it for seasonal or time-boxed creative; leave blank for evergreen assets.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => close(false)}>Cancel</Button>
          <Button size="sm" disabled={staged.length === 0} onClick={submit}>
            Upload {staged.length > 0 ? staged.length : ""} {staged.length === 1 ? "file" : "files"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
