import { ExternalLink, Reply } from "lucide-react";
import type { LeadRcsCard } from "@/lib/leads-data";

/**
 * An outbound RCS rich card in a conversation, rendered like the RCS builder's
 * preview: media (from the asset's public URL), title, description and
 * suggestion chips. Read-only; Inbox has no composer.
 */
export function RcsCardPreview({ card }: { card: LeadRcsCard }) {
  return (
    <div>
      {card.mediaSrc && (
        <div className="aspect-[2/1] w-full overflow-hidden bg-secondary">
          <img src={card.mediaSrc} alt="" className="h-full w-full object-cover" />
        </div>
      )}
      <div className="px-3 pt-2">
        <p className="text-[13px] font-semibold leading-snug text-foreground">{card.title}</p>
        <p className="mt-0.5 whitespace-pre-wrap text-[12.5px] leading-snug text-foreground/90">{card.description}</p>
      </div>
      {card.suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-3 pt-2">
          {card.suggestions.map((s) => (
            <span key={s.label} className="inline-flex items-center gap-1 rounded-full border border-ai/30 bg-background/70 px-2 py-0.5 text-[11px] font-medium text-ai">
              {s.kind === "url" ? <ExternalLink className="h-3 w-3" /> : <Reply className="h-3 w-3" />}
              {s.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** "From PICOMM": the DLT sender ID an SMS was sent under. */
export function SmsSenderLine({ senderId }: { senderId: string }) {
  return (
    <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
      From <span className="font-mono">{senderId}</span>
    </p>
  );
}
