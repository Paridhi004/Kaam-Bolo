import { deleteVisit, listVisits, saveVisit } from "../db";
import type { SavedVisit } from "../types";

function createDemoVisit(
  id: string,
  patientName: string,
  confirmedAt: string,
  overrides: Partial<SavedVisit> = {},
): SavedVisit {
  return {
    id,
    visitType: "anc",
    patientName,
    pregnancyMonth: 7,
    bpSystolic: 120,
    bpDiastolic: 80,
    medicines: ["iron", "calcium"],
    nextVisit: "2026-12-15",
    flags: [],
    rawTranscript: "Synthetic demo record. Not real patient data.",
    transcripts: ["Synthetic demo record. Not real patient data."],
    parseSource: "rules",
    confirmedAt,
    createdAt: confirmedAt,
    synced: false,
    isDemo: true,
    ...overrides,
  };
}

export function createDemoVisits(now: Date): SavedVisit[] {
  const year = now.getFullYear();
  const month = now.getMonth();
  const lastDay = new Date(year, month + 1, 0).getDate();
  const dateAt = (day: number, hour: number): string => (
    new Date(year, month, Math.min(day, lastDay), hour, 0, 0).toISOString()
  );
  // Follow-up dates relative to today, so the follow-up list always has overdue, due and upcoming items.
  const isoDay = (offset: number): string => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  };
  const followUpOffsets = [-2, 0, 1, 3, 6, 10];
  // Two different women share the name Sunita, to demonstrate "Kaunsi Sunita?".
  const completeNames = [
    "Sunita",
    "Sunita",
    "Demo Patient C",
    "Demo Patient D",
    "Demo Patient E",
    "Demo Patient F",
  ];
  const completeVisits = completeNames.map((name, index) => (
    createDemoVisit(`demo-${crypto.randomUUID()}`, name, dateAt(index + 2, 10), {
      patientId: `demo-patient-${index + 1}`,
      pregnancyMonth: index === 1 ? 4 : 7,
      nextVisit: isoDay(followUpOffsets[index]),
    })
  ));
  const repeatedPatient = "Demo Patient G";
  const repeatedPatientId = "demo-patient-7";
  return [
    ...completeVisits,
    createDemoVisit(`demo-${crypto.randomUUID()}`, repeatedPatient, dateAt(20, 10), {
      patientId: repeatedPatientId,
      bpSystolic: null,
      bpDiastolic: null,
    }),
    createDemoVisit(`demo-${crypto.randomUUID()}`, repeatedPatient, dateAt(20, 11), {
      patientId: repeatedPatientId,
      pregnancyMonth: null,
    }),
  ];
}

export async function clearDemoData(): Promise<number> {
  const demos = (await listVisits()).filter((visit) => visit.isDemo);
  await Promise.all(demos.map((visit) => deleteVisit(visit.id)));
  return demos.length;
}

export async function loadDemoData(now: Date = new Date()): Promise<SavedVisit[]> {
  await clearDemoData();
  const visits = createDemoVisits(now);
  for (const visit of visits) await saveVisit(visit);
  return visits;
}
