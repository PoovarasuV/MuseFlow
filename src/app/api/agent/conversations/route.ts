import { NextRequest } from "next/server";
import { getAgent } from "@/lib/fal";
export const runtime = "nodejs";
export async function GET() {
  try {
    const page = await getAgent().conversations.list({ limit: 50 } as any);
    return Response.json({ conversations: page.data ?? [] });
  } catch (error: any) { return Response.json({ error: error?.message ?? "Could not load conversations." }, { status: 500 }); }
}
export async function DELETE(req: NextRequest) {
  try {
    const { id } = await req.json();
    if (!id) return Response.json({ error: "Conversation ID is required." }, { status: 400 });
    const result = await getAgent().conversations.delete(id);
    return Response.json(result);
  } catch (error: any) { return Response.json({ error: error?.message ?? "Could not delete conversation." }, { status: 500 }); }
}
