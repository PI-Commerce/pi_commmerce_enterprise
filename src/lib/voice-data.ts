/**
 * Voice, language and phone-number seed data for the agent builder Settings
 * section. Mock data: the voice picker, TTS-provider tabs and number selection
 * are UI-only (no live backend).
 */

export type TtsProvider = "azure" | "cartesia" | "elevenlabs" | "google" | "sarvam";

export type Voice = {
  id: string;
  name: string;
  provider: TtsProvider;
  /** Tone descriptor shown on the card (e.g. Neutral, Warm, Energetic). */
  tone: string;
  /** Optional highlight badge, e.g. "Most Used". */
  badge?: string;
  /** BCP-47-ish language codes this voice supports. */
  langs: string[];
};

export type Language = { code: string; label: string };

export const PROVIDER_LABELS: Record<TtsProvider, string> = {
  azure: "Azure",
  cartesia: "Cartesia",
  elevenlabs: "ElevenLabs",
  google: "Google",
  sarvam: "Sarvam",
};

/** Tab order on the voice picker ("All" is prepended in the component). */
export const TTS_PROVIDERS: TtsProvider[] = ["azure", "cartesia", "elevenlabs", "google", "sarvam"];

export const LANGUAGES: Language[] = [
  { code: "en-IN", label: "English (IN)" },
  { code: "hi-IN", label: "Hindi" },
  { code: "ta-IN", label: "Tamil" },
  { code: "te-IN", label: "Telugu" },
  { code: "kn-IN", label: "Kannada" },
  { code: "mr-IN", label: "Marathi" },
  { code: "bn-IN", label: "Bengali" },
  { code: "gu-IN", label: "Gujarati" },
  { code: "en-US", label: "English (US)" },
];

export const VOICES: Voice[] = [
  { id: "sarvam_riya",   name: "Riya (Sonic-3.5)", provider: "sarvam",     tone: "Neutral",   badge: "Most Used", langs: ["en-IN", "hi-IN", "ta-IN", "te-IN"] },
  { id: "sarvam_tiya",   name: "Tiya",             provider: "sarvam",     tone: "Neutral",   langs: ["en-IN", "hi-IN"] },
  { id: "sarvam_kashish",name: "Kashish",          provider: "sarvam",     tone: "Neutral",   langs: ["en-IN", "hi-IN", "mr-IN"] },
  { id: "sarvam_jai",    name: "Jai",              provider: "sarvam",     tone: "Neutral",   langs: ["en-IN", "hi-IN"] },
  { id: "sarvam_ankita", name: "Ankita",           provider: "sarvam",     tone: "Neutral",   langs: ["en-IN", "hi-IN", "bn-IN"] },
  { id: "sarvam_richa",  name: "Richa",            provider: "sarvam",     tone: "Neutral",   langs: ["en-IN", "hi-IN", "gu-IN"] },
  { id: "11_rachel",     name: "Rachel",           provider: "elevenlabs", tone: "Warm",      langs: ["en-US", "en-IN"] },
  { id: "11_adam",       name: "Adam",             provider: "elevenlabs", tone: "Deep",      langs: ["en-US", "en-IN"] },
  { id: "cartesia_sonic",name: "Sonic",            provider: "cartesia",   tone: "Energetic", langs: ["en-US", "en-IN"] },
  { id: "cartesia_lumen",name: "Lumen",            provider: "cartesia",   tone: "Calm",      langs: ["en-US", "en-IN"] },
  { id: "azure_neerja",  name: "Neerja",           provider: "azure",      tone: "Neutral",   langs: ["en-IN", "hi-IN"] },
  { id: "azure_prabhat", name: "Prabhat",          provider: "azure",      tone: "Neutral",   langs: ["en-IN", "hi-IN"] },
  { id: "google_wavenet_a", name: "Wavenet A",     provider: "google",     tone: "Neutral",   langs: ["en-IN", "en-US"] },
  { id: "google_wavenet_c", name: "Wavenet C",     provider: "google",     tone: "Bright",    langs: ["en-IN", "en-US"] },
];

export function getVoice(id?: string): Voice | undefined {
  return id ? VOICES.find((v) => v.id === id) : undefined;
}

/** Voices available for a given primary language (falls back to all). */
export function voicesForLang(lang?: string): Voice[] {
  if (!lang) return VOICES;
  const matched = VOICES.filter((v) => v.langs.includes(lang));
  return matched.length ? matched : VOICES;
}

export type PhoneNumber = {
  id: string;
  e164: string;
  label: string;
  /** A test/sandbox number vs a provisioned production number. */
  test?: boolean;
};

export const PHONE_NUMBERS: PhoneNumber[] = [
  { id: "pn_test_blr", e164: "+91 80 3170 5928", label: "Bengaluru test line", test: true },
  { id: "pn_mum",      e164: "+91 22 6140 2200", label: "Mumbai outbound" },
  { id: "pn_del",      e164: "+91 11 4100 8800", label: "Delhi outbound" },
  { id: "pn_us",       e164: "+1 415 555 0132",  label: "US (San Francisco)" },
];

export function getPhoneNumber(id?: string): PhoneNumber | undefined {
  return id ? PHONE_NUMBERS.find((p) => p.id === id) : undefined;
}

/* ----------------------------------------------------------------- */
/* Voice-pipeline model catalogue (mock). Drives the provider/model   */
/* pickers in the voice agent Settings pipeline. All UI-only, and     */
/* mirrors the agentic service's own catalogue (azure_voice_live,     */
/* Saaras, Silero, bulbul, GPT Realtime, Diya HD ...).                */
/* ----------------------------------------------------------------- */

/** Speech-to-text providers and the models each offers. */
export const STT_MODELS: Record<string, string[]> = {
  sarvam: ["Saaras v3", "Saaras v2.5", "Saarika v2"],
  deepgram: ["Nova-3", "Nova-2", "Enhanced"],
  smallest: ["Pulse", "Lightning"],
  google: ["Chirp 2", "Latest Long"],
  azure: ["Standard", "Conversation"],
};
export const STT_PROVIDERS = Object.keys(STT_MODELS);

/** What the STT returns (Sarvam Saaras "mode"). */
export const STT_MODES: string[] = ["default", "transcribe", "translate", "verbatim", "translit", "codemix"];

/** Display label for an STT mode (only the default entry needs a custom label). */
export function sttModeLabel(v: string): string {
  return v === "default" ? "Default (transcribe)" : v;
}

/** VAD models available to Custom VAD (cascade listening). */
export const VAD_MODELS: string[] = ["Silero", "WebRTC"];

/** Sarvam's "High sensitivity" preset options for the STT built-in VAD. */
export const HIGH_SENSITIVITY: string[] = ["Default", "On", "Off"];

/** Speech-to-reasoning providers (cascade: S2R + TTS) and their models. */
export const S2R_MODELS: Record<string, string[]> = {
  azure_voice_live: ["GPT Realtime", "GPT Realtime 2.1"],
  openai: ["gpt-4o-realtime", "gpt-4o-mini-realtime"],
  google: ["Gemini 2.0 Flash (audio-in)", "Gemini 1.5 Pro (audio-in)"],
};
export const S2R_PROVIDERS = Object.keys(S2R_MODELS);

/** Speech-to-speech realtime providers and their models. */
export const REALTIME_MODELS: Record<string, string[]> = {
  azure_voice_live_pipecat: ["GPT Realtime", "GPT Realtime 2.1"],
  azure_voice_live_javasip: ["GPT Realtime", "GPT Realtime 2.1"],
  openai: ["gpt-4o-realtime-preview", "gpt-4o-mini-realtime-preview"],
  google: ["Gemini 2.0 Flash Live", "Gemini 2.5 Flash Live"],
  aws: ["Nova Sonic"],
};
export const REALTIME_PROVIDERS = Object.keys(REALTIME_MODELS);

/** Native voices for the S2S realtime model (separate from the TTS voice list). */
export const REALTIME_VOICES: { id: string; name: string }[] = [
  { id: "diya_hd", name: "Diya (HD)" },
  { id: "aarav_hd", name: "Aarav (HD)" },
  { id: "isha_hd", name: "Isha (HD)" },
  { id: "kabir_hd", name: "Kabir (HD)" },
];

/** Pretty labels for pipeline providers (STT / S2R / realtime), lowercase per the agentic service. */
export const PIPELINE_PROVIDER_LABELS: Record<string, string> = {
  smallest: "smallest",
  deepgram: "deepgram",
  sarvam: "sarvam",
  google: "google",
  azure: "azure",
  openai: "openai",
  aws: "aws",
  azure_voice_live: "azure_voice_live",
  azure_voice_live_pipecat: "azure_voice_live (Pipecat)",
  azure_voice_live_javasip: "azure_voice_live (JavaSIP)",
};

/** Language-model choices for the LLM stage (cascade: STT + LLM + TTS). */
export const LLM_MODELS: string[] = [
  "gpt-4o",
  "gpt-4o-mini",
  "claude-3.5-sonnet",
  "claude-3.5-haiku",
  "gemini-1.5-pro",
  "gemini-1.5-flash",
  "llama-3.1-70b",
];

/** TTS models per provider, keyed by the existing TtsProvider union. */
export const TTS_MODELS: Record<TtsProvider, string[]> = {
  azure: ["Neural", "Neural HD"],
  cartesia: ["Sonic 2", "Sonic Turbo"],
  elevenlabs: ["Multilingual v2", "Turbo v2.5", "Flash v2.5"],
  google: ["Studio", "Wavenet", "Neural2"],
  sarvam: ["bulbul", "bulbul v1"],
};

/** Background-ambience choices played under the agent's voice. */
export const BACKGROUND_SOUNDS: string[] = ["None", "Office", "Call centre", "Coffee shop"];

export function pipelineProviderLabel(id?: string): string {
  if (!id) return "";
  return PIPELINE_PROVIDER_LABELS[id] ?? id;
}

/* ----------------------------------------------------------------- */
/* STT + LLM + TTS presets: one-click model bundles. "Custom" lets    */
/* the merchant change any step. All mock.                            */
/* ----------------------------------------------------------------- */

export type PipelinePresetDef = {
  id: "balanced" | "high_intelligence" | "ultra_fast" | "cost_saver";
  label: string;
  /** One-line description shown under the preset tabs. */
  desc: string;
  stt: { provider: string; model: string };
  llm: { model: string };
  tts: { provider: TtsProvider; model: string };
};

export const PIPELINE_PRESETS: PipelinePresetDef[] = [
  { id: "balanced",          label: "Balanced",          desc: "Good answers at a sensible speed and price. A safe choice for most calls.", stt: { provider: "sarvam",   model: "Saaras v3" }, llm: { model: "gpt-4o-mini" },      tts: { provider: "sarvam",     model: "bulbul" } },
  { id: "high_intelligence", label: "High intelligence", desc: "The strongest model at each step. Best quality, at higher latency and cost.",  stt: { provider: "deepgram", model: "Nova-3" },    llm: { model: "gpt-4o" },           tts: { provider: "elevenlabs", model: "Multilingual v2" } },
  { id: "ultra_fast",        label: "Ultra fast",        desc: "The lowest-latency models. Snappiest replies, with some quality trade-off.",  stt: { provider: "deepgram", model: "Nova-2" },    llm: { model: "gpt-4o-mini" },      tts: { provider: "cartesia",   model: "Sonic Turbo" } },
  { id: "cost_saver",        label: "Cost saver",        desc: "The cheapest models that still do the job. Lowest per-minute cost.",          stt: { provider: "sarvam",   model: "Saarika v2" }, llm: { model: "gemini-1.5-flash" }, tts: { provider: "sarvam",     model: "bulbul v1" } },
];

/* ----------------------------------------------------------------- */
/* Latency / cost estimate (mock). Shown on the pipeline and overview.*/
/* A call's total = the calling platform itself + the model stack.    */
/* ----------------------------------------------------------------- */

/** Fixed platform overhead that every call carries, on top of the models. */
export const PLATFORM_LATENCY_S = 0.3;
export const PLATFORM_COST_PER_MIN = 0.05;

export type PipelineEstimate = {
  /** Model-stack only (seconds / $ per minute). */
  modelLatency: number;
  modelCost: number;
  /** Including the calling platform overhead. */
  latency: number;
  cost: number;
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Rough, indicative latency/cost for a pipeline (and preset, for STT+LLM+TTS). */
export function estimatePipeline(
  kind: "stt_llm_tts" | "s2r_tts" | "s2s",
  preset?: string,
): PipelineEstimate {
  let modelLatency = 1.0;
  let modelCost = 0.02;
  if (kind === "s2s") {
    modelLatency = 0.5;
    modelCost = 0.06;
  } else if (kind === "s2r_tts") {
    modelLatency = 0.7;
    modelCost = 0.02;
  } else {
    switch (preset) {
      case "high_intelligence": modelLatency = 1.3; modelCost = 0.08; break;
      case "ultra_fast":        modelLatency = 0.6; modelCost = 0.02; break;
      case "cost_saver":        modelLatency = 1.1; modelCost = 0.005; break;
      case "balanced":          modelLatency = 1.1; modelCost = 0.02; break;
      case "custom":
      default:                  modelLatency = 1.0; modelCost = 0.02; break;
    }
  }
  return {
    modelLatency: r1(modelLatency),
    modelCost: r3(modelCost),
    latency: r1(modelLatency + PLATFORM_LATENCY_S),
    cost: r3(modelCost + PLATFORM_COST_PER_MIN),
  };
}
