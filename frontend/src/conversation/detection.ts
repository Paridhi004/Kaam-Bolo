import type { AnswerField } from "../types";
import { noWords, yesWords } from "./config";

export function detectYesNo(answer: string): "yes" | "no" | "unknown" {
  const normalized = answer.trim().toLowerCase();
  if (yesWords.some((word) => normalized === word || normalized.includes(word))) return "yes";
  if (noWords.some((word) => normalized === word || normalized.includes(word))) return "no";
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
