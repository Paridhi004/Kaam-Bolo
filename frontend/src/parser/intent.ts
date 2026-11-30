export type DetectedIntent = "record_visit" | "make_claim" | "check_earnings";

export const claimKeywords = ["claim", "क्लेम"];
export const earningsKeywords = ["kitna bana", "kitni kamai", "kamai", "कमाई", "कितना बना"];

export function detectIntent(text: string): DetectedIntent {
  const normalized = text.toLowerCase();
  if (claimKeywords.some((word) => normalized.includes(word))) return "make_claim";
  if (earningsKeywords.some((word) => normalized.includes(word))) return "check_earnings";
  return "record_visit";
}
