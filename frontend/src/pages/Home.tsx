import { useEffect, useReducer, useRef, useState } from "react";
import {
  Check,
  List,
  Mic,
  RefreshCw,
  Wallet,
  WifiOff,
  X,
} from "lucide-react";
import type { ParsedVisit, SavedVisit } from "../types";
import { parseUtterance } from "../parser";
import {
  buildReadback,
  detectField,
  detectYesNo,
  isSkipAnswer,
  conversationReducer,
  initialConversationState,
  parseBPAnswer,
  parseMedicinesAnswer,
  parseMonthAnswer,
  parseNameAnswer,
  parseNextVisitAnswer,
} from "../conversation";
import type { AnswerField } from "../types";
import { deleteVisit, listVisits, retryRejected, saveVisit } from "../db";
import { deleteRemoteVisit, getApiToken, setApiToken, syncPending } from "../sync";
import type { SyncSummary } from "../sync";
import { buildClaimCsv, buildMonthlySummary } from "../claims";
import { ClaimScreen, EarningsCard } from "../claims/ClaimViews";
import { RecordScreen } from "../components/RecordScreen";
import { clearDraft, loadDraft, persistDraft } from "../conversation/draft";
import { interpretPatientChoice, newPatientId, normalizeName, resolvePatient } from "../patients/patients";
import { VisitsScreen } from "../components/VisitsScreen";
import { clearDemoData, loadDemoData } from "../demo/demoData";
import { incentiveConfig, incentiveConfigWarning } from "../incentives/config";
import { buildClaimSpeech, buildEarningsPresentation } from "../incentives/speech";
import {
  getActiveVoiceProviderName,
  getVoiceProvider,
  getVoiceProviderCapabilities,
  speakWithFallbackText,
  VOICE_FALLBACK_EVENT,
  VOICE_PROVIDER_EVENT,
  type VoiceProviderName,
} from "../voice/voiceProvider";

type Language = "hi-IN" | "en-IN";
type AppTab = "record" | "visits" | "earnings";
const intentLabels: Record<ParsedVisit["intent"], string> = {
  record_visit: "Visit record",
  make_claim: "Claim",
  check_earnings: "Kamai",
};

function formatLocalDateTime(value: string | null): string {
  if (!value) return "Abhi tak sync nahi hua";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Abhi tak sync nahi hua";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(date).replace(/\b(am|pm)\b/gi, (part) => part.toUpperCase());
}

function BrandMark() {
  return (
    <span className="brand-lockup">
      <span className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 32 32" width="21" height="21" fill="none">
          <path d="M12 8.5a4 4 0 0 1 8 0v7a4 4 0 0 1-8 0v-7Z" stroke="currentColor" strokeWidth="2" />
          <path d="M8.5 15.5v.5a7.5 7.5 0 0 0 15 0v-.5M16 23.5V27m-4 0h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </span>
      <span>Kaam Bolo</span>
    </span>
  );
}

function statusPresentation(
  online: boolean,
  syncing: boolean,
  waiting: number,
  failed: number,
  serverUnavailable: boolean,
): { label: string; tone: string } {
  if (!online) return { label: "Offline", tone: "offline" };
  if (failed > 0) return { label: `${failed} needs attention`, tone: "attention" };
  if (waiting > 0) return { label: `${waiting} waiting`, tone: "waiting" };
  if (serverUnavailable) return { label: "Offline", tone: "offline" };
  if (syncing) return { label: "Syncing", tone: "syncing" };
  return { label: "Synced", tone: "synced" };
}

function TabBar({ activeTab, onSelect }: { activeTab: AppTab; onSelect: (tab: AppTab) => void }) {
  return (
    <nav className="bottom-tabs" aria-label="Main navigation">
      <button type="button" className={activeTab === "record" ? "is-active" : ""} aria-current={activeTab === "record" ? "page" : undefined} onClick={() => onSelect("record")}>
        <Mic size={24} strokeWidth={2} aria-hidden="true" /><span>Record</span>
      </button>
      <button type="button" className={activeTab === "visits" ? "is-active" : ""} aria-current={activeTab === "visits" ? "page" : undefined} onClick={() => onSelect("visits")}>
        <List size={24} strokeWidth={2} aria-hidden="true" /><span>Visits</span>
      </button>
      <button type="button" className={activeTab === "earnings" ? "is-active" : ""} aria-current={activeTab === "earnings" ? "page" : undefined} onClick={() => onSelect("earnings")}>
        <Wallet size={24} strokeWidth={2} aria-hidden="true" /><span>Earnings</span>
      </button>
    </nav>
  );
}

export default function Home() {
  const [language, setLanguage] = useState<Language>("hi-IN");
  const [activeTab, setActiveTab] = useState<AppTab>("record");
  const [typedText, setTypedText] = useState("");
  const [conversation, dispatch] = useReducer(conversationReducer, undefined, initialConversationState);
  const [result, setResult] = useState<ParsedVisit | null>(null);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [savedVisits, setSavedVisits] = useState<SavedVisit[]>([]);
  const [saveError, setSaveError] = useState("");
  const [successName, setSuccessName] = useState("");
  const [voiceError, setVoiceError] = useState("");
  const [voiceFallback, setVoiceFallback] = useState(false);
  const [voiceProviderName, setVoiceProviderName] = useState<VoiceProviderName>(getActiveVoiceProviderName());
  const [isTypedFlow, setIsTypedFlow] = useState(false);
  const [tokenDraft, setTokenDraft] = useState(getApiToken);
  const [tokenSaved, setTokenSaved] = useState(false);
  const [patientChoice, setPatientChoice] = useState<{ name: string; patientId: string } | null>(null);
  const [pendingDraft, setPendingDraft] = useState(() => loadDraft());

  useEffect(() => {
    // Do not overwrite a stored draft before the user has decided whether to resume it.
    if (pendingDraft && (conversation.status === "idle" || conversation.status === "cancelled")) return;
    // Starting a new visit replaces the old draft, so stop offering it.
    if (pendingDraft) setPendingDraft(null);
    persistDraft(conversation);
  }, [conversation, pendingDraft]);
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
  const [claimSpeech, setClaimSpeech] = useState("");
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoMessage, setDemoMessage] = useState("");
  const [syncSheetOpen, setSyncSheetOpen] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const voiceSequence = useRef(0);
  const voiceProvider = useRef(getVoiceProvider()).current;
  const voiceNotice = voiceFallback
    ? "Backup voice use ho rahi hai"
    : voiceProvider.getSpeakNotice(language);
  const showDebug = new URLSearchParams(window.location.search).get("debug") === "1";

  useEffect(() => {
    let fallbackTimeout = 0;
    const handleFallback = () => {
      setVoiceFallback(true);
      globalThis.clearTimeout(fallbackTimeout);
      fallbackTimeout = globalThis.setTimeout(() => setVoiceFallback(false), 5_000);
    };
    const handleProvider = (event: Event) => {
      if (event instanceof CustomEvent
        && (event.detail === "Sarvam voice" || event.detail === "Browser voice")) {
        setVoiceProviderName(event.detail);
      }
    };
    window.addEventListener(VOICE_FALLBACK_EVENT, handleFallback);
    window.addEventListener(VOICE_PROVIDER_EVENT, handleProvider);
    void getVoiceProviderCapabilities().then((capabilities) => {
      setVoiceProviderName(capabilities.stt || capabilities.tts ? "Sarvam voice" : "Browser voice");
    });
    return () => {
      globalThis.clearTimeout(fallbackTimeout);
      window.removeEventListener(VOICE_FALLBACK_EVENT, handleFallback);
      window.removeEventListener(VOICE_PROVIDER_EVENT, handleProvider);
    };
  }, []);
  async function speakText(text: string, browserFallbackText = text) {
    const sequence = ++voiceSequence.current;
    voiceProvider.stopListening();
    setSpeaking(true);
    try {
      if (text === browserFallbackText) await voiceProvider.speak(text, language);
      else await speakWithFallbackText(text, browserFallbackText, language);
    } finally {
      if (sequence === voiceSequence.current) setSpeaking(false);
    }
  }

  function cancelSpeech() {
    voiceSequence.current += 1;
    voiceProvider.cancelSpeech();
    setSpeaking(false);
  }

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

  useEffect(() => {
    document.documentElement.lang = language === "hi-IN" ? "hi" : "en";
  }, [language]);

  const patientResolution = resolvePatient(conversation.fields.patientName, savedVisits);
  const chosenPatientId = patientChoice && conversation.fields.patientName
    && normalizeName(patientChoice.name) === normalizeName(conversation.fields.patientName)
    ? patientChoice.patientId
    : null;
  const needsPatientChoice = conversation.status === "confirming"
    && !conversation.waitingForFieldChoice
    && patientResolution.kind === "ambiguous"
    && !chosenPatientId;
  const patientChoicePrompt = patientResolution.kind === "ambiguous"
    ? `${conversation.fields.patientName} naam ki ${patientResolution.choices.length} mareez hain. Kaunsi ${conversation.fields.patientName}? ${patientResolution.choices.map((_, index) => ["Pehli", "Doosri", "Teesri", "Chauthi"][index] ?? `${index + 1}`).join(", ")}, ya nayi mareez?`
    : "";

  const spokenPrompt = needsPatientChoice
    ? patientChoicePrompt
    : conversation.status === "confirming" && !conversation.waitingForFieldChoice
      ? buildReadback(conversation.fields, language, conversation.flags)
      : conversation.prompt;

  const now = new Date();
  const currentMonthSummary = buildMonthlySummary(
    savedVisits,
    incentiveConfig,
    now.getFullYear(),
    now.getMonth() + 1,
  );
  const currentMonthEarnings = buildEarningsPresentation(currentMonthSummary);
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
      setClaimOpen(false);
      setActiveTab("earnings");
      void speakText(currentMonthEarnings.speech);
    } else if (result.intent === "make_claim") {
      const sentence = buildClaimSpeech(claimSummary);
      setClaimOpen(true);
      setActiveTab("earnings");
      setClaimSpeech(sentence);
      void speakText(sentence);
    }
  }, [intentRequest, visitsLoaded, language]);

  useEffect(() => {
    if (!spokenPrompt || conversation.status === "idle" || conversation.status === "saved" || conversation.status === "cancelled") return;
    if (isTypedFlow) return;
    if (language === "hi-IN" && conversation.status === "confirming" && !conversation.waitingForFieldChoice && !needsPatientChoice) {
      void speakText(
        buildReadback(conversation.fields, language, conversation.flags, "devanagari"),
        spokenPrompt,
      );
    } else {
      void speakText(spokenPrompt);
    }
  }, [spokenPrompt, conversation.status, language, isTypedFlow]);

  function openClaim() {
    setClaimSpeech(buildClaimSpeech(claimSummary));
    setClaimOpen(true);
    setActiveTab("earnings");
  }

  function selectTab(tab: AppTab) {
    setActiveTab(tab);
    if (tab !== "earnings") setClaimOpen(false);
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
      if (parsed.intent === "record_visit") {
        setActiveTab("record");
        setClaimOpen(false);
        dispatch({ type: "HEARD", visit: parsed });
      } else if (parsed.intent === "make_claim" || parsed.intent === "check_earnings") {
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

    if (needsPatientChoice && patientResolution.kind === "ambiguous") {
      const choice = interpretPatientChoice(answer, patientResolution.choices.length);
      if (choice === null) {
        setSaveError("Pehli, doosri, ya nayi mareez bolein, ya neeche button dabayein.");
        return;
      }
      choosePatient(choice === "new" ? "new" : patientResolution.choices[choice].patientId);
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

  function choosePatient(patientId: string | "new") {
    if (!conversation.fields.patientName) return;
    setSaveError("");
    setPatientChoice({
      name: conversation.fields.patientName,
      patientId: patientId === "new" ? newPatientId() : patientId,
    });
  }

  async function confirmYes() {
    if (!conversation.fields.patientName) {
      setSaveError("Patient name is required before saving.");
      return;
    }
    if (needsPatientChoice) {
      setSaveError("Pehle chunein kaunsi mareez hai.");
      return;
    }
    const patientId = chosenPatientId
      ?? (patientResolution.kind === "existing" ? patientResolution.patient.patientId : newPatientId());
    const savedAt = new Date();
    const visit: SavedVisit = {
      id: crypto.randomUUID(),
      visitType: "anc",
      patientName: conversation.fields.patientName,
      patientId,
      pregnancyMonth: conversation.fields.pregnancyMonth,
      bpSystolic: conversation.fields.bpSystolic,
      bpDiastolic: conversation.fields.bpDiastolic,
      medicines: conversation.fields.medicines,
      nextVisit: conversation.fields.nextVisit,
      flags: conversation.flags,
      rawTranscript: conversation.transcripts.join(" | "),
      transcripts: conversation.transcripts,
      parseSource: "rules",
      confirmedAt: savedAt.toISOString(),
      createdAt: savedAt.toISOString(),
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
    cancelSpeech();
    setListening(false);
    setSuccessName("");
    setSaveError("");
    setPatientChoice(null);
    dispatch({ type: "CANCEL" });
  }

  function resetFlow() {
    setResult(null);
    setTypedText("");
    setSuccessName("");
    setSaveError("");
    setIsTypedFlow(false);
    setPatientChoice(null);
    dispatch({ type: "RESET" });
  }

  async function toggleMic() {
    if (listening) {
      voiceProvider.stopListening();
      setListening(false);
      return;
    }
    setIsTypedFlow(false);
    cancelSpeech();
    setVoiceError("");
    setListening(true);
    try {
      const answer = await voiceProvider.listen(language);
      setListening(false);
      processUtterance(answer);
    } catch (error) {
      setListening(false);
      setVoiceError(error instanceof Error ? error.message : "Could not hear your voice.");
    }
  }

  async function removeVisit(id: string) {
    const visit = savedVisits.find((savedVisit) => savedVisit.id === id);
    try {
      await deleteVisit(id);
      if (visit?.synced) void deleteRemoteVisit(id);
      setPendingDeleteId(null);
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
  const waitingCount = savedVisits.filter((visit) => !visit.isDemo && !visit.synced && !visit.syncError).length;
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
  const syncStatus = statusPresentation(
    isOnline,
    isSyncing,
    waitingCount,
    failedVisits.length,
    syncSummary.status === "server-unreachable",
  );
  const dateLabel = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "short" })
    .format(new Date());
  const intentLabel = claimOpen && result?.intent === "make_claim"
    ? intentLabels.make_claim
    : activeTab === "earnings" && !claimOpen && result?.intent === "check_earnings"
      ? intentLabels.check_earnings
      : activeTab === "record" && result?.intent === "record_visit"
        ? intentLabels.record_visit
        : null;

  return (
    <main className={`app-shell${claimOpen ? " claim-layout" : ""}`}>
      <header className="topbar">
        <BrandMark />
        <button
          type="button"
          className={`sync-pill sync-${syncStatus.tone}`}
          onClick={() => setSyncSheetOpen(true)}
          aria-label={`Sync status: ${syncStatus.label}. Open sync details.`}
        >
          <span className="sync-dot" aria-hidden="true" />
          <span>{syncStatus.label}</span>
        </button>
      </header>

      <div className="screen-content">
        {claimOpen && activeTab === "earnings" ? (
          <ClaimScreen
            monthValue={claimMonth}
            summary={claimSummary}
            visits={savedVisits}
            config={incentiveConfig}
            warning={incentiveConfigWarning}
            voiceNotice={voiceNotice}
            speech={claimSpeech}
            intentLabel={intentLabel}
            onMonthChange={updateClaimMonth}
            onBack={() => setClaimOpen(false)}
            onPrint={() => window.print()}
            onDownloadCsv={downloadClaimCsv}
          />
        ) : activeTab === "record" ? (
          <>
          {pendingDraft && (
            <div className="draft-banner" role="status">
              <div>
                <strong>Adhoori visit mili</strong>
                <span>{pendingDraft.state.fields.patientName ?? "Bina naam"} · {new Date(pendingDraft.savedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
              </div>
              <button type="button" className="button-primary" onClick={() => { dispatch({ type: "RESTORE", state: pendingDraft.state }); setIsTypedFlow(true); setPendingDraft(null); }}>Jaari rakhein</button>
              <button type="button" className="button-outline" onClick={() => { clearDraft(); setPendingDraft(null); }}>Hatayein</button>
            </div>
          )}
          <RecordScreen
            dateLabel={dateLabel}
            language={language}
            onLanguageChange={setLanguage}
            listening={listening}
            speaking={speaking}
            onMicToggle={() => void toggleMic()}
            isListenSupported={voiceProvider.isListenSupported()}
            voiceError={voiceError}
            voiceNotice={voiceNotice}
            voiceProviderName={voiceProviderName}
            conversation={conversation}
            prompt={spokenPrompt}
            result={activeTab === "record" && result?.intent === "record_visit" ? result : null}
            fieldMissing={fieldMissing}
            typedText={typedText}
            onTypedTextChange={setTypedText}
            onTypedStart={startTyped}
            onConfirmYes={() => void confirmYes()}
            onConfirmNo={() => dispatch({ type: "CONFIRM_NO" })}
            onFixField={(field: AnswerField) => dispatch({ type: "FIX_FIELD", field })}
            onCancelDraft={cancelDraft}
            onResetFlow={resetFlow}
            onUseTyping={() => setIsTypedFlow(true)}
            saveError={saveError}
            successName={successName}
            showDebug={showDebug}
            savedVisits={savedVisits}
            patientResolution={patientResolution}
            needsPatientChoice={needsPatientChoice}
            chosenPatientId={chosenPatientId}
            onChoosePatient={choosePatient}
            onEditFields={(fields) => dispatch({ type: "EDIT_FIELDS", fields })}
          />
          </>
        ) : activeTab === "visits" ? (
          <VisitsScreen
            visits={savedVisits}
            loaded={visitsLoaded}
            showDebug={showDebug}
            demoBusy={demoBusy}
            demoMessage={demoMessage}
            pendingDeleteId={pendingDeleteId}
            onLoadDemo={() => void addDemoData()}
            onClearDemo={() => void removeDemoData()}
            onRequestDelete={setPendingDeleteId}
            onConfirmDelete={(id) => void removeVisit(id)}
            onCancelDelete={() => setPendingDeleteId(null)}
          />
        ) : (
          <EarningsCard
            presentation={currentMonthEarnings}
            config={incentiveConfig}
            warning={incentiveConfigWarning}
            voiceNotice={voiceNotice}
            intentLabel={intentLabel}
            onOpenClaim={openClaim}
          />
        )}
      </div>

      <TabBar activeTab={activeTab} onSelect={selectTab} />

      {syncSheetOpen && (
        <div className="sheet-layer">
          <button type="button" className="sheet-backdrop" onClick={() => setSyncSheetOpen(false)} aria-label="Close sync details" />
          <section className="sync-sheet" role="dialog" aria-modal="true" aria-labelledby="sync-sheet-title">
            <div className="sheet-handle" aria-hidden="true" />
            <div className="sheet-heading">
              <div><p className="section-eyebrow">Record safety</p><h2 id="sync-sheet-title">Sync status</h2></div>
              <button type="button" className="icon-button" onClick={() => setSyncSheetOpen(false)} aria-label="Close sync details"><X size={21} /></button>
            </div>
            <p className="sync-detail-message" role="status">{syncMessage}</p>
            <dl className="sync-detail-list">
              <div><dt>Connection</dt><dd>{isOnline ? "Online" : "Offline"}</dd></div>
              <div><dt>Server</dt><dd>{syncSummary.status === "server-unreachable" ? "Not reachable" : "Available"}</dd></div>
              <div><dt>Waiting to sync</dt><dd>{waitingCount}</dd></div>
              <div><dt>Last successful sync</dt><dd>{formatLocalDateTime(lastSuccessfulSync)}</dd></div>
              {failedVisits.length > 0 && <div><dt>Needs attention</dt><dd>{failedVisits.length} visit{failedVisits.length === 1 ? "" : "s"}</dd></div>}
            </dl>
            <p className="sync-sheet-copy">
              <WifiOff size={17} aria-hidden="true" />
              Aapke records is phone par surakshit hain. Sync hone par server par copy banegi.
            </p>
            <details className="token-settings">
              <summary>Server access token <small>(optional)</small></summary>
              <form
                className="token-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  setApiToken(tokenDraft);
                  setTokenSaved(true);
                  void performSync();
                }}
              >
                <label htmlFor="api-token">Needed only if your server has API_TOKEN set. Stored on this device.</label>
                <input
                  id="api-token"
                  type="password"
                  autoComplete="off"
                  value={tokenDraft}
                  onChange={(event) => { setTokenDraft(event.target.value); setTokenSaved(false); }}
                />
                <button type="submit" className="button-outline">{tokenSaved ? "Saved" : "Save token"}</button>
              </form>
            </details>
            <div className="sheet-actions">
              <button type="button" className="button-primary" disabled={isSyncing} onClick={() => void performSync()}>
                <RefreshCw size={18} aria-hidden="true" /> {isSyncing ? "Syncing..." : "Sync now"}
              </button>
              {failedVisits.length > 0 && (
                <button type="button" className="button-outline" onClick={() => void retryFailed()}>
                  <Check size={18} aria-hidden="true" /> Retry failed
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
