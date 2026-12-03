import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  ASSET_POLICY, daysFromToday, isoToLabel, labelToIso, validUntilRange,
} from "@/lib/studio-assets";

/**
 * "Valid until" for library assets: a date picker bounded to tomorrow … today +
 * 24 months, with quick presets. Defaults to 12 months. After this date the
 * asset can't be attached to new templates or sends (its URL keeps serving for a
 * grace period so live sends don't break), and owners are warned beforehand.
 */
export function ValidUntilField({ value, onChange, compact = false }: {
  /** Display label, e.g. "31 Dec 2027". */
  value: string;
  onChange: (label: string) => void;
  compact?: boolean;
}) {
  const range = validUntilRange();
  const iso = labelToIso(value);
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <Input
          type="date"
          value={iso}
          min={range.minIso}
          max={range.maxIso}
          onChange={(e) => {
            const next = e.target.value;
            if (!next) return;
            // Clamp to the allowed window (typed dates can bypass min/max).
            const clamped = next < range.minIso ? range.minIso : next > range.maxIso ? range.maxIso : next;
            onChange(isoToLabel(clamped) ?? value);
          }}
          className="h-9 w-40 text-sm"
          aria-label="Valid until"
        />
        {ASSET_POLICY.validityPresets.map((p) => {
          const label = daysFromToday(p.days);
          const active = label === value;
          return (
            <button
              key={p.days}
              type="button"
              onClick={() => onChange(label)}
              className={cn(
                "rounded-full border px-2 py-0.5 text-[11px] transition-colors",
                active ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground",
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      {!compact && (
        <p className="text-[11px] leading-snug text-muted-foreground">
          Default 12 months, up to 24 months; extend any time. After this date the asset can't be attached to new
          templates or sends, and owners are warned {ASSET_POLICY.expiringSoonDays} and 3 days before. Its link keeps working
          for {ASSET_POLICY.expiredGraceDays} days so messages already sent aren't affected.
        </p>
      )}
    </div>
  );
}

/** The default "valid until" label for new assets. */
export function defaultValidUntil(): string {
  return daysFromToday(ASSET_POLICY.defaultValidityDays);
}
