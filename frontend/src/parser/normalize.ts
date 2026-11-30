import { monthNames, numberWords, ordinalWords } from "./data";

export function convertDevanagariDigits(text: string): string {
  return text.replace(/[०-९]/g, (digit) => String("०१२३४५६७८९".indexOf(digit)));
}

export function normalizeText(text: string): string {
  let normalized = convertDevanagariDigits(text)
    .trim()
    .toLowerCase()
    .replace(/[^a-z\u0900-\u097f0-9/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const compoundWord = /(?:ek|एक)\s+sau\s+([a-z\u0900-\u097f]+)|(?:ek|एक)\s+सौ\s+([a-z\u0900-\u097f]+)/;
  normalized = normalized.replace(compoundWord, (_match, romanRest: string, devanagariRest: string) => {
    const rest = (romanRest || devanagariRest || "").trim();
    return String(100 + (numberWords[rest] ?? 0));
  });

  const tokens = normalized.split(" ");
  normalized = tokens
    .map((token) => /^\d+$/.test(token) ? String(Number(token)) : String(numberWords[token] ?? ordinalWords[token] ?? token))
    .join(" ");
  return normalized.replace(/\s+/g, " ").trim();
}

export function parseNumberToken(token: string): number | null {
  if (/^\d+$/.test(token)) return Number(token);
  return numberWords[token] ?? ordinalWords[token] ?? null;
}

export function getMonthNumber(token: string): number | null {
  return monthNames[token] ?? null;
}
