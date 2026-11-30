import { parseNumberToken } from "./normalize";
import { monthNames } from "./data";

export function extractPatientName(text: string): string | null {
  const stopWords = new Set(["ka", "ki", "ko", "ke", "pregnant", "mahine", "mahina", "महीने", "महीना", "month", "months", "bp", "बीपी", "कितना", "checkup", "चेकअप"]);
  const tokens = text.split(" ").filter(Boolean);
  const name: string[] = [];
  for (const token of tokens.slice(0, 4)) {
    if (stopWords.has(token) || /^\d+$/.test(token) || /^[०-९]+$/.test(token)) break;
    const stripped = token.replace(/[,/]/g, "");
    if (!stripped) continue;
    if (["devi", "ben", "didi", "ji"].includes(stripped)) continue;
    name.push(stripped);
    if (name.length === 2) break;
  }
  if (!name.length) return null;
  return name.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

/** True for ranges such as "5 se 6 mahine" or "5 ya 6 months", which must not become one number. */
export function hasMonthRange(text: string): boolean {
  return /\b\d\s+(?:se|ya|or|to|-|aur|से|या)\s+\d\s+(?:mahine|mahina|महीने|महीना|month|months)\b/.test(text)
    || /\b\d\s*-\s*\d\s+(?:mahine|mahina|महीने|महीना|month|months)/.test(text);
}

export function extractPregnancyMonth(text: string): { value: number | null; flag: boolean; range?: boolean } {
  if (hasMonthRange(text)) return { value: null, flag: false, range: true };
  const tokens = text.split(" ");
  for (let i = 0; i < tokens.length; i++) {
    if (["mahine", "mahina", "महीने", "महीना", "month", "months"].includes(tokens[i])) {
      const number = i > 0 ? parseNumberToken(tokens[i - 1]) : null;
      if (number !== null) {
        if (number >= 1 && number <= 9) return { value: number, flag: false };
        return { value: null, flag: true };
      }
    }
  }
  return { value: null, flag: false };
}

export function extractBloodPressure(text: string): { systolic: number | null; diastolic: number | null; unusual: boolean } {
  let systolic: number | null = null;
  let diastolic: number | null = null;

  const slashMatch = text.match(/(\d+)\s*\/\s*(\d+)/);
  const separatorMatch = text.match(/(\d+)\s+(?:by|बाय|upar|ऊपर|par|पर)\s+(\d+)/);
  const bpMatch = text.match(/(?:bp|बीपी|pressure)\s+(\d+)\s+(?:by|बाय|upar|ऊपर|par|पर)?\s*(\d+)/);

  if (slashMatch) {
    systolic = Number(slashMatch[1]);
    diastolic = Number(slashMatch[2]);
  } else if (separatorMatch) {
    systolic = Number(separatorMatch[1]);
    diastolic = Number(separatorMatch[2]);
  } else if (bpMatch) {
    systolic = Number(bpMatch[1]);
    diastolic = Number(bpMatch[2]);
  }

  const unusual = systolic !== null && diastolic !== null &&
    (systolic < 60 || systolic > 250 || diastolic < 40 || diastolic > 150 ||
      systolic >= 200 || diastolic >= 120);
  return { systolic, diastolic, unusual };
}

// High BP in pregnancy: systolic >= 140 or diastolic >= 90. Flag only; never diagnose.
export function isHighPregnancyBP(systolic: number | null, diastolic: number | null): boolean {
  return (systolic !== null && systolic >= 140) || (diastolic !== null && diastolic >= 90);
}

// Recompute BP-related flags from the current fields, keeping any other flags.
export function withBPFlags(
  flags: string[],
  fields: { bpSystolic: number | null; bpDiastolic: number | null },
): string[] {
  const kept = flags.filter((flag) => flag !== "bp_unusual" && flag !== "bp_high_pregnancy");
  const { bpSystolic: systolic, bpDiastolic: diastolic } = fields;
  if (systolic === null || diastolic === null) return kept;
  const unusual = systolic < 60 || systolic > 250 || diastolic < 40 || diastolic > 150 ||
    systolic >= 200 || diastolic >= 120;
  if (unusual) return [...kept, "bp_unusual"];
  if (isHighPregnancyBP(systolic, diastolic)) return [...kept, "bp_high_pregnancy"];
  return kept;
}

const negationWords = new Set(["nahi", "nahin", "nahee", "नहीं", "नही"]);
// A mention ends at a "given" verb, another medicine, or the next topic.
const medicineStopWords = new Set([
  "agla", "agle", "अगला", "अगले", "bp", "बीपी", "checkup", "चेकअप",
  "di", "diya", "dee", "दी", "दिया", "lagaya", "laga", "लगाया",
  "iron", "ifa", "आयरन", "calcium", "कैल्शियम", "folic", "फोलिक", "tt", "टीटी",
]);

// True when the medicine mention is followed by a negation before the next topic,
// e.g. "iron ki goli nahi di" or "calcium nahi diya".
function isNegatedMention(text: string, pattern: RegExp): boolean {
  const tokens = text.split(" ");
  const index = tokens.findIndex((token) => pattern.test(token));
  if (index < 0) return false;
  for (const token of tokens.slice(index + 1, index + 5)) {
    if (medicineStopWords.has(token)) return false;
    if (negationWords.has(token)) return true;
  }
  return false;
}

export function extractMedicines(text: string): string[] {
  const medicines: string[] = [];
  const add = (name: string, mention: RegExp, token: RegExp) => {
    if (mention.test(text) && !isNegatedMention(text, token)) medicines.push(name);
  };
  add("iron", /(?:\biron\b|ifa|आयरन)/, /^(?:iron|ifa|आयरन)$/);
  add("calcium", /(?:\bcalcium\b|कैल्शियम)/, /^(?:calcium|कैल्शियम)$/);
  add("folic acid", /(?:\bfolic\b|फोलिक)/, /^(?:folic|फोलिक)$/);
  if (/(?:\btt\b|टीटी)/.test(text) && /injection|इंजेक्शन/.test(text) && !isNegatedMention(text, /^(?:injection|इंजेक्शन)$/)) {
    medicines.push("TT injection");
  }
  return [...new Set(medicines)];
}

function isoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function extractNextVisit(text: string, today: Date): string | null {
  const tokens = text.split(" ");
  if (/\bkal\b|कल/.test(text)) return isoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));
  if (/\bparson\b|परसों/.test(text)) return isoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 2));
  if (/(?:agle hafte|अगले हफ्ते)/.test(text)) return isoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7));

  const daysMatch = text.match(/(\d+)\s*(?:din baad|दिन बाद)/);
  if (daysMatch) {
    return isoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + Number(daysMatch[1])));
  }

  const tareekhMatch = text.match(/(\d+)\s*(?:tareekh|तारीख)/);
  if (tareekhMatch) {
    const day = Number(tareekhMatch[1]);
    let date = new Date(today.getFullYear(), today.getMonth(), day);
    if (date < new Date(today.getFullYear(), today.getMonth(), today.getDate())) {
      date = new Date(today.getFullYear(), today.getMonth() + 1, day);
    }
    return isoDate(date);
  }

  for (let i = 0; i < tokens.length; i++) {
    const dayBefore = parseNumberToken(tokens[i]);
    if (dayBefore !== null && i + 1 < tokens.length) {
      const month = monthNames[tokens[i + 1]];
      if (month) {
        let date = new Date(today.getFullYear(), month - 1, dayBefore);
        if (date < new Date(today.getFullYear(), today.getMonth(), today.getDate())) {
          date = new Date(today.getFullYear() + 1, month - 1, dayBefore);
        }
        return isoDate(date);
      }
    }
    const month = monthNames[tokens[i]];
    if (month && i + 1 < tokens.length) {
      const day = parseNumberToken(tokens[i + 1]);
      if (day !== null) {
        let date = new Date(today.getFullYear(), month - 1, day);
        if (date < new Date(today.getFullYear(), today.getMonth(), today.getDate())) {
          date = new Date(today.getFullYear() + 1, month - 1, day);
        }
        return isoDate(date);
      }
    }
  }
  return null;
}
