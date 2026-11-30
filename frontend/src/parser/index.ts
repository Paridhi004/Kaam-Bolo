import type { ParsedVisit } from "../types";
import { detectIntent } from "./intent";
import { normalizeText } from "./normalize";
import { extractBloodPressure, extractMedicines, extractNextVisit, extractPatientName, extractPregnancyMonth, withBPFlags } from "./anc";

export function parseUtterance(text: string, today: Date = new Date()): ParsedVisit {
  const rawTranscript = text;
  const normalizedText = normalizeText(text);
  const intent = detectIntent(normalizedText);
  const flags: string[] = [];

  if (intent !== "record_visit") {
    return {
      intent,
      rawTranscript,
      normalizedText,
      visitType: "anc",
      fields: { patientName: null, pregnancyMonth: null, bpSystolic: null, bpDiastolic: null, medicines: [], nextVisit: null },
      missing: ["patientName", "pregnancyMonth", "bpSystolic", "bpDiastolic", "medicines", "nextVisit"],
      flags,
      parseSource: "rules",
    };
  }

  const pregnancy = extractPregnancyMonth(normalizedText);
  const bp = extractBloodPressure(normalizedText);
  if (pregnancy.flag) flags.push("month_out_of_range");
  if (pregnancy.range) flags.push("month_range");

  const fields = {
    patientName: extractPatientName(normalizedText),
    pregnancyMonth: pregnancy.value,
    bpSystolic: bp.systolic,
    bpDiastolic: bp.diastolic,
    medicines: extractMedicines(normalizedText),
    nextVisit: extractNextVisit(normalizedText, today),
  };

  flags.push(...withBPFlags([], fields));

  const missing: string[] = [];
  if (!fields.patientName) missing.push("patientName");
  if (fields.pregnancyMonth === null) missing.push("pregnancyMonth");
  if (fields.bpSystolic === null) missing.push("bpSystolic");
  if (fields.bpDiastolic === null) missing.push("bpDiastolic");
  if (fields.medicines.length === 0) missing.push("medicines");
  if (!fields.nextVisit) missing.push("nextVisit");

  return { intent, rawTranscript, normalizedText, visitType: "anc", fields, missing, flags, parseSource: "rules" };
}
