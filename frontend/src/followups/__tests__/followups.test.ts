import { describe, expect, it } from "vitest";
import type { SavedVisit } from "../../types";
import { buildFollowUps, followUpLabel } from "../followups";
import { extractMedicines } from "../../parser/anc";
import { normalizeText } from "../../parser/normalize";

const today = new Date(2026, 10, 30);

function visit(id: string, patientName: string, nextVisit: string | null, confirmedAt = "2026-11-20T10:00:00.000Z"): SavedVisit {
  return {
    id, visitType: "anc", patientName, pregnancyMonth: 7, bpSystolic: 120, bpDiastolic: 80, medicines: [],
    nextVisit, flags: [], rawTranscript: "", transcripts: [], parseSource: "rules", confirmedAt, createdAt: confirmedAt, synced: false,
  };
}

describe("follow-ups", () => {
  it("lists overdue, today, tomorrow and upcoming in date order", () => {
    const list = buildFollowUps([
      visit("a", "Asha", "2026-12-05"),
      visit("b", "Bina", "2026-11-30"),
      visit("c", "Chanda", "2026-11-28"),
      visit("d", "Devi", "2026-12-01"),
    ], today);
    expect(list.map((item) => [item.patientName, item.status])).toEqual([
      ["Chanda", "overdue"], ["Bina", "today"], ["Devi", "tomorrow"], ["Asha", "upcoming"],
    ]);
    expect(followUpLabel(list[0])).toBe("2 din se baaki");
    expect(followUpLabel(list[3])).toBe("5 din mein");
  });

  it("uses only the latest visit per patient", () => {
    const list = buildFollowUps([
      visit("old", "Sunita", "2026-11-25", "2026-11-10T10:00:00.000Z"),
      visit("new", "Sunita", "2026-12-10", "2026-11-25T10:00:00.000Z"),
    ], today);
    expect(list).toHaveLength(1);
    expect(list[0].lastVisitId).toBe("new");
  });

  it("skips visits without a date or outside the window", () => {
    expect(buildFollowUps([visit("a", "Asha", null), visit("b", "Bina", "2027-03-01"), visit("c", "Chanda", "2026-10-01")], today)).toEqual([]);
  });
});

describe("medicine negation", () => {
  it("does not record a medicine that was not given", () => {
    expect(extractMedicines(normalizeText("iron ki goli nahi di"))).toEqual([]);
    expect(extractMedicines(normalizeText("iron ki goli di, calcium nahi di"))).toEqual(["iron"]);
    expect(extractMedicines(normalizeText("आयरन की गोली नहीं दी"))).toEqual([]);
  });
  it("still records medicines that were given", () => {
    expect(extractMedicines(normalizeText("iron ki goli di agla checkup nahi pata"))).toEqual(["iron"]);
    expect(extractMedicines(normalizeText("calcium di"))).toEqual(["calcium"]);
    expect(extractMedicines(normalizeText("iron di, calcium nahi di"))).toEqual(["iron"]);
  });
});
