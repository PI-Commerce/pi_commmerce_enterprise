import { ExternalLink, Phone, CornerUpLeft } from "lucide-react";
import type { TemplateButtonType } from "@/lib/waba-templates";
import type { RcsButtonType } from "@/lib/rcs-templates";

/**
 * Small, shared preview helpers for the Templates workspace (Explore cards and
 * previews). Kept separate from any builder so read-only surfaces don't depend
 * on an editor module.
 */

/** Sample values for WhatsApp's numbered `{{n}}` variables, in order. */
export const WA_SAMPLES = ["Aarav", "PC2381", "₹499", "Fri 6 PM", "20", "SAVE20", "30 Nov", "10", "2", "picomm.in/x"];

/**
 * Sample for `{{n}}` that reads right in its sentence: a bare number after a
 * currency sign ("₹{{3}}" gets "499", not "₹₹499") or before a percent sign
 * ("{{2}}%" gets "20"); otherwise the positional sample.
 */
export function waSampleFor(body: string, n: number): string {
  if (new RegExp(`(?:₹|Rs\\.?\\s?|INR\\s?)\\{\\{${n}\\}\\}`).test(body)) return "499";
  if (new RegExp(`\\{\\{${n}\\}\\}\\s?%`).test(body)) return "20";
  return WA_SAMPLES[n - 1] ?? "sample";
}

const SAMPLE_NAMED: Record<string, string> = {
  name: "Aarav", first_name: "Aarav", order_id: "PC2381", amount: "₹499", eta: "Fri 6 PM",
  discount: "20", code: "SAVE20", coupon: "SAVE20", expiry_date: "30 Nov", due_date: "30 Nov",
  otp: "482913", minutes: "10", product: "Nike Air", item: "Nike Air", brand: "ACME",
  reward: "500", plan: "Pro", policy: "Health", link: "picomm.in/x", festival: "Diwali",
  message: "we have an update for you", hours: "24", days: "3",
};

/** Sample values for named `{{var}}` placeholders (RCS / SMS). */
export function namedValues(names: string[]): Record<string, string> {
  const v: Record<string, string> = {};
  for (const n of names) v[n] = SAMPLE_NAMED[n] ?? "sample";
  return v;
}

/** A soft chat-screen backdrop for compact message previews. */
export function PhoneScreen({ children, caption }: { children: React.ReactNode; caption?: string }) {
  return (
    <div className="rounded-xl border border-border bg-[linear-gradient(to_bottom,theme(colors.emerald.50),theme(colors.emerald.100/0.4))] p-3 dark:bg-[linear-gradient(to_bottom,theme(colors.zinc.900),theme(colors.zinc.800))]">
      {children}
      {caption && <p className="mt-2 text-center text-[10px] text-muted-foreground">{caption}</p>}
    </div>
  );
}

export function WaButtonIcon({ type }: { type: TemplateButtonType }) {
  if (type === "URL" || type === "Link Flow") return <ExternalLink className="h-3.5 w-3.5" />;
  if (type === "Phone Number") return <Phone className="h-3.5 w-3.5" />;
  return <CornerUpLeft className="h-3.5 w-3.5" />;
}

export function RcsButtonIcon({ type }: { type: RcsButtonType }) {
  if (type === "URL") return <ExternalLink className="h-3 w-3" />;
  if (type === "DIALER") return <Phone className="h-3 w-3" />;
  return <CornerUpLeft className="h-3 w-3" />;
}
