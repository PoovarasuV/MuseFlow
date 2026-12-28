import { createFalClient } from "@fal-ai/client";

/** Server-only fal Agent SDK client. Never import this module into a Client Component. */
export function getAgent() {
  if (!process.env.FAL_KEY) throw new Error("FAL_KEY is missing. Add it to .env.local and restart the server.");
  return createFalClient().agent;
}

export function normalizeAgentResponse(response: any) {
  const artifacts = (response?.artifacts ?? []).map((artifact: any) => ({
    id: artifact.id,
    type: artifact.type ?? "media",
    title: artifact.title ?? artifact.name ?? "Generated asset",
    files: (artifact.files ?? []).map((file: any) => ({
      url: file.url,
      mime_type: file.mime_type ?? file.mimeType ?? "",
      role: file.role ?? "",
      name: file.name ?? ""
    })).filter((file: any) => !!file.url)
  }));
  return {
    id: response?.id ?? null,
    status: response?.status ?? "unknown",
    output_text: response?.output_text ?? "",
    artifacts,
    pending_inputs: response?.pending_inputs ?? [],
    error: response?.error ?? null,
    fal: response?.fal ? {
      phase: response.fal.phase,
      conversation_id: response.fal.conversation_id,
      sequence_number: response.fal.sequence_number
    } : null
  };
}
