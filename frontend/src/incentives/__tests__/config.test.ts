import { describe, expect, it } from "vitest";
import {
  defaultIncentiveConfig,
  incentiveConfig,
  incentiveConfigWarning,
  loadIncentiveConfig,
} from "../config";

describe("incentive config", () => {
  it("loads the illustrative JSON config", () => {
    expect(incentiveConfig.activities.anc_checkup.amount).toBe(100);
    expect(incentiveConfigWarning).toBeNull();
  });

  it("falls back to safe defaults for invalid JSON or invalid fields", () => {
    const malformed = loadIncentiveConfig("{broken");
    const invalid = loadIncentiveConfig(JSON.stringify({ currency: "INR", activities: {} }));
    expect(malformed.config).toEqual(defaultIncentiveConfig);
    expect(invalid.config).toEqual(defaultIncentiveConfig);
    expect(malformed.warning).toMatch(/defaults/);
    expect(invalid.warning).toMatch(/defaults/);
  });
});
