import type { ParsedVisit } from "../types";

type ReadbackScript = "roman" | "devanagari";

const hindiSpokenNumbers = ["शून्य", "एक", "दो", "तीन", "चार", "पाँच", "छह", "सात", "आठ", "नौ", "दस"];

const hindiReadbackTemplates = {
  roman: {
    pregnancy: (month: string) => `${month} mahine ka garbh`,
    bloodPressure: (systolic: string, diastolic: string) => `BP ${systolic} by ${diastolic}`,
    medicines: (names: string) => `${names} di`,
    nextVisit: (date: string) => `agla checkup ${date}`,
    confirmation: "Kya ye sahi hai?",
    warning: "BP normal range se alag hai, kripya ANM se jaanch karwayein.",
    highWarning: "BP zyada hai, ANM ko turant batayein.",
  },
  devanagari: {
    pregnancy: (month: string) => `${month} महीने का गर्भ`,
    bloodPressure: (systolic: string, diastolic: string) => `बीपी ${systolic} बाय ${diastolic}`,
    medicines: (names: string) => `${names} दी`,
    nextVisit: (date: string) => `अगला चेकअप ${date}`,
    confirmation: "क्या यह सही है?",
    warning: "बीपी सामान्य सीमा से अलग है, कृपया एएनएम से जाँच करवाएँ।",
    highWarning: "बीपी ज़्यादा है, एएनएम को तुरंत बताएँ।",
  },
} satisfies Record<ReadbackScript, {
  pregnancy: (month: string) => string;
  bloodPressure: (systolic: string, diastolic: string) => string;
  medicines: (names: string) => string;
  nextVisit: (date: string) => string;
  confirmation: string;
  warning: string;
  highWarning: string;
}>;

export function spokenNumber(value: number): string {
  const words = ["zero", "ek", "do", "teen", "char", "paanch", "chhah", "saat", "aath", "nau", "das"];
  return value >= 0 && value <= 10 ? words[value] : String(value);
}

function devanagariSpokenNumber(value: number): string {
  return value >= 0 && value <= 10 ? hindiSpokenNumbers[value] : String(value);
}

export function formatMonthName(date: string, script: ReadbackScript = "roman"): string {
  const names = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const hindiNames = ["", "जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"];
  const parts = date.split("-");
  const month = Number(parts[1]);
  const monthName = script === "devanagari" ? hindiNames[month] : names[month];
  return parts.length === 3 && monthName ? `${Number(parts[2])} ${monthName}` : date;
}

export function buildReadback(
  fields: ParsedVisit["fields"],
  lang: "hi-IN" | "en-IN" = "hi-IN",
  flags: string[] = [],
  script: ReadbackScript = "roman",
): string {
  const parts: string[] = [];
  if (lang === "en-IN") {
    if (fields.patientName) parts.push(fields.patientName);
    if (fields.pregnancyMonth !== null) parts.push(`${fields.pregnancyMonth} months pregnant`);
    if (fields.bpSystolic !== null && fields.bpDiastolic !== null) parts.push(`BP ${fields.bpSystolic} by ${fields.bpDiastolic}`);
    if (fields.medicines.length) parts.push(`${fields.medicines.join(" and ")} given`);
    if (fields.nextVisit) parts.push(`next checkup ${formatMonthName(fields.nextVisit)}`);
    return `${parts.join(", ")}. Is this correct?`;
  }

  const templates = hindiReadbackTemplates[script];
  const number = script === "devanagari" ? devanagariSpokenNumber : spokenNumber;
  if (fields.patientName) parts.push(fields.patientName);
  if (fields.pregnancyMonth !== null) parts.push(templates.pregnancy(number(fields.pregnancyMonth)));
  if (fields.bpSystolic !== null && fields.bpDiastolic !== null) {
    parts.push(templates.bloodPressure(number(fields.bpSystolic), number(fields.bpDiastolic)));
  }
  if (fields.medicines.length) parts.push(templates.medicines(fields.medicines.join(script === "devanagari" ? " और " : " aur ")));
  if (fields.nextVisit) parts.push(templates.nextVisit(formatMonthName(fields.nextVisit, script)));

  const prefix = `${parts.join(", ")}. `;
  if (flags.includes("bp_unusual")) return `${prefix}${templates.warning} ${templates.confirmation}`;
  if (flags.includes("bp_high_pregnancy")) return `${prefix}${templates.highWarning} ${templates.confirmation}`;
  return `${prefix}${templates.confirmation}`;
}
