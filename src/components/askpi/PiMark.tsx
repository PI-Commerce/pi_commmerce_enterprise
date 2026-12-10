import { Sparkle } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Ask Pi's mark: the filled sparkle in the AI accent, the same glyph the
 * sidebar's Ask Pi item uses. Pass a text color class to override the tint.
 */
export function PiMark({ className }: { className?: string }) {
  return <Sparkle aria-hidden className={cn("fill-current text-ai", className)} />;
}
