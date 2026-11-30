import { describe, expect, it } from "vitest";
import { parseUtterance } from "..";
import { normalizeText } from "../normalize";
import { detectYesNo } from "../../conversation/detection";
import { buildReadback } from "../../conversation/readback";
import { conversationReducer, initialConversationState } from "../../conversation/reducer";
import { parseBPAnswer, parseMonthAnswer } from "../../conversation/helpers";

const today = new Date(2026, 10, 30);

describe("yes/no confirmation", () => {
  it.each(["nahi", "nahi, galat hai", "theek nahi hai", "nahin", "galat", "नहीं, गलत है"])("treats %s as no", (answer) => {
    expect(detectYesNo(answer)).toBe("no");
  });
  it.each(["haan", "haan ji", "ji haan", "theek hai", "sahi hai", "ok", "हाँ", "ठीक है"])("treats %s as yes", (answer) => {
    expect(detectYesNo(answer)).toBe("yes");
  });
  it("does not match yes words inside other words", () => {
    expect(detectYesNo("hafta")).toBe("unknown");
    expect(detectYesNo("phir se bolo")).toBe("unknown");
  });
});

describe("number parsing", () => {
  it("reads English BP shorthand", () => {
    const visit = parseUtterance("Pooja, aath mahine, BP one forty by ninety, iron di, agla checkup 5 December", today);
    expect(visit.fields.bpSystolic).toBe(140);
    expect(visit.fields.bpDiastolic).toBe(90);
    expect(parseBPAnswer("one twenty by eighty")).toEqual({ systolic: 120, diastolic: 80 });
    expect(parseBPAnswer("one thirty by one ten")).toEqual({ systolic: 130, diastolic: 110 });
  });
  it("still reads Hindi hundreds", () => {
    expect(parseBPAnswer("ek sau tees by nabbe")).toEqual({ systolic: 130, diastolic: 90 });
  });
  it("leaves everyday Hindi words alone", () => {
    expect(normalizeText("pati ke saath aayi")).toBe("pati ke saath aayi");
    expect(normalizeText("goli do")).toBe("goli do");
  });
  it("still converts those words when a number is meant", () => {
    expect(normalizeText("do mahine")).toBe("2 mahine");
    expect(normalizeText("bp 120 by saath")).toBe("bp 120 by 60");
    expect(parseMonthAnswer("do")).toBe(2);
  });
  it("does not merge dates into BP numbers", () => {
    expect(parseUtterance("Sunita saat mahine BP 120 by 80 agla checkup 1 12 tareekh", today).fields.bpSystolic).toBe(120);
  });
});

describe("high BP in pregnancy", () => {
  it("flags 140/90 or above", () => {
    expect(parseUtterance("Pooja aath mahine BP 140 by 90 iron di agla checkup kal", today).flags).toContain("bp_high_pregnancy");
    expect(parseUtterance("Pooja aath mahine BP 150 by 80 iron di agla checkup kal", today).flags).toContain("bp_high_pregnancy");
  });
  it("does not flag normal BP", () => {
    expect(parseUtterance("Pooja aath mahine BP 120 by 80 iron di agla checkup kal", today).flags).toEqual([]);
  });
  it("adds the warning to the read-back", () => {
    const visit = parseUtterance("Pooja aath mahine BP 140 by 90 iron di agla checkup kal", today);
    expect(buildReadback(visit.fields, "hi-IN", visit.flags)).toContain("BP zyada hai, ANM ko turant batayein.");
  });
  it("updates the flag when BP is given or corrected later", () => {
    const heard = parseUtterance("Pooja aath mahine iron di agla checkup kal", today);
    let state = conversationReducer(initialConversationState(), { type: "HEARD", visit: heard });
    expect(state.currentQuestion).toBe("bp");
    state = conversationReducer(state, { type: "ANSWER", answer: "140 by 90", fields: { bpSystolic: 140, bpDiastolic: 90 }, understood: true });
    expect(state.flags).toContain("bp_high_pregnancy");
    state = conversationReducer(state, { type: "FIX_FIELD", field: "bp" });
    state = conversationReducer(state, { type: "ANSWER", answer: "120 by 80", fields: { bpSystolic: 120, bpDiastolic: 80 }, understood: true });
    expect(state.flags).not.toContain("bp_high_pregnancy");
  });
});

describe("uncertain month", () => {
  it("does not turn a range into one month", () => {
    const visit = parseUtterance("Pooja 5 se 6 mahine BP 120 by 80 iron di agla checkup kal", today);
    expect(visit.fields.pregnancyMonth).toBeNull();
    expect(visit.flags).toContain("month_range");
    expect(parseUtterance("Pooja paanch ya chhah mahine BP 120 by 80", today).fields.pregnancyMonth).toBeNull();
  });
  it("clears the range flag once a month is given", () => {
    const heard = parseUtterance("Pooja 5 se 6 mahine BP 120 by 80 iron di agla checkup kal", today);
    let state = conversationReducer(initialConversationState(), { type: "HEARD", visit: heard });
    expect(state.currentQuestion).toBe("pregnancyMonth");
    state = conversationReducer(state, { type: "ANSWER", answer: "6", fields: { pregnancyMonth: 6 }, understood: true });
    expect(state.flags).not.toContain("month_range");
  });
});
