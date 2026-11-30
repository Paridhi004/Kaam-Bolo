import { describe, expect, it } from "vitest";
import type { SavedVisit } from "../../types";
import { filterVisits } from "../filter";

function visit(id: string, overrides: Partial<SavedVisit> = {}): SavedVisit {
  return {
    id, visitType: "anc", patientName: "Sunita", pregnancyMonth: 7, bpSystolic: 120, bpDiastolic: 80, medicines: ["iron"],
    nextVisit: "2026-12-12", flags: [], rawTranscript: "Sunita saat mahine", transcripts: [], parseSource: "rules",
    confirmedAt: "2026-11-20T10:00:00.000Z", createdAt: "2026-11-20T10:00:00.000Z", synced: true, ...overrides,
  };
}

const visits = [
  visit("a"),
  visit("b", { patientName: "Rekha", medicines: ["calcium"], synced: false }),
  visit("c", { patientName: "Pooja", flags: ["bp_high_pregnancy"], syncError: "bad" }),
  visit("d", { patientName: "Kiran", bpSystolic: null, bpDiastolic: null, isDemo: true, synced: false }),
];

describe("visit search and filters", () => {
  it("searches name, medicines and transcript", () => {
    expect(filterVisits(visits, "rek", "all").map((v) => v.id)).toEqual(["b"]);
    expect(filterVisits(visits, "CALCIUM", "all").map((v) => v.id)).toEqual(["b"]);
    expect(filterVisits(visits, "saat", "all")).toHaveLength(4);
  });
  it("filters by status", () => {
    expect(filterVisits(visits, "", "waiting").map((v) => v.id)).toEqual(["b"]);
    expect(filterVisits(visits, "", "needs-attention").map((v) => v.id)).toEqual(["c"]);
    expect(filterVisits(visits, "", "flagged").map((v) => v.id)).toEqual(["c"]);
    expect(filterVisits(visits, "", "incomplete").map((v) => v.id)).toEqual(["d"]);
  });
});
