import { useState, type FormEvent } from "react";
import type { ParsedVisit } from "../types";

type Fields = ParsedVisit["fields"];

export const medicineOptions = ["iron", "calcium", "folic acid", "TT injection"] as const;

export interface EditValidation {
  fields: Partial<Fields>;
  errors: string[];
}

function toNumber(value: string): number | null {
  if (!value.trim()) return null;
  const number = Number(value);
  return Number.isInteger(number) ? number : Number.NaN;
}

/** Validates the edit form. Ranges match what the server accepts. */
export function validateEdit(values: {
  patientName: string;
  pregnancyMonth: string;
  bpSystolic: string;
  bpDiastolic: string;
  medicines: string[];
  nextVisit: string;
}): EditValidation {
  const errors: string[] = [];
  const month = toNumber(values.pregnancyMonth);
  const systolic = toNumber(values.bpSystolic);
  const diastolic = toNumber(values.bpDiastolic);
  if (values.patientName.trim().length > 100) errors.push("Naam 100 akshar se chhota rakhein.");
  if (month !== null && (Number.isNaN(month) || month < 1 || month > 9)) errors.push("Mahina 1 se 9 ke beech hona chahiye.");
  if ((systolic === null) !== (diastolic === null)) errors.push("BP ke dono number bharein, jaise 120 aur 80.");
  if (systolic !== null && (Number.isNaN(systolic) || systolic < 60 || systolic > 250)) errors.push("Upar wala BP 60 se 250 ke beech ho.");
  if (diastolic !== null && (Number.isNaN(diastolic) || diastolic < 40 || diastolic > 150)) errors.push("Neeche wala BP 40 se 150 ke beech ho.");
  if (values.nextVisit && !/^\d{4}-\d{2}-\d{2}$/.test(values.nextVisit)) errors.push("Agla checkup sahi tareekh mein likhein.");
  return {
    errors,
    fields: {
      patientName: values.patientName.trim() || null,
      pregnancyMonth: month !== null && !Number.isNaN(month) ? month : null,
      bpSystolic: systolic !== null && !Number.isNaN(systolic) ? systolic : null,
      bpDiastolic: diastolic !== null && !Number.isNaN(diastolic) ? diastolic : null,
      medicines: values.medicines,
      nextVisit: values.nextVisit || null,
    },
  };
}

export function EditDetailsForm({
  fields,
  onSave,
  onCancel,
}: {
  fields: Fields;
  onSave: (fields: Partial<Fields>) => void;
  onCancel: () => void;
}) {
  const [patientName, setPatientName] = useState(fields.patientName ?? "");
  const [pregnancyMonth, setPregnancyMonth] = useState(fields.pregnancyMonth?.toString() ?? "");
  const [bpSystolic, setBpSystolic] = useState(fields.bpSystolic?.toString() ?? "");
  const [bpDiastolic, setBpDiastolic] = useState(fields.bpDiastolic?.toString() ?? "");
  const [medicines, setMedicines] = useState<string[]>(fields.medicines);
  const [nextVisit, setNextVisit] = useState(fields.nextVisit ?? "");
  const [errors, setErrors] = useState<string[]>([]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validateEdit({ patientName, pregnancyMonth, bpSystolic, bpDiastolic, medicines, nextVisit });
    setErrors(result.errors);
    if (result.errors.length === 0) onSave(result.fields);
  }

  function toggleMedicine(name: string) {
    setMedicines((current) => current.includes(name) ? current.filter((item) => item !== name) : [...current, name]);
  }

  return (
    <form className="edit-form" onSubmit={submit} noValidate>
      <label>
        <span>Naam</span>
        <input value={patientName} onChange={(event) => setPatientName(event.target.value)} autoComplete="off" maxLength={100} />
      </label>
      <label>
        <span>Mahina (1-9)</span>
        <input inputMode="numeric" value={pregnancyMonth} onChange={(event) => setPregnancyMonth(event.target.value)} />
      </label>
      <fieldset className="edit-bp">
        <legend>BP</legend>
        <input aria-label="BP upar" inputMode="numeric" placeholder="120" value={bpSystolic} onChange={(event) => setBpSystolic(event.target.value)} />
        <span aria-hidden="true">/</span>
        <input aria-label="BP neeche" inputMode="numeric" placeholder="80" value={bpDiastolic} onChange={(event) => setBpDiastolic(event.target.value)} />
      </fieldset>
      <fieldset className="edit-medicines">
        <legend>Dawai</legend>
        {medicineOptions.map((name) => (
          <label key={name} className="check-chip">
            <input type="checkbox" checked={medicines.includes(name)} onChange={() => toggleMedicine(name)} />
            <span>{name}</span>
          </label>
        ))}
      </fieldset>
      <label>
        <span>Agla checkup</span>
        <input type="date" value={nextVisit} onChange={(event) => setNextVisit(event.target.value)} />
      </label>
      {errors.length > 0 && (
        <ul className="edit-errors" role="alert">
          {errors.map((error) => <li key={error}>{error}</li>)}
        </ul>
      )}
      <div className="edit-actions">
        <button type="submit" className="button-primary">Badlav rakhein</button>
        <button type="button" className="button-outline" onClick={onCancel}>Wapas</button>
      </div>
    </form>
  );
}
