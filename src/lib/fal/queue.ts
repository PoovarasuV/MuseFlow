import { getFal } from "./client";
import { normalizeFalError, type NormalizedError } from "./errors";

/**
 * Thin wrappers around fal's queue API. All calls are server-side only.
 * No automatic retries anywhere — failures surface to the caller.
 */

export interface QueueSubmitResult {
  requestId: string;
  status: string;
  statusUrl?: string;
  responseUrl?: string;
  cancelUrl?: string;
}

export async function submitToQueue(endpoint: string, input: Record<string, unknown>): Promise<QueueSubmitResult> {
  const fal = getFal();
  const res = await fal.queue.submit(endpoint as never, { input } as never);
  const r = res as unknown as Record<string, unknown>;
  return {
    requestId: String(r.request_id ?? r.requestId ?? ""),
    status: String(r.status ?? "IN_QUEUE"),
    statusUrl: r.status_url as string | undefined,
    responseUrl: r.response_url as string | undefined,
    cancelUrl: r.cancel_url as string | undefined,
  };
}

export interface QueueStatus {
  status: string;
  queuePosition?: number;
  logs?: unknown;
  error?: NormalizedError;
}

export async function getQueueStatus(endpoint: string, requestId: string): Promise<QueueStatus> {
  const fal = getFal();
  try {
    const res = await fal.queue.status(endpoint, { requestId, logs: false });
    const r = res as unknown as Record<string, unknown>;
    return {
      status: String(r.status ?? "UNKNOWN"),
      queuePosition: typeof r.queue_position === "number" ? r.queue_position : undefined,
      logs: r.logs,
    };
  } catch (e) {
    return { status: "ERROR", error: normalizeFalError(e) };
  }
}

export interface QueueResult {
  status: "COMPLETED" | "IN_QUEUE" | "IN_PROGRESS" | "FAILED" | "ERROR";
  data?: unknown;
  error?: NormalizedError;
}

/** Fetch the result. Never retries; "not ready" is reported as IN_PROGRESS. */
export async function getQueueResult(endpoint: string, requestId: string): Promise<QueueResult> {
  const fal = getFal();
  try {
    const res = await fal.queue.result(endpoint as never, { requestId } as never);
    const r = res as unknown as Record<string, unknown>;
    return { status: "COMPLETED", data: r.data ?? r };
  } catch (e) {
    const n = normalizeFalError(e);
    const detail = JSON.stringify((e as { body?: unknown })?.body ?? "").toLowerCase();
    if (detail.includes("in_queue") || detail.includes("in_progress") || n.code === "UNKNOWN") {
      return { status: "IN_PROGRESS" };
    }
    return { status: "FAILED", error: n };
  }
}

export async function cancelQueueRequest(endpoint: string, requestId: string): Promise<boolean> {
  const fal = getFal();
  try {
    await fal.queue.cancel(endpoint, { requestId });
    return true;
  } catch {
    return false;
  }
}
