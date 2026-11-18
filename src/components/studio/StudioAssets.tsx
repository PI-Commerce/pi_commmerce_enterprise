import { useMemo, useState } from "react";
import {
  Search, UploadCloud, MoreHorizontal, Pencil, Trash2, Link2,
  Image as ImageIcon, Video, FileText, Layers, HardDrive,
  Tag as TagIcon, Clock, AlertTriangle, Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  useStudioAssets, filterStudioAssets, formatBytes, removeStudioAsset, isAssetExpired,
  ASSET_KIND_META, ASSET_KINDS,
  type StudioAsset, type StudioAssetKind,
} from "@/lib/studio-assets";
import { logStudioEvent } from "@/lib/studio-audit";
import { UploadAssetDialog } from "@/components/studio/UploadAssetDialog";
import { GenerateAssetDialog } from "@/components/studio/GenerateAssetDialog";

const KIND_ICON: Record<StudioAssetKind, React.ComponentType<{ className?: string }>> = {
  image: ImageIcon,
  video: Video,
  document: FileText,
};

/**
 * Pi Studio → Assets. The unified media library (the "DAM" surface): every image,
 * video and document in one searchable grid with the metadata a messaging asset
 * manager tracks — tags, usage, a "valid until" freshness date and owner. Reads
 * the net-new {@link useStudioAssets} store. Stale assets (past their valid-until
 * date) are flagged here and warned on at pick time.
 */
export function StudioAssets() {
  const all = useStudioAssets();
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<StudioAssetKind | "all">("all");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);

  const copyLink = (a: StudioAsset) => {
    if (!a.url) { toast.info("No hosted URL for this asset"); return; }
    navigator.clipboard?.writeText(a.url).then(
      () => toast.success("Link copied"),
      () => toast.info("Couldn't copy link"),
    );
  };

  const deleteAsset = (a: StudioAsset) => {
    removeStudioAsset(a.id);
    logStudioEvent({ action: "deleted", entity: "asset", entityName: a.name });
    toast.success(`${a.name} removed from the library`);
  };

  const filtered = useMemo(
    () => filterStudioAssets(all, { kind, q }),
    [all, kind, q],
  );

  const stats = useMemo(() => {
    const byKind: Record<StudioAssetKind, number> = { image: 0, video: 0, document: 0 };
    let bytes = 0;
    for (const a of all) { byKind[a.kind]++; bytes += a.sizeBytes; }
    return { total: all.length, byKind, bytes };
  }, [all]);

  return (
    <div className="flex h-full flex-col px-8 pb-6">
      {/* Stats strip */}
      <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard icon={Layers} label="All assets" value={String(stats.total)} />
        <StatCard icon={ImageIcon} label="Images" value={String(stats.byKind.image)} tint="text-sky-500" />
        <StatCard icon={Video} label="Videos" value={String(stats.byKind.video)} tint="text-fuchsia-500" />
        <StatCard icon={FileText} label="Documents" value={String(stats.byKind.document)} tint="text-amber-500" />
        <StatCard icon={HardDrive} label="Storage" value={formatBytes(stats.bytes)} />
      </div>

      {/* Toolbar */}
      <div className="mt-5 flex shrink-0 flex-wrap items-end gap-3">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, tag or owner…"
            className="h-9 pl-9"
          />
        </div>
        <Field label="Type">
          <Select value={kind} onValueChange={(v) => setKind(v as StudioAssetKind | "all")}>
            <SelectTrigger className="h-9 w-36 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {ASSET_KINDS.map((k) => (
                <SelectItem key={k} value={k}>{ASSET_KIND_META[k].label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" size="sm" className="h-9 gap-1.5 text-xs" onClick={() => setGenerateOpen(true)}>
            <Sparkles className="h-4 w-4" /> Generate
          </Button>
          <Button size="sm" className="h-9 gap-1.5 text-xs" onClick={() => setUploadOpen(true)}>
            <UploadCloud className="h-4 w-4" /> Upload
          </Button>
        </div>
      </div>

      {/* Grid */}
      <div className="mt-4 min-h-0 flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-border px-4 py-20 text-center text-[13px] text-muted-foreground">
            {all.length === 0 ? "No assets yet. Upload your first file." : "No assets match your filters."}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.map((a) => (
              <AssetCard
                key={a.id}
                a={a}
                onRename={() => toast.info(`Rename ${a.name} — coming next`)}
                onCopyLink={() => copyLink(a)}
                onDelete={() => deleteAsset(a)}
              />
            ))}
          </div>
        )}
      </div>

      <p className="shrink-0 pt-3 text-[11.5px] text-muted-foreground">
        {filtered.length === 0 ? "No assets" : `${filtered.length} of ${all.length} assets`}
        {" · shared across every channel's templates"}
      </p>

      <UploadAssetDialog open={uploadOpen} onOpenChange={setUploadOpen} />
      <GenerateAssetDialog open={generateOpen} onOpenChange={setGenerateOpen} />
    </div>
  );
}

function AssetCard({ a, onRename, onCopyLink, onDelete }: {
  a: StudioAsset;
  onRename: () => void;
  onCopyLink: () => void;
  onDelete: () => void;
}) {
  const Icon = KIND_ICON[a.kind];
  const expired = isAssetExpired(a.validUntil);
  return (
    <div className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-foreground/20">
      {/* Preview tile */}
      <div className="relative flex h-28 items-center justify-center overflow-hidden bg-secondary/50">
        {a.kind === "image" && a.url ? (
          <img src={a.url} alt={a.name} className={cn("h-full w-full object-cover", expired && "opacity-60")} />
        ) : (
          <Icon className="h-9 w-9 text-muted-foreground/60" />
        )}
        <span className={cn("absolute left-2 top-2 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium", ASSET_KIND_META[a.kind].badge)}>
          {ASSET_KIND_META[a.kind].label}
        </span>
        {a.aiGenerated && (
          <span className="absolute left-2 top-8 inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
            <Sparkles className="h-3 w-3" /> AI
          </span>
        )}
        {expired && (
          <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[10px] font-medium text-destructive">
            <AlertTriangle className="h-3 w-3" /> Expired
          </span>
        )}
        <span className="absolute right-2 top-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <span
                role="button"
                tabIndex={0}
                aria-label="Asset actions"
                className="grid h-7 w-7 place-items-center rounded-md bg-background/80 text-muted-foreground opacity-0 outline-none transition-opacity hover:text-foreground group-hover:opacity-100 data-[state=open]:opacity-100"
              >
                <MoreHorizontal className="h-4 w-4" />
              </span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuItem onSelect={onRename}><Pencil className="mr-2 h-3.5 w-3.5" /> Rename</DropdownMenuItem>
              <DropdownMenuItem onSelect={onCopyLink}><Link2 className="mr-2 h-3.5 w-3.5" /> Copy link</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-3.5 w-3.5" /> Delete</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      </div>

      {/* Body */}
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-3">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-medium text-foreground" title={a.name}>{a.name}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {formatBytes(a.sizeBytes)}
            {a.width && a.height ? ` · ${a.width}×${a.height}` : ""}
            {a.durationSec ? ` · ${a.durationSec}s` : ""}
          </p>
        </div>

        {a.tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {a.tags.slice(0, 3).map((tag) => (
              <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground">
                <TagIcon className="h-2.5 w-2.5" /> {tag}
              </span>
            ))}
            {a.tags.length > 3 && (
              <span className="inline-flex items-center rounded-full bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground">+{a.tags.length - 3}</span>
            )}
          </div>
        )}

        <div className="mt-auto flex flex-col gap-1 border-t border-border pt-2 text-[10.5px] text-muted-foreground">
          {a.validUntil && (
            <span className={cn(
              "inline-flex items-center gap-1.5",
              expired ? "text-destructive" : "text-amber-600 dark:text-amber-400",
            )}>
              <Clock className="h-3 w-3" />
              {expired ? `Expired ${a.validUntil}` : `Valid until ${a.validUntil}`}
            </span>
          )}
          <span className="truncate">{a.createdBy} · {a.createdAt}</span>
        </div>
      </div>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, tint }: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  tint?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card px-3.5 py-3">
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        <Icon className={cn("h-3.5 w-3.5", tint ?? "text-muted-foreground")} />
        {label}
      </div>
      <p className="mt-1.5 text-[22px] font-semibold tabular-nums leading-none">{value}</p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label className="block text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}
