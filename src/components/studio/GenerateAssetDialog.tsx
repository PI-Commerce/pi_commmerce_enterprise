import { useState } from "react";
import { Sparkles, X, Tag as TagIcon } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AssetGeneratePanel } from "@/components/studio/AssetGeneratePanel";
import { GEN_FORMATS } from "@/lib/studio-generate";

/**
 * Generate images from a description on the Assets page. Wraps the shared
 * {@link AssetGeneratePanel} with the library-only fields — tags and a valid-until
 * freshness date — so generated creative carries the same metadata as uploads.
 * All channel formats are offered here (the Assets library isn't channel-scoped);
 * the in-editor picker narrows them to the channel at hand.
 *
 * The dialog stays open after a pick so a merchant can generate a batch in one
 * sitting; it closes on Cancel / overlay.
 */
export function GenerateAssetDialog({
  open, onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");
  const [validUntil, setValidUntil] = useState("");

  const addTag = () => {
    const t = tagDraft.trim().toLowerCase();
    if (t && !tags.includes(t)) setTags((prev) => [...prev, t]);
    setTagDraft("");
  };

  const close = (next: boolean) => {
    if (!next) { setTags([]); setTagDraft(""); setValidUntil(""); }
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" /> Generate images
          </DialogTitle>
          <DialogDescription>
            Describe a scene and pick a candidate to add to the library. Tags and the valid-until date
            below apply to whatever you add from this session.
          </DialogDescription>
        </DialogHeader>

        <AssetGeneratePanel
          formats={GEN_FORMATS}
          tags={tags}
          validUntil={validUntil}
          onPicked={() => { /* stays open for batch generation; toast confirms */ }}
        />

        {/* Library metadata */}
        <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Tags</Label>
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
          <div className="space-y-1.5">
            <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Valid until</Label>
            <Input
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
              placeholder="e.g. 31 Dec 2026 — blank for evergreen"
              className="h-9 text-sm"
            />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
