/**
 * Mocked unit tests for the MuseFlow CLōD provider adapter.
 * Run: node --experimental-strip-types scripts/test-clod-lib.mjs
 * No network calls, no CLOD_API_KEY required, no generation requests.
 */
import {
  CLOD_VIDEO_MODELS, CLOD_BASE, getClodModel, clodModelParams, clodPriceFor,
  createClodVideo, getClodVideo, cancelClodVideo, estimateClodVideo,
  normalizeClodError, ClodError,
} from "../src/lib/providers/clod.ts";

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; } else { fail++; console.error("FAIL:", name); } }
async function throwsAsync(name, fn, match) {
  try { await fn(); fail++; console.error("FAIL (no throw):", name); }
  catch (e) { if (match && !String(e.message).includes(match) && !String(e.code).includes(match)) { fail++; console.error("FAIL (wrong err):", name, "->", e.message, e.code); } else pass++; }
}

// ── Catalog integrity ──
ok("catalog has video models", CLOD_VIDEO_MODELS.length >= 8);
ok("all clodIds unique", new Set(CLOD_VIDEO_MODELS.map(m => m.clodId)).size === CLOD_VIDEO_MODELS.length);
ok("all registry ids unique", new Set(CLOD_VIDEO_MODELS.map(m => m.id)).size === CLOD_VIDEO_MODELS.length);
ok("all clodIds start with clod/", CLOD_VIDEO_MODELS.every(m => m.clodId.startsWith("clod/")));
ok("all models are video kind via params", CLOD_VIDEO_MODELS.every(m => m.resolutions.length > 0));
ok("getClodModel finds minimax", getClodModel("clod-minimax-h3")?.clodId === "clod/minimax-h3");
ok("getClodModel rejects unknown", getClodModel("nope") === undefined);
ok("minimax-h3 has fixed durations", JSON.stringify(getClodModel("clod-minimax-h3").secondsOptions) === "[5,10]");
ok("audio-always-on models omit generate_audio param", !clodModelParams(getClodModel("clod-minimax-h3")).some(p => p.key === "generate_audio"));
ok("audio-optional models expose generate_audio", clodModelParams(getClodModel("clod-veo-3-1-lite")).some(p => p.key === "generate_audio"));
ok("every model exposes prompt+seconds+resolution", CLOD_VIDEO_MODELS.every(m => {
  const keys = clodModelParams(m).map(p => p.key);
  return keys.includes("prompt") && keys.includes("seconds") && keys.includes("resolution");
}));
ok("price lookup works", clodPriceFor(getClodModel("clod-kling-4"), "1080p") === 0.219);
ok("price lookup misses return undefined", clodPriceFor(getClodModel("clod-kling-4"), "8k") === undefined);

// ── Mock fetch harness ──
const realFetch = globalThis.fetch;
let lastCall = null;
function mockFetch(handler) {
  globalThis.fetch = async (url, init) => {
    lastCall = { url: String(url), init };
    return handler(String(url), init);
  };
}
function jsonRes(status, body, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}
const model = getClodModel("clod-minimax-h3-lite");

process.env.CLOD_API_KEY = "test-key-123";

// ── createClodVideo ──
mockFetch(() => jsonRes(200, { id: "video_abc123", object: "video", status: "queued" }));
const job = await createClodVideo({ model, prompt: "waves at dusk", seconds: 6, resolution: "480p", generateAudio: true, image: "https://example.com/ref.png" });
ok("create returns job id", job.id === "video_abc123");
ok("create hits /v1/videos", lastCall.url === `${CLOD_BASE}/videos`);
ok("create sends bearer key", lastCall.init.headers.Authorization === "Bearer test-key-123");
ok("create sends idempotency key", typeof lastCall.init.headers["Idempotency-Key"] === "string" && lastCall.init.headers["Idempotency-Key"].length > 0);
const sent = JSON.parse(lastCall.init.body);
ok("create body model is clod id", sent.model === "clod/minimax-h3-lite");
ok("create body has prompt", sent.prompt === "waves at dusk");
ok("create body has seconds", sent.seconds === 6);
ok("create body has resolution", sent.resolution === "480p");
ok("create body has generate_audio", sent.generate_audio === true);
ok("create body has image", sent.image === "https://example.com/ref.png");

// text-to-video: no image field when absent
await createClodVideo({ model, prompt: "a cat" });
const sent2 = JSON.parse(lastCall.init.body);
ok("no image key for t2v", !("image" in sent2));
ok("no audio key when undefined", !("generate_audio" in sent2));

// ── getClodVideo ──
mockFetch(() => jsonRes(200, { id: "video_abc123", status: "in_progress", progress: 42 }));
const st = await getClodVideo("video_abc123");
ok("get hits /v1/videos/{id}", lastCall.url === `${CLOD_BASE}/videos/video_abc123`);
ok("get returns status", st.status === "in_progress");

// ── cancelClodVideo ──
mockFetch(() => jsonRes(200, { id: "video_abc123", status: "cancelled" }));
const c = await cancelClodVideo("video_abc123");
ok("cancel posts to /cancel", lastCall.url === `${CLOD_BASE}/videos/video_abc123/cancel` && lastCall.init.method === "POST");
ok("cancel returns status", c.status === "cancelled");

// ── estimateClodVideo ──
mockFetch(() => jsonRes(200, { object: "video.estimate", estimate_usd: 0.48 }));
const est = await estimateClodVideo("clod/minimax-h3-lite", 6, "480p");
ok("estimate hits /videos/estimate", lastCall.url.startsWith(`${CLOD_BASE}/videos/estimate?`));
ok("estimate includes model+seconds", lastCall.url.includes("model=clod%2Fminimax-h3-lite") && lastCall.url.includes("seconds=6"));
ok("estimate returns body", est.estimate_usd === 0.48);

// ── Error mapping ──
mockFetch(() => jsonRes(402, { error: { message: "Insufficient balance", code: "insufficient_quota", type: "invalid_request_error" } }));
await throwsAsync("402 insufficient_quota", () => createClodVideo({ model, prompt: "x" }), "Insufficient");
try { await createClodVideo({ model, prompt: "x" }); } catch (e) {
  const n = normalizeClodError(e);
  ok("402 maps to INSUFFICIENT_CREDITS", n.code === "INSUFFICIENT_CREDITS" && n.httpStatus === 402);
}

mockFetch(() => jsonRes(429, { error: { message: "Free daily allowance used up", code: "free_requests_exhausted" } }, { "retry-after": "3600" }));
try { await createClodVideo({ model, prompt: "x" }); } catch (e) {
  const n = normalizeClodError(e);
  ok("429 free_requests_exhausted maps to FREE_LIMIT", n.code === "FREE_LIMIT" && n.httpStatus === 429);
  ok("retry-after captured", n.retryAfterSeconds === 3600);
}

mockFetch(() => jsonRes(503, { error: { message: "Model at capacity", code: "model_at_capacity" } }, { "retry-after": "30" }));
try { await createClodVideo({ model, prompt: "x" }); } catch (e) {
  const n = normalizeClodError(e);
  ok("503 model_at_capacity maps to CAPACITY", n.code === "CAPACITY" && n.httpStatus === 503);
}

mockFetch(() => jsonRes(409, { error: { message: "Job already running", code: "job_not_cancellable" } }));
try { await cancelClodVideo("video_abc123"); } catch (e) {
  const n = normalizeClodError(e);
  ok("409 job_not_cancellable maps to NOT_CANCELLABLE", n.code === "NOT_CANCELLABLE" && n.httpStatus === 409);
}

mockFetch(() => jsonRes(400, { error: { message: "resolution is not available", code: "invalid_resolution", param: "resolution" } }));
try { await createClodVideo({ model, prompt: "x", resolution: "8k" }); } catch (e) {
  const n = normalizeClodError(e);
  ok("400 invalid_resolution maps to INVALID", n.code === "INVALID" && n.httpStatus === 400);
}

mockFetch(() => jsonRes(401, { error: { message: "Invalid API key", code: "invalid_api_key" } }));
try { await getClodVideo("video_abc123"); } catch (e) {
  const n = normalizeClodError(e);
  ok("401 maps to AUTH", n.code === "AUTH" && n.httpStatus === 401);
}

// ── Missing key ──
delete process.env.CLOD_API_KEY;
mockFetch(() => jsonRes(200, {}));
await throwsAsync("missing key rejected", () => getClodVideo("video_abc123"), "CLOD_API_KEY");
try { await getClodVideo("video_abc123"); } catch (e) {
  ok("missing key is ClodError 503", e instanceof ClodError && e.status === 503 && e.code === "NOT_CONFIGURED");
}
process.env.CLOD_API_KEY = "test-key-123";

// ── Network failure ──
globalThis.fetch = async () => { throw new Error("ECONNREFUSED"); };
try { await getClodVideo("video_abc123"); } catch (e) {
  const n = normalizeClodError(e);
  ok("network failure maps to UPSTREAM", n.code === "UPSTREAM" && n.httpStatus === 502);
}

// ── Timeout ──
globalThis.fetch = async () => { const err = new Error("The operation timed out"); err.name = "TimeoutError"; throw err; };
try { await getClodVideo("video_abc123"); } catch (e) {
  ok("timeout maps to TIMEOUT", e instanceof ClodError && e.code === "TIMEOUT");
  const n = normalizeClodError(e);
  ok("normalized timeout keeps TIMEOUT", n.code === "TIMEOUT");
}

globalThis.fetch = realFetch;
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
