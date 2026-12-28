import { NextRequest } from "next/server";
import { getClodVideoContent, normalizeClodError } from "@/lib/providers/clod";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * Proxy for GET /v1/videos/{id}/content. The CLōD API key stays server-side;
 * the browser receives only the video bytes. Used to persist completed videos
 * into IndexedDB so they survive the 24 h signed-URL expiry and page refreshes.
 */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    if (!id || id.length > 128 || !/^[A-Za-z0-9_-]{4,128}$/.test(id)) {
      return Response.json({ error: { code: "INVALID", message: "Invalid job id." } }, { status: 400 });
    }
    const upstream = await getClodVideoContent(id);
    const headers = new Headers();
    const ct = upstream.headers.get("content-type");
    const cl = upstream.headers.get("content-length");
    if (ct) headers.set("content-type", ct);
    if (cl) headers.set("content-length", cl);
    headers.set("cache-control", "private, no-store");
    return new Response(upstream.body, { status: 200, headers });
  } catch (e: any) {
    const n = normalizeClodError(e);
    return Response.json({ error: { code: n.code, message: n.message } }, { status: n.httpStatus < 500 ? n.httpStatus : 502 });
  }
}
