import { describe, expect, it } from "vitest";
import type { MonthlyClaimSummary } from "../calculations";
import type { SavedVisit } from "../../types";
import { buildClaimCsv } from "../csv";

const visit: SavedVisit = {
  id: "visit-1",
  visitType: "anc",
  patientName: 'सीता, "देवी"',
  pregnancyMonth: 7,
  bpSystolic: 130,
  bpDiastolic: 90,
  medicines: ["iron", "calcium"],
  nextVisit: "2026-04-20",
  flags: [],
  rawTranscript: "",
  transcripts: [],
  parseSource: "rules",
  confirmedAt: new Date(2026, 3, 10, 10).toISOString(),
  createdAt: new Date(2026, 3, 10, 10).toISOString(),
  synced: false,
};

const summary: MonthlyClaimSummary = {
  year: 2026,
  month: 4,
  totalVisits: 1,
  eligibleVisits: 1,
  ineligibleVisits: 0,
  estimatedAmount: 100,
  lines: [{
    visitId: visit.id,
    patientName: visit.patientName,
    confirmedAt: visit.confirmedAt,
    eligible: true,
    amount: 100,
    reasons: [],
  }],
  disclaimer: "Illustrative rates, not official.",
};

describe("claim CSV", () => {
  it("includes disclaimer and headers, escaping commas, quotes, and Devanagari text", () => {
    const csv = buildClaimCsv(summary, [visit]);
    expect(csv).toContain('Disclaimer,"Illustrative rates, not official."');
    expect(csv).toContain("Date,Patient,Pregnancy month,BP,Medicines,Next visit,Eligible,Amount (INR),Reasons");
    expect(csv).toContain('"सीता, ""देवी"""');
    expect(csv).toContain("iron; calcium");
    expect(csv).toContain("Yes,100,");
  });
});
