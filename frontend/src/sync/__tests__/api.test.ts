import { afterEach, describe, expect, it, vi } from "vitest";
import { checkHealth } from "../api";

describe("sync API client", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("reports an unreachable server when a request times out", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn((_input: RequestInfo | URL, init?: RequestInit) => (
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      })
    )));

    const health = checkHealth();
    await vi.advanceTimersByTimeAsync(8001);
    await expect(health).resolves.toBe(false);
  });
});
