import type { VoiceProvider } from "./voiceProvider";

type Language = "hi-IN" | "en-IN";

interface CaptureSession {
  recorder: MediaRecorder;
  chunks: Blob[];
  timeout: number;
}

function apiBaseUrl(): string {
  return (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "");
}

function supportedMimeType(): string | null {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return null;
  }
  return [
    "audio/webm;codecs=opus",
    "audio/mp4",
    "audio/webm",
    "audio/ogg;codecs=opus",
  ].find((type) => MediaRecorder.isTypeSupported(type)) ?? null;
}

function releaseTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

export function createSarvamVoiceProvider(): VoiceProvider {
  let capture: CaptureSession | null = null;
  let stopRequested = false;
  let speechController: AbortController | null = null;
  let activeAudio: HTMLAudioElement | null = null;
  let finishSpeech: (() => void) | null = null;
  let audioObjectUrl: string | null = null;

  function stopRecording(): void {
    stopRequested = true;
    if (!capture) return;
    globalThis.clearTimeout(capture.timeout);
    if (capture.recorder.state !== "inactive") capture.recorder.stop();
  }

  function clearSpeech(): void {
    if (speechController) speechController.abort();
    speechController = null;
    if (activeAudio) {
      activeAudio.onended = null;
      activeAudio.onerror = null;
      activeAudio.pause();
      activeAudio.removeAttribute("src");
      activeAudio.load();
    }
    activeAudio = null;
    if (audioObjectUrl) URL.revokeObjectURL(audioObjectUrl);
    audioObjectUrl = null;
    finishSpeech?.();
    finishSpeech = null;
  }

  async function uploadAudio(audio: Blob, language: Language): Promise<string> {
    const form = new FormData();
    form.append("audio", audio, "recording");
    form.append("language", language);
    const controller = new AbortController();
    const timeout = globalThis.setTimeout(() => controller.abort(), 8_000);
    try {
      const response = await fetch(`${apiBaseUrl()}/voice/stt`, {
        method: "POST",
        body: form,
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("Sarvam speech recognition failed.");
      const body: unknown = await response.json();
      if (typeof body !== "object" || body === null || !("transcript" in body)
        || typeof body.transcript !== "string" || !body.transcript.trim()) {
        throw new Error("Sarvam returned an invalid transcript.");
      }
      return body.transcript.trim();
    } finally {
      globalThis.clearTimeout(timeout);
    }
  }

  return {
    isListenSupported() {
      return typeof navigator !== "undefined"
        && Boolean(navigator.mediaDevices?.getUserMedia)
        && supportedMimeType() !== null;
    },
    isSpeakSupported() {
      return typeof Audio !== "undefined" && typeof URL.createObjectURL === "function";
    },
    getSpeakNotice() {
      return null;
    },
    listen(language: Language) {
      if (!this.isListenSupported()) {
        return Promise.reject(new Error("Sarvam recording is not supported in this browser."));
      }
      if (capture) return Promise.reject(new Error("A recording is already in progress."));

      stopRequested = false;
      return new Promise<string>((resolve, reject) => {
        void navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
          if (stopRequested) {
            releaseTracks(stream);
            reject(new Error("Recording was stopped."));
            return;
          }

          const mimeType = supportedMimeType();
          if (!mimeType) {
            releaseTracks(stream);
            reject(new Error("No supported recording format is available."));
            return;
          }

          let recorder: MediaRecorder;
          try {
            recorder = new MediaRecorder(stream, { mimeType });
          } catch (error) {
            releaseTracks(stream);
            reject(error instanceof Error ? error : new Error("Could not start recording."));
            return;
          }

          const session: CaptureSession = {
            recorder,
            chunks: [],
            timeout: 0,
          };
          capture = session;
          let recordingFinished = false;
          recorder.ondataavailable = (event: BlobEvent) => {
            if (event.data.size) session.chunks.push(event.data);
          };
          recorder.onerror = () => {
            if (recordingFinished) return;
            recordingFinished = true;
            if (capture === session) capture = null;
            globalThis.clearTimeout(session.timeout);
            releaseTracks(stream);
            reject(new Error("Could not record audio."));
          };
          recorder.onstop = () => {
            if (recordingFinished) return;
            recordingFinished = true;
            if (capture === session) capture = null;
            globalThis.clearTimeout(session.timeout);
            releaseTracks(stream);
            const audio = new Blob(session.chunks, { type: mimeType });
            if (!audio.size) {
              reject(new Error("No audio was recorded."));
              return;
            }
            void uploadAudio(audio, language).then(resolve, reject);
          };

          try {
            recorder.start();
            session.timeout = globalThis.setTimeout(stopRecording, 25_000);
            if (stopRequested) stopRecording();
          } catch (error) {
            capture = null;
            globalThis.clearTimeout(session.timeout);
            releaseTracks(stream);
            reject(error instanceof Error ? error : new Error("Could not start recording."));
          }
        }).catch((error: unknown) => {
          reject(error instanceof Error ? error : new Error("Could not access the microphone."));
        });
      });
    },
    stopListening() {
      stopRecording();
    },
    async speak(text, language) {
      if (!this.isSpeakSupported()) throw new Error("Sarvam audio playback is not supported.");
      clearSpeech();
      const controller = new AbortController();
      speechController = controller;
      const timeout = globalThis.setTimeout(() => controller.abort(), 6_000);
      try {
        const response = await fetch(`${apiBaseUrl()}/voice/tts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, language }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Sarvam speech synthesis failed.");
        const audioBlob = await response.blob();
        if (!audioBlob.size) throw new Error("Sarvam returned empty audio.");
        audioObjectUrl = URL.createObjectURL(audioBlob);
        const audio = new Audio(audioObjectUrl);
        activeAudio = audio;
        await new Promise<void>((resolve, reject) => {
          finishSpeech = resolve;
          audio.onended = () => resolve();
          audio.onerror = () => reject(new Error("Could not play Sarvam audio."));
          void audio.play().catch(() => reject(new Error("Could not play Sarvam audio.")));
        });
      } finally {
        globalThis.clearTimeout(timeout);
        if (speechController === controller) speechController = null;
        if (activeAudio) {
          activeAudio.onended = null;
          activeAudio.onerror = null;
          activeAudio.pause();
          activeAudio = null;
        }
        finishSpeech = null;
        if (audioObjectUrl) URL.revokeObjectURL(audioObjectUrl);
        audioObjectUrl = null;
      }
    },
    cancelSpeech() {
      clearSpeech();
    },
  };
}

export const sarvamVoiceProvider = createSarvamVoiceProvider();
