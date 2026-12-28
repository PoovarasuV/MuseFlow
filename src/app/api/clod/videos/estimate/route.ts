import { NextRequest } from "next/server";
import { CLOD_VIDEO_MODELS, clodPriceFor, estimateClodVideo, getClodModel, normalizeClodError } from "@/lib/providers/clod";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * GET /api/clod/videos/estimate?model=<registry id>&seconds=<n>&resolution=<tier>
 * Proxies CLōD's official price estimate so the UI can show a real cost before
 * submitting a paid request. Also returns the catalog's static per-second price.
 */
export async function GET(req: NextRequest) {
  try {
    const modelId = req.nextUrl.searchParams.get("model") ?? "";
    const seconds = Number(req.nextUrl.searchParams.get("seconds") ?? "5");
    const resolution = req.nextUrl.searchParams.get("resolution") ?? undefined;

    const model = getClodModel(modelId);
    if (!model) {
      return Response.json({ error: { code: "UNKNOWN_MODEL", message: "Unknown CLōD model." } }, { status: 400 });
    }
    if (!Number.isFinite(seconds) || seconds < 1 || seconds > 60) {
      return Response.json({ error: { code: "INVALID", message: "seconds must be 1–60." } }, { status: 400 });
    }
    const res = resolution ?? model.defaultResolution;
    const usdPerSecond = clodPriceFor(model, res);

    let estimate: unknown = null;
    let estimateError: string | null = null;
    try {
      estimate = await estimateClodVideo(model.clodId, Math.round(seconds), res);
    } catch (e: any) {
      estimateError = e?.message ?? "Estimate unavailable.";
    }

    return Response.json({
      model: model.id,
      clodModel: model.clodId,
      seconds: Math.round(seconds),
      resolution: res,
      usdPerSecond: usdPerSecond ?? null,
      catalogEstimateUsd: usdPerSecond != null ? Number((usdPerSecond * Math.round(seconds)).toFixed(4)) : null,
      freeAllowance: "3 free videos per user per day, then billed per second",
      estimate,
      estimateError,
      models: CLOD_VIDEO_MODELS.map(m => ({ id: m.id, name: m.name, clodId: m.clodId })),
    });
  } catch (e: any) {
    const n = normalizeClodError(e);
    return Response.json({ error: { code: n.code, message: n.message } }, { status: n.httpStatus < 500 ? n.httpStatus : 502 });
  }
}
