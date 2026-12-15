/**
 * Roadmap labels for the Voice and Inbound screens. When switched on, each
 * feature shows which phase it belongs to, so the screens can be walked
 * through as "exists now, ship instantly, next, end state".
 *
 *  - now:     the voice platform supports it today (private SIP trunk, app
 *             calling, number-to-agent mapping, failover codes, go-live tests).
 *  - instant: screens on top of what exists, needing only thin APIs.
 *  - next:    needs new platform work (forwarding, internet SIP trunks,
 *             provider accounts, transfers, hours).
 *  - end:     the full end state (renting numbers with KYC, pools, call flows).
 */
import { useSyncExternalStore } from "react";

export type Phase = "now" | "instant" | "next" | "end";

export const PHASE_LABEL: Record<Phase, string> = {
  now: "Exists now",
  instant: "Ship instantly",
  next: "Next",
  end: "End state",
};

export const PHASE_ORDER: Phase[] = ["now", "instant", "next", "end"];

const KEY = "pc_voice_phase_labels";
let on = false;
try { on = typeof window !== "undefined" && window.localStorage.getItem(KEY) === "1"; } catch { /* storage blocked */ }

const listeners = new Set<() => void>();

export function setPhaseLabels(v: boolean) {
  on = v;
  try { window.localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* storage blocked */ }
  for (const l of listeners) l();
}

export function usePhaseLabels(): boolean {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => on,
    () => false,
  );
}
