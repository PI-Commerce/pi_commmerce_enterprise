/**
 * Templates workspace — audit trail.
 *
 * A single append-only activity log across Studio: who did what, to which
 * template or asset, and when. This is the "auditability" pillar (modelled on
 * Sprinklr Asset Manager's audit trail) — every create / edit / delete / upload /
 * status change is recorded here. It's surfaced as the "Last updated by" line and
 * the per-template History timeline in the template preview (there is no separate
 * global activity feed).
 *
 * In-memory only (mirrors the other Studio stores): a hard refresh restores the
 * seeded history so the demo replays cleanly.
 */
import { useSyncExternalStore } from "react";
import type { StudioChannel } from "@/lib/studio-model";

export type StudioAuditAction =
  | "created"
  | "updated"
  | "deleted"
  | "uploaded"
  | "cloned"
  | "status_changed";

export type StudioAuditEntity = "template" | "asset";

export type StudioAuditEvent = {
  id: string;
  /** ISO timestamp. */
  at: string;
  actor: string;
  action: StudioAuditAction;
  entity: StudioAuditEntity;
  /** Name of the affected template / asset. */
  entityName: string;
  /** Channel for template events. */
  channel?: StudioChannel;
  /** Optional human detail, e.g. "Pending → Approved". */
  detail?: string;
};

/** The acting user for this prototype (no auth layer yet). */
export const CURRENT_USER = "You";

export const ACTION_LABEL: Record<StudioAuditAction, string> = {
  created: "created",
  updated: "updated",
  deleted: "deleted",
  uploaded: "uploaded",
  cloned: "cloned",
  status_changed: "changed status of",
};

/* --------------------------- Seed --------------------------- */

function hoursAgo(h: number): string {
  return new Date(Date.now() - h * 3600_000).toISOString();
}

const SEED_AUDIT: StudioAuditEvent[] = [
  { id: "ev_seed_1", at: hoursAgo(3), actor: "Priya Nair", action: "uploaded", entity: "asset", entityName: "festive-sale-hero.png", detail: "Image · 822 KB" },
  { id: "ev_seed_2", at: hoursAgo(6), actor: "Arjun Mehta", action: "created", entity: "template", entityName: "festive_sale_card", channel: "rcs" },
  { id: "ev_seed_3", at: hoursAgo(26), actor: "Priya Nair", action: "status_changed", entity: "template", entityName: "feedback_request_card", channel: "rcs", detail: "Pending → Rejected" },
  { id: "ev_seed_4", at: hoursAgo(50), actor: "Arjun Mehta", action: "updated", entity: "template", entityName: "cart_recovery_promo", channel: "sms" },
];

/* --------------------------- Store --------------------------- */

let events: StudioAuditEvent[] = SEED_AUDIT;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function getStudioAudit(): StudioAuditEvent[] {
  return events;
}

/** Reactive hook for the audit trail (newest first). */
export function useStudioAudit(): StudioAuditEvent[] {
  return useSyncExternalStore(subscribe, () => events, () => SEED_AUDIT);
}

/** Append an event. `actor`/`at`/`id` are filled in automatically. */
export function logStudioEvent(
  e: Omit<StudioAuditEvent, "id" | "at" | "actor"> & Partial<Pick<StudioAuditEvent, "actor" | "at">>,
) {
  const event: StudioAuditEvent = {
    id: `ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    at: e.at ?? new Date().toISOString(),
    actor: e.actor ?? CURRENT_USER,
    action: e.action,
    entity: e.entity,
    entityName: e.entityName,
    channel: e.channel,
    detail: e.detail,
  };
  events = [event, ...events];
  emit();
}

/* --------------------------- Display helpers --------------------------- */

/** "just now" / "3h ago" / "2d ago" / date for older. */
export function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  const diffMin = Math.round((Date.now() - then) / 60000);
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffH = Math.round(diffMin / 60);
  if (diffH < 24) return `${diffH}h ago`;
  const diffD = Math.round(diffH / 24);
  if (diffD < 7) return `${diffD}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}
