import type { SavedVisit } from "../types";
import type { MonthlyClaimSummary } from "./calculations";

const headers = [
  "Date",
  "Patient",
  "Pregnancy month",
  "BP",
  "Medicines",
  "Next visit",
  "Eligible",
  "Amount (INR)",
  "Reasons",
];

function escapeCell(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function localDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function buildClaimCsv(summary: MonthlyClaimSummary, visits: SavedVisit[]): string {
  const visitsById = new Map(visits.map((visit) => [visit.id, visit]));
  const rows: Array<Array<string | number>> = [
    ["Disclaimer", summary.disclaimer],
    headers,
  ];

  for (const line of summary.lines) {
    const visit = visitsById.get(line.visitId);
    rows.push([
      localDate(line.confirmedAt),
      line.patientName,
      visit?.pregnancyMonth ?? "",
      visit && visit.bpSystolic !== null && visit.bpDiastolic !== null
        ? `${visit.bpSystolic}/${visit.bpDiastolic}`
        : "",
      visit?.medicines.join("; ") ?? "",
      visit?.nextVisit ?? "",
      line.eligible ? "Yes" : "No",
      line.amount,
      line.reasons.join("; "),
    ]);
  }
  return rows.map((row) => row.map(escapeCell).join(",")).join("\r\n");
}
