import { useState } from "react";
import {
  CalendarDays,
  Search,
  Check,
  CircleAlert,
  ClipboardList,
  Trash2,
} from "lucide-react";
import type { SavedVisit } from "../types";
import { filterVisits, visitFilterLabels, type VisitFilter } from "../visits/filter";

interface VisitsScreenProps {
  visits: SavedVisit[];
  loaded: boolean;
  showDebug: boolean;
  demoBusy: boolean;
  demoMessage: string;
  pendingDeleteId: string | null;
  onLoadDemo: () => void;
  onClearDemo: () => void;
  onRequestDelete: (id: string) => void;
  onConfirmDelete: (id: string) => void;
  onCancelDelete: () => void;
}

function formatConfirmedAt(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(date).replace(/\b(am|pm)\b/gi, (part) => part.toUpperCase());
}

function formatNextVisit(value: string | null): string {
  if (!value) return "Not set";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(date);
}

function statusFor(visit: SavedVisit): { label: string; className: string; icon: typeof Check | typeof CircleAlert | null } {
  if (visit.isDemo) return { label: "Demo · never synced", className: "status-demo", icon: null };
  if (visit.syncError) return { label: "Needs attention", className: "status-attention", icon: CircleAlert };
  if (visit.synced) return { label: "Synced", className: "status-synced", icon: Check };
  return { label: "Waiting", className: "status-waiting", icon: null };
}

export function VisitsScreen({
  visits,
  loaded,
  showDebug,
  demoBusy,
  demoMessage,
  pendingDeleteId,
  onLoadDemo,
  onClearDemo,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
}: VisitsScreenProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<VisitFilter>("all");
  const allVisits = [...visits].sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt));
  const orderedVisits = filterVisits(allVisits, query, filter);

  return (
    <section className="visits-screen" aria-labelledby="visits-heading">
      <header className="page-heading">
        <div><p className="section-eyebrow">Your records</p><h1 id="visits-heading">Saved visits</h1></div>
        <span className="count-pill">{visits.length}</span>
      </header>

      {loaded && allVisits.length > 0 && (
        <div className="visit-tools">
          <label className="search-box">
            <Search size={18} aria-hidden="true" />
            <span className="visually-hidden">Search visits</span>
            <input
              type="search"
              placeholder="Naam, dawai ya baat se dhoondhein"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="filter-chips" role="group" aria-label="Filter visits">
            {(Object.keys(visitFilterLabels) as VisitFilter[]).map((key) => (
              <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {visitFilterLabels[key]}
              </button>
            ))}
          </div>
        </div>
      )}

      {!loaded ? (
        <div className="loading-list" role="status" aria-label="Loading saved visits">
          <i /><i /><i />
        </div>
      ) : allVisits.length > 0 && orderedVisits.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon"><Search size={26} aria-hidden="true" /></span>
          <h2>Koi visit nahi mili</h2>
          <p>Search ya filter badal kar dekhein.</p>
        </div>
      ) : orderedVisits.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon"><ClipboardList size={28} aria-hidden="true" /></span>
          <h2>Abhi koi visit save nahi hui</h2>
          <p>Record tab par jaakar pehli visit bolkar darj karein.</p>
        </div>
      ) : (
        <div className="visit-list">
          {orderedVisits.map((visit) => {
            const status = statusFor(visit);
            const StatusIcon = status.icon;
            const firstLetter = [...visit.patientName.trim()][0] ?? "?";
            return (
              <article className="visit-card" key={visit.id}>
                <div className="visit-card-top">
                  <span className="patient-avatar" aria-hidden="true">{firstLetter}</span>
                  <div className="visit-person">
                    <h2>{visit.patientName}</h2>
                    <time>{formatConfirmedAt(visit.confirmedAt)}</time>
                  </div>
                  <span className={`visit-status ${status.className}`}>
                    {StatusIcon && <StatusIcon size={15} strokeWidth={2.5} aria-hidden="true" />}
                    {status.label}
                  </span>
                </div>
                <p className="visit-summary">
                  {visit.pregnancyMonth ? `${visit.pregnancyMonth} mahine` : "Mahina baaki"}
                  <span aria-hidden="true"> · </span>
                  BP {visit.bpSystolic !== null && visit.bpDiastolic !== null
                    ? `${visit.bpSystolic}/${visit.bpDiastolic}`
                    : "baaki"}
                </p>
                {visit.medicines.length > 0 && (
                  <div className="medicine-chips" aria-label="Medicines">
                    {visit.medicines.map((medicine) => <span className="medicine-chip" key={medicine}>{medicine}</span>)}
                  </div>
                )}
                <p className="next-visit"><CalendarDays size={17} aria-hidden="true" /> Next: {formatNextVisit(visit.nextVisit)}</p>
                {visit.syncError && <p className="sync-error-copy">{visit.syncError}</p>}
                <details className="visit-more">
                  <summary>What she said <span aria-hidden="true">·</span> More</summary>
                  <div className="visit-more-content">
                    <p className="transcript-copy">{visit.rawTranscript || "Koi transcript save nahi hua."}</p>
                    {showDebug && <p className="debug-detail">parseSource: {visit.parseSource}</p>}
                    {pendingDeleteId === visit.id ? (
                      <div className="delete-confirmation" role="group" aria-label="Confirm visit deletion">
                        <p>Is visit ko is phone se delete karein?</p>
                        <button type="button" className="button-danger" onClick={() => onConfirmDelete(visit.id)}>Haan, delete karein</button>
                        <button type="button" className="button-outline" onClick={onCancelDelete}>Nahi, rakhein</button>
                      </div>
                    ) : (
                      <button type="button" className="delete-link" onClick={() => onRequestDelete(visit.id)}>
                        <Trash2 size={17} aria-hidden="true" /> Delete visit
                      </button>
                    )}
                  </div>
                </details>
              </article>
            );
          })}
        </div>
      )}

      <details className="disclosure-card demo-tools">
        <summary><span>Demo tools <small>for presentation</small></span><span className="disclosure-plus" aria-hidden="true">+</span></summary>
        <p className="demo-note">Made-up patients only. Demo records stay on this phone and are never synced.</p>
        <div className="demo-actions">
          <button type="button" className="button-outline" disabled={demoBusy} onClick={onLoadDemo}>
            {demoBusy ? "Loading..." : "Load demo data"}
          </button>
          <button type="button" className="quiet-button" disabled={demoBusy} onClick={onClearDemo}>Clear demo data</button>
        </div>
        {demoMessage && <p className="demo-message" role="status">{demoMessage}</p>}
      </details>
    </section>
  );
}
