import { NextRequest } from "next/server";
import { cancelClodVideo, normalizeClodError } from "@/lib/providers/clod";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Cancel a queued CLōD video job (no charge while queued).
 * Once in_progress CLōD answers 409 job_not_cancellable — surfaced honestly.
 */
export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    if (!id || id.length > 128 || !/^[A-Za-z0-9_-]{4,128}$/.test(id)) {
      return Response.json({ error: { code: "INVALID", message: "Invalid job id." } }, { status: 400 });
    }
    const job = await cancelClodVideo(id);
    return Response.json({ ok: true, id: job.id, status: job.status });
  } catch (e: any) {
    const n = normalizeClodError(e);
    return Response.json({ error: { code: n.code, message: n.message } }, { status: n.httpStatus < 500 ? n.httpStatus : 502 });
  }
}
