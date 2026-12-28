/**
 * Provider-independent generation types.
 * Shared by all generation providers (fal queue API, Pollinations free API, …).
 */

export type ProviderId = "fal" | "pollinations";

export interface FreeGenParams {
  prompt: string;
  width?: number;
  height?: number;
  seed?: number;
}

export interface FreeGenImage {
  url: string;
  mimeType: string;
  width?: number;
  height?: number;
  /** Base64-encoded, signature-validated image bytes. Preferred over re-fetching `url`. */
  base64?: string;
  size?: number;
}

export interface FreeGenSuccess {
  ok: true;
  provider: ProviderId;
  providerName: string;
  model: string;
  image: FreeGenImage;
}

export interface FreeGenFailure {
  ok: false;
  provider: ProviderId;
  error: {
    code: "RATE_LIMITED" | "REFUSED" | "TIMEOUT" | "UPSTREAM" | "INVALID" | "UNAVAILABLE";
    message: string;
    retryAfterSeconds?: number;
  };
}

export type FreeGenResult = FreeGenSuccess | FreeGenFailure;

export class ProviderError extends Error {
  code: FreeGenFailure["error"]["code"];
  retryAfterSeconds?: number;
  constructor(code: FreeGenFailure["error"]["code"], message: string, retryAfterSeconds?: number) {
    super(message);
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
