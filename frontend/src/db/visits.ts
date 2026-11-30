import { openDB } from "idb";
import type { SavedVisit } from "../types";

const databaseName = "kaam-bolo";
const storeName = "visits";

async function database() {
  return openDB(databaseName, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName, { keyPath: "id" });
    },
  });
}

export async function saveVisit(visit: SavedVisit): Promise<void> {
  try {
    if (!visit.confirmedAt) throw new Error("Visit can only be saved after confirmation.");
    if (!visit.patientName) throw new Error("Visit cannot be saved without a patient name.");
    const db = await database();
    await db.put(storeName, visit);
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : "Could not save the visit.");
  }
}

export async function listVisits(): Promise<SavedVisit[]> {
  try {
    const db = await database();
    const visits = await db.getAll(storeName) as SavedVisit[];
    return visits.sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt));
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : "Could not load saved visits.");
  }
}

export async function getUnsynced(): Promise<SavedVisit[]> {
  try {
    const visits = await listVisits();
    return visits.filter((visit) => !visit.synced && !visit.syncError && !visit.isDemo);
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : "Could not load unsynced visits.");
  }
}

export async function markSynced(id: string): Promise<void> {
  try {
    const db = await database();
    const visit = await db.get(storeName, id) as SavedVisit | undefined;
    if (visit) {
      const cleanVisit = { ...visit };
      delete cleanVisit.syncError;
      await db.put(storeName, { ...cleanVisit, synced: true, syncedAt: new Date().toISOString() });
    }
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : "Could not update the visit.");
  }
}

export async function markSyncError(id: string, reason: string): Promise<void> {
  try {
    const db = await database();
    const visit = await db.get(storeName, id) as SavedVisit | undefined;
    if (visit) await db.put(storeName, { ...visit, syncError: reason, synced: false });
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : "Could not record the sync error.");
  }
}

export async function retryRejected(): Promise<void> {
  try {
    const db = await database();
    const visits = await db.getAll(storeName) as SavedVisit[];
    const transaction = db.transaction(storeName, "readwrite");
    await Promise.all(visits.map(async (visit) => {
      if (visit.syncError) {
        const retryableVisit = { ...visit };
        delete retryableVisit.syncError;
        await transaction.store.put(retryableVisit);
      }
    }));
    await transaction.done;
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : "Could not retry rejected visits.");
  }
}

export async function deleteVisit(id: string): Promise<void> {
  try {
    const db = await database();
    await db.delete(storeName, id);
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : "Could not delete the visit.");
  }
}
