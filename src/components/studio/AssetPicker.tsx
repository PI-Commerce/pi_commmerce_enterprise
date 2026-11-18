import { useMemo, useState } from "react";
import { Search, Image as ImageIcon, Video, FileText, Check, AlertTriangle, Library, Sparkles } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  useStudioAssets, filterStudioAssets, formatBytes, isAssetExpired,
  ASSET_KIND_META,
  type StudioAsset, type StudioAssetKind,
} from "@/lib/studio-assets";
import { AssetGeneratePanel } from "@/components/studio/AssetGeneratePanel";
import type { GenFormat } from "@/lib/studio-generate";

const KIND_ICON: Record<StudioAssetKind, React.ComponentType<{ className?: string }>> = {
  image: ImageIcon,
  video: Video,
  document: FileText,
};

/**
 * Pick an existing asset from the shared Studio library. Used by the template
 * editor to attach media (WhatsApp header, RCS rich-card media) without leaving
 * the form — the point of a DAM is that channels reuse the *same* assets rather
 * than re-uploading loose files. Restrict selectable kinds with `kinds` (e.g. a
 * WhatsApp VIDEO header only accepts `["video"]`).
 *
 * Stale assets (past their "valid until" date) stay pickable but are flagged and
 * warned on, so a merchant doesn't quietly attach last season's creative.
 *
 * When `genFormats` is supplied, the picker also offers a **Generate** mode:
 * the merchant can produce a brand-aware, channel-spec-correct image inline
 * (sized to the formats the calling channel accepts) and attach it without
 * leaving the editor. Generated images are saved into the shared library too, so
 * the two surfaces share one path.
 */
export function AssetPicker({
  open, onOpenChange, kinds, onPick, genFormats,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kinds?: StudioAssetKind[];
  onPick: (asset: StudioAsset) => void;
  /** When non-empty, enables inline generation scoped to these channel formats. */
  genFormats?: GenFormat[];
}) {
  const all = useStudioAssets();
  const [q, setQ] = useState("");
  const [mode, setMode] = useState<"library" | "generate">("library");
  const canGenerate = !!genFormats && genFormats.length > 0;

  const items = useMemo(() => {
    const byKind = kinds ? all.filter((a) => kinds.includes(a.kind)) : all;
    return filterStudioAssets(byKind, { kind: "all", q });
  }, [all, kinds, q]);

  const pick = (a: StudioAsset) => {
    if (isAssetExpired(a.validUntil)) {
      toast.warning(`${a.name} expired on ${a.validUntil}`, {
        description: "This creative is past its valid-until date — it may be stale.",
      });
    }
    onPick(a);
    onOpenChange(false);
    setQ("");
    setMode("library");
  };

  const pickGenerated = (a: StudioAsset) => {
    onPick(a);
    onOpenChange(false);
    setMode("library");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{mode === "generate" ? "Generate an image" : "Pick from asset library"}</DialogTitle>
          <DialogDescription>
            {mode === "generate"
              ? "Describe a scene — we'll compose an on-brand image at the right size for this channel, and save it to your library."
              : kinds && kinds.length
                ? `Showing ${kinds.map((k) => ASSET_KIND_META[k].label.toLowerCase()).join(" and ")} assets cleared for reuse.`
                : "Choose a rights-cleared asset to attach."}
          </DialogDescription>
        </DialogHeader>

        {canGenerate && (
          <div className="inline-flex w-fit items-center gap-1 rounded-lg border border-border bg-secondary/50 p-0.5">
            <button
              onClick={() => setMode("library")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors",
                mode === "library" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Library className="h-3.5 w-3.5" /> Library
            </button>
            <button
              onClick={() => setMode("generate")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors",
                mode === "generate" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Sparkles className="h-3.5 w-3.5" /> Generate
            </button>
          </div>
        )}

        {mode === "generate" && canGenerate ? (
          <AssetGeneratePanel formats={genFormats!} onPicked={pickGenerated} />
        ) : (
        <>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search assets…"
            className="h-9 pl-9"
          />
        </div>

        <div className="max-h-[380px] overflow-y-auto">
          {items.length === 0 ? (
            <div className="rounded-xl border border-border px-4 py-16 text-center text-[13px] text-muted-foreground">
              No matching assets. Upload one from the Assets tab first.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {items.map((a) => {
                const Icon = KIND_ICON[a.kind];
                const expired = isAssetExpired(a.validUntil);
                return (
                  <button
                    key={a.id}
                    onClick={() => pick(a)}
                    className={cn(
                      "group flex flex-col overflow-hidden rounded-lg border bg-card text-left transition-colors focus:outline-none focus:ring-2 focus:ring-ring",
                      expired ? "border-destructive/40 hover:border-destructive/60" : "border-border hover:border-foreground/30",
                    )}
                  >
                    <span className="relative flex h-24 items-center justify-center bg-secondary/50">
                      {a.kind === "image" && a.url ? (
                        <img src={a.url} alt={a.name} className={cn("h-full w-full object-cover", expired && "opacity-60")} />
                      ) : (
                        <Icon className="h-8 w-8 text-muted-foreground/60" />
                      )}
                      <span className="absolute inset-0 hidden place-items-center bg-foreground/10 group-hover:grid">
                        <span className="grid h-7 w-7 place-items-center rounded-full bg-background text-foreground shadow">
                          <Check className="h-4 w-4" />
                        </span>
                      </span>
                      <span className={cn("absolute left-1.5 top-1.5 rounded-full border px-1.5 py-0.5 text-[9.5px] font-medium", ASSET_KIND_META[a.kind].badge)}>
                        {ASSET_KIND_META[a.kind].label}
                      </span>
                      {a.aiGenerated && (
                        <span className="absolute right-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[9.5px] font-medium text-primary">
                          <Sparkles className="h-2.5 w-2.5" /> AI
                        </span>
                      )}
                      {expired && (
                        <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[9.5px] font-medium text-destructive">
                          <AlertTriangle className="h-2.5 w-2.5" /> Expired
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 px-2 py-1.5">
                      <span className="block truncate text-[12px] font-medium text-foreground" title={a.name}>{a.name}</span>
                      <span className="block text-[10.5px] text-muted-foreground">
                        {formatBytes(a.sizeBytes)}
                        {a.width && a.height ? ` · ${a.width}×${a.height}` : ""}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        </>
        )}
      </DialogContent>
    </Dialog>
  );
}
