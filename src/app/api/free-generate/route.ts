import { NextRequest } from "next/server";
import { generatePollinationsImage, POLLINATIONS_INFO } from "@/lib/providers/pollinations";
import { ProviderError } from "@/lib/providers/types";

export const runtime = "nodejs";
export const maxDuration = 120;

const STATUS: Record<string, number> = {
  RATE_LIMITED: 429,
  REFUSED: 422,
  TIMEOUT: 504,
  UPSTREAM: 502,
  INVALID: 400,
  UNAVAILABLE: 503,
};

/**
 * Free text-to-image generation via Pollinations Classic API.
 * No API key, no fal involvement, no paid fallback — ever.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const prompt = String(body.prompt ?? "").trim();
    if (!prompt) return Response.json({ error: "Please enter a prompt." }, { status: 400 });
    if (prompt.length > 8000) return Response.json({ error: "Prompt is too long (max 8,000 characters)." }, { status: 400 });

    const width = body.width === undefined ? undefined : Number(body.width);
    const height = body.height === undefined ? undefined : Number(body.height);
    const seed = body.seed === undefined ? undefined : Number(body.seed);
    for (const [label, v, max] of [["width", width, 4096], ["height", height, 4096], ["seed", seed, Number.MAX_SAFE_INTEGER]] as const) {
      if (v !== undefined && (!Number.isFinite(v) || v < 0 || v > max)) {
        return Response.json({ error: `Invalid ${label}.` }, { status: 400 });
      }
    }

    const image = await generatePollinationsImage({ prompt, width, height, seed });
    return Response.json({
      ok: true,
      provider: "pollinations",
      providerName: POLLINATIONS_INFO.provider,
      model: POLLINATIONS_INFO.id,
      modelName: POLLINATIONS_INFO.name,
      image,
    });
  } catch (e: any) {
    if (e instanceof ProviderError) {
      return Response.json(
        { ok: false, provider: "pollinations", error: { code: e.code, message: e.message, retryAfterSeconds: e.retryAfterSeconds } },
        { status: STATUS[e.code] ?? 500 }
      );
    }
    return Response.json({ ok: false, provider: "pollinations", error: { code: "UPSTREAM", message: e?.message ?? "Generation failed." } }, { status: 500 });
  }
}
