/**
 * Mocked unit tests for the MuseFlow fal integration layer.
 * Run: node --experimental-strip-types scripts/test-fal-lib.mjs
 * No network calls, no FAL_KEY required, no generation requests.
 */
import { MODELS, getModel, listModels } from "../src/lib/fal/models.ts";
import { parseGenerateBody, validateParams, validateMedia, assertPublicUrl, ValidationError } from "../src/lib/fal/validation.ts";
import { normalizeOutput, buildFalInput } from "../src/lib/fal/generation.ts";
import { normalizeFalError } from "../src/lib/fal/errors.ts";
import { sanitizeForLog, logFalError } from "../src/lib/fal/logging.ts";

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; } else { fail++; console.error("FAIL:", name); } }
function throws(name, fn, match) {
  try { fn(); fail++; console.error("FAIL (no throw):", name); }
  catch (e) { if (match && !String(e.message).includes(match)) { fail++; console.error("FAIL (wrong msg):", name, "->", e.message); } else pass++; }
}

// ── Registry integrity ──
ok("registry has models", MODELS.length >= 10);
ok("all endpoints unique", new Set(MODELS.map(m => m.endpoint)).size === MODELS.length);
ok("all ids unique", new Set(MODELS.map(m => m.id)).size === MODELS.length);
ok("every model has prompt param", MODELS.every(m => m.params.some(p => p.key === "prompt")));
ok("media models declare mediaFields", MODELS.filter(m => m.capability !== "text-to-image" && m.capability !== "text-to-video").every(m => m.mediaFields.length > 0));
ok("no model claims verified free allowance", MODELS.every(m => m.allowance.apiVerified === false));
ok("getModel finds nano-banana-3", getModel("nano-banana-3")?.endpoint === "google/nano-banana-3");
ok("getModel rejects unknown", getModel("nope") === undefined);
ok("listModels filters video", listModels({ kind: "video" }).every(m => m.kind === "video"));

// ── Body parsing ──
throws("empty body rejected", () => parseGenerateBody(null));
throws("missing modelId rejected", () => parseGenerateBody({ prompt: "x" }));
throws("missing prompt rejected", () => parseGenerateBody({ modelId: "flux-3-klein" }));
const good = parseGenerateBody({ modelId: "flux-3-klein", prompt: "  a cat  ", params: { image_size: "square" }, media: [] });
ok("prompt trimmed", good.prompt === "a cat");

// ── Param validation ──
const klein = getModel("flux-3-klein");
const p1 = validateParams(klein, { prompt: "hi", image_size: "portrait_16_9", num_images: 2 });
ok("enum accepted", p1.image_size === "portrait_16_9");
ok("int accepted", p1.num_images === 2);
ok("defaults applied", p1.output_format === "png");
throws("bad enum rejected", () => validateParams(klein, { prompt: "hi", image_size: "huge" }), "Size");
throws("int out of range", () => validateParams(klein, { prompt: "hi", num_images: 9 }), "Images");
{ const r = validateParams(klein, { prompt: "hi", evil: "<script>" }); ok("unknown keys dropped", !("evil" in r)); }

// ── Media validation ──
const edit = getModel("flux-3-klein-edit");
throws("edit requires media", () => validateMedia(edit, []), "reference");
const mv = validateMedia(edit, [{ url: "https://fal.media/files/x.png", mimeType: "image/png" }]);
ok("image_urls mapped", Array.isArray(mv.image_urls) && mv.image_urls[0].includes("fal.media"));
throws("video rejected for image edit", () => validateMedia(edit, [{ url: "https://x.com/v.mp4", mimeType: "video/mp4" }]), "image");
throws("too many media", () => validateMedia(edit, Array.from({ length: 11 }, (_, i) => ({ url: `https://x.com/${i}.png`, mimeType: "image/png" }))), "at most");
const t2i = getModel("flux-3-klein");
throws("t2i rejects media", () => validateMedia(t2i, [{ url: "https://x.com/a.png", mimeType: "image/png" }]), "does not accept");

// ── SSRF guard ──
throws("http rejected", () => assertPublicUrl("http://example.com/x.png"), "https");
throws("private ip rejected", () => assertPublicUrl("https://169.254.169.254/x"), "public");
throws("localhost rejected", () => assertPublicUrl("https://localhost:3000/x"), "public");
ok("public https ok", assertPublicUrl("https://fal.media/files/x.png").startsWith("https://"));

// ── i2v media mapping ──
const i2v = getModel("happy-wan-i2v");
const mv2 = validateMedia(i2v, [
  { url: "https://x.com/start.png", mimeType: "image/png" },
  { url: "https://x.com/end.png", mimeType: "image/png" },
]);
ok("start mapped", mv2.start_image_url === "https://x.com/start.png");
ok("end mapped", mv2.end_image_url === "https://x.com/end.png");

// ── Output normalization (mocked fal responses — clearly fake URLs) ──
const mockImg = normalizeOutput({ images: [{ url: "https://mock.test/a.png", content_type: "image/png" }] });
ok("images normalized", mockImg.length === 1 && mockImg[0].kind === "image");
const mockVid = normalizeOutput({ video: { url: "https://mock.test/v.mp4", content_type: "video/mp4" } });
ok("video normalized", mockVid[0].kind === "video");
const mockEmpty = normalizeOutput({});
ok("empty output safe", mockEmpty.length === 0);

// ── Input building ──
const input = buildFalInput(klein, "a red fox", { image_size: "square" }, {});
ok("prompt set", input.prompt === "a red fox");
ok("sync_mode stripped", !("sync_mode" in input));

// ── Error normalization ──
const e1 = normalizeFalError({ status: 403, body: { detail: "User is locked. Reason: Exhausted balance." } });
ok("locked detected", e1.code === "ACCOUNT_LOCKED" && !e1.retryable);
const e2 = normalizeFalError({ status: 401, message: "Invalid API key" });
ok("auth detected", e2.code === "AUTH_FAILED");
const e3 = normalizeFalError({ status: 422, message: "validation failed" });
ok("422 detected", e3.code === "INVALID_INPUT");
const e4 = normalizeFalError(new Error("socket hangup"));
ok("unknown safe", typeof e4.message === "string" && e4.message.length > 0);

// ── Sanitized logging (mocked — no fal calls) ──
const dirty = 'fal request failed: key=fal_abc123XYZ789 token=Bearer sekrit_999 https://fal.media/files/x.png?signature=abc123&token=tok_456 prompt="my secret prompt"';
const clean = sanitizeForLog(dirty);
ok("fal key redacted", !clean.includes("fal_abc123XYZ789"));
ok("bearer redacted", !clean.includes("sekrit_999"));
ok("signature param redacted", !clean.includes("signature=abc123") && !clean.includes("tok_456"));
ok("url query stripped", !clean.includes("signature"));
ok("jwt redacted", !sanitizeForLog("auth eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJVadQssw5cE failed").includes("SflKxw"));
ok("long input capped", sanitizeForLog("x".repeat(2000)).length <= 501);
// Verify logFalError emits only status/code/sanitized message — no raw body, no prompt.
{
  const lines = [];
  const orig = console.error;
  console.error = (...a) => lines.push(a.join(" "));
  try {
    logFalError("generate:test", { status: 403, body: { detail: "User is locked. key=fal_secretkey123 https://x.com/f.png?sig=zzz", prompt: "user prompt here", images: ["data:..."] }, message: "fallback msg" });
  } finally { console.error = orig; }
  const out = lines.join("\n");
  ok("log has status", out.includes("status=403"));
  ok("log redacts fal key", !out.includes("fal_secretkey123"));
  ok("log strips url query", !out.includes("sig=zzz"));
  ok("log excludes raw body fields", !out.includes("user prompt here") && !out.includes("data:"));
  ok("logFalError never throws", true);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
