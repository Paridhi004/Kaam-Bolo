import type { SavedVisit } from "../types";

export type VisitFilter = "all" | "needs-attention" | "waiting" | "flagged" | "incomplete";

export const visitFilterLabels: Record<VisitFilter, string> = {
  all: "Sab",
  "needs-attention": "Sync error",
  waiting: "Sync baaki",
  flagged: "Warning",
  incomplete: "Adhoori",
};

export function isIncomplete(visit: SavedVisit): boolean {
  return visit.pregnancyMonth === null || visit.bpSystolic === null || visit.bpDiastolic === null || !visit.nextVisit;
}

export function filterVisits(visits: SavedVisit[], query: string, filter: VisitFilter): SavedVisit[] {
  const needle = query.trim().toLowerCase();
  return visits.filter((visit) => {
    if (needle) {
      const haystack = [visit.patientName, visit.rawTranscript, ...visit.medicines].join(" ").toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    switch (filter) {
      case "needs-attention": return Boolean(visit.syncError);
      case "waiting": return !visit.isDemo && !visit.synced && !visit.syncError;
      case "flagged": return visit.flags.length > 0;
      case "incomplete": return isIncomplete(visit);
      default: return true;
    }
  });
}
