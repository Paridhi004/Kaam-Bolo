import { describe, expect, it } from "vitest";
import { clearDraft, loadDraft, persistDraft } from "../draft";
import { conversationReducer, initialConversationState } from "../reducer";
import { parseUtterance } from "../../parser";

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => { data.delete(key); },
    setItem: (key, value) => { data.set(key, value); },
  };
}

describe("draft autosave", () => {
  const heard = parseUtterance("Pooja aath mahine BP 120 by 80", new Date(2026, 10, 30));
  const inProgress = conversationReducer(initialConversationState(), { type: "HEARD", visit: heard });

  it("stores an in-progress visit and restores it", () => {
    const storage = memoryStorage();
    persistDraft(inProgress, storage);
    const draft = loadDraft(new Date(), storage);
    expect(draft?.state.fields.patientName).toBe("Pooja");
    const restored = conversationReducer(initialConversationState(), { type: "RESTORE", state: draft!.state });
    expect(restored.status).toBe(inProgress.status);
    expect(restored.fields).toEqual(inProgress.fields);
  });

  it("clears the draft once the visit is finished or cancelled", () => {
    const storage = memoryStorage();
    persistDraft(inProgress, storage);
    persistDraft(initialConversationState(), storage);
    expect(loadDraft(new Date(), storage)).toBeNull();
    persistDraft(inProgress, storage);
    clearDraft(storage);
    expect(loadDraft(new Date(), storage)).toBeNull();
  });

  it("drops drafts older than a day and corrupt data", () => {
    const storage = memoryStorage();
    persistDraft(inProgress, storage);
    expect(loadDraft(new Date(Date.now() + 25 * 60 * 60 * 1000), storage)).toBeNull();
    storage.setItem("kaambolo.draft.v1", "{not json");
    expect(loadDraft(new Date(), storage)).toBeNull();
  });

  it("does not overwrite a visit already in progress", () => {
    const other = conversationReducer(initialConversationState(), { type: "HEARD", visit: parseUtterance("Rekha 5 mahine", new Date()) });
    expect(conversationReducer(other, { type: "RESTORE", state: inProgress }).fields.patientName).toBe("Rekha");
  });
});
