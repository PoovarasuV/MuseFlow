import { NextRequest } from "next/server";
import { getAgent } from "@/lib/fal";
export const runtime = "nodejs";
export async function POST(req: NextRequest) {
  try {
    const { responseId } = await req.json();
    if (!responseId) return Response.json({ error: "responseId is required." }, { status: 400 });
    await getAgent().responses.cancel(responseId);
    return Response.json({ cancelled: true });
  } catch (error: any) { return Response.json({ error: error?.message ?? "Unable to cancel this run." }, { status: 500 }); }
}
