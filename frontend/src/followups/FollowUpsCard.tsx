import { CalendarClock } from "lucide-react";
import type { SavedVisit } from "../types";
import { buildFollowUps, followUpLabel } from "./followups";

function formatDay(value: string): string {
  const date = new Date(`${value}T00:00:00`);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(date);
}

export function FollowUpsCard({ visits, today = new Date() }: { visits: SavedVisit[]; today?: Date }) {
  const followUps = buildFollowUps(visits, today);
  const dueNow = followUps.filter((item) => item.status === "overdue" || item.status === "today").length;

  return (
    <section className="followups-card" aria-labelledby="followups-heading">
      <div className="card-heading">
        <div>
          <h2 id="followups-heading">Aaj kiske ghar jaana hai</h2>
          <p>Follow-ups due in the next 2 weeks</p>
        </div>
        {dueNow > 0 && <span className="due-count" aria-label={`${dueNow} due now`}>{dueNow}</span>}
      </div>
      {followUps.length === 0 ? (
        <p className="followups-empty">Koi follow-up baaki nahi. Visit save karne par agla checkup yahan dikhega.</p>
      ) : (
        <ul className="followups-list">
          {followUps.slice(0, 6).map((item) => (
            <li key={item.lastVisitId} className={`followup-${item.status}`}>
              <CalendarClock size={18} aria-hidden="true" />
              <span className="followup-name">{item.patientName}</span>
              <span className="followup-when">
                <strong>{followUpLabel(item)}</strong>
                <small>{formatDay(item.date)}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
