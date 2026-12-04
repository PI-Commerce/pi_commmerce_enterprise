import { useMemo, useState } from "react";
import {
  Search, UploadCloud, MoreHorizontal, Trash2, Link2, Copy, CalendarPlus,
  Image as ImageIcon, Video, FileText, Layers, HardDrive,
  Tag as TagIcon, Clock, AlertTriangle, Sparkles, Check, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  useStudioAssets, filterStudioAssets, formatBytes, removeStudioAsset, upsertStudioAsset,
  isAssetExpired, isAssetExpiringSoon, daysUntil, daysFromToday, tagCounts, storageUsage, assetSrc,
  activeAssets, recentlyExpiredAssets, graceEndsLabel,
  ASSET_KIND_META, ASSET_KINDS, ASSET_POLICY, ASSET_SURFACE_LABEL,
  type StudioAsset, type StudioAssetKind,
} from "@/lib/studio-assets";
import { assetChannelFit, type SpecChannel } from "@/lib/media-specs";
import { logStudioEvent } from "@/lib/studio-audit";
import { UploadAssetDialog } from "@/components/studio/UploadAssetDialog";
import { GenerateAssetDialog } from "@/components/studio/GenerateAssetDialog";

const KIND_ICON: Record<StudioAssetKind, React.ComponentType<{ className?: string }>> = {
  image: ImageIcon,
  video: Video,
  document: FileText,
};

type StatusFilter = "active" | "expiring" | "expired";
type FitFilter = "all" | SpecChannel;

/**
 * Templates → Assets. The shared media library every channel draws from.
 *
 * - Channel-agnostic: anything any channel can send is accepted; each card shows
 *   which channels it fits (and why not), computed from the channel specs.
 * - Every asset has a permanent public link (Copy link) that templates and sends
 *   use, plus a valid-until date (default 12 months, max 24). On expiry an
 *   asset leaves the library and every picker; for 30 days it is listed under
 *   "Recently expired" (renewable) and its link keeps working, then it's deleted.
 * - Storage is metered against the tenant quota (10 GB), warning at 80%.
 * - Media uploaded or generated anywhere (builders, Journeys, Broadcasts,
 *   WhatsApp Flows) lands here too, labelled with where it came from.
 */
export function StudioAssets() {
  const all = useStudioAssets();
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<StudioAssetKind | "all">("all");
  const [tag, setTag] = useState<string>("all");
  const [owner, setOwner] = useState<string>("all");
  const [status, setStatus] = useState<StatusFilter>("active");
  const [fit, setFit] = useState<FitFilter>("all");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<StudioAsset | null>(null);

  // Expired assets leave the library; they're only listed under "Recently expired" during the grace period.
  const live = useMemo(() => activeAssets(all), [all]);
  const recent = useMemo(() => recentlyExpiredAssets(all), [all]);
  const tags = useMemo(() => tagCounts(live), [live]);
  const owners = useMemo(() => [...new Set(live.map((a) => a.createdBy))].sort(), [live]);

  const copyLink = (a: StudioAsset) => {
    navigator.clipboard?.writeText(a.url).then(
      () => toast.success("Public link copied", { description: a.url }),
      () => toast.info("Couldn't copy link"),
    );
  };

  const extend = (a: StudioAsset) => {
    const next = daysFromToday(ASSET_POLICY.defaultValidityDays);
    upsertStudioAsset({ ...a, validUntil: next });
    logStudioEvent({ action: "updated", entity: "asset", entityName: a.name, detail: `Valid until ${next}` });
    toast.success(`${a.name} is valid until ${next}`);
  };

  const deleteAsset = (a: StudioAsset) => {
    removeStudioAsset(a.id);
    logStudioEvent({ action: "deleted", entity: "asset", entityName: a.name });
    toast.success(`${a.name} removed from the library`);
  };

  const filtered = useMemo(() => {
    const base = filterStudioAssets(status === "expired" ? recent : live, {
      kind, q,
      tag: tag === "all" ? undefined : tag,
      createdBy: owner === "all" ? undefined : owner,
    });
    return base.filter((a) => {
      if (status === "expiring" && !isAssetExpiringSoon(a.validUntil)) return false;
      if (fit !== "all" && !assetChannelFit(a).some((f) => f.channel === fit && f.ok)) return false;
      return true;
    });
  }, [live, recent, kind, q, tag, owner, status, fit]);

  const stats = useMemo(() => {
    const byKind: Record<StudioAssetKind, number> = { image: 0, video: 0, document: 0 };
    let expiring = 0;
    for (const a of live) {
      byKind[a.kind]++;
      if (isAssetExpiringSoon(a.validUntil)) expiring++;
    }
    return { total: live.length, byKind, expired: recent.length, expiring };
  }, [live, recent]);
  const usage = storageUsage(all);

  const filtersActive = q || kind !== "all" || tag !== "all" || owner !== "all" || status !== "active" || fit !== "all";
  const clearFilters = () => { setQ(""); setKind("all"); setTag("all"); setOwner("all"); setStatus("active"); setFit("all"); };

  return (
    <div className="flex h-full flex-col px-8 pb-6">
      {/* Stats strip */}
      <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard icon={Layers} label="All assets" value={String(stats.total)} />
        <StatCard icon={ImageIcon} label="Images" value={String(stats.byKind.image)} tint="text-sky-500" />
        <StatCard icon={Video} label="Videos" value={String(stats.byKind.video)} tint="text-fuchsia-500" />
        <StatCard icon={FileText} label="Documents" value={String(stats.byKind.document)} tint="text-amber-500" />
        <button
          type="button"
          onClick={() => setStatus(stats.expiring ? "expiring" : "expired")}
          className="rounded-xl border border-border bg-card px-3.5 py-3 text-left transition-colors hover:border-foreground/20"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            <Clock className="h-3.5 w-3.5 text-amber-500" /> Needs attention
          </div>
          <p className="mt-1.5 text-[13px] leading-tight">
            <span className="text-[20px] font-semibold tabular-nums text-amber-600 dark:text-amber-400">{stats.expiring}</span>
            <span className="text-muted-foreground"> expire soon · </span>
            <span className="text-[20px] font-semibold tabular-nums text-muted-foreground">{stats.expired}</span>
            <span className="text-muted-foreground"> expired</span>
          </p>
        </button>
        <div className="rounded-xl border border-border bg-card px-3.5 py-3">
          <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            <HardDrive className="h-3.5 w-3.5" /> Storage
          </div>
          <p className="mt-1.5 text-[13px] leading-none">
            <span className="text-[20px] font-semibold tabular-nums">{formatBytes(usage.usedBytes)}</span>
            <span className="text-muted-foreground"> of {formatBytes(usage.quotaBytes)}</span>
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary" title={`${(usage.ratio * 100).toFixed(2)}% used`}>
            <div
              className={cn("h-full rounded-full", usage.level === "full" ? "bg-destructive" : usage.level === "warn" ? "bg-amber-500" : "bg-primary")}
              style={{ width: `${Math.max(1, Math.min(100, usage.ratio * 100))}%` }}
            />
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="mt-5 flex shrink-0 flex-wrap items-end gap-2.5">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, tag or owner…"
            className="h-9 pl-9"
          />
        </div>
        <FilterSelect label="Type" value={kind} onChange={(v) => setKind(v as StudioAssetKind | "all")}
          options={[{ value: "all", label: "All types" }, ...ASSET_KINDS.map((k) => ({ value: k, label: ASSET_KIND_META[k].label }))]} />
        <FilterSelect label="Tag" value={tag} onChange={setTag}
          options={[{ value: "all", label: "All tags" }, ...tags.map((t) => ({ value: t.tag, label: `${t.tag} (${t.count})` }))]} />
        <FilterSelect label="Owner" value={owner} onChange={setOwner}
          options={[{ value: "all", label: "Anyone" }, ...owners.map((o) => ({ value: o, label: o }))]} />
        <FilterSelect label="Fits" value={fit} onChange={(v) => setFit(v as FitFilter)}
          options={[{ value: "all", label: "Any channel" }, { value: "whatsapp", label: "WhatsApp" }, { value: "rcs", label: "RCS" }]} />
        <FilterSelect label="Status" value={status} onChange={(v) => setStatus(v as StatusFilter)}
          options={[{ value: "active", label: "All active" }, { value: "expiring", label: "Expiring soon" }, { value: "expired", label: `Recently expired (${recent.length})` }]} />
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" size="sm" className="h-9 gap-1.5 text-xs" onClick={() => setGenerateOpen(true)} disabled={usage.level === "full"}>
            <Sparkles className="h-4 w-4" /> Generate
          </Button>
          <Button size="sm" className="h-9 gap-1.5 text-xs" onClick={() => setUploadOpen(true)} disabled={usage.level === "full"}>
            <UploadCloud className="h-4 w-4" /> Upload
          </Button>
        </div>
      </div>

      {usage.level !== "ok" && (
        <p className={cn("mt-3 flex items-center gap-1.5 text-[12px]", usage.level === "full" ? "text-destructive" : "text-amber-600 dark:text-amber-400")}>
          <AlertTriangle className="h-3.5 w-3.5" />
          {usage.level === "full"
            ? "Storage is full. New uploads and generations are paused; sends are not affected. Delete unused assets to free space."
            : `Storage is ${Math.round(usage.ratio * 100)}% used. Delete unused assets before you hit the limit.`}
        </p>
      )}

      {/* Grid */}
      <div className="mt-4 min-h-0 flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-border px-4 py-20 text-center text-[13px] text-muted-foreground">
            {status === "expired" ? "No recently expired assets. Expired assets stay here for 30 days so you can renew them." : live.length === 0 ? "No assets yet. Upload or generate your first one." : (
              <>
                No assets match your filters.{" "}
                <button onClick={clearFilters} className="font-medium text-primary hover:underline">Clear filters</button>
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.map((a) => (
              <AssetCard
                key={a.id}
                a={a}
                onTag={setTag}
                onCopyLink={() => copyLink(a)}
                onExtend={() => extend(a)}
                onDelete={() => setConfirmDelete(a)}
              />
            ))}
          </div>
        )}
      </div>

      <p className="flex shrink-0 items-center gap-2 pt-3 text-[11.5px] text-muted-foreground">
        {filtered.length === 0 ? "No assets" : status === "expired" ? `${filtered.length} recently expired, renewable for 30 days after expiry` : `${filtered.length} of ${live.length} assets`}
        {" · shared across every channel's templates"}
        {filtersActive && (
          <button onClick={clearFilters} className="inline-flex items-center gap-0.5 text-primary hover:underline">
            <X className="h-3 w-3" /> Clear filters
          </button>
        )}
      </p>

      <UploadAssetDialog open={uploadOpen} onOpenChange={setUploadOpen} />
      <GenerateAssetDialog open={generateOpen} onOpenChange={setGenerateOpen} />

      <AlertDialog open={!!confirmDelete} onOpenChange={(o) => { if (!o) setConfirmDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {confirmDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              It's removed from the library and can't be attached to new templates. Messages already sent keep working:
              its public link keeps serving for {ASSET_POLICY.expiredGraceDays} days.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { if (confirmDelete) deleteAsset(confirmDelete); setConfirmDelete(null); }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function AssetCard({ a, onTag, onCopyLink, onExtend, onDelete }: {
  a: StudioAsset;
  onTag: (tag: string) => void;
  onCopyLink: () => void;
  onExtend: () => void;
  onDelete: () => void;
}) {
  const Icon = KIND_ICON[a.kind];
  const expired = isAssetExpired(a.validUntil);
  const soon = isAssetExpiringSoon(a.validUntil);
  const left = daysUntil(a.validUntil);
  const fit = assetChannelFit(a);
  return (
    <div className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-foreground/20">
      {/* Preview tile */}
      <div className="relative flex h-32 items-center justify-center overflow-hidden bg-secondary/50">
        {a.kind === "image" ? (
          <img src={assetSrc(a)} alt={a.name} className={cn("h-full w-full object-cover", expired && "opacity-50 grayscale")} />
        ) : (
          <Icon className="h-9 w-9 text-muted-foreground/60" />
        )}
        <span className="absolute left-2 top-2 flex flex-wrap gap-1">
          <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium", ASSET_KIND_META[a.kind].badge)}>
            {ASSET_KIND_META[a.kind].label}
          </span>
          {a.aiGenerated && (
            <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
              <Sparkles className="h-3 w-3" /> AI
            </span>
          )}
        </span>
        {(expired || soon) && (
          <span className={cn(
            "absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium",
            expired ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
          )}>
            <AlertTriangle className="h-3 w-3" /> {expired ? "Expired" : `Expires in ${left} day${left === 1 ? "" : "s"}`}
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
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onSelect={onCopyLink}><Link2 className="mr-2 h-3.5 w-3.5" /> Copy public link</DropdownMenuItem>
              <DropdownMenuItem onSelect={onExtend}><CalendarPlus className="mr-2 h-3.5 w-3.5" /> {expired ? "Renew for 12 months" : "Extend to 12 months"}</DropdownMenuItem>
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

        {/* Channel compatibility */}
        <div className="flex flex-wrap gap-1">
          {fit.map((f) => (
            <span
              key={f.channel}
              title={f.ok ? `Fits ${f.label} templates` : f.reason}
              className={cn(
                "inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-medium",
                f.ok ? "border-success/30 bg-success/10 text-success" : "border-border bg-secondary text-muted-foreground",
              )}
            >
              {f.ok ? <Check className="h-2.5 w-2.5" /> : <X className="h-2.5 w-2.5" />} {f.label}
            </span>
          ))}
        </div>

        {a.tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {a.tags.slice(0, 3).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onTag(t)}
                className="inline-flex items-center gap-1 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground"
              >
                <TagIcon className="h-2.5 w-2.5" /> {t}
              </button>
            ))}
            {a.tags.length > 3 && (
              <span className="inline-flex items-center rounded-full bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground">+{a.tags.length - 3}</span>
            )}
          </div>
        )}

        <div className="mt-auto flex flex-col gap-1 border-t border-border pt-2 text-[10.5px] text-muted-foreground">
          <button
            type="button"
            onClick={onCopyLink}
            title={a.url}
            className="group/link flex min-w-0 items-center gap-1 text-left hover:text-foreground"
          >
            <Link2 className="h-3 w-3 shrink-0" />
            <span className="truncate font-mono">{a.url.replace(/^https:\/\//, "")}</span>
            <Copy className="h-3 w-3 shrink-0 opacity-0 group-hover/link:opacity-100" />
          </button>
          {a.validUntil && (
            <span className={cn(
              "inline-flex items-center gap-1.5",
              expired ? "text-destructive" : soon ? "text-amber-600 dark:text-amber-400" : "",
            )}>
              <Clock className="h-3 w-3" />
              {expired ? `Expired ${a.validUntil} · link works until ${graceEndsLabel(a.validUntil)}` : `Valid until ${a.validUntil}`}
            </span>
          )}
          <span className="truncate">
            {a.createdBy} · {a.createdAt}
            {a.origin && a.origin.surface !== "assets" && ` · via ${ASSET_SURFACE_LABEL[a.origin.surface]}`}
          </span>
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

function FilterSelect({ label, value, onChange, options }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="space-y-1">
      <label className="block text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">{label}</label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-9 w-[132px] text-[12.5px]">
          <SelectValue>{options.find((o) => o.value === value)?.label}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}
