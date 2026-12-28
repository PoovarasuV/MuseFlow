import { NextRequest } from "next/server";
import { getAgent, normalizeAgentResponse } from "@/lib/fal";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return Response.json({ error: "Conversation ID is required." }, { status: 400 });
    const agent = getAgent();
    const page = await agent.conversations.items.list(id, { limit: 100 } as any);
    const items = page.data ?? [];
    const responseIds = [...new Set(items.filter((item: any) => item.type === "output" && item.response_id).map((item: any) => item.response_id))].slice(-30);
    const responses: Record<string, any> = {};
    await Promise.all(responseIds.map(async (responseId: string) => {
      try { responses[responseId] = normalizeAgentResponse(await agent.responses.retrieve(responseId)); }
      catch { /* Keep history usable even if an old response has expired. */ }
    }));
    return Response.json({ items, responses, next_cursor: page.next_cursor ?? null });
  } catch (error: any) { return Response.json({ error: error?.message ?? "Could not load conversation history." }, { status: 500 }); }
}
