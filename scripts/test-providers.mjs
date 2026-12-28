/**
 * Mocked unit tests for the free-provider (Pollinations) layer.
 * Run: node --experimental-strip-types scripts/test-providers.mjs
 * No network calls — global fetch is stubbed. No keys, no generation requests.
 */
import { buildPollinationsUrl, generatePollinationsImage, POLLINATIONS_INFO } from "../src/lib/providers/pollinations.ts";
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
const imgRes = (status = 200, headers = {}) => new Response(new Uint8Array([1, 2, 3]), { status, headers: { "content-type": "image/jpeg", ...headers } });

// success
stubFetch(async () => imgRes());
const success = await generatePollinationsImage({ prompt: "test" });
ok("success returns url", success.url.startsWith("https://image.pollinations.ai/prompt/"));
ok("success mime", success.mimeType === "image/jpeg");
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
