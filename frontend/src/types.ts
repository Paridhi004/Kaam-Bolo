export type Intent = "record_visit" | "make_claim" | "check_earnings";

export interface ParsedVisit {
  intent: Intent;
  rawTranscript: string;
  normalizedText: string;
  visitType: "anc";
  fields: {
    patientName: string | null;
    pregnancyMonth: number | null;
    bpSystolic: number | null;
    bpDiastolic: number | null;
    medicines: string[];
    nextVisit: string | null;
  };
  missing: string[];
  flags: string[];
  parseSource: "rules";
}

export interface SavedVisit {
  id: string;
  visitType: "anc";
  patientName: string;
  /** Stable patient identifier; visits saved before IDs existed fall back to the name. */
  patientId?: string;
  pregnancyMonth: number | null;
  bpSystolic: number | null;
  bpDiastolic: number | null;
  medicines: string[];
  nextVisit: string | null;
  flags: string[];
  rawTranscript: string;
  transcripts: string[];
  parseSource: "rules";
  confirmedAt: string;
  createdAt: string;
  synced: boolean;
  syncError?: string;
  syncedAt?: string;
  isDemo?: boolean;
}

export type AnswerField = "patientName" | "bp" | "pregnancyMonth" | "medicines" | "nextVisit";
