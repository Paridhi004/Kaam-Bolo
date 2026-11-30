import { describe, expect, it } from "vitest";
import { parseBPAnswer, parseMedicinesAnswer, parseMonthAnswer, parseNextVisitAnswer } from "../helpers";

const today = new Date("2026-11-28");

describe("single answer helpers", () => {
  it("parses BP variants", () => {
    expect(parseBPAnswer("120 by 80")).toEqual({ systolic: 120, diastolic: 80 });
    expect(parseBPAnswer("ek sau bees by assi")).toEqual({ systolic: 120, diastolic: 80 });
  });
  it("parses month", () => {
    expect(parseMonthAnswer("saat")).toBe(7);
  });
  it("parses medicines", () => {
    expect(parseMedicinesAnswer("iron di")).toEqual(["iron"]);
  });
  it("parses date", () => {
    expect(parseNextVisitAnswer("12 December", today)).toBe("2026-12-12");
  });
});
