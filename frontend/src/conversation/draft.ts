import type { ConversationState } from "./reducer";

const draftKey = "kaambolo.draft.v1";
const maxDraftAgeMs = 24 * 60 * 60 * 1000;

interface StoredDraft {
  savedAt: string;
  state: ConversationState;
}

function isInProgress(state: ConversationState): boolean {
  return state.status === "heard" || state.status === "askingMissing" || state.status === "confirming";
}

/** Keeps an unfinished visit on the device so a reload or interruption does not lose it. */
export function persistDraft(state: ConversationState, storage: Storage | undefined = globalThis.localStorage): void {
  try {
    if (!storage) return;
    if (isInProgress(state)) {
      const draft: StoredDraft = { savedAt: new Date().toISOString(), state };
      storage.setItem(draftKey, JSON.stringify(draft));
    } else {
      storage.removeItem(draftKey);
    }
  } catch {
    // Storage full or unavailable: drafts are a convenience, never block the visit.
  }
}

export function loadDraft(now: Date = new Date(), storage: Storage | undefined = globalThis.localStorage): StoredDraft | null {
  try {
    const raw = storage?.getItem(draftKey);
    if (!raw) return null;
    const draft = JSON.parse(raw) as Partial<StoredDraft>;
    const state = draft.state;
    const savedAt = draft.savedAt ? Date.parse(draft.savedAt) : Number.NaN;
    if (!state || typeof state !== "object" || !state.fields || !Array.isArray(state.transcripts)
      || !Number.isFinite(savedAt) || now.getTime() - savedAt > maxDraftAgeMs || !isInProgress(state)) {
      storage?.removeItem(draftKey);
      return null;
    }
    return { savedAt: draft.savedAt as string, state };
  } catch {
    return null;
  }
}

export function clearDraft(storage: Storage | undefined = globalThis.localStorage): void {
  try {
    storage?.removeItem(draftKey);
  } catch {
    // ignore
  }
}
