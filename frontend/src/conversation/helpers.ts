import { normalizeText } from "../parser/normalize";
import { extractBloodPressure, extractMedicines, extractNextVisit, extractPatientName, extractPregnancyMonth } from "../parser/anc";

export function parseNameAnswer(answer: string): string | null {
  const normalized = normalizeText(answer);
  return extractPatientName(normalized);
}

export function parseBPAnswer(answer: string): { systolic: number | null; diastolic: number | null } {
  const result = extractBloodPressure(normalizeText(answer));
  return { systolic: result.systolic, diastolic: result.diastolic };
}

export function parseMonthAnswer(answer: string): number | null {
  const normalized = normalizeText(answer);
  const result = extractPregnancyMonth(`${normalized} mahine`);
  return result.value;
}

export function parseMedicinesAnswer(answer: string): string[] {
  return extractMedicines(normalizeText(answer));
}

export function parseNextVisitAnswer(answer: string, today: Date): string | null {
  return extractNextVisit(normalizeText(answer), today);
}
