import type { SavedVisit } from "../types";
import { patientKey } from "../patients/patients";

export type FollowUpStatus = "overdue" | "today" | "tomorrow" | "upcoming";

export interface FollowUp {
  patientName: string;
  date: string;
  status: FollowUpStatus;
  daysAway: number;
  lastVisitId: string;
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function parseIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isFinite(date.getTime()) ? date : null;
}

/**
 * Follow-ups due from the latest confirmed visit of each patient.
 * Includes overdue ones from the last `overdueDays` days and upcoming ones within `aheadDays`.
 */
export function buildFollowUps(
  visits: SavedVisit[],
  today: Date = new Date(),
  { aheadDays = 14, overdueDays = 14 }: { aheadDays?: number; overdueDays?: number } = {},
): FollowUp[] {
  const latestByPatient = new Map<string, SavedVisit>();
  for (const visit of visits) {
    if (!visit.confirmedAt || !visit.patientName.trim()) continue;
    const key = patientKey(visit);
    const current = latestByPatient.get(key);
    if (!current || Date.parse(visit.confirmedAt) > Date.parse(current.confirmedAt)) {
      latestByPatient.set(key, visit);
    }
  }

  const todayStart = startOfDay(today);
  const dayMs = 24 * 60 * 60 * 1000;
  const followUps: FollowUp[] = [];
  for (const visit of latestByPatient.values()) {
    if (!visit.nextVisit) continue;
    const date = parseIsoDate(visit.nextVisit);
    if (!date) continue;
    const daysAway = Math.round((startOfDay(date) - todayStart) / dayMs);
    if (daysAway < -overdueDays || daysAway > aheadDays) continue;
    const status: FollowUpStatus = daysAway < 0 ? "overdue" : daysAway === 0 ? "today" : daysAway === 1 ? "tomorrow" : "upcoming";
    followUps.push({ patientName: visit.patientName, date: visit.nextVisit, status, daysAway, lastVisitId: visit.id });
  }
  return followUps.sort((left, right) => left.daysAway - right.daysAway || left.patientName.localeCompare(right.patientName));
}

export function followUpLabel(followUp: FollowUp): string {
  if (followUp.status === "overdue") {
    const days = Math.abs(followUp.daysAway);
    return `${days} din se baaki`;
  }
  if (followUp.status === "today") return "Aaj";
  if (followUp.status === "tomorrow") return "Kal";
  return `${followUp.daysAway} din mein`;
}
