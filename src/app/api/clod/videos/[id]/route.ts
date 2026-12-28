import { NextRequest } from "next/server";
import { getClodVideo, normalizeClodError, type ClodVideoJob } from "@/lib/providers/clod";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Poll a CLōD video job. Returns the same status contract the Studio poller
 * already understands for fal queue jobs:
 *   IN_QUEUE | IN_PROGRESS | COMPLETED | FAILED | ERROR
 * On COMPLETED, `media` carries the signed download_url; the client fetches
 * /api/clod/videos/[id]/content to persist a local copy in IndexedDB.
 */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    if (!id || id.length > 128 || !/^[A-Za-z0-9_-]{4,128}$/.test(id)) {
      return Response.json({ status: "ERROR", error: { code: "INVALID", message: "Invalid job id." } }, { status: 400 });
    }

    const job: ClodVideoJob = await getClodVideo(id);
    const s = String(job.status ?? "").toLowerCase();

    if (s === "queued") {
      return Response.json({ status: "IN_QUEUE", progress: job.progress ?? 0 });
    }
    if (s === "in_progress" || s === "processing") {
      return Response.json({ status: "IN_PROGRESS", progress: job.progress ?? null });
    }
    if (s === "completed") {
      const media = job.download_url
        ? [{
            url: job.download_url,
            kind: "video",
            mimeType: "video/mp4",
            name: `clod-${id}.mp4`,
            source: "clod",
          }]
        : [];
      return Response.json({
        status: "COMPLETED",
        media,
        progress: 100,
        cost: job.cost ?? null,
        expired: job.expired ?? false,
        contentUrl: `/api/clod/videos/${encodeURIComponent(id)}/content`,
      });
    }
    if (s === "failed" || s === "cancelled" || s === "canceled") {
      return Response.json({
        status: "FAILED",
        error: {
          code: job.error?.code ?? (s === "cancelled" || s === "canceled" ? "CANCELLED" : "FAILED"),
          message: job.error?.message ?? (s === "cancelled" || s === "canceled" ? "Generation cancelled." : "Generation failed."),
        },
      });
    }
    return Response.json({ status: s.toUpperCase() || "UNKNOWN", progress: job.progress ?? null });
  } catch (e: any) {
    const n = normalizeClodError(e);
    return Response.json({ status: "ERROR", error: { code: n.code, message: n.message } }, { status: n.httpStatus < 500 ? n.httpStatus : 502 });
  }
}
