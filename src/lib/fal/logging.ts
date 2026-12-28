/**
 * Sanitized upstream fal.ai error logging.
 * Server-side only. Never logs prompts, media, credentials, or raw bodies
 * containing sensitive data. Never triggers retries or new requests.
 */

const REDACTED = "[redacted]";

/** Patterns that must never appear in logs. */
const SENSITIVE_PATTERNS: RegExp[] = [
  /fal_[A-Za-z0-9_\-]{8,}/g,                       // fal API keys
  /Bearer\s+[A-Za-z0-9._\-]+/gi,                   // bearer tokens
  /Authorization["']?\s*[:=]\s*["']?[^\s"',}]+/gi, // auth headers
  /[?&](key|token|api_key|apikey|access_token|signature|sig)=[^&\s"']+/gi, // credential query params
  /https?:\/\/[^\s"']*@/g,                          // URLs with embedded credentials
  /eyJ[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+/g, // JWTs
];

/** Strip query strings from URLs so signed/CDN URLs don't leak tokens. */
function stripUrlQuery(text: string): string {
  return text.replace(/https?:\/\/[^\s"'()]+/g, (u) => u.split("?")[0]);
}

export function sanitizeForLog(input: string, maxLen = 500): string {
  let out = stripUrlQuery(input);
  for (const p of SENSITIVE_PATTERNS) out = out.replace(p, REDACTED);
  // Collapse whitespace and cap length.
  out = out.replace(/\s+/g, " ").trim();
  return out.length > maxLen ? `${out.slice(0, maxLen)}…` : out;
}

interface FalErrorShape {
  status?: number;
  statusCode?: number;
  message?: string;
  body?: unknown;
  data?: unknown;
  response?: { status?: number; data?: unknown };
}

function extractProviderDetail(e: FalErrorShape): { code?: string; message?: string } {
  const body = e.body ?? e.response?.data ?? e.data;
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    const detail = b.detail ?? b.error ?? b.message;
    if (typeof detail === "string") return { message: detail };
    if (detail && typeof detail === "object") {
      const d = detail as Record<string, unknown>;
      return {
        code: typeof d.code === "string" ? d.code : typeof d.type === "string" ? d.type : undefined,
        message: typeof d.message === "string" ? d.message : undefined,
      };
    }
  }
  return {};
}

/**
 * Log a sanitized summary of an upstream fal error.
 * Includes: context, HTTP status, provider error code, sanitized message.
 * Excludes: prompts, media URLs' query strings, keys, tokens, raw bodies.
 */
export function logFalError(context: string, error: unknown): void {
  try {
    const e = (error ?? {}) as FalErrorShape;
    const status = e.status ?? e.statusCode ?? e.response?.status ?? 0;
    const provider = extractProviderDetail(e);
    const rawMessage = provider.message ?? e.message ?? "unknown error";
    console.error(
      `[fal:${context}] status=${status || "?"} code=${provider.code ?? "?"} message=${sanitizeForLog(rawMessage)}`
    );
  } catch {
    // Logging must never throw or affect request handling.
  }
}
