import { sarvamVoiceProvider } from "./sarvamVoiceProvider";

export type VoiceErrorCode = "not-supported" | "not-allowed" | "no-speech" | "network" | "audio-capture";

export class VoiceError extends Error {
  code: VoiceErrorCode;
  constructor(code: VoiceErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface VoiceProvider {
  isListenSupported(): boolean;
  isSpeakSupported(): boolean;
  getSpeakNotice(lang: "hi-IN" | "en-IN"): string | null;
  listen(lang: "hi-IN" | "en-IN"): Promise<string>;
  stopListening(): void;
  speak(text: string, lang: "hi-IN" | "en-IN"): Promise<void>;
  cancelSpeech(): void;
}

export interface VoiceCapabilities {
  stt: boolean;
  tts: boolean;
}

export type VoiceProviderName = "Sarvam voice" | "Browser voice";

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "");
export const VOICE_FALLBACK_EVENT = "kaam-bolo:voice-fallback";
export const VOICE_PROVIDER_EVENT = "kaam-bolo:voice-provider";
let capabilitiesPromise: Promise<VoiceCapabilities> | null = null;
let resolvedCapabilities: VoiceCapabilities | null = null;
let voiceProvider: VoiceProvider | null = null;
let activeVoiceProvider: VoiceProviderName = "Browser voice";
let speechGeneration = 0;

function updateVoiceProvider(name: VoiceProviderName): void {
  activeVoiceProvider = name;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(VOICE_PROVIDER_EVENT, { detail: name }));
  }
}

function notifyFallback(): void {
  updateVoiceProvider("Browser voice");
  if (typeof window !== "undefined") window.dispatchEvent(new Event(VOICE_FALLBACK_EVENT));
}

export function getActiveVoiceProviderName(): VoiceProviderName {
  return activeVoiceProvider;
}

export function getVoiceProviderCapabilities(): Promise<VoiceCapabilities> {
  if (!capabilitiesPromise) {
    const controller = new AbortController();
    const timeout = globalThis.setTimeout(() => controller.abort(), 3_000);
    capabilitiesPromise = fetch(`${apiBaseUrl}/voice/capabilities`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return { stt: false, tts: false };
        const body: unknown = await response.json();
        if (typeof body !== "object" || body === null || !("stt" in body) || !("tts" in body)) {
          return { stt: false, tts: false };
        }
        return { stt: body.stt === true, tts: body.tts === true };
      })
      .catch(() => ({ stt: false, tts: false }))
      .then((capabilities) => {
        resolvedCapabilities = capabilities;
        updateVoiceProvider(capabilities.stt || capabilities.tts ? "Sarvam voice" : "Browser voice");
        return capabilities;
      })
      .finally(() => globalThis.clearTimeout(timeout));
  }
  return capabilitiesPromise;
}

async function speakWithFallback(
  sarvamText: string,
  browserText: string,
  lang: "hi-IN" | "en-IN",
): Promise<void> {
  const generation = speechGeneration;
  const capabilities = await getVoiceProviderCapabilities();
  if (generation !== speechGeneration) return;
  if (capabilities.tts) {
    updateVoiceProvider("Sarvam voice");
    try {
      await sarvamVoiceProvider.speak(sarvamText, lang);
      return;
    } catch {
      if (generation !== speechGeneration) return;
      notifyFallback();
      await browserVoiceProvider.speak(browserText, lang);
      return;
    }
  }
  updateVoiceProvider("Browser voice");
  await browserVoiceProvider.speak(browserText, lang);
}

export function speakWithFallbackText(
  sarvamText: string,
  browserText: string,
  lang: "hi-IN" | "en-IN",
): Promise<void> {
  return speakWithFallback(sarvamText, browserText, lang);
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}

interface SpeechRecognitionConstructor {
  new (): SpeechRecognitionLike;
}

interface SpeechVoiceOption {
  name: string;
  lang: string;
  default: boolean;
}

export function selectSpeechVoice<T extends SpeechVoiceOption>(
  voices: readonly T[],
  lang: "hi-IN" | "en-IN",
): T | undefined {
  const languagePrefix = lang.slice(0, 2).toLowerCase();
  const requestedVoice = voices.find((voice) => voice.lang.toLowerCase() === lang.toLowerCase())
    ?? voices.find((voice) => voice.lang.toLowerCase().startsWith(`${languagePrefix}-`));
  if (requestedVoice) return requestedVoice;

  if (lang === "hi-IN") {
    const indianEnglishVoice = voices.find((voice) => voice.lang.toLowerCase() === "en-in")
      ?? voices.find((voice) => voice.lang.toLowerCase().startsWith("en-in-"));
    if (indianEnglishVoice) return indianEnglishVoice;
  }
  return voices.find((voice) => voice.default) ?? voices[0];
}

export function getSpeechNotice(
  voices: readonly SpeechVoiceOption[],
  lang: "hi-IN" | "en-IN",
): string | null {
  if (lang !== "hi-IN" || voices.some((voice) => voice.lang.toLowerCase().startsWith("hi-"))) {
    return null;
  }
  const hasIndianEnglishVoice = voices.some((voice) => voice.lang.toLowerCase().startsWith("en-in"));
  return hasIndianEnglishVoice
    ? "No Hindi voice is installed. Using an Indian English voice; Hindi pronunciation may still be limited."
    : "No Hindi voice is installed. Using the default voice; Hindi pronunciation may be inaccurate.";
}

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  }
}

let activeRecognition: SpeechRecognitionLike | null = null;

export const browserVoiceProvider: VoiceProvider = {
  isListenSupported() {
    return typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  },
  isSpeakSupported() {
    return typeof window !== "undefined" && "speechSynthesis" in window;
  },
  getSpeakNotice(lang) {
    if (!this.isSpeakSupported()) return "Voice output is not supported here; read-back is shown on screen.";
    return getSpeechNotice(window.speechSynthesis.getVoices(), lang);
  },
  listen(lang) {
    if (!this.isListenSupported()) {
      return Promise.reject(new VoiceError("not-supported", "Voice input is not supported in this browser."));
    }
    const Constructor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Constructor) return Promise.reject(new VoiceError("not-supported", "Voice input is not supported."));
    return new Promise((resolve, reject) => {
      const recognition = new Constructor();
      activeRecognition = recognition;
      recognition.lang = lang;
      recognition.continuous = true;
      recognition.interimResults = false;
      let finalText = "";
      recognition.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (event.results[i].isFinal) finalText += event.results[i][0].transcript;
        }
      };
      recognition.onerror = (event) => {
        const code = event.error as VoiceErrorCode;
        const messages: Record<string, string> = {
          "not-allowed": "Microphone permission denied.",
          "no-speech": "No speech heard.",
          network: "Speech recognition needs internet.",
          "audio-capture": "Microphone could not be accessed.",
        };
        activeRecognition = null;
        reject(new VoiceError(code, messages[event.error] || "Could not hear your voice."));
      };
      recognition.onend = () => {
        activeRecognition = null;
        if (finalText.trim()) resolve(finalText.trim());
        else reject(new VoiceError("no-speech", "No speech heard."));
      };
      try {
        window.speechSynthesis?.cancel();
        recognition.start();
      } catch {
        reject(new VoiceError("not-supported", "Could not start voice input."));
      }
    });
  },
  stopListening() {
    activeRecognition?.stop();
  },
  speak(text, lang) {
    if (!this.isSpeakSupported()) return Promise.resolve();
    window.speechSynthesis.cancel();
    return new Promise((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices();
      const preferred = selectSpeechVoice(voices, lang);
      if (preferred) {
        utterance.voice = preferred;
        utterance.lang = preferred.lang;
      } else {
        utterance.lang = lang;
      }
      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();
      window.speechSynthesis.speak(utterance);
    });
  },
  cancelSpeech() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  },
};

export function getVoiceProvider(): VoiceProvider {
  if (!voiceProvider) {
    void getVoiceProviderCapabilities();
    voiceProvider = {
      isListenSupported() {
        return browserVoiceProvider.isListenSupported()
          || Boolean(resolvedCapabilities?.stt && sarvamVoiceProvider.isListenSupported());
      },
      isSpeakSupported() {
        return browserVoiceProvider.isSpeakSupported()
          || Boolean(resolvedCapabilities?.tts && sarvamVoiceProvider.isSpeakSupported());
      },
      getSpeakNotice(lang) {
        if (!this.isSpeakSupported()) return browserVoiceProvider.getSpeakNotice(lang);
        return resolvedCapabilities?.tts
          ? null
          : browserVoiceProvider.getSpeakNotice(lang);
      },
      async listen(lang) {
        const capabilities = await getVoiceProviderCapabilities();
        if (capabilities.stt && sarvamVoiceProvider.isListenSupported()) {
          updateVoiceProvider("Sarvam voice");
          try {
            return await sarvamVoiceProvider.listen(lang);
          } catch {
            notifyFallback();
            return browserVoiceProvider.listen(lang);
          }
        }
        updateVoiceProvider("Browser voice");
        return browserVoiceProvider.listen(lang);
      },
      speak(text, lang) {
        return speakWithFallback(text, text, lang);
      },
      stopListening() {
        sarvamVoiceProvider.stopListening();
        browserVoiceProvider.stopListening();
      },
      cancelSpeech() {
        speechGeneration += 1;
        sarvamVoiceProvider.cancelSpeech();
        browserVoiceProvider.cancelSpeech();
      },
    };
  }
  return voiceProvider;
}
