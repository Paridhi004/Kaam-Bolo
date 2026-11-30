import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { getUnsynced, listVisits, saveVisit } from "../../db";
import { buildMonthlySummary } from "../../claims";
import { incentiveConfig } from "../../incentives/config";
import type { SavedVisit } from "../../types";
import { clearDemoData, loadDemoData } from "../demoData";

function realVisit(): SavedVisit {
  return {
    id: "real-visit",
    visitType: "anc",
    patientName: "Real test record",
    pregnancyMonth: 7,
    bpSystolic: 120,
    bpDiastolic: 80,
    medicines: ["iron"],
    nextVisit: null,
    flags: [],
    rawTranscript: "Test only",
    transcripts: ["Test only"],
    parseSource: "rules",
    confirmedAt: "2026-04-15T10:00:00.000Z",
    createdAt: "2026-04-15T10:00:00.000Z",
    synced: false,
  };
}

describe("demo visits", () => {
  it("loads eight current-month records with six eligible and excludes them from sync", async () => {
    const now = new Date(2026, 3, 10, 12);
    const demos = await loadDemoData(now);
    const summary = buildMonthlySummary(demos, incentiveConfig, now.getFullYear(), now.getMonth() + 1);
    expect(demos).toHaveLength(8);
    expect(demos.every((visit) => visit.isDemo && visit.confirmedAt)).toBe(true);
    expect(summary.eligibleVisits).toBe(6);
    expect(summary.ineligibleVisits).toBe(2);
    expect((await getUnsynced()).some((visit) => visit.isDemo)).toBe(false);
  });

  it("clears only demo visits and leaves real local records intact", async () => {
    await saveVisit(realVisit());
    await loadDemoData(new Date(2026, 3, 10, 12));
    expect(await clearDemoData()).toBe(8);
    const remaining = await listVisits();
    expect(remaining.map((visit) => visit.id)).toContain("real-visit");
    expect(remaining.some((visit) => visit.isDemo)).toBe(false);
  });
});
