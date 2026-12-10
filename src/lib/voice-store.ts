/**
 * Shared Voice channel state: the workspace's phone numbers and their routing,
 * plus the provider accounts (Exotel, Twilio, ...) numbers are imported from.
 *
 * Same pattern as {@link file://./sms-store.ts} (module-level store +
 * `useSyncExternalStore`), so Channels -> Voice and the voice agent builder's
 * test-call picker read one list of numbers.
 *
 * In-memory only: a hard refresh resets to seed data.
 */
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import {
  SEED_PROVIDER_ACCOUNTS, SEED_VOICE_NUMBERS, SEED_VOICE_CALLS, makesOutgoing,
  type ProviderAccount, type VoiceNumber, type VoiceCallRow,
} from "@/lib/voice-numbers";

let numbers: VoiceNumber[] = SEED_VOICE_NUMBERS;
let accounts: ProviderAccount[] = SEED_PROVIDER_ACCOUNTS;

const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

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

/** Active numbers that can place outgoing calls (caller ID choices). */
export function outgoingCapable(list: VoiceNumber[]): VoiceNumber[] {
  return list.filter((n) => n.status === "active" && makesOutgoing(n));
}

export function updateVoiceNumber(id: string, patch: Partial<VoiceNumber>) {
  numbers = numbers.map((n) => (n.id === id ? { ...n, ...patch } : n));
  emit();
}

/**
 * Add a number. It starts as "activating" and goes live a few seconds later
 * (the carrier or trunk check completing).
 */
export function addVoiceNumber(n: VoiceNumber) {
  numbers = [...numbers, { ...n, status: "activating" }];
  emit();
  setTimeout(() => {
    if (!numbers.some((x) => x.id === n.id)) return;
    updateVoiceNumber(n.id, { status: "active" });
    toast.success(`${n.e164} is live`, { description: n.label });
  }, 6000);
}

/** Give a number back (or disconnect a SIP number). */
export function releaseVoiceNumber(id: string) {
  numbers = numbers.filter((n) => n.id !== id);
  emit();
}

/* ------------------------- Provider accounts ------------------------- */

/** Reactive list of connected provider accounts (Exotel, Twilio, ...). */
export function useProviderAccounts(): ProviderAccount[] {
  return useSyncExternalStore(subscribe, () => accounts, () => SEED_PROVIDER_ACCOUNTS);
}

export function getProviderAccount(id?: string): ProviderAccount | undefined {
  return id ? accounts.find((a) => a.id === id) : undefined;
}

export function connectProviderAccount(a: ProviderAccount) {
  accounts = [...accounts, a];
  emit();
}

/** Only possible once no number in the workspace was imported through it. */
export function disconnectProviderAccount(id: string) {
  if (numbers.some((n) => n.connection.kind === "provider" && n.connection.accountId === id)) return;
  accounts = accounts.filter((a) => a.id !== id);
  emit();
}

/** Recent calls across every number (static demo log). */
export function getVoiceCalls(): VoiceCallRow[] {
  return SEED_VOICE_CALLS;
}
