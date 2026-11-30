import type { SavedVisit } from "../types";
import type { IncentiveConfig } from "../incentives/config";
import { buildClaimSpeech } from "../incentives/speech";
import type { MonthlyClaimSummary } from "./calculations";

function formatAmount(amount: number, currency: string): string {
  const formatted = amount.toLocaleString("en-IN");
  return currency === "INR" ? `₹${formatted}` : `${currency} ${formatted}`;
}

function fixSentence(summary: MonthlyClaimSummary): string {
  const ineligible = summary.lines.filter((line) => !line.eligible);
  if (ineligible.length === 0) return "";
  const messages: string[] = [];
  const problems: Array<[string, string]> = [
    ["BP missing", "BP nahi hai"],
    ["Month missing", "mahina nahi hai"],
    ["Patient name missing", "patient ka naam nahi hai"],
  ];
  for (const [reason, label] of problems) {
    const count = ineligible.filter((line) => line.reasons.includes(reason)).length;
    if (count > 0) messages.push(`${count} visit mein ${label}`);
  }
  const duplicates = ineligible.filter((line) => line.reasons.includes("Same patient, same day")).length;
  if (duplicates > 0) messages.push(`${duplicates} visit same patient, same day duplicate hai`);
  if (messages.length === 0) messages.push(`${ineligible.length} visit ki jaankari adhoori hai`);
  return `${messages.join(". ")}. Inhe sudhaar kar claim badha sakti hain.`;
}

interface EarningsCardProps {
  summary: MonthlyClaimSummary;
  config: IncentiveConfig;
  warning: string | null;
  voiceNotice: string | null;
  speech: string;
  onOpenClaim: () => void;
}

export function EarningsCard({ summary, config, warning, voiceNotice, speech, onOpenClaim }: EarningsCardProps) {
  const incompleteLines = summary.lines.filter((line) => !line.eligible);
  const missingReasons = [...new Set(incompleteLines.flatMap((line) => line.reasons))];
  return (
    <section className="panel earnings-card" id="earnings-card" aria-label="Estimated earnings">
      <div className="result-heading">
        <h2>This month’s estimate</h2>
        <span className="estimate-badge">Estimated</span>
      </div>
      <p className="earnings-amount">{formatAmount(summary.estimatedAmount, config.currency)}</p>
      <p>{summary.eligibleVisits} eligible visits · {summary.ineligibleVisits} incomplete</p>
      {missingReasons.length > 0 && (
        <div className="what-is-missing">
          <strong>What’s missing</strong>
          <ul>{missingReasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
        </div>
      )}
      <p className="spoken-summary" aria-live="polite">{speech}</p>
      {voiceNotice && <p className="voice-notice">{voiceNotice}</p>}
      <p className="disclaimer">{summary.disclaimer}</p>
      {warning && <p className="config-warning" role="alert">{warning}</p>}
      <button className="secondary-button no-print" type="button" onClick={onOpenClaim}>Claim banao</button>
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
  onMonthChange,
  onBack,
  onPrint,
  onDownloadCsv,
}: ClaimScreenProps) {
  const visitById = new Map(visits.map((visit) => [visit.id, visit]));
  const monthLabel = new Intl.DateTimeFormat("en-IN", {
    month: "long",
    year: "numeric",
  }).format(new Date(summary.year, summary.month - 1, 1));
  return (
    <section className="claim-screen">
      <div className="claim-heading">
        <div>
          <h2>Claim summary</h2>
          <p>{monthLabel}</p>
        </div>
        <button type="button" className="secondary-button no-print" onClick={onBack}>Back to visits</button>
      </div>

      <label className="month-picker no-print">
        Claim month
        <input type="month" value={monthValue} onChange={(event) => onMonthChange(event.target.value)} />
      </label>

      <div className="claim-totals">
        <div><span>Total visits</span><strong>{summary.totalVisits}</strong></div>
        <div><span>Eligible</span><strong>{summary.eligibleVisits}</strong></div>
        <div><span>Incomplete</span><strong>{summary.ineligibleVisits}</strong></div>
        <div><span>Estimated</span><strong>{formatAmount(summary.estimatedAmount, config.currency)}</strong></div>
      </div>

      <p className="spoken-summary claim-spoken" aria-live="polite">
        {speech || buildClaimSpeech(summary)}
      </p>
      {voiceNotice && <p className="voice-notice">{voiceNotice}</p>}
      {fixSentence(summary) && <p className="claim-fix">{fixSentence(summary)}</p>}
      <p className="disclaimer">{summary.disclaimer}</p>
      {warning && <p className="config-warning" role="alert">{warning}</p>}

      <div className="claim-actions no-print">
        <button type="button" className="secondary-button" onClick={onPrint}>Print / Save as PDF</button>
        <button type="button" className="secondary-button" onClick={onDownloadCsv}>Download CSV</button>
      </div>

      {summary.totalVisits === 0 ? (
        <p className="empty-claim">Is mahine abhi koi visit record nahi hui.</p>
      ) : (
        <div className="claim-table-wrap">
          <table className="claim-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Patient</th>
                <th>Pregnancy month</th>
                <th>BP</th>
                <th>Medicines</th>
                <th>Next visit</th>
                <th>Eligible</th>
                <th>Amount</th>
                <th>What to fix</th>
              </tr>
            </thead>
            <tbody>
              {summary.lines.map((line) => {
                const visit = visitById.get(line.visitId);
                return (
                  <tr key={line.visitId} className={line.eligible ? "" : "ineligible-row"}>
                    <td>{new Date(line.confirmedAt).toLocaleDateString()}</td>
                    <td>{line.patientName}</td>
                    <td>{visit?.pregnancyMonth ?? "—"}</td>
                    <td>{visit?.bpSystolic !== null && visit?.bpDiastolic !== null && visit
                      ? `${visit.bpSystolic}/${visit.bpDiastolic}`
                      : "—"}</td>
                    <td>{visit?.medicines.join(", ") || "—"}</td>
                    <td>{visit?.nextVisit ?? "—"}</td>
                    <td>{line.eligible ? "Yes" : "No"}</td>
                    <td>{formatAmount(line.amount, config.currency)}</td>
                    <td>{line.reasons.join("; ") || "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
