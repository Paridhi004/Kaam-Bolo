import { afterEach, describe, expect, it, vi } from "vitest";

type SpeechResultEvent = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};

class MockRecognition {
  lang = "";
  continuous = false;
  interimResults = false;
  onresult: ((event: SpeechResultEvent) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  onstart: (() => void) | null = null;

  start(): void {
    this.onresult?.({
      resultIndex: 0,
      results: [{ isFinal: true, 0: { transcript: "browser transcript" } }],
    });
    this.onend?.();
  }

  stop(): void {}
  abort(): void {}
}

class MockMediaRecorder {
  static isTypeSupported(type: string): boolean {
    return type === "audio/webm;codecs=opus";
  }

  state = "inactive";
  ondataavailable: ((event: BlobEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onstop: (() => void) | null = null;
  private readonly mimeType: string;

  constructor(_stream: MediaStream, options: MediaRecorderOptions) {
    this.mimeType = options.mimeType ?? "audio/webm";
  }

  start(): void {
    this.state = "recording";
  }

  stop(): void {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["audio"], { type: this.mimeType }) } as BlobEvent);
    this.onstop?.();
  }
}

class MockUtterance {
  lang = "";
  voice: SpeechSynthesisVoice | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  readonly text: string;

  constructor(text: string) {
    this.text = text;
  }
}

class MockAudio {
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(_source: string) {}
  play(): Promise<void> {
    return Promise.resolve();
  }
  pause(): void {}
  removeAttribute(): void {}
  load(): void {}
}

function installBrowserGlobals(): {
  spoken: MockUtterance[];
  tracksStopped: ReturnType<typeof vi.fn>;
  recorderStarted: () => boolean;
} {
  const spoken: MockUtterance[] = [];
  const tracksStopped = vi.fn();
  const stream = { getTracks: () => [{ stop: tracksStopped }] };
  let recorder: MockMediaRecorder | null = null;
  const speechSynthesis = {
    cancel: vi.fn(),
    getVoices: () => [],
    speak: (utterance: MockUtterance) => {
      spoken.push(utterance);
      utterance.onend?.();
    },
  };
  vi.stubGlobal("window", {
    SpeechRecognition: MockRecognition,
    speechSynthesis,
    dispatchEvent: vi.fn(),
  });
  vi.stubGlobal("SpeechSynthesisUtterance", MockUtterance);
  vi.stubGlobal("Audio", MockAudio);
  vi.stubGlobal("navigator", {
    mediaDevices: {
      getUserMedia: vi.fn(async () => stream),
    },
  });
  vi.stubGlobal("MediaRecorder", class extends MockMediaRecorder {
    constructor(recordingStream: MediaStream, options: MediaRecorderOptions) {
      super(recordingStream, options);
      recorder = this;
    }
  });
  return {
    spoken,
    tracksStopped,
    recorderStarted: () => recorder !== null,
  };
}

function jsonResponse(payload: object, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetModules();
});

describe("composite voice provider", () => {
  it("uses browser voice when capabilities are disabled", async () => {
    const browser = installBrowserGlobals();
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ stt: false, tts: false }));
    vi.stubGlobal("fetch", fetchMock);
    const { getVoiceProvider } = await import("../voiceProvider");

    await expect(getVoiceProvider().listen("hi-IN")).resolves.toBe("browser transcript");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(browser.tracksStopped).not.toHaveBeenCalled();
  });

  it("falls back to browser recognition when Sarvam STT fails and releases the mic", async () => {
    const browser = installBrowserGlobals();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ stt: true, tts: false }))
      .mockResolvedValueOnce(new Response("", { status: 502 }));
    vi.stubGlobal("fetch", fetchMock);
    const { getVoiceProvider } = await import("../voiceProvider");
    const provider = getVoiceProvider();
    const pending = provider.listen("hi-IN");

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(browser.recorderStarted()).toBe(true));
    provider.stopListening();
    await expect(pending).resolves.toBe("browser transcript");
    expect(browser.tracksStopped).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("falls back to browser speech when Sarvam TTS fails", async () => {
    const browser = installBrowserGlobals();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ stt: false, tts: true }))
      .mockResolvedValueOnce(new Response("", { status: 502 }));
    vi.stubGlobal("fetch", fetchMock);
    const { speakWithFallbackText } = await import("../voiceProvider");

    await expect(speakWithFallbackText("देवनागरी", "Roman Hinglish", "hi-IN")).resolves.toBeUndefined();
    expect(browser.spoken).toHaveLength(1);
    expect(browser.spoken[0].text).toBe("Roman Hinglish");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
