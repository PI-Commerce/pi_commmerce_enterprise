import { ExternalLink, Check, AlertTriangle, Ban, Link2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type PreviewLink = {
  /** Where the link lives, e.g. "Button · Track order" or "Body". */
  where: string;
  /** The resolved URL as the recipient gets it (samples filled in). */
  url: string;
  /** Typed without http(s)://: shown as typed, and the phone picks the scheme, so no HTTPS check. */
  schemeless?: boolean;
  /** The template form (with the variable), when it differs from `url`. */
  template?: string;
  /** Channel-specific behaviour note. */
  note?: string;
  /** Extra problems found by the caller. */
  errors?: string[];
  warnings?: string[];
};

/** Extract http(s) links from free text. */
export function linksInText(text: string): string[] {
  return [...new Set(text.match(/https?:\/\/[^\s)]+/gi) ?? [])];
}

function hostOf(url: string): string | null {
  try { return new URL(url).host; } catch { return null; }
}

/**
 * "Links in this message": every URL in the template, resolved exactly as the
 * recipient will get it (dynamic suffixes filled with the sample value), with
 * HTTPS / host checks and how the channel will treat it. Shown under the phone
 * preview, so checking links is part of checking the preview.
 */
export function LinksPreview({ links, emptyHint }: { links: PreviewLink[]; emptyHint?: string }) {
  if (links.length === 0) {
    return emptyHint ? <p className="mt-3 text-center text-[10.5px] text-muted-foreground">{emptyHint}</p> : null;
  }
  return (
    <div className="mt-3 rounded-lg border border-border bg-card p-2.5">
      <p className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
        <Link2 className="h-3 w-3" /> Links in this message
      </p>
      <ul className="space-y-2">
        {links.map((l, i) => {
          const host = hostOf(l.url);
          const https = !l.schemeless && l.url.startsWith("https://");
          const errors = [...(l.errors ?? [])];
          const warnings = [...(l.warnings ?? [])];
          if (!host) errors.push("Not a valid URL.");
          else if (!https && !l.schemeless) warnings.push("Not HTTPS: some devices warn before opening plain http links.");
          return (
            <li key={`${l.where}-${i}`} className="text-[11px]">
              <p className="text-[10.5px] text-muted-foreground">{l.where}</p>
              {host ? (
                <a href={l.url} target="_blank" rel="noreferrer noopener" className="flex items-center gap-1 break-all font-mono text-[11px] text-primary hover:underline">
                  {l.schemeless ? l.url.replace(/^https?:\/\//, "") : l.url} <ExternalLink className="h-3 w-3 shrink-0" />
                </a>
              ) : (
                <p className="break-all font-mono text-[11px] text-foreground">{l.url || "(empty)"}</p>
              )}
              {l.template && l.template !== l.url && (
                <p className="break-all font-mono text-[10px] text-muted-foreground">Template: {l.template}</p>
              )}
              <div className="mt-0.5 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10px]">
                {host && <span className="inline-flex items-center gap-0.5 text-muted-foreground"><Check className="h-2.5 w-2.5 text-success" /> {host}</span>}
                {https && <span className="inline-flex items-center gap-0.5 text-muted-foreground"><Check className="h-2.5 w-2.5 text-success" /> HTTPS</span>}
              </div>
              {l.note && <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground">{l.note}</p>}
              {errors.map((e) => (
                <p key={e} className={cn("mt-0.5 flex items-start gap-1 text-[10px] leading-snug text-destructive")}><Ban className="mt-px h-2.5 w-2.5 shrink-0" /> {e}</p>
              ))}
              {warnings.map((w) => (
                <p key={w} className="mt-0.5 flex items-start gap-1 text-[10px] leading-snug text-amber-700 dark:text-amber-300"><AlertTriangle className="mt-px h-2.5 w-2.5 shrink-0" /> {w}</p>
              ))}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
