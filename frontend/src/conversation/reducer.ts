import type { AnswerField, ParsedVisit } from "../types";
import { skipWords } from "./config";
import { withBPFlags } from "../parser/anc";

export type ConversationStatus = "idle" | "heard" | "askingMissing" | "confirming" | "saved" | "cancelled";

export interface ConversationState {
  status: ConversationStatus;
  fields: ParsedVisit["fields"];
  flags: string[];
  transcripts: string[];
  askQueue: AnswerField[];
  currentQuestion: AnswerField | null;
  attempts: Record<AnswerField, number>;
  confirmationAttempts: number;
  waitingForFieldChoice: boolean;
  confirmedAt: string | null;
  prompt: string;
  error: string | null;
}

export type ConversationEvent =
  | { type: "HEARD"; visit: ParsedVisit }
  | { type: "ANSWER"; answer: string; fields?: Partial<ParsedVisit["fields"]>; understood?: boolean }
  | { type: "CONFIRM_YES"; confirmedAt: string }
  | { type: "CONFIRM_NO" }
  | { type: "FIX_FIELD"; field: AnswerField }
  | { type: "EDIT_FIELDS"; fields: Partial<ParsedVisit["fields"]> }
  | { type: "RESTORE"; state: ConversationState }
  | { type: "UNKNOWN_CONFIRMATION" }
  | { type: "CANCEL" }
  | { type: "RESET" };

export const missingFieldPrompts: Record<AnswerField, string> = {
  patientName: "Mariz ka naam kya hai?",
  bp: "BP kya tha?",
  pregnancyMonth: "Kitne mahine ka garbh hai?",
  medicines: "Koi goli ya injection di?",
  nextVisit: "Agla checkup kab hai?",
};

export function initialConversationState(): ConversationState {
  return {
    status: "idle",
    fields: { patientName: null, pregnancyMonth: null, bpSystolic: null, bpDiastolic: null, medicines: [], nextVisit: null },
    flags: [],
    transcripts: [],
    askQueue: [],
    currentQuestion: null,
    attempts: { patientName: 0, bp: 0, pregnancyMonth: 0, medicines: 0, nextVisit: 0 },
    confirmationAttempts: 0,
    waitingForFieldChoice: false,
    confirmedAt: null,
    prompt: "",
    error: null,
  };
}

export function isSkipAnswer(answer: string): boolean {
  const normalized = answer.trim().toLowerCase();
  return skipWords.some((word) => normalized === word.toLowerCase() || normalized.includes(word.toLowerCase()));
}

export function missingAskQueue(fields: ParsedVisit["fields"]): AnswerField[] {
  const queue: AnswerField[] = [];
  if (!fields.patientName) queue.push("patientName");
  if (fields.bpSystolic === null || fields.bpDiastolic === null) queue.push("bp");
  if (fields.pregnancyMonth === null) queue.push("pregnancyMonth");
  if (fields.medicines.length === 0) queue.push("medicines");
  if (!fields.nextVisit) queue.push("nextVisit");
  return queue;
}

export function conversationReducer(state: ConversationState, event: ConversationEvent): ConversationState {
  if (event.type === "RESET") return initialConversationState();
  if (event.type === "CANCEL") return { ...initialConversationState(), status: "cancelled", prompt: "Draft cancelled." };

  if (event.type === "HEARD") {
    if (event.visit.intent !== "record_visit") return state;
    const transcripts = [event.visit.rawTranscript];
    const queue = missingAskQueue(event.visit.fields);
    const currentQuestion = queue[0] ?? null;
    return {
      ...state,
      status: currentQuestion ? "askingMissing" : "confirming",
      fields: event.visit.fields,
      flags: event.visit.flags,
      transcripts,
      askQueue: queue,
      currentQuestion,
      prompt: currentQuestion ? missingFieldPrompts[currentQuestion] : "",
    };
  }

  if (event.type === "RESTORE") {
    if (state.status !== "idle" && state.status !== "cancelled") return state;
    return { ...initialConversationState(), ...event.state, error: null };
  }

  if (event.type === "EDIT_FIELDS") {
    if (state.status === "idle" || state.status === "cancelled" || state.status === "saved") return state;
    const fields = { ...state.fields, ...event.fields };
    const flags = withBPFlags(
      state.flags.filter((flag) => (flag !== "month_out_of_range" && flag !== "month_range") || fields.pregnancyMonth === null),
      fields,
    );
    const queue = missingAskQueue(fields);
    if (state.status === "askingMissing") {
      const currentQuestion = queue[0] ?? null;
      return {
        ...state,
        fields,
        flags,
        askQueue: queue,
        currentQuestion,
        status: currentQuestion ? "askingMissing" : "confirming",
        waitingForFieldChoice: false,
        prompt: currentQuestion ? missingFieldPrompts[currentQuestion] : "",
      };
    }
    return { ...state, fields, flags, waitingForFieldChoice: false, prompt: "" };
  }

  if (event.type === "FIX_FIELD") {
    const queue = [event.field];
    return {
      ...state,
      status: "askingMissing",
      waitingForFieldChoice: false,
      askQueue: queue,
      currentQuestion: event.field,
      attempts: { ...state.attempts, [event.field]: 0 },
      prompt: missingFieldPrompts[event.field],
    };
  }

  if (event.type === "CONFIRM_NO") {
    return {
      ...state,
      status: "confirming",
      waitingForFieldChoice: true,
      prompt: "Kya badalna hai? BP, mahina, goli, ya agla checkup?",
    };
  }

  if (event.type === "UNKNOWN_CONFIRMATION") {
    const confirmationAttempts = state.confirmationAttempts + 1;
    return {
      ...state,
      confirmationAttempts,
      prompt: confirmationAttempts >= 2
        ? "Haan ya nahi: buttons use karein."
        : "Haan ya nahi bolein.",
    };
  }

  if (event.type === "CONFIRM_YES") {
    return { ...state, status: "saved", confirmedAt: event.confirmedAt, prompt: "Visit saved." };
  }

  if (event.type === "ANSWER") {
    if (state.status === "confirming" && state.waitingForFieldChoice) return state;
    const transcripts = [...state.transcripts, event.answer];
    if (!state.currentQuestion) return { ...state, transcripts };
    const field = state.currentQuestion;
    const understood = event.understood ?? (!isSkipAnswer(event.answer) && Boolean(event.fields));
    if (isSkipAnswer(event.answer)) {
      const remaining = state.askQueue.slice(1);
      const currentQuestion = remaining[0] ?? null;
      return {
        ...state,
        transcripts,
        askQueue: remaining,
        currentQuestion,
        status: currentQuestion ? "askingMissing" : "confirming",
        prompt: currentQuestion ? missingFieldPrompts[currentQuestion] : "",
      };
    }
    if (understood && event.fields) {
      const remaining = state.askQueue.slice(1);
      const currentQuestion = remaining[0] ?? null;
      const fields = { ...state.fields, ...event.fields };
      return {
        ...state,
        fields,
        flags: withBPFlags(
          state.flags.filter((flag) => (flag !== "month_out_of_range" && flag !== "month_range") || fields.pregnancyMonth === null),
          fields,
        ),
        transcripts,
        askQueue: remaining,
        currentQuestion,
        status: currentQuestion ? "askingMissing" : "confirming",
        prompt: currentQuestion ? missingFieldPrompts[currentQuestion] : "",
      };
    }
    const attempts = state.attempts[field] + 1;
    if (attempts >= 2) {
      const remaining = state.askQueue.slice(1);
      const currentQuestion = remaining[0] ?? null;
      return {
        ...state,
        transcripts,
        attempts: { ...state.attempts, [field]: attempts },
        askQueue: remaining,
        currentQuestion,
        status: currentQuestion ? "askingMissing" : "confirming",
        prompt: currentQuestion ? missingFieldPrompts[currentQuestion] : "",
      };
    }
    return {
      ...state,
      transcripts,
      attempts: { ...state.attempts, [field]: attempts },
      prompt: "Samajh nahi aaye. Phir se bolein.",
    };
  }

  return state;
}
