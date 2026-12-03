import { useMemo, useState } from "react";
import {
  Search, Image as ImageIcon, Video, FileText, Check, AlertTriangle, Library, Sparkles, UploadCloud, Ban,
} from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  useStudioAssets, filterStudioAssets, formatBytes, isAssetExpired, assetSrc,
  ASSET_KIND_META,
  type StudioAsset, type StudioAssetKind, type AssetSurface,
} from "@/lib/studio-assets";
import { checkAssetForSlot, type MediaSlotSpec } from "@/lib/media-specs";
import { AssetGeneratePanel } from "@/components/studio/AssetGeneratePanel";
import { UploadAssetDialog } from "@/components/studio/UploadAssetDialog";
import type { GenFormat } from "@/lib/studio-generate";

const KIND_ICON: Record<StudioAssetKind, React.ComponentType<{ className?: string }>> = {
  image: ImageIcon,
  video: Video,
  document: FileText,
};

/**
 * Pick media for a channel slot from the shared library (or upload / generate
 * it in place). Every asset of the slot's kind is listed so merchants learn the
 * rules: ones that break the slot's format or size limit, or are past their
 * valid-until date, are shown disabled with the exact reason (the hard block);
 * aspect or resolution issues are warnings and stay pickable.
 *
 * Uploads and generations from here are saved to the library too (with this
 * surface recorded as their origin), so the same media is reusable everywhere.
 */
export function AssetPicker({
  open, onOpenChange, slot, kinds, onPick, genFormats, surface = "channel-templates", initialMode = "library",
}: {
  /** Open straight into Library or Generate. */
  initialMode?: "library" | "generate";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The channel slot being filled (drives checks, upload rules and copy). */
  slot?: MediaSlotSpec;
  /** Fallback kind filter when no slot is given. */
  kinds?: StudioAssetKind[];
  onPick: (asset: StudioAsset) => void;
  /** When non-empty, enables inline generation scoped to these channel formats. */
  genFormats?: GenFormat[];
  /** Surface the picker is used from (recorded on uploads / generations). */
  surface?: AssetSurface;
}) {
  const all = useStudioAssets();
  const [q, setQ] = useState("");
  const [mode, setMode] = useState<"library" | "generate">(initialMode);
  const [onlyFits, setOnlyFits] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const canGenerate = !!genFormats && genFormats.length > 0;
  const wantKinds = slot ? [slot.kind] : kinds;

  const items = useMemo(() => {
    const byKind = wantKinds ? all.filter((a) => wantKinds.includes(a.kind)) : all;
    return filterStudioAssets(byKind, { kind: "all", q }).map((a) => {
      const check = slot ? checkAssetForSlot(a, slot) : { ok: true, errors: [], warnings: [] };
      const expired = isAssetExpired(a.validUntil);
      const blocked = !check.ok || expired;
      const reason = expired ? `Expired ${a.validUntil}. Renew it in Templates → Assets to use it.` : check.errors[0];
      return { a, check, blocked, reason };
    });
  }, [all, wantKinds, q, slot]);

  const visible = onlyFits ? items.filter((i) => !i.blocked) : items;
  const fitCount = items.filter((i) => !i.blocked).length;

  const finish = (a: StudioAsset) => {
    onPick(a);
    onOpenChange(false);
    setQ("");
    setMode(initialMode);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{mode === "generate" ? "Generate an image" : slot ? `Media for ${slot.label}` : "Pick from asset library"}</DialogTitle>
            <DialogDescription>
              {mode === "generate"
                ? "Describe a scene: we compose an on-brand image at the right size for this channel and save it to your library."
                : slot
                  ? `${slot.exts.map((e) => e.toUpperCase()).join(", ")}, up to ${formatBytes(slot.maxBytes)}${slot.aspect ? `, ${slot.aspect} recommended` : ""}. Assets that break these rules are shown but can't be picked.`
                  : "Choose an asset to attach."}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center gap-2">
            {canGenerate && (
              <div className="inline-flex w-fit items-center gap-1 rounded-lg border border-border bg-secondary/50 p-0.5">
                <ModeButton active={mode === "library"} onClick={() => setMode("library")}><Library className="h-3.5 w-3.5" /> Library</ModeButton>
                <ModeButton active={mode === "generate"} onClick={() => setMode("generate")}><Sparkles className="h-3.5 w-3.5" /> Generate</ModeButton>
              </div>
            )}
            {mode === "library" && (
              <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setUploadOpen(true)}>
                <UploadCloud className="h-3.5 w-3.5" /> Upload new
              </Button>
            )}
            {mode === "library" && slot && (
              <label className="ml-auto flex items-center gap-2 text-[11.5px] text-muted-foreground">
                <Switch checked={onlyFits} onCheckedChange={setOnlyFits} />
                Only show what fits ({fitCount})
              </label>
            )}
          </div>

          {mode === "generate" && canGenerate ? (
            <AssetGeneratePanel formats={genFormats!} surface={surface} onPicked={finish} />
          ) : (
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, tag or owner…" className="h-9 pl-9" />
              </div>

              <div className="max-h-[420px] overflow-y-auto">
                {visible.length === 0 ? (
                  <div className="rounded-xl border border-border px-4 py-14 text-center text-[13px] text-muted-foreground">
                    No matching assets. Upload or generate one.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {visible.map(({ a, check, blocked, reason }) => {
                      const Icon = KIND_ICON[a.kind];
                      return (
                        <button
                          key={a.id}
                          onClick={() => { if (!blocked) finish(a); }}
                          disabled={blocked}
                          title={blocked ? reason : check.warnings[0]}
                          className={cn(
                            "group flex flex-col overflow-hidden rounded-lg border bg-card text-left transition-colors focus:outline-none focus:ring-2 focus:ring-ring",
                            blocked ? "cursor-not-allowed border-border opacity-70" : check.warnings.length ? "border-amber-500/40 hover:border-amber-500/70" : "border-border hover:border-foreground/30",
                          )}
                        >
                          <span className="relative flex h-24 items-center justify-center bg-secondary/50">
                            {a.kind === "image" ? (
                              <img src={assetSrc(a)} alt={a.name} className={cn("h-full w-full object-cover", blocked && "grayscale")} />
                            ) : (
                              <Icon className="h-8 w-8 text-muted-foreground/60" />
                            )}
                            {!blocked && (
                              <span className="absolute inset-0 hidden place-items-center bg-foreground/10 group-hover:grid">
                                <span className="grid h-7 w-7 place-items-center rounded-full bg-background text-foreground shadow">
                                  <Check className="h-4 w-4" />
                                </span>
                              </span>
                            )}
                            <span className={cn("absolute left-1.5 top-1.5 rounded-full border px-1.5 py-0.5 text-[9.5px] font-medium", ASSET_KIND_META[a.kind].badge)}>
                              {ASSET_KIND_META[a.kind].label}
                            </span>
                            {a.aiGenerated && (
                              <span className="absolute right-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[9.5px] font-medium text-primary">
                                <Sparkles className="h-2.5 w-2.5" /> AI
                              </span>
                            )}
                          </span>
                          <span className="min-w-0 px-2 py-1.5">
                            <span className="block truncate text-[12px] font-medium text-foreground" title={a.name}>{a.name}</span>
                            <span className="block text-[10.5px] text-muted-foreground">
                              {formatBytes(a.sizeBytes)}
                              {a.width && a.height ? ` · ${a.width}×${a.height}` : ""}
                            </span>
                            {blocked ? (
                              <span className="mt-1 flex items-start gap-1 text-[10px] leading-snug text-destructive">
                                <Ban className="mt-px h-2.5 w-2.5 shrink-0" /> {reason}
                              </span>
                            ) : check.warnings.length > 0 ? (
                              <span className="mt-1 flex items-start gap-1 text-[10px] leading-snug text-amber-700 dark:text-amber-300">
                                <AlertTriangle className="mt-px h-2.5 w-2.5 shrink-0" /> {check.warnings[0]}
                              </span>
                            ) : slot ? (
                              <span className="mt-1 flex items-center gap-1 text-[10px] text-success">
                                <Check className="h-2.5 w-2.5" /> Fits {slot.label}
                              </span>
                            ) : null}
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

      <UploadAssetDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        surface={surface}
        slot={slot}
        multiple={false}
        onUploaded={(saved) => { if (saved[0]) finish(saved[0]); }}
      />
    </>
  );
}

function ModeButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors",
        active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
