/**
 * Central model registry. Every endpoint and parameter below was verified
 * against the official fal model API documentation (December 2026).
 * Do NOT add endpoints or parameters that have not been verified.
 */

export type ModelKind = "image" | "video";
export type ModelCapability =
  | "text-to-image"
  | "image-edit"
  | "text-to-video"
  | "image-to-video"
  | "reference-to-video";

export type ParamType = "string" | "integer" | "number" | "boolean" | "enum" | "string-list" | "image-size";

export interface ModelParam {
  key: string;
  label: string;
  type: ParamType;
  required?: boolean;
  default?: unknown;
  options?: string[];
  min?: number;
  max?: number;
  maxLength?: number;
  description?: string;
}

export type AllowanceKind = "daily" | "one-time" | "unverified" | "paid-only";

export interface ModelAllowance {
  kind: AllowanceKind;
  /** Short human label, e.g. "Daily free allowance (dashboard)". Never invent remaining counts. */
  label: string;
  /** Whether fal API-side free eligibility has been verified. Always false until proven. */
  apiVerified: boolean;
}

export interface ModelDefinition {
  id: string;
  name: string;
  provider: string;
  kind: ModelKind;
  capability: ModelCapability;
  endpoint: string;
  description: string;
  params: ModelParam[];
  /** Media input field names this endpoint accepts (e.g. image_urls, start_image_url). */
  mediaFields: string[];
  /** Max number of reference media files accepted. */
  maxMedia: number;
  allowance: ModelAllowance;
  /** Published list price note from fal docs, for transparency only. */
  priceNote: string;
  status: "available" | "unverified";
}

const SIZE_PRESETS = ["square_hd", "square", "portrait_4_3", "portrait_16_9", "landscape_4_3", "landscape_16_9"];
const OUTPUT_FORMATS = ["png", "jpeg", "webp"];

const unverified: ModelAllowance = {
  kind: "unverified",
  label: "Free allowance availability not verified",
  apiVerified: false,
};

const dashboardDaily: ModelAllowance = {
  kind: "daily",
  label: "Daily free allowance shown on fal dashboard (API eligibility unverified)",
  apiVerified: false,
};

const dashboardOneTime: ModelAllowance = {
  kind: "one-time",
  label: "One-time free allowance shown on fal dashboard (API eligibility unverified)",
  apiVerified: false,
};

export const MODELS: ModelDefinition[] = [
  // ── Image: text-to-image ──────────────────────────────────────────────
  {
    id: "nano-banana-3",
    name: "Nano Banana 3",
    provider: "Google",
    kind: "image",
    capability: "text-to-image",
    endpoint: "google/nano-banana-3",
    description: "Google's flagship image model. Up to 8K, strong prompt adherence.",
    params: [
      { key: "prompt", label: "Prompt", type: "string", required: true, maxLength: 50000 },
      { key: "aspect_ratio", label: "Aspect ratio", type: "enum", default: "auto", options: ["auto", "21:9", "16:9", "3:2", "4:3", "5:4", "1:1", "4:5", "3:4", "2:3", "9:16", "4:1", "1:4", "8:1", "1:8"] },
      { key: "resolution", label: "Resolution", type: "enum", default: "1K", options: ["1K", "2K", "4K", "8K"] },
      { key: "num_images", label: "Images", type: "integer", default: 1, min: 1, max: 4 },
      { key: "output_format", label: "Format", type: "enum", default: "png", options: OUTPUT_FORMATS },
      { key: "thinking_level", label: "Thinking", type: "enum", default: "minimal", options: ["minimal", "medium", "high"] },
      { key: "seed", label: "Seed", type: "integer", min: 0, max: 2147483647 },
    ],
    mediaFields: [],
    maxMedia: 0,
    allowance: dashboardOneTime,
    priceNote: "Token-based pricing (~$0.047/sample per fal estimate). Dashboard shows a one-time free allowance; API eligibility unverified.",
    status: "available",
  },
  {
    id: "flux-3-klein",
    name: "FLUX.3 Klein",
    provider: "Black Forest Labs",
    kind: "image",
    capability: "text-to-image",
    endpoint: "blackforestlabs/flux-3/klein/text-to-image",
    description: "Fast, low-cost FLUX.3 distilled model. Great for drafts and volume.",
    params: [
      { key: "prompt", label: "Prompt", type: "string", required: true, maxLength: 50000 },
      { key: "image_size", label: "Size", type: "enum", default: "square_hd", options: SIZE_PRESETS },
      { key: "num_images", label: "Images", type: "integer", default: 1, min: 1, max: 4 },
      { key: "output_format", label: "Format", type: "enum", default: "png", options: OUTPUT_FORMATS },
      { key: "enable_prompt_expansion", label: "Prompt expansion", type: "boolean", default: true },
      { key: "seed", label: "Seed", type: "integer", min: 0, max: 2147483647 },
    ],
    mediaFields: [],
    maxMedia: 0,
    allowance: dashboardDaily,
    priceNote: "$0.008–$0.036 per image depending on size. Dashboard shows a daily free allowance; API eligibility unverified.",
    status: "available",
  },
  {
    id: "krea-3",
    name: "Krea 3",
    provider: "Krea",
    kind: "image",
    capability: "text-to-image",
    endpoint: "krea/v3/text-to-image",
    description: "Krea's image model with controllable reasoning effort.",
    params: [
      { key: "prompt", label: "Prompt", type: "string", required: true, maxLength: 5000 },
      { key: "image_size", label: "Size", type: "enum", default: "auto", options: [...SIZE_PRESETS, "auto"] },
      { key: "reasoning_level", label: "Reasoning", type: "enum", default: "medium", options: ["medium", "high"] },
      { key: "negative_prompt", label: "Negative prompt", type: "string", maxLength: 1024 },
      { key: "output_format", label: "Format", type: "enum", default: "png", options: ["png", "jpeg"] },
      { key: "seed", label: "Seed", type: "integer", min: 0, max: 2147483647 },
    ],
    mediaFields: [],
    maxMedia: 0,
    allowance: unverified,
    priceNote: "$0.03/image at 1K, $0.06 above 1K (+$0.02 for high reasoning). Free eligibility not verified.",
    status: "available",
  },
  {
    id: "z-image-turbo",
    name: "Z Image Turbo",
    provider: "Tongyi-MAI",
    kind: "image",
    capability: "text-to-image",
    endpoint: "fal-ai/z-image/turbo",
    description: "6B-parameter turbo model. Very fast, ~$0.005/megapixel.",
    params: [
      { key: "prompt", label: "Prompt", type: "string", required: true },
      { key: "image_size", label: "Size", type: "enum", default: "landscape_4_3", options: SIZE_PRESETS },
      { key: "num_images", label: "Images", type: "integer", default: 1, min: 1, max: 4 },
      { key: "num_inference_steps", label: "Steps", type: "integer", default: 8, min: 1, max: 8 },
      { key: "output_format", label: "Format", type: "enum", default: "png", options: OUTPUT_FORMATS },
      { key: "seed", label: "Seed", type: "integer", min: 0, max: 2147483647 },
    ],
    mediaFields: [],
    maxMedia: 0,
    allowance: unverified,
    priceNote: "$0.005 per megapixel. Free eligibility not verified.",
    status: "available",
  },
  {
    id: "flux-2-klein-9b",
    name: "FLUX.2 Klein 9B",
    provider: "Black Forest Labs",
    kind: "image",
    capability: "text-to-image",
    endpoint: "fal-ai/flux-2/klein/9b",
    description: "Distilled FLUX.2 9B — fast 4-step generation.",
    params: [
      { key: "prompt", label: "Prompt", type: "string", required: true },
      { key: "image_size", label: "Size", type: "enum", default: "landscape_4_3", options: SIZE_PRESETS },
      { key: "num_images", label: "Images", type: "integer", default: 1, min: 1, max: 4 },
      { key: "num_inference_steps", label: "Steps", type: "integer", default: 4, min: 4, max: 8 },
      { key: "output_format", label: "Format", type: "enum", default: "png", options: OUTPUT_FORMATS },
      { key: "seed", label: "Seed", type: "integer", min: 0, max: 2147483647 },
    ],
    mediaFields: [],
    maxMedia: 0,
    allowance: unverified,
    priceNote: "$0.006 per megapixel. Free eligibility not verified.",
    status: "available",
  },
  // ── Image: editing ────────────────────────────────────────────────────
  {
    id: "nano-banana-3-edit",
    name: "Nano Banana 3 Edit",
    provider: "Google",
    kind: "image",
    capability: "image-edit",
    endpoint: "google/nano-banana-3/edit",
    description: "Edit reference images with text instructions. Multi-turn consistent edits, up to 8K.",
    params: [
      { key: "prompt", label: "Edit instruction", type: "string", required: true, maxLength: 50000 },
    ],
    mediaFields: ["image_urls"],
    maxMedia: 14,
    allowance: dashboardOneTime,
    priceNote: "Token-based pricing. Dashboard shows a one-time free allowance; API eligibility unverified.",
    status: "available",
  },
  {
    id: "flux-3-klein-edit",
    name: "FLUX.3 Klein Edit",
    provider: "Black Forest Labs",
    kind: "image",
    capability: "image-edit",
    endpoint: "blackforestlabs/flux-3/klein/edit-image",
    description: "Fast editing and composition from up to 10 reference images.",
    params: [
      { key: "prompt", label: "Edit instruction", type: "string", required: true, maxLength: 50000 },
      { key: "image_size", label: "Size", type: "enum", default: "square_hd", options: SIZE_PRESETS },
      { key: "num_images", label: "Images", type: "integer", default: 1, min: 1, max: 4 },
      { key: "output_format", label: "Format", type: "enum", default: "png", options: OUTPUT_FORMATS },
      { key: "enable_prompt_expansion", label: "Prompt expansion", type: "boolean", default: true },
      { key: "seed", label: "Seed", type: "integer", min: 0, max: 2147483647 },
    ],
    mediaFields: ["image_urls"],
    maxMedia: 10,
    allowance: dashboardDaily,
    priceNote: "$0.008–$0.036 per output image. Dashboard shows a daily free allowance; API eligibility unverified.",
    status: "available",
  },
  {
    id: "krea-3-edit",
    name: "Krea 3 Edit",
    provider: "Krea",
    kind: "image",
    capability: "image-edit",
    endpoint: "krea/v3/edit",
    description: "Reference-driven editing and composition, 1–8 images.",
    params: [
      { key: "prompt", label: "Edit instruction", type: "string", maxLength: 5000 },
      { key: "image_size", label: "Size", type: "enum", default: "auto", options: [...SIZE_PRESETS, "auto"] },
      { key: "reasoning_level", label: "Reasoning", type: "enum", default: "medium", options: ["medium", "high", "ultra"] },
      { key: "negative_prompt", label: "Negative prompt", type: "string", maxLength: 1024 },
      { key: "output_format", label: "Format", type: "enum", default: "png", options: ["png", "jpeg"] },
      { key: "seed", label: "Seed", type: "integer", min: 0, max: 2147483647 },
    ],
    mediaFields: ["image_urls"],
    maxMedia: 8,
    allowance: unverified,
    priceNote: "Priced per image similar to Krea 3 t2i. Free eligibility not verified.",
    status: "available",
  },
  {
    id: "flux-2-klein-9b-edit",
    name: "FLUX.2 Klein 9B Edit",
    provider: "Black Forest Labs",
    kind: "image",
    capability: "image-edit",
    endpoint: "fal-ai/flux-2/klein/9b/edit",
    description: "Fast image-to-image editing, up to 4 references.",
    params: [
      { key: "prompt", label: "Edit instruction", type: "string", required: true },
      { key: "image_size", label: "Size", type: "enum", default: "landscape_4_3", options: SIZE_PRESETS },
      { key: "num_images", label: "Images", type: "integer", default: 1, min: 1, max: 4 },
      { key: "num_inference_steps", label: "Steps", type: "integer", default: 4, min: 4, max: 8 },
      { key: "output_format", label: "Format", type: "enum", default: "png", options: OUTPUT_FORMATS },
      { key: "seed", label: "Seed", type: "integer", min: 0, max: 2147483647 },
    ],
    mediaFields: ["image_urls"],
    maxMedia: 4,
    allowance: unverified,
    priceNote: "$0.006 per megapixel. Free eligibility not verified.",
    status: "available",
  },
  // ── Video: text-to-video ──────────────────────────────────────────────
  {
    id: "happy-wan-t2v",
    name: "HappyWan",
    provider: "Alibaba",
    kind: "video",
    capability: "text-to-video",
    endpoint: "alibaba/happy-wan/text-to-video",
    description: "Text-to-video with optional audio. Up to 1080p, 2–45s.",
    params: [
      { key: "prompt", label: "Prompt", type: "string", required: true, maxLength: 25000 },
      { key: "resolution", label: "Resolution", type: "enum", default: "720p", options: ["480p", "720p", "1080p"] },
      { key: "aspect_ratio", label: "Aspect ratio", type: "enum", default: "16:9", options: ["adaptive", "21:9", "16:9", "4:3", "1:1", "3:4", "9:16"] },
      { key: "duration", label: "Duration (s)", type: "integer", default: 5, min: 2, max: 45 },
      { key: "audio", label: "Generate audio", type: "boolean", default: true },
    ],
    mediaFields: [],
    maxMedia: 0,
    allowance: unverified,
    priceNote: "$0.05–$0.20 per second by resolution. Free eligibility not verified.",
    status: "available",
  },
  {
    id: "happy-wan-prime-t2v",
    name: "HappyWan Prime",
    provider: "Alibaba",
    kind: "video",
    capability: "text-to-video",
    endpoint: "alibaba/happy-wan/prime/text-to-video",
    description: "Faster HappyWan tier. Up to 4K (4K HDR optional).",
    params: [
      { key: "prompt", label: "Prompt", type: "string", required: true, maxLength: 25000 },
      { key: "resolution", label: "Resolution", type: "enum", default: "720p", options: ["480p", "720p", "1080p", "4k"] },
      { key: "aspect_ratio", label: "Aspect ratio", type: "enum", default: "16:9", options: ["adaptive", "21:9", "16:9", "4:3", "1:1", "3:4", "9:16"] },
      { key: "duration", label: "Duration (s)", type: "integer", default: 5, min: 2, max: 45 },
      { key: "audio", label: "Generate audio", type: "boolean", default: true },
      { key: "hdr", label: "HDR output (4K only)", type: "boolean", default: false },
    ],
    mediaFields: [],
    maxMedia: 0,
    allowance: unverified,
    priceNote: "$0.068–$0.59 per second by resolution. Free eligibility not verified.",
    status: "available",
  },
  {
    id: "minimax-h3-t2v",
    name: "MiniMax H3",
    provider: "MiniMax",
    kind: "video",
    capability: "text-to-video",
    endpoint: "minimax/h3/text-to-video",
    description: "Frontier video model, 2K with native stereo audio, 5–15s.",
    params: [
      { key: "prompt", label: "Prompt", type: "string", required: true, maxLength: 50000 },
      { key: "duration", label: "Duration (s)", type: "integer", default: 5, min: 5, max: 15 },
      { key: "resolution", label: "Resolution", type: "enum", default: "768P", options: ["480P", "768P", "2K", "4K"] },
      { key: "aspect_ratio", label: "Aspect ratio", type: "enum", default: "16:9", options: ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16"] },
      { key: "prompt_expansion_mode", label: "Prompt expansion", type: "enum", default: "balanced", options: ["disabled", "fast", "balanced", "quality"] },
      { key: "seed", label: "Seed", type: "integer", min: 0, max: 2147483647 },
    ],
    mediaFields: [],
    maxMedia: 0,
    allowance: unverified,
    priceNote: "$0.05–$0.16 per second by resolution. Free eligibility not verified.",
    status: "available",
  },
  // ── Video: image-to-video ─────────────────────────────────────────────
  {
    id: "happy-wan-i2v",
    name: "HappyWan",
    provider: "Alibaba",
    kind: "video",
    capability: "image-to-video",
    endpoint: "alibaba/happy-wan/image-to-video",
    description: "Animate a first frame (and optional last frame) into video.",
    params: [
      { key: "prompt", label: "Motion prompt", type: "string", required: true, maxLength: 25000 },
      { key: "resolution", label: "Resolution", type: "enum", default: "720p", options: ["480p", "720p", "1080p"] },
      { key: "aspect_ratio", label: "Aspect ratio", type: "enum", default: "adaptive", options: ["adaptive", "21:9", "16:9", "4:3", "1:1", "3:4", "9:16"] },
      { key: "duration", label: "Duration (s)", type: "integer", default: 5, min: 2, max: 45 },
      { key: "audio", label: "Generate audio", type: "boolean", default: true },
    ],
    mediaFields: ["start_image_url", "end_image_url"],
    maxMedia: 2,
    allowance: unverified,
    priceNote: "$0.05–$0.20 per second by resolution. Free eligibility not verified.",
    status: "available",
  },
  {
    id: "happy-wan-prime-i2v",
    name: "HappyWan Prime",
    provider: "Alibaba",
    kind: "video",
    capability: "image-to-video",
    endpoint: "alibaba/happy-wan/prime/image-to-video",
    description: "Faster HappyWan image-to-video tier. Up to 4K.",
    params: [
      { key: "prompt", label: "Motion prompt", type: "string", required: true, maxLength: 25000 },
      { key: "resolution", label: "Resolution", type: "enum", default: "720p", options: ["480p", "720p", "1080p", "4k"] },
      { key: "aspect_ratio", label: "Aspect ratio", type: "enum", default: "adaptive", options: ["adaptive", "21:9", "16:9", "4:3", "1:1", "3:4", "9:16"] },
      { key: "duration", label: "Duration (s)", type: "integer", default: 5, min: 2, max: 45 },
      { key: "audio", label: "Generate audio", type: "boolean", default: true },
      { key: "hdr", label: "HDR output (4K only)", type: "boolean", default: false },
    ],
    mediaFields: ["start_image_url", "end_image_url"],
    maxMedia: 2,
    allowance: unverified,
    priceNote: "$0.068–$0.59 per second by resolution. Free eligibility not verified.",
    status: "available",
  },
  {
    id: "minimax-h3-i2v",
    name: "MiniMax H3",
    provider: "MiniMax",
    kind: "video",
    capability: "image-to-video",
    endpoint: "minimax/h3/image-to-video",
    description: "Animate an image into 2K video with optional last frame.",
    params: [
      { key: "prompt", label: "Motion prompt", type: "string", required: true, maxLength: 50000 },
      { key: "duration", label: "Duration (s)", type: "integer", default: 5, min: 5, max: 15 },
      { key: "resolution", label: "Resolution", type: "enum", default: "768P", options: ["480P", "768P", "2K", "4K"] },
      { key: "prompt_expansion_mode", label: "Prompt expansion", type: "enum", default: "balanced", options: ["disabled", "fast", "balanced", "quality"] },
      { key: "seed", label: "Seed", type: "integer", min: 0, max: 2147483647 },
    ],
    mediaFields: ["image_url", "end_image_url"],
    maxMedia: 2,
    allowance: unverified,
    priceNote: "$0.05–$0.16 per second by resolution. Free eligibility not verified.",
    status: "available",
  },
  {
    id: "minimax-h3-ref2v",
    name: "MiniMax H3 Reference",
    provider: "MiniMax",
    kind: "video",
    capability: "reference-to-video",
    endpoint: "minimax/h3/reference-to-video",
    description: "Generate video guided by reference images, clips and audio (cite as Image 1, Video 1…).",
    params: [
      { key: "prompt", label: "Prompt", type: "string", required: true, maxLength: 50000 },
      { key: "duration", label: "Duration (s)", type: "integer", default: 5, min: 5, max: 15 },
      { key: "resolution", label: "Resolution", type: "enum", default: "768P", options: ["480P", "768P", "2K", "4K"] },
      { key: "prompt_expansion_mode", label: "Prompt expansion", type: "enum", default: "balanced", options: ["disabled", "fast", "balanced", "quality"] },
      { key: "seed", label: "Seed", type: "integer", min: 0, max: 2147483647 },
    ],
    mediaFields: ["reference_image_urls", "reference_video_urls", "reference_audio_urls"],
    maxMedia: 12,
    allowance: unverified,
    priceNote: "$0.05–$0.16 per second + $0.08 per reference image past the first 5. Free eligibility not verified.",
    status: "available",
  },
];

const MODEL_MAP = new Map(MODELS.map((m) => [m.id, m]));

export function getModel(id: string): ModelDefinition | undefined {
  return MODEL_MAP.get(id);
}

export function listModels(filter?: { kind?: ModelKind; capability?: ModelCapability }): ModelDefinition[] {
  return MODELS.filter(
    (m) => (!filter?.kind || m.kind === filter.kind) && (!filter?.capability || m.capability === filter.capability)
  );
}
