import type { SavedVisit } from "../types";
import type { IncentiveConfig } from "../incentives/config";

export interface VisitEvaluation {
  eligible: boolean;
  activity: string | null;
  amount: number;
  reasons: string[];
}

export interface MonthlyClaimLine {
  visitId: string;
  patientName: string;
  confirmedAt: string;
  eligible: boolean;
  amount: number;
  reasons: string[];
}

export interface MonthlyClaimSummary {
  year: number;
  month: number;
  totalVisits: number;
  eligibleVisits: number;
  ineligibleVisits: number;
  estimatedAmount: number;
  lines: MonthlyClaimLine[];
  disclaimer: string;
}

function isPresent(value: unknown): boolean {
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return value !== null && value !== undefined;
}

function reasonForField(field: string): string {
  const knownReasons: Record<string, string> = {
    patientName: "Patient name missing",
    pregnancyMonth: "Month missing",
    bpSystolic: "BP missing",
    bpDiastolic: "BP missing",
  };
  if (knownReasons[field]) return knownReasons[field];
  const label = field.replace(/([A-Z])/g, " $1").trim();
  return `${label.charAt(0).toUpperCase()}${label.slice(1)} missing`;
}

function hasVisitField(visit: SavedVisit, field: string): field is keyof SavedVisit {
  return Object.prototype.hasOwnProperty.call(visit, field);
}

function evaluateActivity(
  visit: SavedVisit,
  requiredFields: string[],
): string[] {
  const reasons = new Set<string>();
  if (!visit.confirmedAt?.trim()) reasons.add("Visit not confirmed");
  for (const field of requiredFields) {
    const value = hasVisitField(visit, field) ? visit[field] : undefined;
    if (!isPresent(value)) reasons.add(reasonForField(field));
  }
  return [...reasons];
}

export function evaluateVisit(visit: SavedVisit, config: IncentiveConfig): VisitEvaluation {
  const activities = Object.entries(config.activities);
  if (activities.length === 0) {
    return { eligible: false, activity: null, amount: 0, reasons: ["No incentive activity configured"] };
  }

  const evaluations = activities.map(([activityId, activity]) => ({
    activityId,
    amount: activity.amount,
    reasons: evaluateActivity(visit, activity.requiredFields),
  }));
  const eligible = evaluations.find((evaluation) => evaluation.reasons.length === 0);
  if (eligible) {
    return {
      eligible: true,
      activity: eligible.activityId,
      amount: eligible.amount,
      reasons: [],
    };
  }
  const bestMatch = evaluations.reduce((best, current) => (
    current.reasons.length < best.reasons.length ? current : best
  ));
  return {
    eligible: false,
    activity: bestMatch.activityId,
    amount: 0,
    reasons: bestMatch.reasons,
  };
}

function validDate(value: string): Date | null {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp) : null;
}

export function buildMonthlySummary(
  visits: SavedVisit[],
  config: IncentiveConfig,
  year: number,
  month: number,
): MonthlyClaimSummary {
  const emptySummary: MonthlyClaimSummary = {
    year,
    month,
    totalVisits: 0,
    eligibleVisits: 0,
    ineligibleVisits: 0,
    estimatedAmount: 0,
    lines: [],
    disclaimer: config.disclaimer,
  };
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return emptySummary;

  const start = new Date(year, month - 1, 1);
  const end = new Date(year, month, 1);
  const confirmedInMonth = visits
    .map((visit, index) => ({ visit, index, date: validDate(visit.confirmedAt) }))
    .filter(({ visit, date }) => Boolean(visit.confirmedAt?.trim() && date && date >= start && date < end))
    .sort((left, right) => (
      (left.date?.getTime() ?? 0) - (right.date?.getTime() ?? 0) || left.index - right.index
    ));

  const seenPatientDays = new Set<string>();
  const lines = confirmedInMonth.map(({ visit, date }) => {
    const evaluation = evaluateVisit(visit, config);
    const patientName = visit.patientName.trim().toLowerCase();
    const patientDay = `${patientName}|${date?.getFullYear()}-${date?.getMonth()}-${date?.getDate()}`;
    const isDuplicate = config.rules.oneClaimPerPatientPerDay && seenPatientDays.has(patientDay);
    if (config.rules.oneClaimPerPatientPerDay) seenPatientDays.add(patientDay);

    const reasons = [...evaluation.reasons];
    if (isDuplicate && !reasons.includes("Same patient, same day")) {
      reasons.push("Same patient, same day");
    }
    const eligible = evaluation.eligible && !isDuplicate;
    return {
      visitId: visit.id,
      patientName: visit.patientName,
      confirmedAt: visit.confirmedAt,
      eligible,
      amount: eligible ? evaluation.amount : 0,
      reasons,
    };
  });
  const eligibleVisits = lines.filter((line) => line.eligible).length;
  const estimatedAmount = lines.reduce((total, line) => total + line.amount, 0);

  return {
    year,
    month,
    totalVisits: lines.length,
    eligibleVisits,
    ineligibleVisits: lines.length - eligibleVisits,
    estimatedAmount,
    lines,
    disclaimer: config.disclaimer,
  };
}
