/**
 * Shared WhatsApp template registry — module-level store so the Channels →
 * Templates → Channel Templates, Journeys, Broadcasts and analytics all read and
 * write the same list.
 *
 * WhatsApp templates used to live in component-local `useState` seeded from
 * {@link SEED_TEMPLATES}; that meant a template created in Channels was invisible
 * to the rest of the app (and vice-versa). This mirrors the {@link file://./rcs-store.ts}
 * pattern (module-level state + `useSyncExternalStore`) so edits propagate across
 * every surface. In-memory only: a hard refresh restores the seed.
 *
 * Templates are keyed by id; Meta's model scopes a template to a WABA, so most
 * read sites filter by `wabaId` via {@link waTemplatesForWaba} / the hook.
 */
import { useSyncExternalStore } from "react";
import { SEED_TEMPLATES, type WaTemplate } from "@/lib/waba-templates";

let templates: WaTemplate[] = SEED_TEMPLATES;

const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function getWaTemplates(): WaTemplate[] {
  return templates;
}

/** Reactive hook for the full WhatsApp template registry (all WABAs). */
export function useWaTemplates(): WaTemplate[] {
  return useSyncExternalStore(subscribe, () => templates, () => SEED_TEMPLATES);
}

/** Templates under a specific WABA (reads the live store, not the static seed). */
export function waTemplatesForWaba(wabaId: string): WaTemplate[] {
  return templates.filter((t) => t.wabaId === wabaId);
}

/** Add a template, or replace the existing entry with the same id. */
export function upsertWaTemplate(t: WaTemplate) {
  const i = templates.findIndex((x) => x.id === t.id);
  if (i === -1) templates = [t, ...templates];
  else {
    const next = [...templates];
    next[i] = t;
    templates = next;
  }
  emit();
}

export function removeWaTemplate(id: string) {
  templates = templates.filter((t) => t.id !== id);
  emit();
}

/** Resolve a template by id, or by name as a fallback. */
export function resolveWaTemplate(idOrName?: string): WaTemplate | undefined {
  if (!idOrName) return undefined;
  return templates.find((t) => t.id === idOrName) ?? templates.find((t) => t.name === idOrName);
}
