import { NextRequest } from "next/server";
import { getModel } from "@/lib/fal/models";
import { getQueueStatus, getQueueResult } from "@/lib/fal/queue";
import { normalizeOutput } from "@/lib/fal/generation";
import { normalizeFalError } from "@/lib/fal/errors";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Poll a queued generation. `?model=<registry id>` is required so the endpoint
 * is always resolved server-side from the registry — never from raw user input.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ requestId: string }> }) {
  try {
    const { requestId } = await ctx.params;
    const modelId = req.nextUrl.searchParams.get("model") ?? "";
    const model = getModel(modelId);
    if (!model) return Response.json({ error: { code: "UNKNOWN_MODEL", message: "Unknown model." } }, { status: 400 });
    if (!requestId || requestId.length > 128) return Response.json({ error: { code: "INVALID_INPUT", message: "Invalid request id." } }, { status: 400 });

    const status = await getQueueStatus(model.endpoint, requestId);
    if (status.error) return Response.json({ status: "ERROR", error: status.error });

    const s = status.status.toUpperCase();
    if (s === "IN_QUEUE" || s === "IN_PROGRESS") {
      return Response.json({ status: s, queuePosition: status.queuePosition ?? null });
    }
    if (s === "COMPLETED") {
      const result = await getQueueResult(model.endpoint, requestId);
      if (result.status === "COMPLETED") {
        return Response.json({
          status: "COMPLETED",
          media: normalizeOutput(result.data),
          raw: result.data,
        });
      }
      if (result.status === "FAILED") {
        return Response.json({ status: "FAILED", error: result.error });
      }
      return Response.json({ status: "IN_PROGRESS" });
    }
    // Unknown terminal-ish states: try result once, else report.
    const result = await getQueueResult(model.endpoint, requestId);
    if (result.status === "COMPLETED") {
      return Response.json({ status: "COMPLETED", media: normalizeOutput(result.data), raw: result.data });
    }
    if (result.status === "FAILED") return Response.json({ status: "FAILED", error: result.error });
    return Response.json({ status: s || "UNKNOWN" });
  } catch (error: any) {
    const n = normalizeFalError(error);
    return Response.json({ status: "ERROR", error: n }, { status: n.httpStatus && n.httpStatus < 500 ? n.httpStatus : 500 });
  }
}
