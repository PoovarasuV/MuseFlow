import type { ModelDefinition, ModelParam } from "./models";

export class ValidationError extends Error {
  status = 400;
}

const PRIVATE_HOST = /^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[?::1|.*\.local$|.*\.internal$)/i;

/** Only allow public https URLs for media references (SSRF guard). */
export function assertPublicUrl(raw: string, label = "URL"): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ValidationError(`${label} is not a valid URL.`);
  }
  if (url.protocol !== "https:") throw new ValidationError(`${label} must use https://`);
  if (url.username || url.password) throw new ValidationError(`${label} must not contain credentials.`);
  if (PRIVATE_HOST.test(url.hostname)) throw new ValidationError(`${label} must be a public URL.`);
  if (url.port && url.port !== "443") throw new ValidationError(`${label} must use the default https port.`);
  return url.toString();
}

export interface GenerateRequestBody {
  modelId: string;
  prompt: string;
  params?: Record<string, unknown>;
  /** Reference media: array of { url, mimeType? } already uploaded to fal storage or public https URLs. */
  media?: { url: string; mimeType?: string; kind?: string }[];
  conversationId?: string;
  /** Client-generated id used to correlate the generation record. */
  clientId?: string;
}

export function parseGenerateBody(body: unknown): GenerateRequestBody {
  if (!body || typeof body !== "object") throw new ValidationError("Request body must be a JSON object.");
  const b = body as Record<string, unknown>;
  const modelId = typeof b.modelId === "string" ? b.modelId.trim() : "";
  if (!modelId) throw new ValidationError("modelId is required.");
  const prompt = typeof b.prompt === "string" ? b.prompt.trim() : "";
  if (!prompt) throw new ValidationError("prompt is required.");
  if (prompt.length > 50000) throw new ValidationError("prompt exceeds 50,000 characters.");
  const params = b.params && typeof b.params === "object" ? (b.params as Record<string, unknown>) : {};
  const media = Array.isArray(b.media)
    ? (b.media as unknown[])
        .filter((m): m is { url: string; mimeType?: unknown; kind?: unknown } => !!m && typeof m === "object" && typeof (m as { url?: unknown }).url === "string")
        .slice(0, 14)
        .map((m) => ({ url: String(m.url).slice(0, 2000), mimeType: typeof m.mimeType === "string" ? m.mimeType : undefined, kind: typeof m.kind === "string" ? m.kind : undefined }))
    : [];
  return {
    modelId,
    prompt,
    params,
    media,
    conversationId: typeof b.conversationId === "string" ? b.conversationId.slice(0, 128) : undefined,
    clientId: typeof b.clientId === "string" ? b.clientId.slice(0, 128) : undefined,
  };
}

/** Validate user-supplied params against the registry definition. Unknown keys are dropped. */
export function validateParams(model: ModelDefinition, raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const defs = new Map<string, ModelParam>(model.params.map((p) => [p.key, p]));

  for (const [key, def] of defs) {
    const value = raw[key];
    if (value === undefined || value === null || value === "") {
      if (def.required) throw new ValidationError(`Missing required parameter: ${def.label}.`);
      if (def.default !== undefined) out[key] = def.default;
      continue;
    }
    switch (def.type) {
      case "string": {
        if (typeof value !== "string") throw new ValidationError(`${def.label} must be text.`);
        const v = value.trim();
        if (def.maxLength && v.length > def.maxLength) throw new ValidationError(`${def.label} exceeds ${def.maxLength} characters.`);
        out[key] = v;
        break;
      }
      case "integer": {
        const n = typeof value === "number" ? value : Number(value);
        if (!Number.isInteger(n)) throw new ValidationError(`${def.label} must be a whole number.`);
        if (def.min !== undefined && n < def.min) throw new ValidationError(`${def.label} must be ≥ ${def.min}.`);
        if (def.max !== undefined && n > def.max) throw new ValidationError(`${def.label} must be ≤ ${def.max}.`);
        out[key] = n;
        break;
      }
      case "number": {
        const n = typeof value === "number" ? value : Number(value);
        if (!Number.isFinite(n)) throw new ValidationError(`${def.label} must be a number.`);
        if (def.min !== undefined && n < def.min) throw new ValidationError(`${def.label} must be ≥ ${def.min}.`);
        if (def.max !== undefined && n > def.max) throw new ValidationError(`${def.label} must be ≤ ${def.max}.`);
        out[key] = n;
        break;
      }
      case "boolean": {
        if (typeof value !== "boolean") throw new ValidationError(`${def.label} must be true or false.`);
        out[key] = value;
        break;
      }
      case "enum": {
        if (typeof value !== "string" || !def.options?.includes(value)) {
          throw new ValidationError(`${def.label} must be one of: ${(def.options ?? []).join(", ")}.`);
        }
        out[key] = value;
        break;
      }
      case "string-list": {
        if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) throw new ValidationError(`${def.label} must be a list of strings.`);
        out[key] = value.map((v: string) => v.slice(0, 2000));
        break;
      }
      case "image-size": {
        if (typeof value === "string") {
          if (!def.options?.includes(value)) throw new ValidationError(`${def.label} is not a supported size.`);
          out[key] = value;
        } else if (value && typeof value === "object") {
          const o = value as Record<string, unknown>;
          const w = Number(o.width), h = Number(o.height);
          if (!Number.isInteger(w) || !Number.isInteger(h) || w < 256 || h < 256 || w > 4096 || h > 4096) {
            throw new ValidationError(`${def.label} must be 256–4096 px per side.`);
          }
          out[key] = { width: w, height: h };
        } else {
          throw new ValidationError(`${def.label} is invalid.`);
        }
        break;
      }
    }
  }
  return out;
}

/** Validate media attachments against the model's declared media fields. */
export function validateMedia(model: ModelDefinition, media: { url: string; mimeType?: string; kind?: string }[]): Record<string, string | string[]> {
  const fields: Record<string, string | string[]> = {};
  if (!model.mediaFields.length) {
    if (media.length) throw new ValidationError(`${model.name} does not accept reference media.`);
    return fields;
  }
  if (media.length > model.maxMedia) throw new ValidationError(`${model.name} accepts at most ${model.maxMedia} reference file(s).`);
  if (media.length === 0 && model.capability !== "text-to-image" && model.capability !== "text-to-video") {
    // Edit/i2v models technically allow prompt-only fallback on some endpoints, but require media for a meaningful result.
    throw new ValidationError(`${model.name} requires at least one reference image or file.`);
  }

  const images = media.filter((m) => (m.mimeType ?? "").startsWith("image/") || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(m.url));
  const videos = media.filter((m) => (m.mimeType ?? "").startsWith("video/") || /\.(mp4|mov|webm)(\?|$)/i.test(m.url));
  const audios = media.filter((m) => (m.mimeType ?? "").startsWith("audio/") || /\.(mp3|wav|m4a|aac|ogg)(\?|$)/i.test(m.url));

  for (const m of media) assertPublicUrl(m.url, "Media URL");

  // Map media onto the endpoint's declared fields.
  if (model.mediaFields.includes("image_urls")) {
    if (!images.length) throw new ValidationError(`${model.name} requires at least one image reference.`);
    fields.image_urls = images.map((m) => m.url);
  }
  if (model.mediaFields.includes("start_image_url")) {
    if (!images.length) throw new ValidationError(`${model.name} requires a start image.`);
    fields.start_image_url = images[0].url;
    if (images[1]) fields.end_image_url = images[1].url;
  }
  if (model.mediaFields.includes("image_url")) {
    if (!images.length) throw new ValidationError(`${model.name} requires a source image.`);
    fields.image_url = images[0].url;
    if (images[1]) fields.end_image_url = images[1].url;
  }
  if (model.mediaFields.includes("reference_image_urls")) {
    fields.reference_image_urls = images.map((m) => m.url);
    if (videos.length) fields.reference_video_urls = videos.map((m) => m.url);
    if (audios.length) fields.reference_audio_urls = audios.map((m) => m.url);
    if (!images.length && !videos.length && !audios.length) throw new ValidationError(`${model.name} requires at least one reference file.`);
  }
  return fields;
}
