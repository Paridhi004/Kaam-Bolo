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
  return browserVoiceProvider;
}
