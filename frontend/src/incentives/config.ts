import incentiveText from "./incentives.json?raw";

export interface IncentiveActivity {
  label: string;
  amount: number;
  requiredFields: string[];
}

export interface IncentiveConfig {
  currency: string;
  disclaimer: string;
  activities: Record<string, IncentiveActivity>;
  rules: {
    oneClaimPerPatientPerDay: boolean;
  };
}

export interface IncentiveConfigLoad {
  config: IncentiveConfig;
  warning: string | null;
}

export const defaultIncentiveConfig: IncentiveConfig = {
  currency: "INR",
  disclaimer: "Illustrative rates for this prototype. Not official.",
  activities: {
    anc_checkup: {
      label: "ANC checkup recorded",
      amount: 100,
      requiredFields: ["patientName", "pregnancyMonth", "bpSystolic", "bpDiastolic"],
    },
  },
  rules: { oneClaimPerPatientPerDay: true },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateConfig(value: unknown): IncentiveConfig | null {
  if (!isRecord(value) || typeof value.currency !== "string" || !/^[A-Z]{3}$/.test(value.currency)) return null;
  if (typeof value.disclaimer !== "string" || !value.disclaimer.trim()) return null;
  if (!isRecord(value.activities) || Object.keys(value.activities).length === 0) return null;
  if (!isRecord(value.rules) || typeof value.rules.oneClaimPerPatientPerDay !== "boolean") return null;

  const activities: Record<string, IncentiveActivity> = {};
  for (const [activityId, rawActivity] of Object.entries(value.activities)) {
    if (!activityId.trim() || !isRecord(rawActivity)) return null;
    if (typeof rawActivity.label !== "string" || !rawActivity.label.trim()) return null;
    if (typeof rawActivity.amount !== "number" || !Number.isFinite(rawActivity.amount) || rawActivity.amount < 0) return null;
    if (!Array.isArray(rawActivity.requiredFields) || rawActivity.requiredFields.length === 0) return null;
    if (!rawActivity.requiredFields.every((field) => typeof field === "string" && field.trim())) return null;
    activities[activityId] = {
      label: rawActivity.label,
      amount: rawActivity.amount,
      requiredFields: [...rawActivity.requiredFields],
    };
  }

  return {
    currency: value.currency,
    disclaimer: value.disclaimer,
    activities,
    rules: { oneClaimPerPatientPerDay: value.rules.oneClaimPerPatientPerDay },
  };
}

export function loadIncentiveConfig(raw: string): IncentiveConfigLoad {
  try {
    const config = validateConfig(JSON.parse(raw) as unknown);
    if (config) return { config, warning: null };
  } catch {
    // Invalid configuration falls back to safe illustrative rates.
  }
  return {
    config: defaultIncentiveConfig,
    warning: "Incentive rates are invalid; built-in illustrative defaults are being used.",
  };
}

const loadedConfig = loadIncentiveConfig(incentiveText);
export const incentiveConfig = loadedConfig.config;
export const incentiveConfigWarning = loadedConfig.warning;
