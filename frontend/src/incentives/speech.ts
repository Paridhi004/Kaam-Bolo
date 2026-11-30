import type { MonthlyClaimSummary } from "../claims";

export interface EarningsPresentation {
  summary: MonthlyClaimSummary;
  speech: string;
}

const earningsTemplate = "Is mahine {eligible} visit ginti mein hain. Andaaz se {amount} rupaye bante hain. Yeh sirf andaaza hai.";
const incompleteTemplate = "{count} visit mein jaankari adhoori hai.";
const claimTemplate = "Claim summary taiyaar hai. {eligible} visit, andaaz se {amount} rupaye.";
const claimEmptyTemplate = "Is mahine abhi koi visit record nahi hui.";
const claimIncompleteTemplate = "{count} visit adhoori hain.";

export function buildEarningsSpeech(summary: MonthlyClaimSummary): string {
  const base = earningsTemplate
    .replace("{eligible}", String(summary.eligibleVisits))
    .replace("{amount}", String(summary.estimatedAmount));
  return summary.ineligibleVisits > 0
    ? `${base} ${incompleteTemplate.replace("{count}", String(summary.ineligibleVisits))}`
    : base;
}

export function buildEarningsPresentation(summary: MonthlyClaimSummary): EarningsPresentation {
  return { summary, speech: buildEarningsSpeech(summary) };
}

export function buildClaimSpeech(summary: MonthlyClaimSummary): string {
  if (summary.totalVisits === 0) return claimEmptyTemplate;
  const base = claimTemplate
    .replace("{eligible}", String(summary.eligibleVisits))
    .replace("{amount}", String(summary.estimatedAmount));
  return summary.ineligibleVisits > 0
    ? `${base} ${claimIncompleteTemplate.replace("{count}", String(summary.ineligibleVisits))}`
    : base;
}
