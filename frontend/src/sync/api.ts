import type { SavedVisit } from "../types";

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "");
const requestTimeoutMs = 8000;

export interface RejectedVisit {
  id: string | null;
  reason: string;
}

export type BatchSendResult =
  | { ok: true; accepted: string[]; rejected: RejectedVisit[] }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), requestTimeoutMs);
  try {
    return await fetch(`${apiBaseUrl}${path}`, {
      ...init,
      signal: controller.signal,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
  } finally {
    globalThis.clearTimeout(timeout);
  }
}

export async function checkHealth(): Promise<boolean> {
  try {
    const response = await request("/health");
    if (!response.ok) return false;
    const body: unknown = await response.json();
    return isRecord(body) && body.status === "ok";
  } catch {
    return false;
  }
}

export async function sendBatch(visits: SavedVisit[]): Promise<BatchSendResult> {
  try {
    const response = await request("/visits/batch", {
      method: "POST",
      body: JSON.stringify({ visits }),
    });
    if (!response.ok) return { ok: false, error: `Server returned HTTP ${response.status}.` };
    const body: unknown = await response.json();
    if (!isRecord(body) || !Array.isArray(body.accepted) || !Array.isArray(body.rejected)) {
      return { ok: false, error: "Server returned an invalid sync response." };
    }
    const accepted = body.accepted.filter((id): id is string => typeof id === "string");
    const rejected: RejectedVisit[] = body.rejected.flatMap((item) => {
      if (!isRecord(item) || typeof item.reason !== "string") return [];
      return [{
        id: typeof item.id === "string" ? item.id : null,
        reason: item.reason,
      }];
    });
    return { ok: true, accepted, rejected };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not reach the server.",
    };
  }
}

export async function deleteRemoteVisit(id: string): Promise<void> {
  try {
    await request(`/visits/${encodeURIComponent(id)}`, { method: "DELETE" });
  } catch {
    // Local deletion must not depend on server availability.
  }
}
