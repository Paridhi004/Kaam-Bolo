import { useEffect, useReducer, useState } from "react";
import type { ParsedVisit, SavedVisit } from "../types";
import { parseUtterance } from "../parser";
import { sampleSentences } from "../parser/sampleSentences";
import { getVoiceProvider } from "../voice/voiceProvider";
import {
  buildReadback,
  detectField,
  detectYesNo,
  isSkipAnswer,
  conversationReducer,
  initialConversationState,
  missingFieldPrompts,
  parseBPAnswer,
  parseMedicinesAnswer,
  parseMonthAnswer,
  parseNameAnswer,
  parseNextVisitAnswer,
} from "../conversation";
import { deleteVisit, listVisits, retryRejected, saveVisit } from "../db";
import { deleteRemoteVisit, syncPending } from "../sync";
import type { SyncSummary } from "../sync";
import { buildClaimCsv, buildMonthlySummary } from "../claims";
import { ClaimScreen, EarningsCard } from "../claims/ClaimViews";
import { clearDemoData, loadDemoData } from "../demo/demoData";
import { incentiveConfig, incentiveConfigWarning } from "../incentives/config";
import { buildClaimSpeech, buildEarningsSpeech } from "../incentives/speech";

type ListeningState = "idle" | "listening";

export default function Home() {
  const [language, setLanguage] = useState<"hi-IN" | "en-IN">("hi-IN");
  const [typedText, setTypedText] = useState("");
  const [conversation, dispatch] = useReducer(conversationReducer, undefined, initialConversationState);
  const [result, setResult] = useState<ParsedVisit | null>(null);
  const [listening, setListening] = useState<ListeningState>("idle");
  const [savedVisits, setSavedVisits] = useState<SavedVisit[]>([]);
  const [saveError, setSaveError] = useState("");
  const [successName, setSuccessName] = useState("");
  const [voiceError, setVoiceError] = useState("");
  const [isTypedFlow, setIsTypedFlow] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator === "undefined" || navigator.onLine);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncSummary, setSyncSummary] = useState<SyncSummary>({ sent: 0, accepted: 0, rejected: 0, status: "idle" });
  const [lastSuccessfulSync, setLastSuccessfulSync] = useState<string | null>(null);
  const [visitsLoaded, setVisitsLoaded] = useState(false);
  const [intentRequest, setIntentRequest] = useState(0);
  const [claimOpen, setClaimOpen] = useState(false);
  const [claimMonth, setClaimMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const [earningsSpeech, setEarningsSpeech] = useState("");
  const [claimSpeech, setClaimSpeech] = useState("");
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoMessage, setDemoMessage] = useState("");
  const voiceProvider = getVoiceProvider();
  const voiceNotice = voiceProvider.getSpeakNotice(language);

  async function refreshVisits() {
    try {
      const visits = await listVisits();
      setSavedVisits(visits);
      setVisitsLoaded(true);
      const latestSyncedAt = visits.reduce<string | null>((latest, visit) => {
        if (!visit.syncedAt) return latest;
        return latest && latest > visit.syncedAt ? latest : visit.syncedAt;
      }, null);
      if (latestSyncedAt) {
        setLastSuccessfulSync((current) => (
          current && current > latestSyncedAt ? current : latestSyncedAt
        ));
      }
    } catch (error) {
      setVisitsLoaded(true);
      setSaveError(error instanceof Error ? error.message : "Could not load saved visits.");
    }
  }

  async function performSync() {
    setIsSyncing(true);
    const summary = await syncPending();
    setSyncSummary(summary);
    if (summary.status === "synced" || summary.accepted > 0) {
      setLastSuccessfulSync(new Date().toISOString());
    }
    await refreshVisits();
    if (summary.status !== "already-running") setIsSyncing(false);
  }

  useEffect(() => {
    void refreshVisits();
    void performSync();

    const updateOnline = () => {
      setIsOnline(true);
      void performSync();
    };
    const updateOffline = () => setIsOnline(false);
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOffline);
    const interval = window.setInterval(() => {
      if (navigator.onLine) void performSync();
    }, 30_000);
    return () => {
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOffline);
      window.clearInterval(interval);
    };
  }, []);

  const spokenPrompt = conversation.status === "confirming" && !conversation.waitingForFieldChoice
    ? buildReadback(conversation.fields, language, conversation.flags)
    : conversation.prompt;

  const now = new Date();
  const currentMonthSummary = buildMonthlySummary(
    savedVisits,
    incentiveConfig,
    now.getFullYear(),
    now.getMonth() + 1,
  );
  const [claimYearText, claimMonthText] = claimMonth.split("-");
  const claimYear = Number(claimYearText);
  const selectedClaimMonth = Number(claimMonthText);
  const validClaimMonth = Number.isInteger(claimYear)
    && Number.isInteger(selectedClaimMonth)
    && selectedClaimMonth >= 1
    && selectedClaimMonth <= 12;
  const claimSummary = buildMonthlySummary(
    savedVisits,
    incentiveConfig,
    validClaimMonth ? claimYear : now.getFullYear(),
    validClaimMonth ? selectedClaimMonth : now.getMonth() + 1,
  );

  useEffect(() => {
    if (intentRequest === 0 || !visitsLoaded || !result) return;
    if (result.intent === "check_earnings") {
      const sentence = buildEarningsSpeech(currentMonthSummary);
      setClaimOpen(false);
      setEarningsSpeech(sentence);
      void voiceProvider.speak(sentence, language);
    } else if (result.intent === "make_claim") {
      const sentence = buildClaimSpeech(claimSummary);
      setClaimOpen(true);
      setClaimSpeech(sentence);
      void voiceProvider.speak(sentence, language);
    }
  }, [intentRequest, visitsLoaded, language]);

  function openClaim() {
    setClaimSpeech(buildClaimSpeech(claimSummary));
    setClaimOpen(true);
  }

  function updateClaimMonth(value: string) {
    setClaimMonth(value);
    const [yearText, monthText] = value.split("-");
    const year = Number(yearText);
    const month = Number(monthText);
    if (Number.isInteger(year) && Number.isInteger(month) && month >= 1 && month <= 12) {
      setClaimSpeech(buildClaimSpeech(buildMonthlySummary(savedVisits, incentiveConfig, year, month)));
    }
  }

  function downloadClaimCsv() {
    const csv = buildClaimCsv(claimSummary, savedVisits);
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `kaam-bolo-claim-${claimSummary.year}-${String(claimSummary.month).padStart(2, "0")}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  async function addDemoData() {
    setDemoBusy(true);
    setDemoMessage("");
    try {
      const visits = await loadDemoData();
      await refreshVisits();
      setDemoMessage(`${visits.length} made-up demo visits loaded on this device.`);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not load demo data.");
    } finally {
      setDemoBusy(false);
    }
  }

  async function removeDemoData() {
    setDemoBusy(true);
    setDemoMessage("");
    try {
      const removed = await clearDemoData();
      await refreshVisits();
      setDemoMessage(`${removed} demo visit${removed === 1 ? "" : "s"} cleared.`);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not clear demo data.");
    } finally {
      setDemoBusy(false);
    }
  }

  useEffect(() => {
    if (!spokenPrompt || conversation.status === "idle" || conversation.status === "saved" || conversation.status === "cancelled") return;
    if (isTypedFlow) return;
    void voiceProvider.speak(spokenPrompt, language);
  }, [spokenPrompt, conversation.status, language, isTypedFlow]);

  function startTyped(text: string) {
    setIsTypedFlow(true);
    setTypedText(text);
    if (!text.trim()) return;
    processUtterance(text);
  }

  function processUtterance(text: string) {
    if (conversation.status === "idle" || conversation.status === "cancelled") {
      const parsed = parseUtterance(text);
      setResult(parsed);
      if (parsed.intent === "record_visit") dispatch({ type: "HEARD", visit: parsed });
      else if (parsed.intent === "make_claim" || parsed.intent === "check_earnings") {
        setIntentRequest((request) => request + 1);
      }
      return;
    }
    submitAnswer(text);
  }

  function submitAnswer(answer: string) {
    if (!answer.trim()) return;
    setTypedText("");

    if (conversation.status === "confirming" && conversation.waitingForFieldChoice) {
      const field = detectField(answer);
      if (field) dispatch({ type: "FIX_FIELD", field });
      else setSaveError("Choose a field below: BP, mahina, goli, or agla checkup.");
      return;
    }

    if (conversation.status === "confirming") {
      const decision = detectYesNo(answer);
      if (decision === "yes") void confirmYes();
      else if (decision === "no") dispatch({ type: "CONFIRM_NO" });
      else dispatch({ type: "UNKNOWN_CONFIRMATION" });
      return;
    }

    if (conversation.status === "askingMissing" && conversation.currentQuestion) {
      const field = conversation.currentQuestion;
      if (isSkipAnswer(answer)) {
        dispatch({ type: "ANSWER", answer });
        return;
      }
      let fields: Partial<ParsedVisit["fields"]> = {};
      let understood = false;
      if (field === "patientName") {
        const patientName = parseNameAnswer(answer);
        fields = { patientName }; understood = Boolean(patientName);
      } else if (field === "bp") {
        const bp = parseBPAnswer(answer);
        fields = { bpSystolic: bp.systolic, bpDiastolic: bp.diastolic };
        understood = bp.systolic !== null && bp.diastolic !== null;
      } else if (field === "pregnancyMonth") {
        const pregnancyMonth = parseMonthAnswer(answer);
        fields = { pregnancyMonth }; understood = pregnancyMonth !== null;
      } else if (field === "medicines") {
        const medicines = parseMedicinesAnswer(answer);
        fields = { medicines }; understood = medicines.length > 0;
      } else if (field === "nextVisit") {
        const nextVisit = parseNextVisitAnswer(answer, new Date());
        fields = { nextVisit }; understood = Boolean(nextVisit);
      }
      dispatch({ type: "ANSWER", answer, fields, understood });
    }
  }

  async function confirmYes() {
    if (!conversation.fields.patientName) {
      setSaveError("Patient name is required before saving.");
      return;
    }
    const now = new Date();
    const visit: SavedVisit = {
      id: crypto.randomUUID(),
      visitType: "anc",
      patientName: conversation.fields.patientName,
      pregnancyMonth: conversation.fields.pregnancyMonth,
      bpSystolic: conversation.fields.bpSystolic,
      bpDiastolic: conversation.fields.bpDiastolic,
      medicines: conversation.fields.medicines,
      nextVisit: conversation.fields.nextVisit,
      flags: conversation.flags,
      rawTranscript: conversation.transcripts.join(" | "),
      transcripts: conversation.transcripts,
      parseSource: "rules",
      confirmedAt: now.toISOString(),
      createdAt: now.toISOString(),
      synced: false,
    };
    try {
      await saveVisit(visit);
      dispatch({ type: "CONFIRM_YES", confirmedAt: visit.confirmedAt });
      setSuccessName(visit.patientName);
      setSaveError("");
      await refreshVisits();
      void performSync();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save the visit.");
    }
  }

  function cancelDraft() {
    voiceProvider.stopListening();
    voiceProvider.cancelSpeech();
    setListening("idle");
    setSuccessName("");
    setSaveError("");
    dispatch({ type: "CANCEL" });
  }

  function resetFlow() {
    setResult(null);
    setTypedText("");
    setSuccessName("");
    setSaveError("");
    dispatch({ type: "RESET" });
  }

  async function toggleMic() {
    if (listening === "listening") {
      voiceProvider.stopListening();
      setListening("idle");
      return;
    }
    setIsTypedFlow(false);
    voiceProvider.cancelSpeech();
    setVoiceError("");
    setListening("listening");
    try {
      const answer = await voiceProvider.listen(language);
      setListening("idle");
      processUtterance(answer);
    } catch (error) {
      setListening("idle");
      setVoiceError(error instanceof Error ? error.message : "Could not hear your voice.");
    }
  }

  async function removeVisit(id: string) {
    if (!window.confirm("Delete this saved visit?")) return;
    const visit = savedVisits.find((savedVisit) => savedVisit.id === id);
    try {
      await deleteVisit(id);
      if (visit?.synced) void deleteRemoteVisit(id);
      await refreshVisits();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not delete the visit.");
    }
  }

  async function retryFailed() {
    try {
      await retryRejected();
      await refreshVisits();
      await performSync();
    } catch (error) {
      setSyncSummary({
        sent: 0,
        accepted: 0,
        rejected: 0,
        status: "error",
        message: error instanceof Error ? error.message : "Could not retry rejected visits.",
      });
    }
  }

  const fieldMissing = conversation.status === "askingMissing"
    ? conversation.currentQuestion
    : null;
  const waitingCount = savedVisits.filter((visit) => !visit.synced && !visit.syncError).length;
  const failedVisits = savedVisits.filter((visit) => Boolean(visit.syncError));
  const syncMessage = !isOnline
    ? "Offline. Your records are safe on this phone."
    : syncSummary.status === "server-unreachable"
      ? "Server not reachable. Your records are safe on this phone."
      : failedVisits.length > 0
        ? `${failedVisits.length} visit${failedVisits.length === 1 ? "" : "s"} could not be synced: ${failedVisits[0].syncError}`
        : waitingCount > 0
          ? `${waitingCount} visit${waitingCount === 1 ? "" : "s"} waiting to sync.`
          : syncSummary.status === "error"
            ? syncSummary.message ?? "Could not sync saved visits."
            : syncSummary.status === "synced"
              ? "All visits synced."
              : "Checking sync status…";

  return (
    <main className="app-shell">
      <header className="app-header no-print">
        <div>
          <p className="eyebrow">Kaam Bolo</p>
          <h1>{claimOpen ? "Claim summary" : "ANC visit"}</h1>
        </div>
        <label className="language-picker">
          Language
          <select value={language} onChange={(event) => setLanguage(event.target.value as "hi-IN" | "en-IN")}>
            <option value="hi-IN">Hindi (hi-IN)</option>
            <option value="en-IN">English (en-IN)</option>
          </select>
        </label>
      </header>

      {claimOpen ? (
        <ClaimScreen
          monthValue={claimMonth}
          summary={claimSummary}
          visits={savedVisits}
          config={incentiveConfig}
          warning={incentiveConfigWarning}
          voiceNotice={voiceNotice}
          speech={claimSpeech}
          onMonthChange={updateClaimMonth}
          onBack={() => setClaimOpen(false)}
          onPrint={() => window.print()}
          onDownloadCsv={downloadClaimCsv}
        />
      ) : (
        <>
          <section className="sync-status no-print" aria-label="Sync status">
            <div className="sync-status-line">
              <strong>{isOnline ? "Online" : "Offline"}</strong>
              <span>{waitingCount} waiting</span>
              <span>
                Last successful sync: {lastSuccessfulSync ? new Date(lastSuccessfulSync).toLocaleString() : "—"}
              </span>
            </div>
            <p role="status">{syncMessage}</p>
            <div className="sync-actions">
              <button type="button" onClick={() => void performSync()} disabled={isSyncing}>
                {isSyncing ? "Syncing…" : "Sync now"}
              </button>
              {failedVisits.length > 0 && (
                <button type="button" onClick={() => void retryFailed()}>Retry failed</button>
              )}
            </div>
          </section>

          <EarningsCard
            summary={currentMonthSummary}
            config={incentiveConfig}
            warning={incentiveConfigWarning}
            voiceNotice={voiceNotice}
            speech={earningsSpeech || buildEarningsSpeech(currentMonthSummary)}
            onOpenClaim={openClaim}
          />

          <section className="voice-section no-print" aria-label="Voice input">
            <button
              className={`mic-button ${listening}`}
              type="button"
              onClick={() => void toggleMic()}
              aria-label={listening === "listening" ? "Stop listening" : "Start listening"}
            >
              <span aria-hidden="true">{listening === "listening" ? "■" : "●"}</span>
            </button>
            <strong>{listening === "listening" ? "Listening… tap to stop" : "Tap to speak"}</strong>
            {voiceError && <p className="error-message">{voiceError}</p>}
            {!voiceProvider.isListenSupported() && <p className="error-message">Voice input is not supported here. Type instead.</p>}
          </section>

          {spokenPrompt && conversation.status !== "idle" && (
            <section className="prompt-panel">
              <span className="state-label">{listening === "listening" ? "Listening" : conversation.status === "confirming" ? "Confirming" : conversation.status === "askingMissing" ? "Asking" : "Flow"}</span>
              <p>{spokenPrompt}</p>
            </section>
          )}

          <section className="panel no-print">
            <h2>Type instead</h2>
            <textarea
              value={typedText}
              onChange={(event) => setTypedText(event.target.value)}
              placeholder="Example: Sunita saat mahine pregnant hai"
              rows={3}
            />
            <button className="primary-button" type="button" onClick={() => startTyped(typedText)}>
              {conversation.status === "idle" || conversation.status === "cancelled" ? "Parse and start" : "Send answer"}
            </button>
            <div className="examples" aria-label="Example sentences">
              {sampleSentences.map((sentence) => (
                <button key={sentence} type="button" onClick={() => startTyped(sentence)}>
                  {sentence.length > 42 ? `${sentence.slice(0, 42)}…` : sentence}
                </button>
              ))}
            </div>
          </section>

          {conversation.status !== "idle" && conversation.status !== "cancelled" && (
            <section className="panel result-card">
              <div className="result-heading">
                <h2>Collected fields</h2>
                {result && <span className="intent-badge">{result.intent}</span>}
              </div>
              {conversation.flags.length > 0 && (
                <div className="flags">
                  {conversation.flags.map((flag) => <span key={flag}>{flag}</span>)}
                </div>
              )}
              <dl className="fields">
                <Field label="Patient name" value={conversation.fields.patientName} missing={!conversation.fields.patientName} />
                <Field label="Pregnancy month" value={conversation.fields.pregnancyMonth} missing={conversation.fields.pregnancyMonth === null} />
                <Field label="BP" value={conversation.fields.bpSystolic !== null && conversation.fields.bpDiastolic !== null ? `${conversation.fields.bpSystolic}/${conversation.fields.bpDiastolic}` : null} missing={conversation.fields.bpSystolic === null || conversation.fields.bpDiastolic === null} />
                <Field label="Medicines" value={conversation.fields.medicines.length ? conversation.fields.medicines.join(", ") : null} missing={conversation.fields.medicines.length === 0} />
                <Field label="Next visit" value={conversation.fields.nextVisit} missing={!conversation.fields.nextVisit} />
              </dl>
              {fieldMissing && <p className="missing-line">Still missing: {missingFieldPrompts[fieldMissing]}</p>}
              {conversation.status === "confirming" && (
                <div className="confirm-actions">
                  <button type="button" className="save-button" onClick={() => void confirmYes()}>Haan, save karo</button>
                  <button type="button" className="change-button" onClick={() => dispatch({ type: "CONFIRM_NO" })}>Nahi, badlo</button>
                  {conversation.waitingForFieldChoice && (
                    <div className="field-buttons">
                      <button type="button" onClick={() => dispatch({ type: "FIX_FIELD", field: "bp" })}>BP</button>
                      <button type="button" onClick={() => dispatch({ type: "FIX_FIELD", field: "pregnancyMonth" })}>Mahina</button>
                      <button type="button" onClick={() => dispatch({ type: "FIX_FIELD", field: "medicines" })}>Goli</button>
                      <button type="button" onClick={() => dispatch({ type: "FIX_FIELD", field: "nextVisit" })}>Agla checkup</button>
                    </div>
                  )}
                </div>
              )}
              <button type="button" className="cancel-button" onClick={cancelDraft}>Cancel draft</button>
            </section>
          )}

          {conversation.status === "saved" && (
            <section className="success-panel">
              <h2>Visit saved</h2>
              <p>{successName} ka ANC record phone par save ho gaya.</p>
              <button className="primary-button" type="button" onClick={resetFlow}>Next visit record karo</button>
            </section>
          )}

          {saveError && <p className="error-message panel-error">{saveError}</p>}

          <section className="panel no-print demo-panel">
            <h2>Demo data</h2>
            <p>Made-up patients, for demo only. These records stay on this device and are never synced.</p>
            <div className="demo-actions">
              <button type="button" className="secondary-button" disabled={demoBusy} onClick={() => void addDemoData()}>
                {demoBusy ? "Loading…" : "Load demo data"}
              </button>
              <button type="button" className="secondary-button" disabled={demoBusy} onClick={() => void removeDemoData()}>
                Clear demo data
              </button>
            </div>
            {demoMessage && <p role="status">{demoMessage}</p>}
          </section>

          <section className="panel saved-panel">
            <h2>Saved visits</h2>
            {savedVisits.length === 0 && <p>No saved visits yet.</p>}
            {savedVisits.map((visit) => (
              <article className="saved-item" key={visit.id}>
                <div className="saved-head">
                  <strong>{visit.patientName}</strong>
                  <span className={`sync-badge ${visit.isDemo ? "demo-badge" : visit.syncError ? "needs-attention" : visit.synced ? "is-synced" : ""}`}>
                    {visit.isDemo
                      ? "Demo · not synced"
                      : visit.syncError
                        ? "Needs attention"
                        : visit.synced
                          ? `Synced${visit.syncedAt ? ` · ${new Date(visit.syncedAt).toLocaleString()}` : ""}`
                          : "Not synced yet"}
                  </span>
                </div>
                <p>Month: {visit.pregnancyMonth ?? "—"} · BP: {visit.bpSystolic !== null && visit.bpDiastolic !== null ? `${visit.bpSystolic}/${visit.bpDiastolic}` : "—"}</p>
                <p>Medicines: {visit.medicines.join(", ") || "—"} · Next: {visit.nextVisit ?? "—"}</p>
                <p>Confirmed: {new Date(visit.confirmedAt).toLocaleString()}</p>
                <details>
                  <summary>What she said</summary>
                  <p>{visit.rawTranscript}</p>
                </details>
                <button type="button" className="delete-button" onClick={() => void removeVisit(visit.id)}>Delete</button>
              </article>
            ))}
          </section>
        </>
      )}
    </main>
  );
}

function Field({ label, value, missing }: { label: string; value: string | number | null; missing: boolean }) {
  return (
    <div className={missing ? "field missing" : "field"}>
      <dt>{label}</dt>
      <dd>{value ?? "Not found"}</dd>
    </div>
  );
}
