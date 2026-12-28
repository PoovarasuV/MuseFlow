import type { ModelDefinition } from "./models";

export interface NormalizedMedia {
  url: string;
  kind: "image" | "video";
  mimeType?: string;
  name?: string;
}

type FileLike = { url?: unknown; content_type?: unknown; mime_type?: unknown; file_name?: unknown };

function isFileLike(v: unknown): v is FileLike {
  return !!v && typeof v === "object" && typeof (v as FileLike).url === "string";
}

/** Normalize heterogeneous fal model outputs into a flat media list. */
export function normalizeOutput(data: unknown): NormalizedMedia[] {
  const out: NormalizedMedia[] = [];
  const d = (data ?? {}) as Record<string, unknown>;
  const push = (file: unknown) => {
    if (!isFileLike(file)) return;
    const url = String(file.url);
    if (!url) return;
    const mime = String(file.content_type ?? file.mime_type ?? "");
    const kind: "image" | "video" = mime.startsWith("video/") || /\.(mp4|webm|mov)(\?|$)/i.test(url) ? "video" : "image";
    out.push({ url, kind, mimeType: mime || undefined, name: typeof file.file_name === "string" ? file.file_name : undefined });
  };

  for (const key of ["images", "videos", "output", "files"]) {
    const v = d[key];
    if (Array.isArray(v)) v.forEach(push);
  }
  for (const key of ["image", "video"]) {
    const v = d[key];
    if (isFileLike(v)) push(v);
  }

  // Fallback: scan top-level values for file-like objects.
  if (!out.length) {
    for (const v of Object.values(d)) {
      if (isFileLike(v)) push(v);
      else if (Array.isArray(v)) v.forEach((item) => isFileLike(item) && push(item));
    }
  }
  return out;
}

export function buildFalInput(
  model: ModelDefinition,
  prompt: string,
  params: Record<string, unknown>,
  mediaFields: Record<string, string | string[]>
): Record<string, unknown> {
  const input: Record<string, unknown> = { ...params };
  // `prompt` is a registered param for every model; ensure it is set from the request.
  input.prompt = prompt;
  for (const [k, v] of Object.entries(mediaFields)) input[k] = v;
  // Never send sync_mode — we want CDN URLs persisted in request history.
  delete input.sync_mode;
  return input;
}
