import { describe, expect, it } from "vitest";
import type { ParsedVisit } from "../../types";
import { conversationReducer, initialConversationState } from "../reducer";
import { detectField, detectYesNo } from "../detection";
import { buildReadback } from "../readback";

function visit(fields: Partial<ParsedVisit["fields"]> = {}): ParsedVisit {
  return {
    intent: "record_visit",
    rawTranscript: "Sunita 7 months BP 130 by 90",
    normalizedText: "sunita 7 months bp 130 by 90",
    visitType: "anc",
    fields: {
      patientName: "Sunita",
      pregnancyMonth: 7,
      bpSystolic: 130,
      bpDiastolic: 90,
      medicines: ["iron"],
      nextVisit: "2026-12-12",
      ...fields,
    },
    missing: [],
    flags: [],
    parseSource: "rules",
  };
}

describe("conversation state machine", () => {
  it("completes a full happy path", () => {
    let state = conversationReducer(initialConversationState(), { type: "HEARD", visit: visit() });
    expect(state.status).toBe("confirming");
    state = conversationReducer(state, { type: "CONFIRM_YES", confirmedAt: "2026-11-28T10:00:00.000Z" });
    expect(state.status).toBe("saved");
    expect(state.confirmedAt).toBe("2026-11-28T10:00:00.000Z");
  });
  it("asks for a missing name", () => {
    const state = conversationReducer(initialConversationState(), { type: "HEARD", visit: visit({ patientName: null }) });
    expect(state.status).toBe("askingMissing");
    expect(state.currentQuestion).toBe("patientName");
  });
  it("asks BP twice then skips", () => {
    let state = conversationReducer(initialConversationState(), { type: "HEARD", visit: visit({ bpSystolic: null, bpDiastolic: null }) });
    expect(state.currentQuestion).toBe("bp");
    state = conversationReducer(state, { type: "ANSWER", answer: "samajh nahi", understood: false });
    expect(state.status).toBe("askingMissing");
    state = conversationReducer(state, { type: "ANSWER", answer: "pata nahi" });
    expect(state.status).toBe("confirming");
  });
  it("accepts skip words", () => {
    let state = conversationReducer(initialConversationState(), { type: "HEARD", visit: visit({ pregnancyMonth: null }) });
    state = conversationReducer(state, { type: "ANSWER", answer: "छोड़ो" });
    expect(state.status).toBe("confirming");
  });
  it("does not ask fields already filled", () => {
    const state = conversationReducer(initialConversationState(), { type: "HEARD", visit: visit() });
    expect(state.askQueue).toEqual([]);
  });
  it("cancel discards draft", () => {
    const state = conversationReducer(initialConversationState(), { type: "CANCEL" });
    expect(state.status).toBe("cancelled");
  });
  it("no then fix field then confirm", () => {
    let state = conversationReducer(initialConversationState(), { type: "HEARD", visit: visit() });
    state = conversationReducer(state, { type: "CONFIRM_NO" });
    expect(state.waitingForFieldChoice).toBe(true);
    state = conversationReducer(state, { type: "FIX_FIELD", field: "bp" });
    state = conversationReducer(state, { type: "ANSWER", answer: "120 by 80", fields: { bpSystolic: 120, bpDiastolic: 80 }, understood: true });
    expect(state.status).toBe("confirming");
    state = conversationReducer(state, { type: "CONFIRM_YES", confirmedAt: "2026-11-28T11:00:00.000Z" });
    expect(state.fields.bpSystolic).toBe(120);
  });
});

describe("readback and detection", () => {
  it("builds a normal readback", () => {
    expect(buildReadback(visit().fields)).toContain("Sunita");
    expect(buildReadback(visit().fields)).toContain("130");
  });
  it("skips empty fields", () => {
    const text = buildReadback({ patientName: "Meena", pregnancyMonth: null, bpSystolic: null, bpDiastolic: null, medicines: [], nextVisit: null });
    expect(text).toBe("Meena. Kya ye sahi hai?");
  });
  it("adds BP warning", () => {
    expect(buildReadback(visit({ bpSystolic: 200 }).fields, "hi-IN", ["bp_unusual"])).toContain("normal range se alag");
  });
  it("keeps the existing Roman read-back and provides Devanagari wording for Sarvam", () => {
    expect(buildReadback(visit().fields)).toBe(
      "Sunita, saat mahine ka garbh, BP 130 by 90, iron di, agla checkup 12 December. Kya ye sahi hai?",
    );
    expect(buildReadback(visit().fields, "hi-IN", [], "devanagari")).toBe(
      "Sunita, सात महीने का गर्भ, बीपी 130 बाय 90, iron दी, अगला चेकअप 12 दिसंबर. क्या यह सही है?",
    );
  });
  it("detects Roman and Devanagari yes/no", () => {
    expect(detectYesNo("haan")).toBe("yes");
    expect(detectYesNo("हाँ")).toBe("yes");
    expect(detectYesNo("nahi")).toBe("no");
    expect(detectYesNo("नहीं")).toBe("no");
    expect(detectYesNo("the weather")).toBe("unknown");
  });
  it("detects field names", () => {
    expect(detectField("BP")).toBe("bp");
    expect(detectField("गोलियां")).toBe("medicines");
  });
});

describe("editing fields directly", () => {
  it("fills a missing field, recomputes BP flags and moves on", async () => {
    const { parseUtterance } = await import("../../parser");
    const { conversationReducer, initialConversationState } = await import("../reducer");
    const heard = parseUtterance("Pooja aath mahine iron di agla checkup kal", new Date(2026, 10, 30));
    let state = conversationReducer(initialConversationState(), { type: "HEARD", visit: heard });
    expect(state.status).toBe("askingMissing");
    state = conversationReducer(state, { type: "EDIT_FIELDS", fields: { bpSystolic: 150, bpDiastolic: 95 } });
    expect(state.status).toBe("confirming");
    expect(state.flags).toContain("bp_high_pregnancy");
    state = conversationReducer(state, { type: "EDIT_FIELDS", fields: { bpSystolic: 118, bpDiastolic: 76 } });
    expect(state.flags).not.toContain("bp_high_pregnancy");
    expect(state.fields.bpSystolic).toBe(118);
  });

  it("ignores edits when no visit is in progress", async () => {
    const { conversationReducer, initialConversationState } = await import("../reducer");
    const state = conversationReducer(initialConversationState(), { type: "EDIT_FIELDS", fields: { patientName: "X" } });
    expect(state.fields.patientName).toBeNull();
  });
});

describe("edit form validation", () => {
  it("accepts valid values and rejects out-of-range ones", async () => {
    const { validateEdit } = await import("../../components/EditDetailsForm");
    const ok = validateEdit({ patientName: " Pooja ", pregnancyMonth: "8", bpSystolic: "120", bpDiastolic: "80", medicines: ["iron"], nextVisit: "2026-12-05" });
    expect(ok.errors).toEqual([]);
    expect(ok.fields).toMatchObject({ patientName: "Pooja", pregnancyMonth: 8, bpSystolic: 120, bpDiastolic: 80 });
    const bad = validateEdit({ patientName: "P", pregnancyMonth: "12", bpSystolic: "120", bpDiastolic: "", medicines: [], nextVisit: "" });
    expect(bad.errors).toHaveLength(2);
  });
});
