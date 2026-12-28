import { NextRequest } from "next/server";
import { getAgent, normalizeAgentResponse } from "@/lib/fal";
export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  try {
    const { responseId, inputRequestId, answer, idempotencyKey } = await req.json();
    if (!responseId || !inputRequestId || !answer) return Response.json({ error: "Missing response, input request or answer." }, { status: 400 });
    const agent = getAgent();
    await agent.responses.answer(responseId, { input_request_id: inputRequestId, answer }, { idempotencyKey: idempotencyKey || `${responseId}-${inputRequestId}` } as any);
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (data: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        try {
          for await (const snapshot of agent.responses.stream(responseId) as any) send({ type: "snapshot", response: normalizeAgentResponse(snapshot) });
          const final = await agent.responses.retrieve(responseId);
          send({ type: "complete", response: normalizeAgentResponse(final) });
        } catch (error: any) { send({ type: "error", error: error?.message ?? "Could not resume the agent." }); }
        finally { controller.close(); }
      }
    });
    return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "Connection": "keep-alive" } });
  } catch (error: any) { return Response.json({ error: error?.message ?? "Unable to submit your answer." }, { status: 500 }); }
}
