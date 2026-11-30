import { describe, expect, it } from "vitest";
import type { SavedVisit } from "../../types";
import { interpretPatientChoice, listPatients, patientKey, resolvePatient } from "../patients";
import { buildMonthlySummary } from "../../claims/calculations";
import type { IncentiveConfig } from "../../incentives/config";

function visit(id: string, patientName: string, patientId: string | undefined, confirmedAt: string): SavedVisit {
  return {
    id, visitType: "anc", patientName, patientId, pregnancyMonth: 7, bpSystolic: 120, bpDiastolic: 80,
    medicines: ["iron"], nextVisit: null, flags: [], rawTranscript: "", transcripts: [], parseSource: "rules",
    confirmedAt, createdAt: confirmedAt, synced: false,
  };
}

const visits = [
  visit("v1", "Sunita", "p-ramesh", "2026-11-02T10:00:00.000Z"),
  visit("v2", "Sunita", "p-mohan", "2026-11-05T10:00:00.000Z"),
  visit("v3", "sunita ", "p-ramesh", "2026-11-20T10:00:00.000Z"),
  visit("v4", "Rekha", undefined, "2026-11-10T10:00:00.000Z"),
];

describe("patients", () => {
  it("groups visits by patient id, falling back to the name for older visits", () => {
    const patients = listPatients(visits);
    expect(patients).toHaveLength(3);
    expect(patients.find((patient) => patient.patientId === "p-ramesh")?.visitCount).toBe(2);
    expect(patientKey(visits[3])).toBe("name:rekha");
  });

  it("asks which patient when two share a name", () => {
    const resolution = resolvePatient("SUNITA", visits);
    expect(resolution.kind).toBe("ambiguous");
    if (resolution.kind === "ambiguous") expect(resolution.choices.map((choice) => choice.patientId)).toEqual(["p-ramesh", "p-mohan"]);
  });

  it("reuses the only match, or creates a new patient", () => {
    expect(resolvePatient("Rekha", visits)).toMatchObject({ kind: "existing", patient: { patientId: "name:rekha" } });
    expect(resolvePatient("Pooja", visits)).toEqual({ kind: "new" });
  });

  it("understands spoken choices", () => {
    expect(interpretPatientChoice("pehli wali", 2)).toBe(0);
    expect(interpretPatientChoice("doosri", 2)).toBe(1);
    expect(interpretPatientChoice("दूसरी वाली", 2)).toBe(1);
    expect(interpretPatientChoice("nayi mareez", 2)).toBe("new");
    expect(interpretPatientChoice("teesri", 2)).toBeNull();
    expect(interpretPatientChoice("pata nahi", 2)).toBeNull();
  });

  it("pays two different Sunitas visited on the same day", () => {
    const config: IncentiveConfig = {
      currency: "INR",
      disclaimer: "Demo",
      activities: { anc: { label: "ANC", amount: 100, requiredFields: ["patientName", "pregnancyMonth", "bpSystolic", "bpDiastolic"] } },
      rules: { oneClaimPerPatientPerDay: true },
    } as IncentiveConfig;
    const sameDay = [
      visit("a", "Sunita", "p-ramesh", "2026-11-12T09:00:00.000Z"),
      visit("b", "Sunita", "p-mohan", "2026-11-12T11:00:00.000Z"),
      visit("c", "Sunita", "p-mohan", "2026-11-12T12:00:00.000Z"),
    ];
    const summary = buildMonthlySummary(sameDay, config, 2026, 11);
    expect(summary.eligibleVisits).toBe(2);
    expect(summary.estimatedAmount).toBe(200);
  });
});
