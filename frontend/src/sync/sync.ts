import { getUnsynced, markSyncError, markSynced } from "../db";
import type { SavedVisit } from "../types";
import { checkHealth, sendBatch } from "./api";

export type SyncStatus =
  | "idle"
  | "synced"
  | "partial"
  | "server-unreachable"
  | "offline"
  | "already-running"
  | "error";

export interface SyncSummary {
  sent: number;
  accepted: number;
  rejected: number;
  status: SyncStatus;
  message?: string;
}

let syncRunning = false;

function summary(status: SyncStatus, sent = 0, accepted = 0, rejected = 0, message?: string): SyncSummary {
  return { sent, accepted, rejected, status, ...(message ? { message } : {}) };
}

export async function syncPending(): Promise<SyncSummary> {
  if (syncRunning) return summary("already-running");
  syncRunning = true;
  try {
    if (typeof navigator !== "undefined" && !navigator.onLine) return summary("offline");
    if (!(await checkHealth())) return summary("server-unreachable");

    const unsynced = await getUnsynced();
    let sent = 0;
    let accepted = 0;
    let rejected = 0;
    for (let start = 0; start < unsynced.length; start += 50) {
      const batch = unsynced.slice(start, start + 50);
      sent += batch.length;
      const result = await sendBatch(batch);
      if (!result.ok) {
        return summary("server-unreachable", sent, accepted, rejected, result.error);
      }

      const batchIds = new Set(batch.map((visit: SavedVisit) => visit.id));
      for (const id of result.accepted) {
        if (batchIds.has(id)) {
          await markSynced(id);
          accepted += 1;
        }
      }
      for (const item of result.rejected) {
        if (item.id && batchIds.has(item.id)) {
          await markSyncError(item.id, item.reason);
          rejected += 1;
        }
      }
    }
    return summary(rejected > 0 ? "partial" : "synced", sent, accepted, rejected);
  } catch (error) {
    return summary(
      "error",
      0,
      0,
      0,
      error instanceof Error ? error.message : "Could not sync saved visits.",
    );
  } finally {
    syncRunning = false;
  }
}
