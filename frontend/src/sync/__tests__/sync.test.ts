import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SavedVisit } from "../../types";
import { getUnsynced, listVisits, markSyncError, retryRejected, saveVisit } from "../../db";
import { syncPending } from "../sync";

function visit(id: string): SavedVisit {
  return {
    id,
    visitType: "anc",
    patientName: "Sunita",
    pregnancyMonth: 7,
    bpSystolic: 130,
    bpDiastolic: 90,
    medicines: ["iron"],
    nextVisit: "2026-12-12",
    flags: [],
    rawTranscript: "Sunita saat mahine",
    transcripts: ["Sunita saat mahine"],
    parseSource: "rules",
    confirmedAt: "2026-11-28T10:00:00.000Z",
    createdAt: "2026-11-28T10:00:00.000Z",
    synced: false,
  };
}

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("offline visit sync", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    vi.stubGlobal("navigator", { onLine: true });
  });

  it("marks only visits explicitly accepted by the server as synced", async () => {
    const saved = visit("accepted-test");
    await saveVisit(saved);
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      return String(input).endsWith("/health")
        ? response({ status: "ok" })
        : response({ accepted: [saved.id, "not-in-batch"], rejected: [] });
    }));

    const result = await syncPending();
    const stored = (await listVisits()).find((item) => item.id === saved.id);
    expect(result).toMatchObject({ status: "synced", sent: 1, accepted: 1, rejected: 0 });
    expect(stored?.synced).toBe(true);
    expect(stored?.syncedAt).toBeTruthy();
  });

  it("leaves records unsynced when the server cannot be reached", async () => {
    const saved = visit("unreachable-test");
    await saveVisit(saved);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));

    const result = await syncPending();
    expect(result.status).toBe("server-unreachable");
    expect((await getUnsynced()).some((item) => item.id === saved.id)).toBe(true);
  });

  it("stores rejected reasons and retries them only on request", async () => {
    const acceptedVisit = visit("partial-accepted");
    const rejectedVisit = visit("partial-rejected");
    await saveVisit(acceptedVisit);
    await saveVisit(rejectedVisit);
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      return String(input).endsWith("/health")
        ? response({ status: "ok" })
        : response({
          accepted: [acceptedVisit.id],
          rejected: [{ id: rejectedVisit.id, reason: "Invalid visit." }],
        });
    }));

    const first = await syncPending();
    expect(first).toMatchObject({ status: "partial", accepted: 1, rejected: 1 });
    expect((await listVisits()).find((item) => item.id === rejectedVisit.id)?.syncError).toBe("Invalid visit.");
    expect((await getUnsynced()).some((item) => item.id === rejectedVisit.id)).toBe(false);

    await retryRejected();
    expect((await getUnsynced()).some((item) => item.id === rejectedVisit.id)).toBe(true);
  });

  it("makes no network request while offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect((await syncPending()).status).toBe("offline");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("allows only one concurrent network sync", async () => {
    await saveVisit(visit("concurrent-test"));
    let releaseHealth: (() => void) | undefined;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/health")) {
        await new Promise<void>((resolve) => {
          releaseHealth = resolve;
        });
        return response({ status: "ok" });
      }
      return response({ accepted: [], rejected: [] });
    });
    vi.stubGlobal("fetch", fetchMock);

    const firstSync = syncPending();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const second = await syncPending();
    expect(second.status).toBe("already-running");
    releaseHealth?.();
    expect((await firstSync).status).toBe("synced");
    expect(fetchMock.mock.calls.filter(([input]) => String(input).endsWith("/health"))).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("can clear a local sync error and make a visit eligible again", async () => {
    const saved = visit("retry-button-test");
    await saveVisit(saved);
    await markSyncError(saved.id, "Rejected.");
    await retryRejected();
    expect((await getUnsynced()).some((item) => item.id === saved.id)).toBe(true);
  });
});
