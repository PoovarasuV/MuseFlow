import { listModels } from "@/lib/fal/models";

export const runtime = "nodejs";

/** Public model catalog for the selector UI. Contains no secrets. */
export async function GET() {
  return Response.json({
    models: listModels().map((m) => ({
      id: m.id,
      name: m.name,
      provider: m.provider,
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
    })),
  });
}
