import { NextRequest } from "next/server";
import { getModel } from "@/lib/fal/models";
import { parseGenerateBody, validateParams, validateMedia, ValidationError } from "@/lib/fal/validation";
import { buildFalInput } from "@/lib/fal/generation";
import { submitToQueue } from "@/lib/fal/queue";
import { normalizeFalError } from "@/lib/fal/errors";
import { logFalError } from "@/lib/fal/logging";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Submit a generation job to a registered fal queue endpoint.
 * Returns immediately with a requestId — the client polls /api/generation/[requestId].
 * No retries, no model fallback, no paid substitution — ever.
 */
export async function POST(req: NextRequest) {
  let logContext = "unknown";
  try {
    const body = parseGenerateBody(await req.json().catch(() => null));
    const model = getModel(body.modelId);
    logContext = model?.id ?? body.modelId;
    if (!model) return Response.json({ error: { code: "UNKNOWN_MODEL", message: "Unknown model. Choose a model from the registry." } }, { status: 400 });
    if (model.status !== "available") return Response.json({ error: { code: "MODEL_UNAVAILABLE", message: `${model.name} is not currently available.` } }, { status: 400 });

    const params = validateParams(model, { prompt: body.prompt, ...(body.params ?? {}) });
    const mediaFields = validateMedia(model, body.media ?? []);
    const input = buildFalInput(model, body.prompt, params, mediaFields);

    const submitted = await submitToQueue(model.endpoint, input);
    return Response.json({
      requestId: submitted.requestId,
      modelId: model.id,
      endpoint: model.endpoint,
      status: submitted.status,
      clientId: body.clientId ?? null,
    });
  } catch (error: any) {
    if (error instanceof ValidationError) {
      return Response.json({ error: { code: "INVALID_INPUT", message: error.message } }, { status: error.status });
    }
    logFalError(`generate:${logContext}`, error);
    const n = normalizeFalError(error);
    return Response.json({ error: n }, { status: n.httpStatus && n.httpStatus < 500 ? n.httpStatus : 500 });
  }
}
