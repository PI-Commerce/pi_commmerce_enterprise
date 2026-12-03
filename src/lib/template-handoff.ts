/**
 * Templates: one-shot handoff from Explore into a Channel Templates builder.
 *
 * Explore's "Use this" on a WhatsApp or RCS starting point switches the page to
 * Channel Templates and parks the sample template here. The matching channel's
 * template manager picks it up on mount and opens its (v2) builder pre-filled as
 * a copy, so the merchant tweaks and submits it as their own. The source sample
 * is never mutated; a copy always gets a fresh id and a `_copy` style name.
 *
 * In-memory only, like the other prototype stores.
 */
import { useSyncExternalStore } from "react";
import type { WaTemplate } from "@/lib/waba-templates";
import type { RcsTemplate } from "@/lib/rcs-templates";

export type TemplateHandoff =
  | { channel: "whatsapp"; template: WaTemplate }
  | { channel: "rcs"; template: RcsTemplate };

let pending: TemplateHandoff | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Park a template for the channel builder to open as a copy. */
export function setTemplateHandoff(h: TemplateHandoff) {
  pending = h;
  emit();
}

/** Reactive read of the pending handoff (null when none). */
export function useTemplateHandoff(): TemplateHandoff | null {
  return useSyncExternalStore(subscribe, () => pending, () => null);
}

/** Consume the pending handoff for a channel (returns it once, then clears). */
export function takeTemplateHandoff<C extends TemplateHandoff["channel"]>(
  channel: C,
): Extract<TemplateHandoff, { channel: C }> | null {
  if (!pending || pending.channel !== channel) return null;
  const h = pending as Extract<TemplateHandoff, { channel: C }>;
  pending = null;
  emit();
  return h;
}
