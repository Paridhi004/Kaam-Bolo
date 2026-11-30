import type { SavedVisit } from "../types";

/** A patient as seen from her saved visits. */
export interface PatientSummary {
  patientId: string;
  patientName: string;
  visitCount: number;
  lastConfirmedAt: string;
  lastPregnancyMonth: number | null;
  nextVisit: string | null;
}

/** Stable key for a visit's patient. Older visits saved before patient IDs fall back to the name. */
export function patientKey(visit: Pick<SavedVisit, "patientId" | "patientName">): string {
  return visit.patientId?.trim() || `name:${normalizeName(visit.patientName)}`;
}

export function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function newPatientId(): string {
  return `patient-${crypto.randomUUID()}`;
}

export function listPatients(visits: SavedVisit[]): PatientSummary[] {
  const byKey = new Map<string, PatientSummary>();
  for (const visit of visits) {
    if (!visit.patientName.trim()) continue;
    const key = patientKey(visit);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        patientId: key,
        patientName: visit.patientName,
        visitCount: 1,
        lastConfirmedAt: visit.confirmedAt,
        lastPregnancyMonth: visit.pregnancyMonth,
        nextVisit: visit.nextVisit,
      });
      continue;
    }
    existing.visitCount += 1;
    if (visit.confirmedAt > existing.lastConfirmedAt) {
      existing.lastConfirmedAt = visit.confirmedAt;
      existing.lastPregnancyMonth = visit.pregnancyMonth;
      existing.nextVisit = visit.nextVisit;
      existing.patientName = visit.patientName;
    }
  }
  return [...byKey.values()].sort((left, right) => right.lastConfirmedAt.localeCompare(left.lastConfirmedAt));
}

/** Saved patients whose name matches the spoken name (case and spacing ignored). */
export function findPatientMatches(name: string | null, visits: SavedVisit[]): PatientSummary[] {
  if (!name?.trim()) return [];
  const wanted = normalizeName(name);
  return listPatients(visits).filter((patient) => normalizeName(patient.patientName) === wanted);
}

export type PatientResolution =
  | { kind: "new" }
  | { kind: "existing"; patient: PatientSummary }
  | { kind: "ambiguous"; choices: PatientSummary[] };

export function resolvePatient(name: string | null, visits: SavedVisit[]): PatientResolution {
  const matches = findPatientMatches(name, visits);
  if (matches.length === 0) return { kind: "new" };
  if (matches.length === 1) return { kind: "existing", patient: matches[0] };
  return { kind: "ambiguous", choices: matches };
}

const ordinalAnswers: Array<[RegExp, number]> = [
  [/\b(?:1|ek|pehli|pahli|pehla|first)\b|पहली|पहला|एक/, 0],
  [/\b(?:2|do|doosri|dusri|second)\b|दूसरी|दूसरा|दो/, 1],
  [/\b(?:3|teen|teesri|third)\b|तीसरी|तीन/, 2],
  [/\b(?:4|char|chauthi|fourth)\b|चौथी|चार/, 3],
];

/**
 * Interprets a spoken answer to "Kaunsi Sunita?". Returns the chosen index,
 * "new" for a new patient, or null when the answer is unclear.
 */
export function interpretPatientChoice(answer: string, choiceCount: number): number | "new" | null {
  const text = answer.trim().toLowerCase();
  if (/\b(?:nayi|naya|new)\b|नई|नया/.test(text)) return "new";
  for (const [pattern, index] of ordinalAnswers) {
    if (index < choiceCount && pattern.test(text)) return index;
  }
  return null;
}
