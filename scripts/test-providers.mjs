/**
 * Mocked unit tests for the free-provider (Pollinations) layer.
 * Run: node --experimental-strip-types scripts/test-providers.mjs
 * No network calls — global fetch is stubbed. No keys, no generation requests.
 */
import { buildPollinationsUrl, generatePollinationsImage, detectImageMime, POLLINATIONS_INFO } from "../src/lib/providers/pollinations.ts";
import { ProviderError } from "../src/lib/providers/types.ts";

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; } else { fail++; console.error("FAIL:", name); } }
async function throwsAsync(name, fn, code) {
  try { await fn(); fail++; console.error("FAIL (no throw):", name); }
  catch (e) {
    if (code && !(e instanceof ProviderError && e.code === code)) { fail++; console.error("FAIL (wrong code):", name, "->", e.code ?? e.message); }
    else pass++;
  }
}

// ── URL building ──
ok("url encodes prompt", buildPollinationsUrl({ prompt: "a cat & dog" }).includes("a%20cat%20%26%20dog"));
ok("url sets model=sana", buildPollinationsUrl({ prompt: "x" }).includes("model=sana"));
ok("url sets width/height", buildPollinationsUrl({ prompt: "x", width: 512, height: 768 }).includes("width=512") && buildPollinationsUrl({ prompt: "x", width: 512, height: 768 }).includes("height=768"));
ok("url sets seed", buildPollinationsUrl({ prompt: "x", seed: 42 }).includes("seed=42"));
ok("url omits unset params", !buildPollinationsUrl({ prompt: "x" }).includes("seed="));

// ── Provider metadata ──
ok("info id", POLLINATIONS_INFO.id === "pollinations-sana");
ok("info provider", POLLINATIONS_INFO.provider === "Pollinations AI");
ok("info free verified", POLLINATIONS_INFO.allowance.apiVerified === true);
ok("info text-to-image only", POLLINATIONS_INFO.capability === "text-to-image" && POLLINATIONS_INFO.maxMedia === 0);

// ── generatePollinationsImage with stubbed fetch ──
const realFetch = globalThis.fetch;
function stubFetch(impl) { globalThis.fetch = impl; }
function restoreFetch() { globalThis.fetch = realFetch; }

// Minimal valid fixtures (magic bytes + padding to exceed MIN_IMAGE_BYTES=64)
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(200).fill(0x11), 0xff, 0xd9]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(200).fill(0x22)]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, ...new Array(200).fill(0x33)]);
const HTML = new TextEncoder().encode("<html><body>rate limited</body></html>".padEnd(200, " "));
const JSON_ERR = new TextEncoder().encode(JSON.stringify({ code: "FREE_LIMIT" }).padEnd(200, " "));
const EMPTY = new Uint8Array(0);
const TRUNCATED = new Uint8Array([0xff, 0xd8, 0xff]); // signature only, < 64 bytes
const FAKE_JPEG = new TextEncoder().encode("this is not a jpeg at all".padEnd(200, " "));

const imgRes = (bytes, mime = "image/jpeg", status = 200, headers = {}) =>
  new Response(bytes, { status, headers: { "content-type": mime, ...headers } });

// detectImageMime unit checks
ok("detect jpeg", detectImageMime(JPEG) === "image/jpeg");
ok("detect png", detectImageMime(PNG) === "image/png");
ok("detect webp", detectImageMime(WEBP) === "image/webp");
ok("detect rejects html", detectImageMime(HTML) === null);
ok("detect rejects fake jpeg", detectImageMime(FAKE_JPEG) === null);

// success — valid JPEG
stubFetch(async () => imgRes(JPEG));
const success = await generatePollinationsImage({ prompt: "test" });
ok("success returns url", success.url.startsWith("https://image.pollinations.ai/prompt/"));
ok("success mime", success.mimeType === "image/jpeg");
ok("success has base64", typeof success.base64 === "string" && success.base64.length > 0);
ok("success size", success.size === JPEG.length);
restoreFetch();

// success — valid PNG (mime detected from bytes, not header)
stubFetch(async () => imgRes(PNG, "image/png"));
const pngRes = await generatePollinationsImage({ prompt: "test" });
ok("png detected", pngRes.mimeType === "image/png");
restoreFetch();

// HTML error page with HTTP 200
stubFetch(async () => imgRes(HTML, "text/html"));
await throwsAsync("html 200 -> UPSTREAM", () => generatePollinationsImage({ prompt: "x" }), "UPSTREAM");
restoreFetch();

// JSON error body labelled image/jpeg
stubFetch(async () => imgRes(JSON_ERR, "image/jpeg"));
await throwsAsync("json-as-jpeg -> UPSTREAM", () => generatePollinationsImage({ prompt: "x" }), "UPSTREAM");
restoreFetch();

// Empty response
stubFetch(async () => imgRes(EMPTY, "image/jpeg"));
await throwsAsync("empty -> UPSTREAM", () => generatePollinationsImage({ prompt: "x" }), "UPSTREAM");
restoreFetch();

// Invalid bytes labelled image/jpeg
stubFetch(async () => imgRes(FAKE_JPEG, "image/jpeg"));
await throwsAsync("fake jpeg -> UPSTREAM", () => generatePollinationsImage({ prompt: "x" }), "UPSTREAM");
restoreFetch();

// Truncated image
stubFetch(async () => imgRes(TRUNCATED, "image/jpeg"));
await throwsAsync("truncated -> UPSTREAM", () => generatePollinationsImage({ prompt: "x" }), "UPSTREAM");
restoreFetch();

// 402 rate limited
stubFetch(async () => new Response("{}", { status: 402, headers: { "retry-after": "45" } }));
await throwsAsync("402 -> RATE_LIMITED", () => generatePollinationsImage({ prompt: "x" }), "RATE_LIMITED");
try { await generatePollinationsImage({ prompt: "x" }); } catch (e) { ok("retryAfter parsed", e.retryAfterSeconds === 45); }
restoreFetch();

// 403 refused
stubFetch(async () => new Response("{}", { status: 403 }));
await throwsAsync("403 -> REFUSED", () => generatePollinationsImage({ prompt: "x" }), "REFUSED");
restoreFetch();

// 429 rate limited
stubFetch(async () => new Response("{}", { status: 429, headers: { "retry-after": "10" } }));
await throwsAsync("429 -> RATE_LIMITED", () => generatePollinationsImage({ prompt: "x" }), "RATE_LIMITED");
restoreFetch();

// 500 upstream
stubFetch(async () => new Response("err", { status: 500 }));
await throwsAsync("500 -> UPSTREAM", () => generatePollinationsImage({ prompt: "x" }), "UPSTREAM");
restoreFetch();

// 503 temporary unavailability
stubFetch(async () => new Response("err", { status: 503 }));
await throwsAsync("503 -> UNAVAILABLE", () => generatePollinationsImage({ prompt: "x" }), "UNAVAILABLE");
restoreFetch();

// 429 rate limited (already covered above, kept for completeness)

// 502 upstream failure
stubFetch(async () => new Response("err", { status: 502 }));
await throwsAsync("502 -> UPSTREAM", () => generatePollinationsImage({ prompt: "x" }), "UPSTREAM");
restoreFetch();

// 401 unauthenticated
stubFetch(async () => new Response("{}", { status: 401 }));
await throwsAsync("401 -> REFUSED", () => generatePollinationsImage({ prompt: "x" }), "REFUSED");
restoreFetch();

// non-image content type
stubFetch(async () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } }));
await throwsAsync("json body -> UPSTREAM", () => generatePollinationsImage({ prompt: "x" }), "UPSTREAM");
restoreFetch();

// network failure
stubFetch(async () => { throw new TypeError("fetch failed"); });
await throwsAsync("network -> UPSTREAM", () => generatePollinationsImage({ prompt: "x" }), "UPSTREAM");
restoreFetch();

// timeout
stubFetch(async () => { const e = new Error("aborted"); e.name = "TimeoutError"; throw e; });
await throwsAsync("timeout -> TIMEOUT", () => generatePollinationsImage({ prompt: "x" }), "TIMEOUT");
restoreFetch();

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
