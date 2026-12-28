export interface ModelParamInfo {
  key: string; label: string; type: string; required?: boolean;
  default?: unknown; options?: string[]; min?: number; max?: number; maxLength?: number; description?: string;
}

/**
 * CLōD video generation provider — https://clod.io/docs
 *
 * Verified API surface (OpenAPI spec + docs, Dec 2026):
 *  - POST /v1/videos               create job (async). Body: model, prompt, seconds,
 *                                  resolution|size, aspect_ratio, image (https URL or
 *                                  data:image URI), generate_audio, seed, …
 *  - GET  /v1/videos/{id}          poll job. status: queued | in_progress | completed | failed.
 *                                  completed jobs carry download_url (signed, ~24 h) and cost.
 *  - GET  /v1/videos/{id}/content  download bytes (requires API key).
 *  - POST /v1/videos/{id}/cancel   cancel while queued (409 job_not_cancellable once running).
 *  - GET  /v1/videos/estimate      price estimate before submitting.
 *  - Errors use the OpenAI shape { error: { message, type, code, param } }.
 *  - Free tier: 3 free videos per user per day (code free_requests_exhausted, resets midnight UTC).
 *  - Idempotency-Key header makes retries safe (same key + same body = same job, billed once).
 *
 * CLOD_API_KEY is server-side only. Never expose it to the browser.
 */

export const CLOD_BASE = "https://api.clod.io/v1";
export const CLOD_PROVIDER_NAME = "CLōD";

const SUBMIT_TIMEOUT_MS = 30_000;
const POLL_TIMEOUT_MS = 30_000;
const DOWNLOAD_TIMEOUT_MS = 120_000;

export class ClodError extends Error {
  status: number;
  code: string;
  retryAfterSeconds?: number;
  constructor(status: number, code: string, message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = "ClodError";
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function getClodKey(): string {
  const key = process.env.CLOD_API_KEY;
  if (!key) throw new ClodError(503, "NOT_CONFIGURED", "CLōD is not configured. Add CLOD_API_KEY to .env.local.");
  return key;
}

function retryAfter(res: Response): number | undefined {
  const raw = res.headers.get("retry-after");
  const secs = raw ? Number(raw) : NaN;
  return Number.isFinite(secs) && secs > 0 ? Math.round(secs) : undefined;
}

/** Map CLōD/OpenAI error codes onto MuseFlow-friendly codes. */
export function normalizeClodError(e: any): { code: string; message: string; httpStatus: number; retryAfterSeconds?: number } {
  const status = Number(e?.status ?? 0);
  const rawCode = String(e?.code ?? "");
  const message = String(e?.message ?? "CLōD request failed.");
  const map: Record<string, { code: string; httpStatus: number }> = {
    invalid_api_key: { code: "AUTH", httpStatus: 401 },
    insufficient_quota: { code: "INSUFFICIENT_CREDITS", httpStatus: 402 },
    budget_exceeded: { code: "INSUFFICIENT_CREDITS", httpStatus: 402 },
    free_requests_exhausted: { code: "FREE_LIMIT", httpStatus: 429 },
    free_allowance_unavailable: { code: "FREE_LIMIT", httpStatus: 402 },
    human_check_required: { code: "FREE_LIMIT", httpStatus: 402 },
    rate_limit_exceeded: { code: "RATE_LIMITED", httpStatus: 429 },
    model_at_capacity: { code: "CAPACITY", httpStatus: 503 },
    model_not_found: { code: "UNKNOWN_MODEL", httpStatus: 404 },
    model_not_allowed: { code: "MODEL_NOT_ALLOWED", httpStatus: 403 },
    model_not_supported: { code: "UNSUPPORTED", httpStatus: 400 },
    missing_prompt: { code: "INVALID", httpStatus: 400 },
    prompt_too_long: { code: "PROMPT_TOO_LONG", httpStatus: 400 },
    invalid_value: { code: "INVALID", httpStatus: 400 },
    invalid_resolution: { code: "INVALID", httpStatus: 400 },
    invalid_aspect_ratio: { code: "INVALID", httpStatus: 400 },
    unknown_parameter: { code: "INVALID", httpStatus: 400 },
    request_too_large: { code: "TOO_LARGE", httpStatus: 413 },
    job_not_cancellable: { code: "NOT_CANCELLABLE", httpStatus: 409 },
    idempotency_key_reused: { code: "CONFLICT", httpStatus: 409 },
    insufficient_scope: { code: "FORBIDDEN", httpStatus: 403 },
    ip_not_allowed: { code: "FORBIDDEN", httpStatus: 403 },
    apikey_budget_exceeded: { code: "BUDGET", httpStatus: 403 },
    project_budget_exceeded: { code: "BUDGET", httpStatus: 403 },
  };
  const hit = map[rawCode];
  if (hit) return { code: hit.code, message, httpStatus: hit.httpStatus, retryAfterSeconds: e?.retryAfterSeconds };
  // Internal ClodErrors (timeout, missing key, network) keep their own code.
  if (e instanceof ClodError && (e.status >= 500 || ["TIMEOUT", "UPSTREAM", "NOT_CONFIGURED"].includes(e.code))) {
    return { code: e.code, message, httpStatus: e.status, retryAfterSeconds: e.retryAfterSeconds };
  }
  if (status === 401) return { code: "AUTH", message, httpStatus: 401 };
  if (status === 402) return { code: "INSUFFICIENT_CREDITS", message, httpStatus: 402 };
  if (status === 403) return { code: "FORBIDDEN", message, httpStatus: 403 };
  if (status === 404) return { code: "NOT_FOUND", message, httpStatus: 404 };
  if (status === 409) return { code: "CONFLICT", message, httpStatus: 409 };
  if (status === 429) return { code: "RATE_LIMITED", message, httpStatus: 429, retryAfterSeconds: e?.retryAfterSeconds };
  if (status === 503) return { code: "CAPACITY", message, httpStatus: 503 };
  if (status >= 400 && status < 500) return { code: "INVALID", message, httpStatus: status };
  return { code: "UPSTREAM", message, httpStatus: 502 };
}

async function clodFetch(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const { timeoutMs = SUBMIT_TIMEOUT_MS, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(`${CLOD_BASE}${path}`, {
      ...rest,
      headers: { Authorization: `Bearer ${getClodKey()}`, "Content-Type": "application/json", ...(rest.headers ?? {}) },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e: any) {
    if (e instanceof ClodError) throw e;
    if (e?.name === "TimeoutError" || e?.name === "AbortError") {
      throw new ClodError(504, "TIMEOUT", "CLōD did not respond in time. Try again.");
    }
    throw new ClodError(502, "UPSTREAM", "Could not reach CLōD. Check your connection and try again.");
  }
  if (!res.ok) {
    let code = "";
    let message = `CLōD returned HTTP ${res.status}.`;
    try {
      const data = await res.json();
      code = String(data?.error?.code ?? "");
      message = String(data?.error?.message ?? message);
    } catch { /* non-JSON error body */ }
    throw new ClodError(res.status, code || `HTTP_${res.status}`, message, retryAfter(res));
  }
  return res;
}

// ── Video model catalog ──────────────────────────────────────────────────────
// Curated from the official CLōD catalog (app.clod.io/models.json). Only fields
// verified there are exposed: per-second prices by resolution, audio support.
// Duration limits are not published per model in the catalog, so `seconds` is a
// bounded integer and CLōD validates the exact allowed values upstream.

export interface ClodVideoModel {
  id: string;               // MuseFlow registry id
  clodId: string;           // CLōD model id sent to the API
  name: string;
  developer: string;
  description: string;
  resolutions: { value: string; usdPerSecond: number }[];
  defaultResolution: string;
  audio: { supported: boolean; alwaysOn: boolean };
  secondsMin: number;
  secondsMax: number;
  secondsDefault: number;
  secondsOptions?: number[]; // fixed allowed durations when documented
  supportsImageToVideo: boolean;
  priceNote: string;
}

const FREE_NOTE = "3 free videos/day per account, then billed per second";

export const CLOD_VIDEO_MODELS: ClodVideoModel[] = [
  {
    id: "clod-minimax-h3", clodId: "clod/minimax-h3", name: "MiniMax H3", developer: "MiniMax",
    description: "Video with synchronized audio. 5 or 10 s clips. Not available in the US, EU, UK or South Korea.",
    resolutions: [{ value: "540p", usdPerSecond: 0.058 }, { value: "720p", usdPerSecond: 0.058 }, { value: "2k", usdPerSecond: 0.094 }],
    defaultResolution: "720p",
    audio: { supported: true, alwaysOn: true },
    secondsMin: 5, secondsMax: 10, secondsDefault: 5, secondsOptions: [5, 10],
    supportsImageToVideo: true,
    priceNote: `$0.058–0.094/sec · ${FREE_NOTE}`,
  },
  {
    id: "clod-minimax-h3-lite", clodId: "clod/minimax-h3-lite", name: "MiniMax H3 Lite", developer: "MiniMax",
    description: "Fast MiniMax H3 variant with optional generated audio.",
    resolutions: [{ value: "480p", usdPerSecond: 0.04 }, { value: "720p", usdPerSecond: 0.04 }],
    defaultResolution: "720p",
    audio: { supported: true, alwaysOn: false },
    secondsMin: 1, secondsMax: 16, secondsDefault: 5,
    supportsImageToVideo: true,
    priceNote: `$0.04/sec flat · ${FREE_NOTE}`,
  },
  {
    id: "clod-kling-4", clodId: "clod/kling-4p0", name: "Kling 4.0", developer: "Kuaishou",
    description: "Kuaishou's latest Kling model with multi-shot prompts.",
    resolutions: [{ value: "720p", usdPerSecond: 0.146 }, { value: "1080p", usdPerSecond: 0.219 }, { value: "4k", usdPerSecond: 0.569 }],
    defaultResolution: "720p",
    audio: { supported: false, alwaysOn: false },
    secondsMin: 1, secondsMax: 16, secondsDefault: 5,
    supportsImageToVideo: true,
    priceNote: `$0.146–0.569/sec by resolution · ${FREE_NOTE}`,
  },
  {
    id: "clod-kling-4-flash", clodId: "clod/kling-4p0-flash", name: "Kling 4.0 Flash", developer: "Kuaishou",
    description: "Faster, cheaper Kling 4.0 at 720p.",
    resolutions: [{ value: "720p", usdPerSecond: 0.088 }],
    defaultResolution: "720p",
    audio: { supported: false, alwaysOn: false },
    secondsMin: 1, secondsMax: 16, secondsDefault: 5,
    supportsImageToVideo: true,
    priceNote: `$0.088/sec · ${FREE_NOTE}`,
  },
  {
    id: "clod-veo-3-1-lite", clodId: "clod/google-veo-3-1-lite", name: "Veo 3.1 Lite", developer: "Google",
    description: "Google's Veo 3.1 at the lowest price tier, with audio.",
    resolutions: [{ value: "720p", usdPerSecond: 0.052 }, { value: "1080p", usdPerSecond: 0.083 }],
    defaultResolution: "720p",
    audio: { supported: true, alwaysOn: false },
    secondsMin: 1, secondsMax: 16, secondsDefault: 5,
    supportsImageToVideo: true,
    priceNote: `$0.052–0.083/sec by resolution · ${FREE_NOTE}`,
  },
  {
    id: "clod-veo-3-1-fast", clodId: "clod/google-veo-3-1-fast", name: "Veo 3.1 Fast", developer: "Google",
    description: "Google's Veo 3.1 Fast with native audio.",
    resolutions: [{ value: "720p", usdPerSecond: 0.104 }, { value: "1080p", usdPerSecond: 0.125 }],
    defaultResolution: "720p",
    audio: { supported: true, alwaysOn: false },
    secondsMin: 1, secondsMax: 16, secondsDefault: 5,
    supportsImageToVideo: true,
    priceNote: `$0.104–0.125/sec by resolution · ${FREE_NOTE}`,
  },
  {
    id: "clod-seedance-2-mini", clodId: "clod/dreamina-seedance-2-0-mini-260615", name: "Seedance 2.0 Mini", developer: "ByteDance",
    description: "ByteDance's efficient Seedance video model at 720p.",
    resolutions: [{ value: "720p", usdPerSecond: 0.078 }],
    defaultResolution: "720p",
    audio: { supported: true, alwaysOn: false },
    secondsMin: 1, secondsMax: 16, secondsDefault: 5,
    supportsImageToVideo: true,
    priceNote: `$0.078/sec · ${FREE_NOTE}`,
  },
  {
    id: "clod-seedance-1-pro-fast", clodId: "clod/seedance-1-0-pro-fast-251015", name: "Seedance 1.0 Pro Fast", developer: "ByteDance",
    description: "Cheapest CLōD video model — Seedance 1.0 Pro Fast at 720p.",
    resolutions: [{ value: "720p", usdPerSecond: 0.022 }],
    defaultResolution: "720p",
    audio: { supported: false, alwaysOn: false },
    secondsMin: 1, secondsMax: 16, secondsDefault: 5,
    supportsImageToVideo: true,
    priceNote: `$0.022/sec — lowest cost on CLōD · ${FREE_NOTE}`,
  },
  {
    id: "clod-ltx-2-5", clodId: "clod/ltx-2p5", name: "LTX 2.5", developer: "Lightricks",
    description: "Lightricks' distilled 22B model — fast 720p/1080p with audio.",
    resolutions: [{ value: "720p", usdPerSecond: 0.04 }, { value: "1080p", usdPerSecond: 0.04 }],
    defaultResolution: "720p",
    audio: { supported: true, alwaysOn: true },
    secondsMin: 1, secondsMax: 16, secondsDefault: 5,
    supportsImageToVideo: true,
    priceNote: `$0.04/sec flat · ${FREE_NOTE}`,
  },
  {
    id: "clod-vidu-q3-turbo", clodId: "clod/vidu-q3-turbo", name: "Vidu Q3 Turbo", developer: "ShengShu",
    description: "Vidu's faster text/image-to-video with optional native audio.",
    resolutions: [{ value: "540p", usdPerSecond: 0.037 }, { value: "720p", usdPerSecond: 0.063 }, { value: "1080p", usdPerSecond: 0.068 }],
    defaultResolution: "720p",
    audio: { supported: true, alwaysOn: false },
    secondsMin: 1, secondsMax: 16, secondsDefault: 5,
    supportsImageToVideo: true,
    priceNote: `$0.037–0.068/sec by resolution · ${FREE_NOTE}`,
  },
  {
    id: "clod-wan-3", clodId: "clod/wan3p0-video", name: "Wan 3.0", developer: "Alibaba",
    description: "Alibaba's Wan 3.0 — text and image to video with audio.",
    resolutions: [{ value: "480p", usdPerSecond: 0.044 }, { value: "720p", usdPerSecond: 0.088 }, { value: "1080p", usdPerSecond: 0.175 }],
    defaultResolution: "720p",
    audio: { supported: true, alwaysOn: true },
    secondsMin: 1, secondsMax: 16, secondsDefault: 5,
    supportsImageToVideo: true,
    priceNote: `$0.044–0.175/sec by resolution · ${FREE_NOTE}`,
  },
  {
    id: "clod-happywan", clodId: "clod/happywan", name: "HappyWan", developer: "Alibaba",
    description: "Alibaba HappyWan video with audio, up to 1080p.",
    resolutions: [{ value: "480p", usdPerSecond: 0.043 }, { value: "720p", usdPerSecond: 0.086 }, { value: "1080p", usdPerSecond: 0.171 }],
    defaultResolution: "720p",
    audio: { supported: true, alwaysOn: true },
    secondsMin: 1, secondsMax: 16, secondsDefault: 5,
    supportsImageToVideo: true,
    priceNote: `$0.043–0.171/sec by resolution · ${FREE_NOTE}`,
  },
];

export function getClodModel(id: string): ClodVideoModel | undefined {
  return CLOD_VIDEO_MODELS.find(m => m.id === id);
}

/** Build the ModelInfo-shaped params list for the Studio UI. */
export function clodModelParams(m: ClodVideoModel): ModelParamInfo[] {
  const params: ModelParamInfo[] = [
    { key: "prompt", label: "Prompt", type: "string", required: true, maxLength: 4000 },
    m.secondsOptions
      ? { key: "seconds", label: "Duration (s)", type: "enum", default: m.secondsDefault, options: m.secondsOptions.map(String) }
      : { key: "seconds", label: "Duration (s)", type: "integer", default: m.secondsDefault, min: m.secondsMin, max: m.secondsMax },
    { key: "resolution", label: "Resolution", type: "enum", default: m.defaultResolution, options: m.resolutions.map(r => r.value) },
  ];
  if (m.audio.supported && !m.audio.alwaysOn) {
    params.push({ key: "generate_audio", label: "Generate audio", type: "boolean", default: false });
  }
  return params;
}

export function clodPriceFor(m: ClodVideoModel, resolution: string): number | undefined {
  return m.resolutions.find(r => r.value === resolution)?.usdPerSecond;
}

// ── API calls ────────────────────────────────────────────────────────────────

export interface ClodVideoJob {
  id: string;
  object?: string;
  model?: string;
  status: "queued" | "in_progress" | "completed" | "failed" | string;
  created_at?: number;
  completed_at?: number | null;
  seconds?: string;
  size?: string | null;
  prompt?: string | null;
  progress?: number;
  cost?: number | null;
  expired?: boolean;
  expires_at?: number | null;
  download_url?: string;
  download_url_expires_at?: number;
  charged?: boolean;
  error?: { code?: string; category?: string; message?: string } | null;
}

export interface ClodVideoInput {
  model: ClodVideoModel;
  prompt: string;
  seconds?: number;
  resolution?: string;
  generateAudio?: boolean;
  /** https URL or data:image/...;base64 URI — image-to-video first frame. */
  image?: string;
}

export async function createClodVideo(input: ClodVideoInput): Promise<ClodVideoJob> {
  const body: Record<string, unknown> = {
    model: input.model.clodId,
    prompt: input.prompt,
  };
  if (input.seconds !== undefined) body.seconds = input.seconds;
  if (input.resolution) body.resolution = input.resolution;
  if (input.generateAudio !== undefined) body.generate_audio = input.generateAudio;
  if (input.image) body.image = input.image;

  const res = await clodFetch("/videos", {
    method: "POST",
    timeoutMs: SUBMIT_TIMEOUT_MS,
    headers: { "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify(body),
  });
  return (await res.json()) as ClodVideoJob;
}

export async function getClodVideo(id: string): Promise<ClodVideoJob> {
  const res = await clodFetch(`/videos/${encodeURIComponent(id)}`, { method: "GET", timeoutMs: POLL_TIMEOUT_MS });
  return (await res.json()) as ClodVideoJob;
}

export async function cancelClodVideo(id: string): Promise<ClodVideoJob> {
  const res = await clodFetch(`/videos/${encodeURIComponent(id)}/cancel`, { method: "POST", timeoutMs: POLL_TIMEOUT_MS });
  return (await res.json()) as ClodVideoJob;
}

export async function estimateClodVideo(model: string, seconds: number, resolution?: string): Promise<unknown> {
  const qs = new URLSearchParams({ model, seconds: String(seconds) });
  if (resolution) qs.set("resolution", resolution);
  const res = await clodFetch(`/videos/estimate?${qs.toString()}`, { method: "GET", timeoutMs: POLL_TIMEOUT_MS });
  return res.json();
}

/** Raw video bytes — used by the content proxy route so the key never reaches the browser. */
export async function getClodVideoContent(id: string): Promise<Response> {
  return clodFetch(`/videos/${encodeURIComponent(id)}/content`, { method: "GET", timeoutMs: DOWNLOAD_TIMEOUT_MS });
}
