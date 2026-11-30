import { describe, expect, it } from "vitest";
import type { MonthlyClaimSummary } from "../../claims";
import { buildClaimSpeech, buildEarningsPresentation, buildEarningsSpeech } from "../speech";

function summary(overrides: Partial<MonthlyClaimSummary> = {}): MonthlyClaimSummary {
  return {
    year: 2026,
    month: 4,
    totalVisits: 3,
    eligibleVisits: 2,
    ineligibleVisits: 1,
    estimatedAmount: 200,
    lines: [],
    disclaimer: "Illustrative rates for this prototype. Not official.",
    ...overrides,
  };
}

describe("spoken monthly summaries", () => {
  it("inserts earnings amounts and adds the incomplete sentence only when needed", () => {
    expect(buildEarningsSpeech(summary())).toBe(
      "Is mahine 2 visit ginti mein hain. Andaaz se 200 rupaye bante hain. Yeh sirf andaaza hai. 1 visit mein jaankari adhoori hai.",
    );
    expect(buildEarningsSpeech(summary({ ineligibleVisits: 0 }))).toBe(
      "Is mahine 2 visit ginti mein hain. Andaaz se 200 rupaye bante hain. Yeh sirf andaaza hai.",
    );
  });

  it("keeps the earnings card summary and spoken counts tied to the same summary", () => {
    const monthlySummary = summary({
      totalVisits: 3,
      eligibleVisits: 3,
      ineligibleVisits: 0,
      estimatedAmount: 300,
    });
    const presentation = buildEarningsPresentation(monthlySummary);

    expect(presentation.summary).toBe(monthlySummary);
    expect(presentation.summary.eligibleVisits).toBe(3);
    expect(presentation.summary.ineligibleVisits).toBe(0);
    expect(presentation.speech).toBe(
      "Is mahine 3 visit ginti mein hain. Andaaz se 300 rupaye bante hain. Yeh sirf andaaza hai.",
    );
  });

  it("speaks the claim summary and the empty-month message", () => {
    expect(buildClaimSpeech(summary())).toBe(
      "Claim summary taiyaar hai. 2 visit, andaaz se 200 rupaye. 1 visit adhoori hain.",
    );
    expect(buildClaimSpeech(summary({ totalVisits: 0, eligibleVisits: 0, ineligibleVisits: 0, estimatedAmount: 0 })))
      .toBe("Is mahine abhi koi visit record nahi hui.");
  });
});
