import { useEffect, useState, type FormEvent } from "react";
import {
  CalendarCheck,
  CalendarDays,
  Check,
  Circle,
  CircleAlert,
  HeartPulse,
  Mic,
  Pill,
  Square,
  UserRound,
  Volume2,
  type LucideIcon,
} from "lucide-react";
import type { ConversationState } from "../conversation";
import { missingFieldPrompts } from "../conversation";
import type { AnswerField, ParsedVisit, SavedVisit } from "../types";
import { FollowUpsCard } from "../followups/FollowUpsCard";
import type { PatientResolution } from "../patients/patients";
import { EditDetailsForm } from "./EditDetailsForm";
import type { VoiceProviderName } from "../voice/voiceProvider";

type Language = "hi-IN" | "en-IN";

interface RecordScreenProps {
  dateLabel: string;
  language: Language;
  onLanguageChange: (language: Language) => void;
  listening: boolean;
  speaking: boolean;
  onMicToggle: () => void;
  isListenSupported: boolean;
  voiceError: string;
  voiceNotice: string | null;
  voiceProviderName: VoiceProviderName;
  conversation: ConversationState;
  prompt: string;
  result: ParsedVisit | null;
  fieldMissing: AnswerField | null;
  typedText: string;
  onTypedTextChange: (text: string) => void;
  onTypedStart: (text: string) => void;
  onConfirmYes: () => void;
  onConfirmNo: () => void;
  onFixField: (field: AnswerField) => void;
  onCancelDraft: () => void;
  onResetFlow: () => void;
  onUseTyping: () => void;
  saveError: string;
  successName: string;
  showDebug: boolean;
  savedVisits: SavedVisit[];
  patientResolution: PatientResolution;
  needsPatientChoice: boolean;
  chosenPatientId: string | null;
  onChoosePatient: (patientId: string | "new") => void;
  onEditFields: (fields: Partial<ParsedVisit["fields"]>) => void;
}

function formatShortDate(value: string | null): string {
  if (!value) return "—";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(date);
}

function PatientChooser({
  resolution,
  onChoose,
}: {
  resolution: Extract<PatientResolution, { kind: "ambiguous" }>;
  onChoose: (patientId: string | "new") => void;
}) {
  return (
    <div className="patient-chooser" role="group" aria-label="Choose the patient">
      {resolution.choices.map((patient, index) => (
        <button type="button" key={patient.patientId} onClick={() => onChoose(patient.patientId)}>
          <strong>{["Pehli", "Doosri", "Teesri", "Chauthi"][index] ?? index + 1}: {patient.patientName}</strong>
          <span>
            {patient.lastPregnancyMonth ? `${patient.lastPregnancyMonth} mahine · ` : ""}
            Last visit {formatShortDate(patient.lastConfirmedAt)} · {patient.visitCount} visit{patient.visitCount === 1 ? "" : "s"}
          </span>
        </button>
      ))}
      <button type="button" className="is-new" onClick={() => onChoose("new")}>
        <strong>Nayi mareez</strong>
        <span>Is naam ki naya record banayein</span>
      </button>
    </div>
  );
}

const wideScreenQuery = "(min-width: 900px)";

function isWideScreen(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(wideScreenQuery).matches;
}

const intentLabels: Record<ParsedVisit["intent"], string> = {
  record_visit: "Visit record",
  make_claim: "Claim",
  check_earnings: "Kamai",
};

function formatNextVisit(value: string | null): string {
  if (!value) return "";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(date);
}

function DetailRow({
  icon: Icon,
  label,
  hindi,
  value,
  missing,
}: {
  icon: LucideIcon;
  label: string;
  hindi: string;
  value: string | number | null;
  missing: boolean;
}) {
  return (
    <div className={`detail-row${missing ? " is-missing" : ""}`}>
      <Icon className="detail-icon" size={20} aria-hidden="true" />
      <div className="detail-copy">
        <div className="detail-label">{label}<span lang="hi">{hindi}</span></div>
        <div className="detail-value">{missing ? "Abhi nahi mila" : value}</div>
      </div>
      <span className="detail-status" aria-label={missing ? "Jaankari baaki" : "Jaankari mil gayi"}>
        {missing ? <Circle size={16} aria-hidden="true" /> : <Check size={18} aria-hidden="true" />}
        {missing && <span>baaki</span>}
      </span>
    </div>
  );
}

export function RecordScreen({
  dateLabel,
  language,
  onLanguageChange,
  listening,
  speaking,
  onMicToggle,
  isListenSupported,
  voiceError,
  voiceNotice,
  voiceProviderName,
  conversation,
  prompt,
  result,
  fieldMissing,
  typedText,
  onTypedTextChange,
  onTypedStart,
  onConfirmYes,
  onConfirmNo,
  onFixField,
  onCancelDraft,
  onResetFlow,
  onUseTyping,
  saveError,
  successName,
  showDebug,
  savedVisits,
  patientResolution,
  needsPatientChoice,
  chosenPatientId,
  onChoosePatient,
  onEditFields,
}: RecordScreenProps) {
  const [editing, setEditing] = useState(false);
  const [typeOpen, setTypeOpen] = useState(isWideScreen);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const active = conversation.status !== "idle" && conversation.status !== "cancelled";
  const saved = conversation.status === "saved";
  const confirming = conversation.status === "confirming";
  const fields = conversation.fields;
  const transcript = conversation.transcripts[conversation.transcripts.length - 1];

  // Close the editor whenever the visit is saved, cancelled or a new one starts.
  useEffect(() => {
    if (!active || saved) setEditing(false);
  }, [active, saved]);

  function submitTyped(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onTypedStart(typedText);
  }

  return (
    <section className="record-view" aria-labelledby="record-heading">
      <header className="greeting-block">
        <div>
          <p className="greeting-kicker">Aapka swagat hai</p>
          <h1 id="record-heading">Namaste</h1>
          <p className="greeting-subtitle">Visit bolkar record karein</p>
        </div>
        <time className="today-label">{dateLabel}</time>
      </header>

      <div className="language-segment" role="group" aria-label="Choose language">
        <button type="button" lang="hi" aria-pressed={language === "hi-IN"} onClick={() => onLanguageChange("hi-IN")}>
          हिन्दी
        </button>
        <button type="button" aria-pressed={language === "en-IN"} onClick={() => onLanguageChange("en-IN")}>
          English
        </button>
      </div>

      <section className="voice-hero" aria-label="Voice recording">
        <button
          type="button"
          className={`mic-button${listening ? " is-listening" : ""}${speaking ? " is-speaking" : ""}`}
          onClick={onMicToggle}
          aria-label={listening ? "Stop listening" : speaking ? "Listening and read-back controls" : "Start listening"}
          aria-pressed={listening}
        >
          {speaking && !listening
            ? <Volume2 size={38} strokeWidth={2} aria-hidden="true" />
            : listening
              ? <Square size={30} fill="currentColor" strokeWidth={1.8} aria-hidden="true" />
              : <Mic size={40} strokeWidth={2} aria-hidden="true" />}
        </button>
        <div className="voice-state" aria-live="polite">
          <strong>{listening ? "Sun rahi hoon..." : speaking ? "Padh rahi hoon..." : "Bolne ke liye dabayein"}</strong>
          {listening && (
            <span className="sound-bars" aria-hidden="true">
              <i /><i /><i /><i /><i />
            </span>
          )}
        </div>
        {listening && (
          <p className="live-transcript" role="status" aria-live="polite">
            Aap boliye, main sun rahi hoon.
          </p>
        )}
        {voiceError && (
          <div className="voice-error" role="alert">
            <CircleAlert size={20} aria-hidden="true" />
            <div><strong>Awaaz sunai nahi di</strong><span>{voiceError}</span></div>
            <button type="button" onClick={() => { setTypeOpen(true); onUseTyping(); }}>Type karein</button>
          </div>
        )}
        {!isListenSupported && (
          <div className="voice-error" role="status">
            <CircleAlert size={20} aria-hidden="true" />
            <div><strong>Voice input unavailable</strong><span>Is browser mein voice input nahi chalta. Type karke bhejein.</span></div>
            <button type="button" onClick={() => { setTypeOpen(true); onUseTyping(); }}>Type karein</button>
          </div>
        )}
        {voiceNotice && <p className="voice-notice">{voiceNotice}</p>}
      </section>

      <section className={`conversation-card${confirming ? " is-confirming" : ""}`} aria-live="polite" aria-atomic="true">
        <div className="conversation-meta">
          <span className="section-eyebrow">{confirming ? "Review before saving" : active ? "Follow-up" : "Aapki visit"}</span>
          {result && <span className="intent-badge">{intentLabels[result.intent]}</span>}
          {showDebug && result && <code className="debug-label">{result.intent}</code>}
          {showDebug && <code className="debug-label">{voiceProviderName}</code>}
          {conversation.status === "askingMissing" && <span className="step-indicator">Agla sawaal</span>}
        </div>
        <p className="conversation-prompt">
          {prompt || (active ? "Visit ki jaankari yahan dikhegi." : "Aaj ki ANC visit batayein. Main zaroori sawaal poochhungi.")}
        </p>
        {transcript && active && !listening && (
          <blockquote className="heard-transcript">
            <span>Aapne kaha</span> “{transcript}”
          </blockquote>
        )}
        {confirming && conversation.waitingForFieldChoice && (
          <div className="field-buttons" aria-label="Choose a field to change">
            <button type="button" onClick={() => onFixField("bp")}>BP</button>
            <button type="button" onClick={() => onFixField("pregnancyMonth")}>Mahina</button>
            <button type="button" onClick={() => onFixField("medicines")}>Goli</button>
            <button type="button" onClick={() => onFixField("nextVisit")}>Agla checkup</button>
          </div>
        )}
        {needsPatientChoice && patientResolution.kind === "ambiguous" && (
          <PatientChooser resolution={patientResolution} onChoose={onChoosePatient} />
        )}
        {confirming && !conversation.waitingForFieldChoice && !needsPatientChoice && (
          <>
          {patientResolution.kind === "existing" && !chosenPatientId && (
            <p className="patient-note">Purani mareez: pichhli visit {formatShortDate(patientResolution.patient.lastConfirmedAt)} ko.</p>
          )}
          {chosenPatientId && (() => {
            const chosen = patientResolution.kind === "ambiguous"
              ? patientResolution.choices.find((patient) => patient.patientId === chosenPatientId)
              : undefined;
            return (
              <p className="patient-note">
                {chosen
                  ? `Chuni gayi: ${chosen.patientName}${chosen.lastPregnancyMonth ? `, ${chosen.lastPregnancyMonth} mahine` : ""} (pichhli visit ${formatShortDate(chosen.lastConfirmedAt)})`
                  : "Nayi mareez ka record banega."}
              </p>
            );
          })()}
          {patientResolution.kind === "new" && !chosenPatientId && (
            <p className="patient-note">Nayi mareez ka record banega.</p>
          )}
          <div className="confirm-actions">
            <button type="button" className="button-primary" onClick={onConfirmYes}>
              <Check size={20} aria-hidden="true" /> Haan, save karo
            </button>
            <button type="button" className="button-outline" onClick={onConfirmNo}>
              Nahi, badlo
            </button>
          </div>
          </>
        )}
        {active && !saved && (
          <button type="button" className="quiet-button cancel-draft" onClick={onCancelDraft}>Cancel</button>
        )}
      </section>

      <div className="record-side">
      <section className="details-card" aria-labelledby="details-heading">
        <div className="card-heading">
          <div><h2 id="details-heading">Collected details</h2><p>Visit ki jaankari</p></div>
          {active && !saved && !editing && (
            <button type="button" className="edit-toggle" onClick={() => setEditing(true)}>Edit</button>
          )}
          {showDebug && result && <span className="debug-label">parseSource: {result.parseSource}</span>}
        </div>
        {editing && active && !saved && (
          <EditDetailsForm
            fields={fields}
            onSave={(changes) => { onEditFields(changes); setEditing(false); }}
            onCancel={() => setEditing(false)}
          />
        )}
        {!active && <p className="details-hint">Bolne ya likhne ke baad yeh jaankari apne aap bharegi.</p>}
        {!(editing && active && !saved) && (
          <div className={`details-list${active ? "" : " is-idle"}`}>
            <DetailRow icon={UserRound} label="Name" hindi="Naam" value={fields.patientName} missing={!fields.patientName} />
            <DetailRow icon={CalendarDays} label="Pregnancy month" hindi="Mahina" value={fields.pregnancyMonth} missing={fields.pregnancyMonth === null} />
            <DetailRow
              icon={HeartPulse}
              label="Blood pressure"
              hindi="BP"
              value={fields.bpSystolic !== null && fields.bpDiastolic !== null ? `${fields.bpSystolic}/${fields.bpDiastolic}` : null}
              missing={fields.bpSystolic === null || fields.bpDiastolic === null}
            />
            <DetailRow icon={Pill} label="Medicines" hindi="Dawai" value={fields.medicines.length ? fields.medicines.join(", ") : null} missing={!fields.medicines.length} />
            <DetailRow icon={CalendarCheck} label="Next checkup" hindi="Agla checkup" value={formatNextVisit(fields.nextVisit)} missing={!fields.nextVisit} />
          </div>
        )}
        {fieldMissing && <p className="missing-line">{missingFieldPrompts[fieldMissing]}</p>}
        {conversation.flags.length > 0 && conversation.flags.map((flag) => (
          <div className="review-flags" role="status" key={flag}>
            <CircleAlert size={18} aria-hidden="true" />
            <span>{flag === "bp_unusual" ? "BP ko ek baar phir check karein." : flag === "bp_high_pregnancy" ? "BP zyada hai, ANM ko turant batayein." : flag === "month_out_of_range" ? "Garbh ke mahine ko check karein." : flag === "month_range" ? "Mahina pakka nahi bataya gaya. Ek number batayein." : "Ek jaankari dobara check karein."}</span>
          </div>
        ))}
        {showDebug && result && <p className="debug-detail">Intent: {result.intent} · Source: {result.parseSource}</p>}
      </section>

      {saved && (
        <section className="success-card" role="status" aria-live="polite">
          <div className="success-mark"><Check size={26} aria-hidden="true" /></div>
          <div><h2>Visit save ho gayi</h2><p>{successName} ka record is phone par surakshit hai.</p></div>
          <button type="button" className="button-primary" onClick={onResetFlow}>Agli visit record karo</button>
        </section>
      )}
      {saveError && <p className="error-message" role="alert">{saveError}</p>}
      <FollowUpsCard visits={savedVisits} />
      </div>

      <details className="disclosure-card" open={typeOpen} onToggle={(event) => setTypeOpen(event.currentTarget.open)}>
        <summary><span>Type instead <small lang="hi">Likhkar bhejein</small></span><span className="disclosure-plus" aria-hidden="true">+</span></summary>
        <form onSubmit={submitTyped} className="typed-form">
          <label htmlFor="visit-text">Visit ki baat ya jawaab likhein</label>
          <textarea
            id="visit-text"
            value={typedText}
            onChange={(event) => onTypedTextChange(event.target.value)}
            placeholder="Jaise: Sunita saat mahine pregnant hai..."
            rows={3}
          />
          <button type="submit" className="button-primary" disabled={!typedText.trim()}>
            {conversation.status === "idle" || conversation.status === "cancelled" ? "Parse / shuru karein" : "Jawaab bhejein"}
          </button>
        </form>
      </details>

      <details className="disclosure-card examples-disclosure" open={examplesOpen} onToggle={(event) => setExamplesOpen(event.currentTarget.open)}>
        <summary><span>Try an example <small lang="hi">Udaharan</small></span><span className="disclosure-plus" aria-hidden="true">+</span></summary>
        <div className="example-list">
          <button type="button" onClick={() => onTypedStart("Sunita, saat mahine pregnant, BP 130 by 90, iron ki goli di, agla checkup 12 tareekh")}>
            Sunita, saat mahine pregnant, BP 130 by 90, iron ki goli di, agla checkup 12 tareekh
          </button>
          <button type="button" onClick={() => onTypedStart("Rekha ka aathva mahina chal raha hai, BP 110 by 70, calcium di, agla checkup kal")}>
            Rekha ka aathva mahina chal raha hai, BP 110 by 70, calcium di, agla checkup kal
          </button>
          <button type="button" lang="hi" onClick={() => onTypedStart("सुनीता सात महीने प्रेग्नेंट बीपी 130 बाय 90 आयरन की गोली दी अगला चेकअप 12 तारीख")}>
            सुनीता सात महीने प्रेग्नेंट बीपी 130 बाय 90 आयरन की गोली दी अगला चेकअप 12 तारीख
          </button>
        </div>
      </details>
    </section>
  );
}
