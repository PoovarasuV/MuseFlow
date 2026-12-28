import { createFalClient } from "@fal-ai/client";

/**
 * Server-only fal client for direct model queue APIs.
 * Never import this module into a Client Component.
 * The Agent SDK integration lives separately in ../fal.ts and stays optional.
 */
export function getFal() {
  if (!process.env.FAL_KEY) {
    throw new FalConfigError("FAL_KEY is missing. Add it to .env.local and restart the server.");
  }
  return createFalClient();
}

export class FalConfigError extends Error {}
