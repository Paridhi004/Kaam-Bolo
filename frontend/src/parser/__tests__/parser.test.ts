import { describe, expect, it } from "vitest";
import { parseUtterance } from "../index";
import { normalizeText, parseNumberToken } from "../normalize";
import { detectIntent } from "../intent";
import { extractPatientName, extractPregnancyMonth, extractBloodPressure, extractMedicines, extractNextVisit } from "../anc";

const today = new Date("2026-11-28");

describe("ANC parser", () => {
  it("parses Sunita Roman case 1", () => {
    const result = parseUtterance("Sunita, saat mahine pregnant, BP 130 by 90, iron ki goli di, agla checkup 12 tareekh", today);
    expect(result.fields).toEqual({
      patientName: "Sunita", pregnancyMonth: 7, bpSystolic: 130, bpDiastolic: 90,
      medicines: ["iron"], nextVisit: "2026-12-12",
    });
  });
  it("parses Sunita without medicines or next visit", () => {
    const result = parseUtterance("Sunita saat mahine pregnant hai aur BP 120 by 80 hai", today);
    expect(result.fields.pregnancyMonth).toBe(7);
    expect([result.fields.bpSystolic, result.fields.bpDiastolic]).toEqual([120, 80]);
    expect(result.fields.medicines).toEqual([]);
    expect(result.fields.nextVisit).toBeNull();
    expect(result.missing).toContain("medicines");
    expect(result.missing).toContain("nextVisit");
  });
  it("parses English month and iron", () => {
    const result = parseUtterance("Sunita five months pregnant hai, iron tablets di hain", today);
    expect(result.fields.pregnancyMonth).toBe(5);
    expect(result.fields.medicines).toEqual(["iron"]);
  });
  it("parses Devanagari case", () => {
    const result = parseUtterance("सुनीता सात महीने प्रेग्नेंट बीपी 130 बाय 90 आयरन की गोली दी अगला चेकअप 12 तारीख", today);
    expect(result.fields.patientName).toBe("सुनीता");
    expect(result.fields.pregnancyMonth).toBe(7);
    expect([result.fields.bpSystolic, result.fields.bpDiastolic]).toEqual([130, 90]);
    expect(result.fields.medicines).toEqual(["iron"]);
    expect(result.fields.nextVisit).toBe("2026-12-12");
  });
  it("parses Rekha ordinal and kal", () => {
    const result = parseUtterance("Rekha ka aathva mahina chal raha hai, BP 110 by 70, calcium di, agla checkup kal", today);
    expect(result.fields.patientName).toBe("Rekha");
    expect(result.fields.pregnancyMonth).toBe(8);
    expect([result.fields.bpSystolic, result.fields.bpDiastolic]).toEqual([110, 70]);
    expect(result.fields.medicines).toEqual(["calcium"]);
    expect(result.fields.nextVisit).toBe("2026-11-29");
  });
  it("parses compound BP and medicines", () => {
    const result = parseUtterance("Geeta, nau mahine, BP ek sau bees by assi, iron aur calcium di, agle hafte", today);
    expect(result.fields.pregnancyMonth).toBe(9);
    expect([result.fields.bpSystolic, result.fields.bpDiastolic]).toEqual([120, 80]);
    expect(result.fields.medicines).toEqual(["iron", "calcium"]);
    expect(result.fields.nextVisit).toBe("2026-12-05");
  });
  it("parses month date", () => {
    const result = parseUtterance("Pooja 6 mahine, 5 December ko aana hai", today);
    expect(result.fields.patientName).toBe("Pooja");
    expect(result.fields.pregnancyMonth).toBe(6);
    expect(result.fields.nextVisit).toBe("2026-12-05");
  });
  it("parses relative days", () => {
    const result = parseUtterance("Anita ka checkup, 3 din baad", today);
    expect(result.fields.patientName).toBe("Anita");
    expect(result.fields.nextVisit).toBe("2026-12-01");
  });
  it("flags out-of-range month", () => {
    const result = parseUtterance("Sunita 15 mahine pregnant hai", today);
    expect(result.fields.pregnancyMonth).toBeNull();
    expect(result.flags).toContain("month_out_of_range");
  });
  it("keeps unusual BP", () => {
    const result = parseUtterance("Meena BP 200 by 130", today);
    expect([result.fields.bpSystolic, result.fields.bpDiastolic]).toEqual([200, 130]);
    expect(result.flags).toContain("bp_unusual");
  });
  it("detects claim", () => {
    expect(parseUtterance("Mera claim banao", today).intent).toBe("make_claim");
  });
  it("detects earnings", () => {
    expect(parseUtterance("Is mahine kitna bana?", today).intent).toBe("check_earnings");
  });
  it("detects Devanagari claim", () => {
    expect(parseUtterance("मेरा क्लेम बनाओ", today).intent).toBe("make_claim");
  });
});

describe("number dictionary and rules", () => {
  it("normalizes spot-check numbers", () => {
    expect(normalizeText("saat aath nau bees assi nabbe tees")).toContain("7 8 9 20 80 90 30");
    expect(normalizeText("एक सौ बीस")).toContain("120");
    expect(normalizeText("ek sau tees")).toContain("130");
    expect(normalizeText("10 ०१")).toContain("10 1");
  });
  it("converts 20 common number words", () => {
    const words = ["zero","ek","do","teen","char","paanch","chhah","saat","aath","nau","das","gyarah","barah","terah","chaudah","pandrah","solah","satrah","atharah","unnis"];
    expect(words.map(parseNumberToken)).toEqual([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19]);
  });
  it("tests patient name rule", () => {
    expect(extractPatientName(normalizeText("Sunita Devi ka checkup"))).toBe("Sunita");
  });
  it("tests month rule", () => {
    expect(extractPregnancyMonth(normalizeText("aathva mahina"))).toEqual({ value: 8, flag: false });
  });
  it("tests BP rule", () => {
    expect(extractBloodPressure(normalizeText("BP 130 by 90"))).toEqual({ systolic: 130, diastolic: 90, unusual: false });
  });
  it("tests medicine rule", () => {
    expect(extractMedicines(normalizeText("iron aur calcium aur folic"))).toEqual(["iron", "calcium", "folic acid"]);
  });
  it("tests intent rule", () => {
    expect(detectIntent("kamai batao")).toBe("check_earnings");
  });
  it("tests next visit rule", () => {
    expect(extractNextVisit(normalizeText("3 din baad"), today)).toBe("2026-12-01");
  });
});
