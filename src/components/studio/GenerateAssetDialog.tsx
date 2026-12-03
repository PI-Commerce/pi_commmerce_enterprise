import { useState } from "react";
import { Sparkles } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { AssetGeneratePanel } from "@/components/studio/AssetGeneratePanel";
import { TagInput } from "@/components/studio/TagInput";
import { ValidUntilField, defaultValidUntil } from "@/components/studio/ValidUntilField";
import { GEN_FORMATS } from "@/lib/studio-generate";
import { useAssetTags, ASSET_POLICY } from "@/lib/studio-assets";

/**
 * Generate images from a description on the Assets page. Wraps the shared
 * {@link AssetGeneratePanel} with the library fields (tags, valid-until) so
 * generated creative carries the same metadata as uploads. You pick a channel
 * format first (Assets isn't channel-scoped, so every preset is offered); the
 * in-builder generator narrows the presets to the slot at hand.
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
  const suggestions = useAssetTags();
  const [tags, setTags] = useState<string[]>(["ai-generated"]);
  const [validUntil, setValidUntil] = useState(defaultValidUntil());

  const close = (next: boolean) => {
    if (!next) { setTags(["ai-generated"]); setValidUntil(defaultValidUntil()); }
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" /> Generate images
          </DialogTitle>
          <DialogDescription>
            Pick the channel format, describe a scene, and add the candidate you like to the library. Tags and the
            valid-until date below apply to whatever you add in this session.
          </DialogDescription>
        </DialogHeader>

        <AssetGeneratePanel
          formats={GEN_FORMATS}
          tags={tags}
          validUntil={validUntil}
          surface="assets"
          onPicked={() => { /* stays open for batch generation; toast confirms */ }}
        />

        <div className="grid gap-3 border-t border-border pt-4">
          <div className="space-y-1.5">
            <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Tags</Label>
            <TagInput value={tags} onChange={(t) => setTags(t.slice(0, ASSET_POLICY.maxTagsPerAsset))} suggestions={suggestions} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Valid until</Label>
            <ValidUntilField value={validUntil} onChange={setValidUntil} compact />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
