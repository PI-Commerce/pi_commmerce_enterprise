/**
 * Shared Voice state: numbers and how each is answered, connections (Pi
 * Commerce numbers, provider accounts, SIP trunks, private trunks, app
 * calling), business KYC for renting, number pools, call flows and test calls.
 *
 * Same pattern as {@link file://./sms-store.ts} (module-level store +
 * `useSyncExternalStore`), so Channels -> Voice, Engage -> Inbound and the
 * voice agent builder's caller ID picker read the same data.
 *
 * In-memory only: a hard refresh resets to seed data.
 */
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import {
  KYC_NONE, PI_CONNECTION, SEED_CONNECTIONS, SEED_POOLS, SEED_VOICE_NUMBERS, SEED_VOICE_CALLS, agentsCallingFrom, isLive, makesOutgoing,
  type Kyc, type NumberPool, type NumberRequest, type VoiceConnection, type VoiceNumber, type VoiceCallRow,
} from "@/lib/voice-numbers";
import { SEED_FLOWS, type CallFlow } from "@/lib/voice-flows";

export type TestCall = {
  id: string;
  when: string;
  how: "phone" | "web" | "dial_in";
  /** What was tested: a number, an agent or a call flow. */
  target: string;
  to?: string;
  result: "connected" | "no_answer";
};

type State = {
  numbers: VoiceNumber[];
  connections: VoiceConnection[];
  flows: CallFlow[];
  pools: NumberPool[];
  kyc: Kyc;
  tests: TestCall[];
  /** Phones verified for test calls (OTP done once). */
  verifiedPhones: string[];
  /** 140, 1600 and 1601 numbers asked for from the telco. */
  requests: NumberRequest[];
};

let state: State = {
  numbers: SEED_VOICE_NUMBERS,
  connections: SEED_CONNECTIONS,
  flows: SEED_FLOWS,
  pools: SEED_POOLS,
  kyc: KYC_NONE,
  tests: [
    { id: "t1", when: "Today, 12:15 PM", how: "phone", target: "Bengaluru test line", to: "+91 98450 12090", result: "connected" },
    { id: "t2", when: "Yesterday, 6:40 PM", how: "web", target: "Customer support helpline", result: "connected" },
  ],
  verifiedPhones: ["+91 98450 12090"],
  requests: [
    { id: "rq_1600", type: "bfsi_1600", quantity: 2, submittedOn: "08 Dec 2026", status: "with_telco", detail: "RBI · NBFC registration N-13.02268" },
  ],
};
const initial = state;

const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };
const subscribe = (cb: () => void) => { listeners.add(cb); return () => listeners.delete(cb); };
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; emit(); };

function useSlice<T>(pick: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => pick(state), () => pick(initial));
}

/* ------------------------------ Numbers ------------------------------ */

export const getVoiceNumbers = () => state.numbers;
export const getVoiceNumber = (id?: string) => (id ? state.numbers.find((n) => n.id === id) : undefined);
export const useVoiceNumbers = () => useSlice((s) => s.numbers);

/** Active numbers agents and campaigns can call from (caller ID choices). */
export function outgoingCapable(list: VoiceNumber[]): VoiceNumber[] {
  return list.filter((n) => n.status === "active" && makesOutgoing(n));
}

export function updateVoiceNumber(id: string, patch: Partial<VoiceNumber>) {
  set({ numbers: state.numbers.map((n) => (n.id === id ? { ...n, ...patch } : n)) });
}

/** Add numbers. Each is "activating" for a few seconds on a live connection. */
export function addVoiceNumbers(list: VoiceNumber[]) {
  if (list.length === 0) return;
  set({ numbers: [...state.numbers, ...list.map((n) => ({ ...n, status: "activating" as const }))] });
  const live = list.filter((n) => {
    const c = getVoiceConnection(n.connectionId);
    return c ? isLive(c) : false;
  });
  if (live.length === 0) return;
  setTimeout(() => {
    const ids = new Set(live.map((n) => n.id));
    const still = state.numbers.filter((x) => ids.has(x.id));
    if (still.length === 0) return;
    set({ numbers: state.numbers.map((x) => (ids.has(x.id) ? { ...x, status: "active" } : x)) });
    toast.success(still.length === 1 ? `${still[0].e164} is live` : `${still.length} numbers are live`, {
      description: "Calls to them now reach Pi Commerce.",
    });
  }, 4000);
}

export function removeVoiceNumber(id: string) {
  set({
    numbers: state.numbers.filter((n) => n.id !== id),
    pools: state.pools.map((p) => ({ ...p, numberIds: p.numberIds.filter((x) => x !== id) })),
  });
}

/** What still uses a number, so release can say why it's blocked. */
export function numberBlockers(id: string): string[] {
  const out: string[] = [];
  for (const a of agentsCallingFrom(id)) out.push(`${a.name} calls from it`);
  for (const p of state.pools) if (p.numberIds.includes(id) && p.usedBy.length) out.push(`It's in the "${p.name}" pool, used by ${p.usedBy.join(", ")}`);
  return out;
}

/* ---------------------------- Connections ---------------------------- */

export const useVoiceConnections = () => useSlice((s) => s.connections);
export const getVoiceConnection = (id?: string) => (id ? state.connections.find((c) => c.id === id) : undefined);

export function addVoiceConnection(c: VoiceConnection) {
  set({ connections: [...state.connections, c] });
}

export function updateVoiceConnection(id: string, patch: Partial<VoiceConnection>) {
  set({ connections: state.connections.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
}

export function numbersOn(list: VoiceNumber[], connectionId: string): VoiceNumber[] {
  return list.filter((n) => n.connectionId === connectionId);
}

export function removeVoiceConnection(id: string) {
  if (id === PI_CONNECTION || numbersOn(state.numbers, id).length > 0) return;
  set({ connections: state.connections.filter((c) => c.id !== id) });
}

/* -------------------------------- KYC -------------------------------- */

export const useKyc = () => useSlice((s) => s.kyc);
export const getKyc = () => state.kyc;

/**
 * Submit business KYC. PAN and GSTIN are checked straight away; documents go
 * to review, which completes a few seconds later in the demo (about a working
 * day for real).
 */
export function submitKyc(k: Omit<Kyc, "status" | "submittedOn">) {
  set({ kyc: { ...k, status: "in_review", submittedOn: "Today" } });
  setTimeout(() => {
    if (state.kyc.status !== "in_review") return;
    set({ kyc: { ...state.kyc, status: "verified" } });
    toast.success("KYC verified", { description: "You can rent numbers from Pi Commerce now." });
  }, 5000);
}

/* ------------------------------ Requests ------------------------------ */

export const useRequests = () => useSlice((s) => s.requests);

export function addRequest(r: Omit<NumberRequest, "id" | "submittedOn" | "status">) {
  set({ requests: [{ ...r, id: `rq_${Date.now().toString(36)}`, submittedOn: "Today", status: "submitted" }, ...state.requests] });
}

/* ------------------------------- Pools ------------------------------- */

export const usePools = () => useSlice((s) => s.pools);

export function savePool(p: NumberPool) {
  const exists = state.pools.some((x) => x.id === p.id);
  set({ pools: exists ? state.pools.map((x) => (x.id === p.id ? p : x)) : [...state.pools, p] });
}

export function deletePool(id: string) {
  set({ pools: state.pools.filter((p) => p.id !== id || p.isDefault) });
}

/* ------------------------------- Flows ------------------------------- */

export const useFlows = () => useSlice((s) => s.flows);
export const getFlow = (id?: string) => (id ? state.flows.find((f) => f.id === id) : undefined);

export function saveFlow(f: CallFlow) {
  const exists = state.flows.some((x) => x.id === f.id);
  set({ flows: exists ? state.flows.map((x) => (x.id === f.id ? f : x)) : [...state.flows, f] });
}

export function deleteFlow(id: string) {
  if (state.numbers.some((n) => n.answer.mode === "flow" && n.answer.flowId === id)) return;
  set({ flows: state.flows.filter((f) => f.id !== id) });
}

export const numbersUsingFlow = (list: VoiceNumber[], flowId: string) =>
  list.filter((n) => n.answer.mode === "flow" && n.answer.flowId === flowId);

/** Point numbers at a call flow (and take others off it). */
export function setFlowNumbers(flowId: string, numberIds: string[]) {
  const ids = new Set(numberIds);
  set({
    numbers: state.numbers.map((n) => {
      if (ids.has(n.id)) return { ...n, answer: { ...n.answer, mode: "flow", flowId } };
      if (n.answer.mode === "flow" && n.answer.flowId === flowId) return { ...n, answer: { ...n.answer, mode: "none", flowId: undefined } };
      return n;
    }),
  });
}

/* ------------------------------ Test calls ------------------------------ */

export const useTests = () => useSlice((s) => s.tests);
export const useVerifiedPhones = () => useSlice((s) => s.verifiedPhones);

export function verifyPhone(phone: string) {
  if (!state.verifiedPhones.includes(phone)) set({ verifiedPhones: [...state.verifiedPhones, phone] });
}

export function logTest(t: Omit<TestCall, "id" | "when">) {
  set({ tests: [{ ...t, id: `t_${Date.now().toString(36)}`, when: "Just now" }, ...state.tests] });
}

/* ------------------------------ Call log ------------------------------ */

export function getVoiceCalls(): VoiceCallRow[] {
  return SEED_VOICE_CALLS;
}
