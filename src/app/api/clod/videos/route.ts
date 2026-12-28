import { NextRequest } from "next/server";
import { CLOD_PROVIDER_NAME, createClodVideo, getClodModel, normalizeClodError } from "@/lib/providers/clod";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_IMAGE_DATA_URI = 6 * 1024 * 1024; // raw bytes; data URI inflates ~33%
const MAX_URL_LEN = 2048;

function validateImage(image: unknown): string | undefined {
  if (image === undefined || image === null || image === "") return undefined;
  if (typeof image !== "string" || image.length > MAX_URL_LEN * 8) {
    throw Object.assign(new Error("Reference image must be an https URL or a data:image URI."), { status: 400 });
  }
  if (image.startsWith("data:")) {
    const m = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i.exec(image);
    if (!m) throw Object.assign(new Error("Reference image must be a PNG, JPEG, WebP or GIF data URI."), { status: 400 });
    const b64 = m[2].replace(/\s+/g, "");
    const approxBytes = Math.floor((b64.length * 3) / 4);
    if (approxBytes > MAX_IMAGE_DATA_URI) {
      throw Object.assign(new Error("Reference image is too large (max ~6 MB)."), { status: 400 });
    }
    return image;
  }
  if (/^https:\/\//i.test(image)) return image;
  throw Object.assign(new Error("Reference image must be a public https URL or an uploaded image."), { status: 400 });
}

/**
 * Submit a CLōD video generation job.
 * Returns immediately with the CLōD job id — the client polls
 * /api/clod/videos/[id]. No retries, no provider fallback — ever.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return Response.json({ error: { code: "INVALID", message: "Invalid request body." } }, { status: 400 });
    }

    const modelId = String(body.model ?? "");
    const model = getClodModel(modelId);
    if (!model) {
      return Response.json({ error: { code: "UNKNOWN_MODEL", message: "Unknown CLōD model. Choose a model from the registry." } }, { status: 400 });
    }

    const prompt = String(body.prompt ?? "").trim();
    if (!prompt) return Response.json({ error: { code: "INVALID", message: "Please enter a prompt." } }, { status: 400 });
    if (prompt.length > 4000) {
      return Response.json({ error: { code: "PROMPT_TOO_LONG", message: "Prompt is too long (max 4,000 characters for video)." } }, { status: 400 });
    }

    const params = (body.params ?? {}) as Record<string, unknown>;

    // seconds: fixed options or bounded integer — CLōD validates exact rules upstream.
    let seconds: number | undefined;
    if (params.seconds !== undefined && params.seconds !== null && params.seconds !== "") {
      const n = Number(params.seconds);
      if (!Number.isFinite(n)) return Response.json({ error: { code: "INVALID", message: "Invalid duration." } }, { status: 400 });
      if (model.secondsOptions) {
        if (!model.secondsOptions.includes(n)) {
          return Response.json({ error: { code: "INVALID", message: `${model.name} supports ${model.secondsOptions.join(" or ")} second clips.` } }, { status: 400 });
        }
      } else if (n < model.secondsMin || n > model.secondsMax || !Number.isInteger(n)) {
        return Response.json({ error: { code: "INVALID", message: `Duration must be a whole number between ${model.secondsMin} and ${model.secondsMax} seconds.` } }, { status: 400 });
      }
      seconds = n;
    }

    let resolution: string | undefined;
    if (params.resolution !== undefined && params.resolution !== null && params.resolution !== "") {
      resolution = String(params.resolution);
      if (!model.resolutions.some(r => r.value === resolution)) {
        return Response.json({ error: { code: "INVALID", message: `Unsupported resolution for ${model.name}.` } }, { status: 400 });
      }
    }

    let generateAudio: boolean | undefined;
    if (model.audio.supported && !model.audio.alwaysOn && params.generate_audio !== undefined) {
      generateAudio = Boolean(params.generate_audio);
    }

    const image = validateImage(body.image);

    const job = await createClodVideo({ model, prompt, seconds, resolution, generateAudio, image });
    if (!job?.id) {
      return Response.json({ error: { code: "UPSTREAM", message: "CLōD did not return a job id." } }, { status: 502 });
    }

    return Response.json({
      requestId: job.id,
      provider: "clod",
      providerName: CLOD_PROVIDER_NAME,
      modelId: model.id,
      clodModel: model.clodId,
      status: job.status ?? "queued",
      clientId: body.clientId ?? null,
    });
  } catch (e: any) {
    if (e?.status === 400 || e?.status === 413) {
      return Response.json({ error: { code: "INVALID", message: e.message } }, { status: e.status });
    }
    const n = normalizeClodError(e);
    return Response.json({ error: { code: n.code, message: n.message } }, { status: n.httpStatus < 500 ? n.httpStatus : 502 });
  }
}

