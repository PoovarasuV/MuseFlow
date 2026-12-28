import { listModels } from "@/lib/fal/models";
import { CLOD_VIDEO_MODELS, clodModelParams } from "@/lib/providers/clod";

export const runtime = "nodejs";

/** Public model catalog for the selector UI. Contains no secrets. */
export async function GET() {
  const falModels = listModels().map((m) => ({
    id: m.id,
    name: m.name,
    provider: m.provider,
    vendor: "fal",
    kind: m.kind,
    capability: m.capability,
    endpoint: m.endpoint,
    description: m.description,
    params: m.params,
    maxMedia: m.maxMedia,
    mediaFields: m.mediaFields,
    allowance: m.allowance,
    priceNote: m.priceNote,
    status: m.status,
  }));

  const clodModels = CLOD_VIDEO_MODELS.map((m) => ({
    id: m.id,
    name: m.name,
    provider: m.developer,
    vendor: "clod",
    kind: "video",
    capability: "text-to-video",
    endpoint: "api.clod.io/v1/videos",
    description: m.description,
    params: clodModelParams(m),
    maxMedia: m.supportsImageToVideo ? 1 : 0,
    mediaFields: m.supportsImageToVideo ? ["image"] : [],
    allowance: { kind: "daily", label: "3 free videos/day per account, then paid per second", apiVerified: false },
    priceNote: m.priceNote,
    status: "available",
  }));

  return Response.json({ models: [...falModels, ...clodModels] });
}
