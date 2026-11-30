import { monthNames, numberWords, ordinalWords } from "./data";

export function convertDevanagariDigits(text: string): string {
  return text.replace(/[०-९]/g, (digit) => String("०१२३४५६७८९".indexOf(digit)));
}

// Number words that are also everyday Hindi words ("saath" = with, "do" = give,
// "sat"/"che"/"tin"/"ath"/"bis" are common transliteration noise). Only convert
// them when the context says a number is meant.
const ambiguousNumberWords = new Set(["do", "saath", "sat", "che", "tin", "ath", "bis"]);
const numberContextAfter = new Set([
  "mahine", "mahina", "महीने", "महीना", "month", "months",
  "tareekh", "तारीख", "din", "दिन", "by", "बाय", "upar", "ऊपर",
]);
const numberContextBefore = new Set(["bp", "बीपी", "by", "बाय", "upar", "ऊपर"]);

function convertToken(token: string, index: number, tokens: string[]): string {
  if (/^\d+$/.test(token)) return String(Number(token));
  const value = numberWords[token] ?? ordinalWords[token];
  if (value === undefined) return token;
  if (ambiguousNumberWords.has(token) && tokens.length > 1) {
    const next = tokens[index + 1];
    const previous = tokens[index - 1];
    const looksNumeric = (next !== undefined && (numberContextAfter.has(next) || monthNames[next] !== undefined)) ||
      (previous !== undefined && numberContextBefore.has(previous));
    if (!looksNumeric) return token;
  }
  return String(value);
}

export function normalizeText(text: string): string {
  let normalized = convertDevanagariDigits(text)
    .trim()
    .toLowerCase()
    .replace(/[^a-zऀ-ॿ0-9/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const compoundWord = /(?:ek|एक)\s+(?:sau|सौ)\s+([a-zऀ-ॿ]+)/g;
  normalized = normalized.replace(compoundWord, (_match, rest: string) => {
    const tens = numberWords[rest.trim()];
    return tens === undefined ? `100 ${rest}` : String(100 + tens);
  });

  const tokens = normalized.split(" ");
  normalized = tokens.map((token, index) => convertToken(token, index, tokens)).join(" ");

  // English shorthand for BP readings: "one forty by ninety" -> "1 40 by 90" -> "140 by 90".
  // Only merge next to a BP separator so dates and other numbers are left alone.
  const separator = "(?:by|बाय|upar|ऊपर|/)";
  normalized = normalized
    .replace(new RegExp(`\\b([12]) ([1-9]\\d?)(?=\\s*${separator})`, "g"), (_m, hundreds: string, rest: string) => (
      String(Number(hundreds) * 100 + Number(rest))
    ))
    .replace(new RegExp(`(${separator}\\s*)\\b([12]) ([1-9]\\d?)\\b`, "g"), (_m, sep: string, hundreds: string, rest: string) => (
      `${sep}${Number(hundreds) * 100 + Number(rest)}`
    ));

  return normalized.replace(/\s+/g, " ").trim();
}

export function parseNumberToken(token: string): number | null {
  if (/^\d+$/.test(token)) return Number(token);
  return numberWords[token] ?? ordinalWords[token] ?? null;
}

export function getMonthNumber(token: string): number | null {
  return monthNames[token] ?? null;
}
