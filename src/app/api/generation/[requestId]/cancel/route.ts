import { NextRequest } from "next/server";
import { getModel } from "@/lib/fal/models";
import { cancelQueueRequest } from "@/lib/fal/queue";

export const runtime = "nodejs";

export async function POST(req: NextRequest, ctx: { params: Promise<{ requestId: string }> }) {
  try {
    const { requestId } = await ctx.params;
    const modelId = req.nextUrl.searchParams.get("model") ?? "";
    const model = getModel(modelId);
    if (!model) return Response.json({ error: { code: "UNKNOWN_MODEL", message: "Unknown model." } }, { status: 400 });
    const ok = await cancelQueueRequest(model.endpoint, requestId);
    return Response.json({ cancelled: ok });
  } catch {
    return Response.json({ cancelled: false }, { status: 500 });
  }
}
