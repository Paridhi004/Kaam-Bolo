import { describe, expect, it } from "vitest";
import type { SavedVisit } from "../../types";
import { incentiveConfig } from "../../incentives/config";
import { buildMonthlySummary, evaluateVisit } from "../calculations";

function makeVisit(id: string, overrides: Partial<SavedVisit> = {}): SavedVisit {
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
    confirmedAt: "2026-04-15T10:00:00.000Z",
    createdAt: "2026-04-15T10:00:00.000Z",
    synced: false,
    ...overrides,
  };
}

describe("evaluateVisit", () => {
  it("uses configured activity amount for a complete confirmed visit", () => {
    expect(evaluateVisit(makeVisit("complete"), incentiveConfig)).toEqual({
      eligible: true,
      activity: "anc_checkup",
      amount: 100,
      reasons: [],
    });
  });

  it.each([
    [{ patientName: " " }, "Patient name missing"],
    [{ pregnancyMonth: null }, "Month missing"],
    [{ bpSystolic: null, bpDiastolic: null }, "BP missing"],
    [{ bpSystolic: null }, "BP missing"],
    [{ bpDiastolic: null }, "BP missing"],
    [{ confirmedAt: "" }, "Visit not confirmed"],
  ] as Array<[Partial<SavedVisit>, string]>)("reports a missing requirement", (overrides, reason) => {
    const result = evaluateVisit(makeVisit("incomplete", overrides), incentiveConfig);
    expect(result.eligible).toBe(false);
    expect(result.reasons).toContain(reason);
  });

  it("does not block unusual-value flags when required values are present", () => {
    const result = evaluateVisit(
      makeVisit("flagged", { flags: ["bp_unusual", "month_out_of_range"] }),
      incentiveConfig,
    );
    expect(result.eligible).toBe(true);
  });

  it("returns no activity when configuration has no activities", () => {
    const config = { ...incentiveConfig, activities: {} };
    expect(evaluateVisit(makeVisit("none"), config).activity).toBeNull();
  });
});

describe("buildMonthlySummary", () => {
  it("applies same-patient same-day rule case-insensitively but allows different days", () => {
    const summary = buildMonthlySummary([
      makeVisit("first", { confirmedAt: "2026-04-15T09:00:00.000Z" }),
      makeVisit("duplicate", {
        patientName: "sUnItA",
        confirmedAt: "2026-04-15T11:00:00.000Z",
      }),
      makeVisit("next-day", { confirmedAt: "2026-04-16T09:00:00.000Z" }),
    ], incentiveConfig, 2026, 4);
    expect(summary.eligibleVisits).toBe(2);
    expect(summary.lines[1].reasons).toContain("Same patient, same day");
  });

  it("filters months, sorts oldest first, and calculates summary amounts", () => {
    const summary = buildMonthlySummary([
      makeVisit("later", { confirmedAt: "2026-04-20T10:00:00.000Z" }),
      makeVisit("other-month", { confirmedAt: "2026-05-01T10:00:00.000Z" }),
      makeVisit("earlier", { confirmedAt: "2026-04-02T10:00:00.000Z" }),
      makeVisit("missing-bp", {
        id: "missing-bp",
        bpSystolic: null,
        bpDiastolic: null,
        confirmedAt: "2026-04-10T10:00:00.000Z",
      }),
    ], incentiveConfig, 2026, 4);
    expect(summary).toMatchObject({
      totalVisits: 3,
      eligibleVisits: 2,
      ineligibleVisits: 1,
      estimatedAmount: 200,
    });
    expect(summary.lines.map((line) => line.visitId)).toEqual(["earlier", "missing-bp", "later"]);
  });

  it("uses local month boundaries at 23:59 and 00:00", () => {
    const lastMinute = new Date(2026, 3, 30, 23, 59).toISOString();
    const nextMonth = new Date(2026, 4, 1, 0, 0).toISOString();
    const summary = buildMonthlySummary([
      makeVisit("last-minute", { confirmedAt: lastMinute }),
      makeVisit("next-month", { confirmedAt: nextMonth }),
    ], incentiveConfig, 2026, 4);
    expect(summary.lines.map((line) => line.visitId)).toEqual(["last-minute"]);
  });

  it("returns zero totals for an empty month and excludes unconfirmed records", () => {
    const summary = buildMonthlySummary([
      makeVisit("unconfirmed", { confirmedAt: "" }),
    ], incentiveConfig, 2026, 4);
    expect(summary).toMatchObject({
      totalVisits: 0,
      eligibleVisits: 0,
      ineligibleVisits: 0,
      estimatedAmount: 0,
      lines: [],
    });
  });

  it("uses the activity amount from the config", () => {
    const config = {
      ...incentiveConfig,
      activities: {
        anc_checkup: { ...incentiveConfig.activities.anc_checkup, amount: 275 },
      },
    };
    expect(buildMonthlySummary([makeVisit("configured")], config, 2026, 4).estimatedAmount).toBe(275);
  });
});
