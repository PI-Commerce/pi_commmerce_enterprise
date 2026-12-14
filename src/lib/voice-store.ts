/**
 * Shared Voice channel state: the workspace's connections to the Pi Commerce
 * voice platform (private SIP trunks, app and web calling) and the phone
 * numbers mapped to agents over them.
 *
 * Same pattern as {@link file://./sms-store.ts} (module-level store +
 * `useSyncExternalStore`), so Channels -> Voice and the voice agent builder's
 * caller ID picker read one list of numbers.
 *
 * In-memory only: a hard refresh resets to seed data.
 */
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import {
  SEED_CONNECTIONS, SEED_VOICE_NUMBERS, SEED_VOICE_CALLS, isLive, makesOutgoing,
  type VoiceConnection, type VoiceNumber, type VoiceCallRow,
} from "@/lib/voice-numbers";

let numbers: VoiceNumber[] = SEED_VOICE_NUMBERS;
let connections: VoiceConnection[] = SEED_CONNECTIONS;

const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/* ------------------------------ Numbers ------------------------------ */

/** Imperative read, for use outside React. */
export function getVoiceNumbers(): VoiceNumber[] {
  return numbers;
}

export function getVoiceNumber(id?: string): VoiceNumber | undefined {
  return id ? numbers.find((n) => n.id === id) : undefined;
}

/** Reactive list of every number in the workspace. */
export function useVoiceNumbers(): VoiceNumber[] {
  return useSyncExternalStore(subscribe, () => numbers, () => SEED_VOICE_NUMBERS);
}

/** Active numbers your dialer can call from (caller ID choices). */
export function outgoingCapable(list: VoiceNumber[]): VoiceNumber[] {
  return list.filter((n) => n.status === "active" && makesOutgoing(n));
}

export function updateVoiceNumber(id: string, patch: Partial<VoiceNumber>) {
  numbers = numbers.map((n) => (n.id === id ? { ...n, ...patch } : n));
  emit();
}

/**
 * Map numbers onto a trunk. Each starts as "activating" while Pi Commerce
 * confirms the mapping. On a live trunk that takes a few seconds in the demo;
 * on a trunk still in setup, mappings are confirmed as part of go-live.
 */
export function addVoiceNumbers(list: VoiceNumber[]) {
  if (list.length === 0) return;
  numbers = [...numbers, ...list.map((n) => ({ ...n, status: "activating" as const }))];
  emit();
  const live = list.filter((n) => {
    const c = getVoiceConnection(n.connectionId);
    return c ? isLive(c) : false;
  });
  if (live.length === 0) return;
  setTimeout(() => {
    const ids = new Set(live.map((n) => n.id));
    const still = numbers.filter((x) => ids.has(x.id));
    if (still.length === 0) return;
    numbers = numbers.map((x) => (ids.has(x.id) ? { ...x, status: "active" } : x));
    emit();
    toast.success(still.length === 1 ? `${still[0].e164} is mapped` : `${still.length} numbers are mapped`, {
      description: "Calls your IVR sends for them now reach their agents.",
    });
  }, 5000);
}

/** Remove a number's mapping. The number stays with your carrier. */
export function removeVoiceNumber(id: string) {
  numbers = numbers.filter((n) => n.id !== id);
  emit();
}

/* ---------------------------- Connections ---------------------------- */

/** Reactive list of connections: private SIP trunks and app and web calling. */
export function useVoiceConnections(): VoiceConnection[] {
  return useSyncExternalStore(subscribe, () => connections, () => SEED_CONNECTIONS);
}

export function getVoiceConnection(id?: string): VoiceConnection | undefined {
  return id ? connections.find((c) => c.id === id) : undefined;
}

export function addVoiceConnection(c: VoiceConnection) {
  connections = [...connections, c];
  emit();
}

export function updateVoiceConnection(id: string, patch: Partial<VoiceConnection>) {
  connections = connections.map((c) => (c.id === id ? { ...c, ...patch } : c));
  emit();
}

/** Numbers in the workspace mapped on this connection. */
export function numbersOn(list: VoiceNumber[], connectionId: string): VoiceNumber[] {
  return list.filter((n) => n.connectionId === connectionId);
}

/** Only possible once no number is mapped on it. */
export function removeVoiceConnection(id: string) {
  if (numbersOn(numbers, id).length > 0) return;
  connections = connections.filter((c) => c.id !== id);
  emit();
}

/** Recent calls across every number and app scenario (static demo log). */
export function getVoiceCalls(): VoiceCallRow[] {
  return SEED_VOICE_CALLS;
}
