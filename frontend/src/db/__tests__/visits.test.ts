import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import type { SavedVisit } from "../../types";
import { deleteVisit, getUnsynced, listVisits, markSynced, saveVisit } from "../visits";

function saved(overrides: Partial<SavedVisit> = {}): SavedVisit {
  return {
    id: crypto.randomUUID(),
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
    ...overrides,
  };
}

describe("IndexedDB visit storage", () => {
  it("refuses save without confirmation", async () => {
    await expect(saveVisit(saved({ confirmedAt: "" }))).rejects.toThrow();
  });
  it("saves and lists newest first", async () => {
    const old = saved({ confirmedAt: "2026-11-28T09:00:00.000Z" });
    const newVisit = saved({ confirmedAt: "2026-11-28T11:00:00.000Z" });
    await saveVisit(old);
    await saveVisit(newVisit);
    const visits = await listVisits();
    expect(visits[0].id).toBe(newVisit.id);
  });
  it("gets unsynced and marks synced", async () => {
    const visit = saved();
    await saveVisit(visit);
    expect((await getUnsynced()).some((item) => item.id === visit.id)).toBe(true);
    await markSynced(visit.id);
    expect((await getUnsynced()).some((item) => item.id === visit.id)).toBe(false);
  });
  it("deletes a visit", async () => {
    const visit = saved();
    await saveVisit(visit);
    await deleteVisit(visit.id);
    expect((await listVisits()).some((item) => item.id === visit.id)).toBe(false);
  });
});
