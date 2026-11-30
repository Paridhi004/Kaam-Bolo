import { afterEach, describe, expect, it, vi } from "vitest";
import { createSarvamVoiceProvider } from "../sarvamVoiceProvider";

class MockMediaRecorder {
  static isTypeSupported(type: string): boolean {
    return type === "audio/webm;codecs=opus";
  }

  state = "inactive";
  ondataavailable: ((event: BlobEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onstop: (() => void) | null = null;
  stopCalls = 0;
  private readonly mimeType: string;

  constructor(_stream: MediaStream, options: MediaRecorderOptions) {
    this.mimeType = options.mimeType ?? "audio/webm";
    currentRecorder = this;
  }

  start(): void {
    this.state = "recording";
  }

  stop(): void {
    this.stopCalls += 1;
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["audio"], { type: this.mimeType }) } as BlobEvent);
    this.onstop?.();
  }
}

let currentRecorder: MockMediaRecorder | null = null;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  currentRecorder = null;
});

describe("Sarvam voice recorder", () => {
  it("stops at 25 seconds and releases microphone tracks", async () => {
    vi.useFakeTimers();
    const trackStop = vi.fn();
    const stream = { getTracks: () => [{ stop: trackStop }] };
    vi.stubGlobal("navigator", {
      mediaDevices: { getUserMedia: vi.fn(async () => stream) },
    });
    vi.stubGlobal("MediaRecorder", MockMediaRecorder);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ transcript: "आवाज" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ));
    const provider = createSarvamVoiceProvider();
    const transcription = provider.listen("hi-IN");

    await Promise.resolve();
    await Promise.resolve();
    expect(currentRecorder).not.toBeNull();
    await vi.advanceTimersByTimeAsync(25_000);

    await expect(transcription).resolves.toBe("आवाज");
    expect(currentRecorder?.stopCalls).toBe(1);
    expect(trackStop).toHaveBeenCalledTimes(1);
  });
});
