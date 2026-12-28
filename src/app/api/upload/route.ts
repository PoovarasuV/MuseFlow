import { NextRequest } from "next/server";
import { createFalClient } from "@fal-ai/client";
export const runtime = "nodejs";
export const maxDuration = 60;
// Keep under common serverless request-body ceilings (e.g. Vercel functions).
const MAX_BYTES = 4 * 1024 * 1024;
const ALLOWED = ["image/png", "image/jpeg", "image/webp", "image/gif", "video/mp4", "video/quicktime", "video/webm"];
export async function POST(req: NextRequest) {
  try {
    if (!process.env.FAL_KEY) throw new Error("FAL_KEY is not configured.");
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ error: "Choose a file to upload." }, { status: 400 });
    if (!ALLOWED.includes(file.type)) return Response.json({ error: "Unsupported file type. Use PNG, JPG, WEBP, GIF, MP4, MOV or WEBM." }, { status: 415 });
    if (file.size > MAX_BYTES) return Response.json({ error: "File exceeds the 4 MB upload limit." }, { status: 413 });
    const fal = createFalClient();
    const url = await fal.storage.upload(file);
    return Response.json({ url, name: file.name, mimeType: file.type, size: file.size, kind: file.type.startsWith("image/") ? "image" : "video" });
  } catch (error: any) { return Response.json({ error: error?.message ?? "Upload failed." }, { status: 500 }); }
}
