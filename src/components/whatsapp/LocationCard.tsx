import { ExternalLink, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { mapsUrl, type WaLocation } from "@/lib/wa-location";

/**
 * How WhatsApp shows a location: a map thumbnail with a pin, then the place
 * name and address. The map is a drawing, not real tiles, so previews need no
 * maps provider or API key.
 */
export function LocationCard({
  location,
  namePlaceholder,
  addressPlaceholder,
  showMapsLink,
  className,
}: {
  location: Partial<WaLocation>;
  /** Shown in place of a missing name / address, e.g. while authoring. */
  namePlaceholder?: string;
  addressPlaceholder?: string;
  /** Adds an "Open in Maps" link when the coordinates are real numbers. */
  showMapsLink?: boolean;
  className?: string;
}) {
  const name = location.name?.trim();
  const address = location.address?.trim();
  // A customer can share a bare pin, so fall back to the coordinates.
  const coords = [location.latitude, location.longitude]
    .filter((v) => v?.trim())
    .join(", ");
  const title = name || namePlaceholder || coords;
  const sub = address || addressPlaceholder || (name ? coords : "");
  const url = showMapsLink ? mapsUrl(location) : null;
  return (
    <div className={cn("overflow-hidden", className)}>
      <div className="relative h-24 bg-[#e8ede4]" aria-hidden="true">
        <svg
          viewBox="0 0 240 96"
          preserveAspectRatio="xMidYMid slice"
          className="h-full w-full"
        >
          <path d="M150 0h90v44c-34 6-66-4-90-44z" fill="#cfe3c4" />
          <path d="M0 70c40-14 70 4 104 26H0z" fill="#bcd9ea" />
          <g fill="none" stroke="#fff">
            <path d="M-5 34 245 62" strokeWidth="8" />
            <path d="M70-5 96 101M176-5 158 101" strokeWidth="5" />
            <path d="M-5 8 245 22M118 48l-12 53" strokeWidth="3" />
          </g>
        </svg>
        <MapPin className="absolute left-1/2 top-1/2 h-7 w-7 -translate-x-1/2 -translate-y-full fill-[#ea4335] text-white" />
      </div>
      {(title || sub || url) && (
        <div className="px-2.5 py-2">
          {title && (
            <p
              className={cn(
                "break-words text-[12.5px] font-medium leading-snug",
                !name && namePlaceholder && "opacity-60",
              )}
            >
              {title}
            </p>
          )}
          {sub && (
            <p className="mt-0.5 break-words text-[11px] leading-snug opacity-70">
              {sub}
            </p>
          )}
          {url && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center gap-1 text-[11.5px] font-medium text-ai hover:underline"
            >
              Open in Maps <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}
    </div>
  );
}
