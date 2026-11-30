import type { AnswerField } from "../types";
import { noWords, yesWords } from "./config";

function tokenize(text: string): string[] {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^a-zऀ-ॿ0-9]+/g, " ")
    .split(" ")
    .filter(Boolean);
}

// True when every word of `phrase` appears in `tokens` as consecutive whole words.
function containsPhrase(tokens: string[], phrase: string): boolean {
  const words = tokenize(phrase);
  if (!words.length) return false;
  for (let i = 0; i + words.length <= tokens.length; i++) {
    if (words.every((word, offset) => tokens[i + offset] === word)) return true;
  }
  return false;
}

export function detectYesNo(answer: string): "yes" | "no" | "unknown" {
  const tokens = tokenize(answer);
  // Negation wins: "theek nahi hai" or "nahi, galat hai" must never confirm a visit.
  if (noWords.some((word) => containsPhrase(tokens, word))) return "no";
  if (yesWords.some((word) => containsPhrase(tokens, word))) return "yes";
  return "unknown";
}

export function detectField(answer: string): AnswerField | null {
  const normalized = answer.trim().toLowerCase();
  if (/bp|ब्लड|बीपी/.test(normalized)) return "bp";
  if (/mahina|month|महीना|महीने/.test(normalized)) return "pregnancyMonth";
  if (/goli|tablet|injection|dawai|गोली|गोलियां|इंजेक्शन|दवाई/.test(normalized)) return "medicines";
  if (/checkup|visit|tareekh|date|चेकअप|तारीख/.test(normalized)) return "nextVisit";
  return null;
}
