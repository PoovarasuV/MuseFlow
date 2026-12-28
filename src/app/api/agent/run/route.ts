import { NextRequest } from "next/server";
import { getAgent, normalizeAgentResponse } from "@/lib/fal";

export const runtime = "nodejs";
export const maxDuration = 300;

function event(data: unknown) { return `data: ${JSON.stringify(data)}\n\n`; }

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const prompt = String(body.prompt ?? "").trim();
    if (!prompt) return Response.json({ error: "Please enter a creative brief." }, { status: 400 });
    if (prompt.length > 8000) return Response.json({ error: "Your prompt is too long. Keep it under 8,000 characters." }, { status: 400 });

    const agent = getAgent();
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (payload: unknown) => controller.enqueue(encoder.encode(event(payload)));
        try {
          let conversationId = body.conversationId as string | undefined;
          if (!conversationId) {
            const created = await agent.conversations.create({ title: prompt.slice(0, 72) || "Untitled creation" });
            conversationId = created.id;
          }
          send({ type: "conversation", conversationId });
          const content: any[] = [{ type: "input_text", text: prompt }];
          if (body.artifactId) content.push({ type: "fal.input_artifact", artifact_id: body.artifactId });
          for (const attachment of (body.attachments ?? [])) {
            if (attachment?.url && attachment.kind === "image") content.push({ type: "input_image", image_url: attachment.url });
            else if (attachment?.url) content.push({ type: "input_file", file_url: attachment.url, mime_type: attachment.mimeType || "application/octet-stream" });
          }
          if (body.referenceUrl) {
            const ref = String(body.referenceUrl).trim().slice(0, 2000);
            if (/^https?:\/\//i.test(ref) && /\.(png|jpe?g|webp|gif)(\?|#|$)/i.test(ref)) content.push({ type: "input_image", image_url: ref });
            else if (/^https?:\/\//i.test(ref) && /\.(mp4|mov|webm)(\?|#|$)/i.test(ref)) content.push({ type: "input_file", file_url: ref, mime_type: "video/mp4" });
            else content.push({ type: "input_text", text: `Reference URL supplied by the user: ${ref}. Use it as context if accessible.` });
          }
          const input = content.length === 1 ? prompt : [{ role: "user", content }];
          send({ type: "status", status: "working", label: "Creative agent is planning your request" });
          let latest: any = null;
          for await (const snapshot of agent.stream({ conversation: conversationId, input } as any, { timeoutMs: 5 * 60 * 1000 } as any)) {
            latest = snapshot;
            send({ type: "snapshot", response: normalizeAgentResponse(snapshot) });
          }
          if (latest) send({ type: "complete", response: normalizeAgentResponse(latest), conversationId });
          else send({ type: "error", error: "The agent stream ended without a response. Please try again." });
        } catch (error: any) {
          send({ type: "error", error: error?.message ?? "The creative agent could not complete this request." });
        } finally { controller.close(); }
      }
    });
    return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "Connection": "keep-alive" } });
  } catch (error: any) {
    return Response.json({ error: error?.message ?? "Unable to start the agent." }, { status: 500 });
  }
}
