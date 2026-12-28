import { ProviderError, type FreeGenImage, type FreeGenParams } from "./types.ts";

/**
 * Pollinations Classic API — genuinely free, no API key, no signup, no card.
 * Docs: https://github.com/pollinations/pollinations/blob/master/APIDOCS.md
 *
 * Verified limits (official docs):
 *  - One image per 45 seconds per IP; excess → HTTP 402 + Retry-After.
 *  - Output scaled to fit within a 768×768 area, aspect ratio preserved.
 *  - Single model: `sana`. JPEG output with a small Pollinations logo.
 *  - Best-effort service; no uptime guarantee; ToS apply.
 *  - No video or image-editing on the Classic API.
 */

const BASE = "https://image.pollinations.ai/prompt";
const MODEL = "sana";
const TIMEOUT_MS = 90_000;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MIN_IMAGE_BYTES = 64;

/** Detect real image format from magic bytes — never trust Content-Type alone. */
export function detectImageMime(buf: Uint8Array): string | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return "image/png";
  if (buf.length >= 12 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) return "image/webp";
  if (buf.length >= 6 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return "image/gif";
  return null;
}

function bytesToBase64(buf: Uint8Array): string {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < buf.length; i += CHUNK) bin += String.fromCharCode(...buf.subarray(i, i + CHUNK));
  return btoa(bin);
}

export const POLLINATIONS_INFO = {
  id: "pollinations-sana" as const,
  name: "Sana — Pollinations",
  provider: "Pollinations AI" as const,
  kind: "image" as const,
  capability: "text-to-image",
  endpoint: "image.pollinations.ai/prompt",
  description: "Free classic API — no key required. 1 image per 45s per IP, max 768×768.",
  maxMedia: 0,
  allowance: { kind: "free", label: "Free — no key required", apiVerified: true },
  priceNote: "Free best-effort API · rate-limited per IP · Pollinations logo included",
  status: "active",
};

export function buildPollinationsUrl(params: FreeGenParams): string {
  const url = new URL(`${BASE}/${encodeURIComponent(params.prompt)}`);
  if (params.width) url.searchParams.set("width", String(params.width));
  if (params.height) url.searchParams.set("height", String(params.height));
  if (params.seed !== undefined) url.searchParams.set("seed", String(params.seed));
  url.searchParams.set("model", MODEL);
  return url.toString();
}

/**
 * Submit a generation and return the canonical image URL.
 * The upstream GET blocks until the image is ready (or fails), so a resolved
 * URL means the image exists; subsequent fetches hit the shared cache.
 */
export async function generatePollinationsImage(params: FreeGenParams): Promise<FreeGenImage> {
  const url = buildPollinationsUrl(params);
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "follow" });
  } catch (e: any) {
    if (e?.name === "TimeoutError" || e?.name === "AbortError") throw new ProviderError("TIMEOUT", "Pollinations did not respond in time. Try again.");
    throw new ProviderError("UPSTREAM", "Could not reach Pollinations. Check your connection and try again.");
  }

  const retryAfter = () => {
    const raw = res.headers.get("retry-after");
    const secs = raw ? Number(raw) : NaN;
    return Number.isFinite(secs) && secs > 0 ? Math.round(secs) : undefined;
  };
  const retryHint = (secs?: number) => (secs ? ` Try again in ~${secs}s.` : "");

  if (res.status === 402) {
    // Classic API: free-tier limit. On the keyed API this would mean insufficient balance.
    const retry = retryAfter();
    throw new ProviderError("RATE_LIMITED", `Pollinations free limit reached — one image every 45 seconds per IP.${retryHint(retry)}`, retry);
  }
  if (res.status === 401) {
    throw new ProviderError("REFUSED", "Pollinations rejected the request as unauthenticated.");
  }
  if (res.status === 403) {
    throw new ProviderError("REFUSED", "Pollinations refused this prompt (content filter or unsupported parameter).");
  }
  if (res.status === 429) {
    const retry = retryAfter();
    throw new ProviderError("RATE_LIMITED", `Pollinations rate limit reached.${retryHint(retry)}`, retry);
  }
  if (res.status === 502) {
    throw new ProviderError("UPSTREAM", "Pollinations upstream failed (HTTP 502). The service is best-effort — try again shortly.");
  }
  if (res.status === 503) {
    throw new ProviderError("UNAVAILABLE", "Pollinations is temporarily unavailable (HTTP 503). This is a best-effort free service — try again in a minute.");
  }
  if (!res.ok) {
    throw new ProviderError("UPSTREAM", `Pollinations returned HTTP ${res.status}.`);
  }

  const declaredMime = res.headers.get("content-type") ?? "";
  if (!declaredMime.startsWith("image/")) {
    throw new ProviderError("UPSTREAM", "Pollinations did not return an image.");
  }

  // Read and validate the actual bytes — a single upstream request, so the
  // client never re-fetches a rate-limited/error response as if it were media.
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length < MIN_IMAGE_BYTES) {
    throw new ProviderError("UPSTREAM", "Pollinations returned an empty or truncated response.");
  }
  if (buf.length > MAX_IMAGE_BYTES) {
    throw new ProviderError("UPSTREAM", "Pollinations returned an unexpectedly large response.");
  }
  const detectedMime = detectImageMime(buf);
  if (!detectedMime) {
    throw new ProviderError("UPSTREAM", "Pollinations response was not a valid image (bad signature).");
  }

  return { url, mimeType: detectedMime, base64: bytesToBase64(buf), size: buf.length };
}
