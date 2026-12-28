/**
 * Map fal API/queue errors to safe, user-facing messages.
 * Never leak credentials or raw internals.
 */
export interface NormalizedError {
  code: string;
  message: string;
  retryable: boolean;
  httpStatus?: number;
}

export function normalizeFalError(error: unknown): NormalizedError {
  const e = (error ?? {}) as {
    status?: number; statusCode?: number; message?: string;
    body?: unknown; data?: unknown;
    response?: { status?: number; data?: unknown };
  };
  const status: number = e?.status ?? e?.statusCode ?? e?.response?.status ?? 0;
  const bodyText = (() => {
    try {
      const b = e?.body ?? e?.response?.data ?? e?.data;
      return typeof b === "string" ? b : JSON.stringify(b ?? "");
    } catch {
      return String(e?.message ?? "");
    }
  })();
  const msg = String(e?.message ?? "");
  const haystack = `${msg} ${bodyText}`.toLowerCase();

  if (haystack.includes("account is locked") || haystack.includes("user is locked")) {
    return {
      code: "ACCOUNT_LOCKED",
      message:
        "Your fal.ai account currently cannot process this API request. No automatic retry or paid fallback was attempted. Check billing/credits at fal.ai/dashboard or contact support@fal.ai.",
      retryable: false,
      httpStatus: status || 403,
    };
  }
  if (haystack.includes("insufficient") || haystack.includes("exhausted balance") || haystack.includes("top up") || haystack.includes("top_up")) {
    return {
      code: "INSUFFICIENT_FUNDS",
      message: "Your fal.ai balance is too low for this request. No automatic retry or paid fallback was attempted. Add credits at fal.ai/dashboard/billing.",
      retryable: false,
      httpStatus: status || 402,
    };
  }
  if (status === 401 || haystack.includes("unauthorized") || haystack.includes("invalid api key") || haystack.includes("authentication")) {
    return {
      code: "AUTH_FAILED",
      message: "fal.ai rejected the API key. Check that FAL_KEY is valid and has the required permissions.",
      retryable: false,
      httpStatus: status || 401,
    };
  }
  if (status === 403 || haystack.includes("permission") || haystack.includes("forbidden") || haystack.includes("preset")) {
    return {
      code: "PERMISSION_DENIED",
      message: "This fal.ai key does not have permission for this operation. Verify the key's permission preset in the fal dashboard.",
      retryable: false,
      httpStatus: status || 403,
    };
  }
  if (status === 404 || haystack.includes("not found") || haystack.includes("does not exist")) {
    return {
      code: "MODEL_UNAVAILABLE",
      message: "This model endpoint is unavailable or has been renamed. The request was not retried.",
      retryable: false,
      httpStatus: status || 404,
    };
  }
  if (status === 422 || haystack.includes("validation") || haystack.includes("invalid input")) {
    return {
      code: "INVALID_INPUT",
      message: "fal.ai rejected the request parameters. Check the prompt and settings, then try again.",
      retryable: false,
      httpStatus: status || 422,
    };
  }
  if (status === 429 || haystack.includes("rate limit") || haystack.includes("too many requests")) {
    return {
      code: "RATE_LIMITED",
      message: "fal.ai rate-limited the request. Wait a moment and try again manually — no automatic retry was attempted.",
      retryable: true,
      httpStatus: status || 429,
    };
  }
  if (status >= 500 || haystack.includes("timeout") || haystack.includes("timed out")) {
    return {
      code: "PROVIDER_ERROR",
      message: "fal.ai had a temporary problem processing the request. No automatic retry was attempted — submit again if you want to.",
      retryable: true,
      httpStatus: status || 502,
    };
  }
  return {
    code: "UNKNOWN",
    message: msg || "The generation request failed. No automatic retry was attempted.",
    retryable: false,
    httpStatus: status || undefined,
  };
}
