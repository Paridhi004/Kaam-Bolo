import {
  ArrowLeft,
  CalendarDays,
  CircleAlert,
  IndianRupee,
  Printer,
  ReceiptText,
} from "lucide-react";
import type { SavedVisit } from "../types";
import type { IncentiveConfig } from "../incentives/config";
import type { EarningsPresentation } from "../incentives/speech";
import { buildClaimSpeech } from "../incentives/speech";
import type { MonthlyClaimSummary } from "./calculations";

function formatAmount(amount: number, currency: string): string {
  const formatted = amount.toLocaleString("en-IN");
  return currency === "INR" ? `₹${formatted}` : `${currency} ${formatted}`;
}

function monthLabel(year: number, month: number): string {
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" })
    .format(new Date(year, month - 1, 1));
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function formatNextVisit(value: string | null | undefined): string {
  if (!value) return "—";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(date);
}

function missingLabel(reason: string): string {
  const labels: Record<string, string> = {
    "BP missing": "BP ki jaankari add karein",
    "Month missing": "Garbh ka mahina add karein",
    "Patient name missing": "Mareez ka naam add karein",
    "Same patient, same day": "Is patient ki aaj ki visit pehle hi gini gayi",
    "Visit not confirmed": "Visit confirm karke save karein",
  };
  return labels[reason] ?? reason;
}

function fixSentence(summary: MonthlyClaimSummary): string {
  const ineligible = summary.lines.filter((line) => !line.eligible);
  if (ineligible.length === 0) return "";
  const problems: Array<[string, string]> = [
    ["BP missing", "BP nahi hai"],
    ["Month missing", "mahina nahi hai"],
    ["Patient name missing", "patient ka naam nahi hai"],
  ];
  const messages = problems.flatMap(([reason, label]) => {
    const count = ineligible.filter((line) => line.reasons.includes(reason)).length;
    return count > 0 ? [`${count} visit mein ${label}`] : [];
  });
  const duplicates = ineligible.filter((line) => line.reasons.includes("Same patient, same day")).length;
  if (duplicates > 0) messages.push(`${duplicates} visit same patient, same day duplicate hai`);
  if (messages.length === 0) messages.push(`${ineligible.length} visit ki jaankari adhoori hai`);
  return `${messages.join(". ")}. Inhe sudhaar kar claim badha sakti hain.`;
}

interface EarningsCardProps {
  presentation: EarningsPresentation;
  config: IncentiveConfig;
  warning: string | null;
  voiceNotice: string | null;
  intentLabel?: string | null;
  onOpenClaim: () => void;
}

export function EarningsCard({ presentation, config, warning, voiceNotice, intentLabel, onOpenClaim }: EarningsCardProps) {
  const { summary, speech } = presentation;
  const incompleteLines = summary.lines.filter((line) => !line.eligible);
  const missingReasons = [...new Set(incompleteLines.flatMap((line) => line.reasons))];

  return (
    <section className="earnings-view" aria-labelledby="earnings-heading">
      <header className="page-heading">
        <div><p className="section-eyebrow">Aapki mehnat ka hisaab</p><h1 id="earnings-heading">Earnings</h1></div>
        {intentLabel && <span className="intent-badge">{intentLabel}</span>}
      </header>
      <article className="earnings-hero">
        <div className="earnings-month-row">
          <div className="month-mark"><CalendarDays size={20} aria-hidden="true" /><span>{monthLabel(summary.year, summary.month)}</span></div>
          <span className="estimate-pill">Estimated</span>
        </div>
        <p className="earnings-label">Estimated amount</p>
        <p className="earnings-amount">{formatAmount(summary.estimatedAmount, config.currency)}</p>
        <div className="earnings-stats" aria-label="Monthly visit counts">
          <div><strong>{summary.eligibleVisits}</strong><span>Eligible visits</span></div>
          <div><strong>{summary.ineligibleVisits}</strong><span>Incomplete</span></div>
        </div>
        {missingReasons.length > 0 && (
          <div className="missing-summary">
            <h2>What's missing</h2>
            <ul>{missingReasons.map((reason) => (
              <li key={reason}><CircleAlert size={18} aria-hidden="true" /><span>{missingLabel(reason)}</span></li>
            ))}</ul>
          </div>
        )}
        {summary.totalVisits === 0 && <p className="earnings-empty">Is mahine abhi koi visit record nahi hui.</p>}
        <p className="spoken-summary" aria-live="polite">{speech}</p>
        {voiceNotice && <p className="voice-notice">{voiceNotice}</p>}
        <p className="disclaimer">{summary.disclaimer}</p>
        {warning && <p className="config-warning" role="alert">{warning}</p>}
        <button className="button-primary claim-button" type="button" onClick={onOpenClaim}>
          <ReceiptText size={20} aria-hidden="true" /> Claim banao
        </button>
      </article>
    </section>
  );
}

interface ClaimScreenProps {
  monthValue: string;
  summary: MonthlyClaimSummary;
  visits: SavedVisit[];
  config: IncentiveConfig;
  warning: string | null;
  voiceNotice: string | null;
  speech: string;
  intentLabel?: string | null;
  onMonthChange: (month: string) => void;
  onBack: () => void;
  onPrint: () => void;
  onDownloadCsv: () => void;
}

export function ClaimScreen({
  monthValue,
  summary,
  visits,
  config,
  warning,
  voiceNotice,
  speech,
  intentLabel,
  onMonthChange,
  onBack,
  onPrint,
  onDownloadCsv,
}: ClaimScreenProps) {
  const visitById = new Map(visits.map((visit) => [visit.id, visit]));
  const columns = [
    "Date",
    "Patient",
    "Pregnancy month",
    "BP",
    "Medicines",
    "Next visit",
    "Eligible",
    "Amount",
    "What to fix",
  ];

  return (
    <section className="claim-screen" aria-labelledby="claim-heading">
      <header className="claim-page-heading">
        <button type="button" className="back-button no-print" onClick={onBack}>
          <ArrowLeft size={20} aria-hidden="true" /> Back
        </button>
        <div className="claim-title">
          <p className="section-eyebrow">{monthLabel(summary.year, summary.month)}</p>
          <h1 id="claim-heading">Claim summary</h1>
          {intentLabel && <span className="intent-badge claim-intent">{intentLabel}</span>}
        </div>
        <label className="month-picker no-print">
          <span>Claim month</span>
          <input type="month" value={monthValue} onChange={(event) => onMonthChange(event.target.value)} />
        </label>
      </header>

      <div className="claim-stats">
        <div><span>Total visits</span><strong>{summary.totalVisits}</strong></div>
        <div><span>Eligible</span><strong>{summary.eligibleVisits}</strong></div>
        <div><span>Incomplete</span><strong>{summary.ineligibleVisits}</strong></div>
        <div><span>Estimated</span><strong>{formatAmount(summary.estimatedAmount, config.currency)}</strong></div>
      </div>

      <p className="spoken-summary claim-spoken" aria-live="polite">{speech || buildClaimSpeech(summary)}</p>
      {voiceNotice && <p className="voice-notice">{voiceNotice}</p>}
      {fixSentence(summary) && <p className="claim-fix">{fixSentence(summary)}</p>}
      <p className="disclaimer">{summary.disclaimer}</p>
      {warning && <p className="config-warning" role="alert">{warning}</p>}

      <div className="claim-actions no-print">
        <button type="button" className="button-outline" onClick={onPrint}><Printer size={19} aria-hidden="true" /> Print / PDF</button>
        <button type="button" className="button-outline" onClick={onDownloadCsv}><IndianRupee size={19} aria-hidden="true" /> CSV</button>
      </div>

      {summary.totalVisits === 0 ? (
        <div className="empty-state claim-empty">
          <span className="empty-icon"><ReceiptText size={27} aria-hidden="true" /></span>
          <h2>Is mahine abhi koi visit record nahi hui</h2>
          <p>Saved and confirmed visits will appear here.</p>
        </div>
      ) : (
        <>
          <div className="claim-cards">
            {summary.lines.map((line) => {
              const visit = visitById.get(line.visitId);
              return (
                <article className={`claim-visit-card${line.eligible ? "" : " is-ineligible"}`} key={line.visitId}>
                  <div className="claim-visit-top">
                    <div><span className="claim-visit-date">{formatDate(line.confirmedAt)}</span><h2>{line.patientName}</h2></div>
                    <span className={`eligibility-pill${line.eligible ? " is-eligible" : " is-ineligible"}`}>
                      {line.eligible ? "Eligible" : "Needs details"}
                    </span>
                  </div>
                  <div className="claim-visit-grid">
                    <span><small>Pregnancy month</small>{visit?.pregnancyMonth ?? "—"}</span>
                    <span><small>BP</small>{visit?.bpSystolic !== null && visit?.bpDiastolic !== null && visit
                      ? `${visit.bpSystolic}/${visit.bpDiastolic}`
                      : "—"}</span>
                    <span><small>Medicines</small>{visit?.medicines.join(", ") || "—"}</span>
                    <span><small>Next visit</small>{formatNextVisit(visit?.nextVisit)}</span>
                    <span><small>Amount</small>{formatAmount(line.amount, config.currency)}</span>
                  </div>
                  {!line.eligible && (
                    <p className="claim-reason"><CircleAlert size={18} aria-hidden="true" />
                      {line.reasons.map(missingLabel).join(" · ")}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
          <div className="claim-table-wrap">
            <table className="claim-table">
              <thead><tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
              <tbody>
                {summary.lines.map((line) => {
                  const visit = visitById.get(line.visitId);
                  return (
                    <tr key={line.visitId} className={line.eligible ? "" : "ineligible-row"}>
                      <td>{formatDate(line.confirmedAt)}</td>
                      <td>{line.patientName}</td>
                      <td>{visit?.pregnancyMonth ?? "—"}</td>
                      <td>{visit?.bpSystolic !== null && visit?.bpDiastolic !== null && visit
                        ? `${visit.bpSystolic}/${visit.bpDiastolic}`
                        : "—"}</td>
                      <td>{visit?.medicines.join(", ") || "—"}</td>
                      <td>{formatNextVisit(visit?.nextVisit)}</td>
                      <td>{line.eligible ? "Yes" : "No"}</td>
                      <td>{formatAmount(line.amount, config.currency)}</td>
                      <td>{line.reasons.map(missingLabel).join("; ") || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
