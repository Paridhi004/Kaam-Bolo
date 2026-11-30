import type { ParsedVisit } from "../types";

export function spokenNumber(value: number): string {
  const words = ["zero", "ek", "do", "teen", "char", "paanch", "chhah", "saat", "aath", "nau", "das"];
  return value >= 0 && value <= 10 ? words[value] : String(value);
}

export function formatMonthName(date: string): string {
  const names = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const parts = date.split("-");
  const month = Number(parts[1]);
  return parts.length === 3 ? `${Number(parts[2])} ${names[month]}` : date;
}

export function buildReadback(fields: ParsedVisit["fields"], lang: "hi-IN" | "en-IN" = "hi-IN", flags: string[] = []): string {
  const parts: string[] = [];
  if (fields.patientName) parts.push(fields.patientName);
  if (fields.pregnancyMonth !== null) parts.push(`${spokenNumber(fields.pregnancyMonth)} mahine ka garbh`);
  if (fields.bpSystolic !== null && fields.bpDiastolic !== null) parts.push(`BP ${spokenNumber(fields.bpSystolic)} by ${spokenNumber(fields.bpDiastolic)}`);
  if (fields.medicines.length) parts.push(`${fields.medicines.join(" aur ")} di`);
  if (fields.nextVisit) parts.push(`agla checkup ${formatMonthName(fields.nextVisit)}`);

  let result = `${parts.join(", ")}. Kya ye sahi hai?`;
  if (flags.includes("bp_unusual")) {
    result = `${parts.join(", ")}. BP normal range se alag hai, kripya ANM se jaanch karwayein. Kya ye sahi hai?`;
  }
  if (lang === "en-IN") {
    const englishParts = [];
    if (fields.patientName) englishParts.push(fields.patientName);
    if (fields.pregnancyMonth !== null) englishParts.push(`${fields.pregnancyMonth} months pregnant`);
    if (fields.bpSystolic !== null && fields.bpDiastolic !== null) englishParts.push(`BP ${fields.bpSystolic} by ${fields.bpDiastolic}`);
    if (fields.medicines.length) englishParts.push(`${fields.medicines.join(" and ")} given`);
    if (fields.nextVisit) englishParts.push(`next checkup ${formatMonthName(fields.nextVisit)}`);
    result = `${englishParts.join(", ")}. Is this correct?`;
  }
  return result;
}
