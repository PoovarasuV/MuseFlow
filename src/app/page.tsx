"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Aperture, ArrowRight, ArrowUp, BadgeCheck, Check, CheckCircle2, ChevronDown,
  ChevronRight, CircleHelp, Copy, Download, ExternalLink, Film, Globe2,
  Image as ImageIcon, Import, Layers3, LoaderCircle, Menu, MessageSquare, MoreHorizontal,
  Paperclip, Plus, RefreshCw, Search, Settings2, SlidersHorizontal, Sparkles, Square, Trash2,
  Upload, Video, WandSparkles, X, Zap
} from "lucide-react";
import { idbPut, idbGet, idbDelete } from "@/lib/media-db";

type Attachment = { url: string; name: string; mimeType: string; kind: string; size?: number };
type MediaFile = { url: string; mime_type?: string; role?: string; name?: string };
type Artifact = { id?: string; title?: string; type?: string; files?: MediaFile[] };
type PendingInput = any;
type Message = {
  id: string; role: "user" | "assistant"; content: string; createdAt: number;
  status?: "working" | "complete" | "error"; artifacts?: Artifact[]; pendingInputs?: PendingInput[];
  responseId?: string; attachments?: Attachment[]; error?: string; generation?: GenerationState;
};
type Conversation = { id: string; title: string; updatedAt: number; messages: Message[]; falId?: string };

type ModelParamInfo = { key: string; label: string; type: string; required?: boolean; default?: unknown; options?: string[]; min?: number; max?: number; maxLength?: number; description?: string };
type ModelInfo = {
  id: string; name: string; provider: string; vendor?: "fal" | "clod"; kind: "image" | "video"; capability: string;
  endpoint: string; description: string; params: ModelParamInfo[]; maxMedia: number;
  mediaFields: string[]; allowance: { kind: string; label: string; apiVerified: boolean };
  priceNote: string; status: string;
};
type GenerationMedia = { url: string; kind: string; mimeType?: string; name?: string; localKey?: string; source?: string; size?: number };
type GenerationState = {
  requestId?: string; modelId: string; endpoint: string; status: "submitting" | "queued" | "in_progress" | "completed" | "failed" | "cancelled";
  queuePosition?: number | null; media?: GenerationMedia[];
  error?: { code: string; message: string } | string; prompt: string; createdAt: number;
  provider?: string; providerName?: string; modelName?: string;
};
type StudioMedia = { url: string; mimeType?: string; kind?: string; name?: string };

const STORAGE_KEY = "museflow.conversations.v2";
const GENERATIONS_KEY = "museflow.generations.v1";
const PROMPTS = [
  { icon: ImageIcon, label: "Create an image", prompt: "Create a premium editorial product photograph of a sculptural glass perfume bottle on a warm travertine surface, soft directional sunlight, subtle shadows, luxury art direction.", mode: "image" },
  { icon: Film, label: "Make a video", prompt: "Create a cinematic 6-second brand film for a contemporary design studio. Slow camera movement, beautiful natural light, atmospheric details, premium commercial direction.", mode: "video" },
  { icon: WandSparkles, label: "Edit a photo", prompt: "Please refine this reference image. Preserve the main subject and composition, improve the lighting and visual polish, and make it feel like a premium campaign.", mode: "image" },
  { icon: Layers3, label: "Build a campaign", prompt: "Develop a cohesive visual campaign with a hero image and supporting creative directions for a modern lifestyle brand. Keep the visual language consistent.", mode: "auto" },
];

// Free provider catalog — Pollinations Classic API (no key, no card, best-effort).
const FREE_MODELS: ModelInfo[] = [{
  id: "pollinations-sana", name: "Sana — Pollinations", provider: "Pollinations AI", kind: "image",
  capability: "text-to-image", endpoint: "image.pollinations.ai/prompt",
  description: "Free classic API — no key required. 1 image per 45s per IP, max 768×768.",
  params: [
    { key: "width", label: "Width", type: "integer", default: 768, min: 256, max: 2048 },
    { key: "height", label: "Height", type: "integer", default: 768, min: 256, max: 2048 },
    { key: "seed", label: "Seed", type: "integer", min: 0, max: 999999999 },
  ],
  maxMedia: 0, mediaFields: [],
  allowance: { kind: "free", label: "Free — no key required", apiVerified: true },
  priceNote: "Free best-effort API · rate-limited per IP · Pollinations logo included",
  status: "active",
}];

function uid() { return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`; }
function titleFrom(text: string) { return text.trim().replace(/\s+/g, " ").slice(0, 48) || "Untitled creation"; }
function formatTime(ts: number) { return new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(ts); }
function extractFiles(artifacts?: Artifact[]) { return (artifacts ?? []).flatMap(a => a.files ?? []).filter(f => f.url); }
function isVideo(file: MediaFile) { return (file.mime_type ?? "").startsWith("video/") || /\.(mp4|webm|mov)(\?|$)/i.test(file.url); }

export default function Home() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [mode, setMode] = useState("auto");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [referenceUrl, setReferenceUrl] = useState("");
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(null);
  const [urlOpen, setUrlOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSidebar, setMobileSidebar] = useState(false);
  const [search, setSearch] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [toast, setToast] = useState("");
  const [remoteStatus, setRemoteStatus] = useState("local");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [activePending, setActivePending] = useState<{ messageId: string; responseId: string; inputs: PendingInput[] } | null>(null);
  const [answerText, setAnswerText] = useState<Record<string, string>>({});
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string[]>>({});
  const [lightbox, setLightbox] = useState<MediaFile | null>(null);
  const [dragging, setDragging] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const [engine, setEngine] = useState<"agent" | "studio">("agent");
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [selectedModelId, setSelectedModelId] = useState("");
  const [genParams, setGenParams] = useState<Record<string, unknown>>({});
  const [studioMedia, setStudioMedia] = useState<StudioMedia[]>([]);
  const [library, setLibrary] = useState<GenerationState[]>([]);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [costGate, setCostGate] = useState<{ model: ModelInfo; run: () => void } | null>(null);
  const [costAck, setCostAck] = useState(false);
  const [falCreateContext, setFalCreateContext] = useState<{ modelId: string; prompt: string } | null>(() => {
    try { return JSON.parse(sessionStorage.getItem("museflow.falcreate.v1") ?? "null"); } catch { return null; }
  });
  const [provider, setProvider] = useState<"fal" | "pollinations" | "clod">("fal");
  const importRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Fresh workspace: remove the previous local conversation store on first load.
    // This does not delete conversations stored remotely by fal.
    try {
      localStorage.removeItem("museflow.conversations.v1");
      localStorage.removeItem(STORAGE_KEY);
    } catch { /* storage may be unavailable in private browsing */ }
    setConversations([]);
    setActiveId(null);
    setIsHydrated(true);
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
  }, [conversations, isHydrated]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(GENERATIONS_KEY);
      if (raw) setLibrary(JSON.parse(raw));
    } catch { /* ignore */ }
    fetch("/api/models").then(r => r.json()).then(d => {
      const list: ModelInfo[] = d.models ?? [];
      setModels(list);
      if (list.length && !selectedModelId) {
        const preferred = list.find(m => m.id === "flux-3-klein") ?? list[0];
        setSelectedModelId(preferred.id);
      }
    }).catch(() => setToast("Could not load the model catalog"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    localStorage.setItem(GENERATIONS_KEY, JSON.stringify(library.slice(0, 200)));
  }, [library, isHydrated]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [activeId, conversations, busy]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(""), 3200); return () => clearTimeout(t); } }, [toast]);

  const active = conversations.find(c => c.id === activeId) ?? null;
  const messages = active?.messages ?? [];
  const falModels = models.filter(m => m.vendor !== "clod");
  const clodModels = models.filter(m => m.vendor === "clod");
  const activeModels = provider === "fal" ? falModels : provider === "clod" ? clodModels : FREE_MODELS;
  const selectedModel = activeModels.find(m => m.id === selectedModelId) ?? null;
  const filtered = useMemo(() => conversations.filter(c => c.title.toLowerCase().includes(search.toLowerCase())), [conversations, search]);

  const updateConversation = useCallback((id: string, updater: (c: Conversation) => Conversation) => {
    setConversations(prev => prev.map(c => c.id === id ? updater(c) : c));
  }, []);
  const patchMessage = useCallback((conversationId: string, messageId: string, patch: Partial<Message>) => {
    updateConversation(conversationId, c => ({ ...c, updatedAt: Date.now(), messages: c.messages.map(m => m.id === messageId ? { ...m, ...patch } : m) }));
  }, [updateConversation]);

  const createConversation = () => {
    const id = uid();
    const next: Conversation = { id, title: "New creation", updatedAt: Date.now(), messages: [] };
    setConversations(prev => [next, ...prev]); setActiveId(id); setPrompt(""); setAttachments([]); setReferenceUrl(""); setSelectedArtifactId(null); setActivePending(null); setMobileSidebar(false);
  };

  const readSSE = async (response: Response, onEvent: (data: any) => void) => {
    if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error || `Request failed (${response.status})`); }
    if (!response.body) throw new Error("Streaming response was unavailable.");
    const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = "";
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const chunks = buffer.split("\n\n"); buffer = chunks.pop() ?? "";
      for (const chunk of chunks) {
        const line = chunk.split("\n").find(l => l.startsWith("data: "));
        if (line) { try { onEvent(JSON.parse(line.slice(6))); } catch { /* ignore malformed keepalive */ } }
      }
    }
    if (buffer.trim().startsWith("data: ")) { try { onEvent(JSON.parse(buffer.trim().slice(6))); } catch {} }
  };

  const uploadFile = async (file: File) => {
    const form = new FormData(); form.append("file", file);
    const res = await fetch("/api/upload", { method: "POST", body: form });
    const data = await res.json(); if (!res.ok) throw new Error(data.error || "Upload failed");
    return data as Attachment;
  };

  const addFiles = async (files: FileList | File[]) => {
    const chosen = Array.from(files).slice(0, 5 - attachments.length);
    if (!chosen.length) return;
    setToast("Uploading reference files…");
    for (const file of chosen) {
      try { const item = await uploadFile(file); setAttachments(prev => [...prev, item]); }
      catch (e: any) { setToast(e.message || "Could not upload file."); }
    }
    setToast("Reference files ready");
  };

  const processSnapshot = (convId: string, assistantId: string, data: any) => {
    const response = data.response ?? data;
    const artifacts = response.artifacts ?? [];
    const pendingInputs = response.pending_inputs ?? [];
    const text = response.output_text || "Your creative is taking shape. I'll show the result here as soon as it's ready.";
    patchMessage(convId, assistantId, {
      content: text, status: response.status === "failed" || response.error ? "error" : data.type === "complete" || response.status === "completed" || response.status === "succeeded" || pendingInputs.length ? "complete" : "working",
      artifacts, pendingInputs, responseId: response.id ?? undefined, error: response.error?.message ?? response.error ?? undefined
    });
    if (pendingInputs.length && response.id) setActivePending({ messageId: assistantId, responseId: response.id, inputs: pendingInputs });
  };

  const modelName = (id: string) => [...models, ...FREE_MODELS].find(m => m.id === id)?.name ?? id;

  const upsertLibraryRecord = (gen: GenerationState) => {
    setLibrary(prev => {
      const idx = prev.findIndex(g => (gen.requestId && g.requestId === gen.requestId) || (!gen.requestId && g.prompt === gen.prompt && g.createdAt === gen.createdAt));
      const next = idx >= 0 ? prev.map((g, i) => (i === idx ? { ...g, ...gen } : g)) : [gen, ...prev];
      return next.slice(0, 200);
    });
  };

  const appendStudioMessages = (conv: Conversation | null, convId: string, text: string, media: StudioMedia[], gen: GenerationState) => {
    const userMessage: Message = { id: uid(), role: "user", content: text || "Create from my reference", createdAt: Date.now(), attachments: media.map(m => ({ url: m.url, name: m.name ?? "reference", mimeType: m.mimeType ?? "", kind: m.kind ?? "image", size: 0 })) };
    const assistantMessage: Message = { id: uid(), role: "assistant", content: "Queued…", createdAt: Date.now(), status: "working", generation: gen };
    if (active) {
      updateConversation(convId, c => ({ ...c, title: c.messages.length ? c.title : titleFrom(text || "Studio generation"), updatedAt: Date.now(), messages: [...c.messages, userMessage, assistantMessage] }));
    } else {
      setConversations(prev => [{ ...(conv ?? { id: convId, title: titleFrom(text || "Studio generation"), updatedAt: Date.now(), messages: [] }), messages: [userMessage, assistantMessage] }, ...prev]);
    }
    return assistantMessage.id;
  };

  const switchProvider = (p: "fal" | "pollinations" | "clod") => {
    if (p === provider) return;
    setProvider(p);
    const pool = p === "fal" ? falModels : p === "clod" ? clodModels : FREE_MODELS;
    setSelectedModelId(pool[0]?.id ?? "");
    setGenParams({});
  };

  // Free provider path — Pollinations Classic API. No fal involvement, no cost gate.
  const sendFreeGeneration = async (override?: string) => {
    const text = (override ?? prompt).trim();
    const model = selectedModel;
    if (!model || busy) return;
    if (!text) { setToast("Enter a prompt for the free image API."); return; }
    if (studioMedia.length || attachments.length) { setToast("The free Pollinations API is text-to-image only — remove reference media to continue."); return; }
    let conv = active;
    if (!conv) {
      const id = uid(); conv = { id, title: titleFrom(text), updatedAt: Date.now(), messages: [] };
      setActiveId(id);
    }
    const convId = conv.id;
    const gen: GenerationState = {
      modelId: model.id, modelName: model.name, endpoint: model.endpoint,
      provider: "pollinations", providerName: "Pollinations AI",
      status: "in_progress", prompt: text, createdAt: Date.now(),
    };
    const assistantId = appendStudioMessages(conv, convId, text, [], gen);
    setPrompt(""); setBusy(true); setActivePending(null);
    try {
      const res = await fetch("/api/free-generate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: text, width: genParams.width, height: genParams.height, seed: genParams.seed }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data?.error?.message || data?.error || "Free generation failed");
      // The server already fetched and signature-validated the image bytes.
      // Decode them directly — never re-fetch the upstream URL (a second request
      // can hit the 45s rate limit and return an error body, not an image).
      const mime = data.image.mimeType || "image/jpeg";
      const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : mime.includes("gif") ? "gif" : "jpg";
      let mediaUrl = data.image.url;
      let localKey: string | undefined;
      try {
        if (data.image.base64) {
          const bin = atob(data.image.base64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const blob = new Blob([bytes], { type: mime });
          localKey = `free-${uid()}`;
          await idbPut(localKey, blob, { name: `${model.name}.${ext}`, mimeType: mime, source: "pollinations", size: blob.size });
          mediaUrl = URL.createObjectURL(blob);
        }
      } catch { /* fall back to the remote URL for preview/download */ }
      const done: GenerationState = {
        ...gen, status: "completed",
        media: [{ url: mediaUrl, kind: "image", mimeType: mime, name: `${model.name}.${ext}`, localKey, source: "pollinations", size: data.image.size }],
      };
      patchMessage(convId, assistantId, { status: "complete", content: "Done — image generated.", generation: done });
      upsertLibraryRecord(done);
    } catch (e: any) {
      const failed: GenerationState = { ...gen, status: "failed", error: { code: "FREE_GEN_FAILED", message: e.message || "Generation failed" } };
      patchMessage(convId, assistantId, { status: "error", content: "Free generation failed.", error: e.message, generation: failed });
      upsertLibraryRecord(failed);
      setToast(e.message || "Generation failed");
    } finally {
      setBusy(false);
    }
  };

  // CLōD path — async video jobs via /api/clod/videos. Image input accepts a
  // public https URL directly, or a locally held blob converted to a data URI.
  const clodImageInput = async (media: StudioMedia): Promise<string | undefined> => {
    const url = media.url;
    if (/^https:\/\//i.test(url)) return url;
    try {
      const blob = await (await fetch(url)).blob();
      if (!blob.type.startsWith("image/")) return undefined;
      if (blob.size > 6 * 1024 * 1024) { setToast("Reference image is too large for CLōD (max ~6 MB)."); return undefined; }
      return await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(r.error);
        r.readAsDataURL(blob);
      });
    } catch { return undefined; }
  };

  const sendClodGeneration = async (text: string) => {
    const model = selectedModel;
    if (!model || busy) return;
    if (!text) { setToast("Enter a prompt for CLōD video generation."); return; }
    const allMedia = [...studioMedia, ...attachments];
    const nonImage = allMedia.find(m => m.kind && m.kind !== "image");
    if (nonImage) { setToast("CLōD image-to-video accepts images only — remove video references."); return; }
    if (allMedia.length > model.maxMedia) { setToast(`${model.name} accepts at most ${model.maxMedia} reference image.`); return; }

    const run = async () => {
      let conv = active;
      if (!conv) {
        const id = uid(); conv = { id, title: titleFrom(text || "CLōD video"), updatedAt: Date.now(), messages: [] };
        setActiveId(id);
      }
      const convId = conv.id;
      const gen: GenerationState = { modelId: model.id, modelName: model.name, endpoint: model.endpoint, provider: "clod", providerName: "CLōD", status: "submitting", prompt: text, createdAt: Date.now() };
      const assistantId = appendStudioMessages(conv, convId, text, allMedia.map(m => ({ url: m.url, mimeType: m.mimeType, kind: m.kind, name: m.name })), gen);
      setPrompt(""); setAttachments([]); setStudioMedia([]); setBusy(true); setActivePending(null);
      try {
        let image: string | undefined;
        const ref = allMedia[0];
        if (ref) {
          image = await clodImageInput(ref);
          if (!image) throw new Error("Could not prepare the reference image for CLōD.");
        }
        const res = await fetch("/api/clod/videos", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model: model.id, prompt: text, params: genParams, image, clientId: assistantId }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error?.message || data?.error || "CLōD request failed");
        const next: GenerationState = { ...gen, requestId: data.requestId, status: "queued" };
        patchMessage(convId, assistantId, { generation: next, content: "Queued on CLōD — rendering your video…" });
        upsertLibraryRecord(next);
      } catch (e: any) {
        const failed: GenerationState = { ...gen, status: "failed", error: { code: "SUBMIT_FAILED", message: e.message || "Submit failed" } };
        patchMessage(convId, assistantId, { status: "error", content: "The CLōD request failed.", error: e.message, generation: failed });
        upsertLibraryRecord(failed);
        setBusy(false); setToast(e.message || "CLōD request failed");
      }
    };

    if (!model.allowance.apiVerified) {
      setCostAck(false);
      setCostGate({ model, run });
      return;
    }
    await run();
  };

  const sendStudio = async (override?: string) => {
    const text = (override ?? prompt).trim();
    const model = selectedModel;
    if (!model) { setToast("Choose a model first."); return; }
    if (provider === "pollinations") { await sendFreeGeneration(text); return; }
    if (provider === "clod") { await sendClodGeneration(text); return; }
    if (busy) return;
    const media: StudioMedia[] = [...studioMedia, ...attachments.map(a => ({ url: a.url, mimeType: a.mimeType, kind: a.kind, name: a.name }))];
    const needsMedia = model.capability !== "text-to-image" && model.capability !== "text-to-video";
    if (!text && !media.length) return;
    if (needsMedia && !media.length) { setToast(`${model.name} needs at least one reference image.`); return; }
    if (media.length > model.maxMedia) { setToast(`${model.name} accepts at most ${model.maxMedia} reference file(s).`); return; }

    const run = async () => {
      let conv = active;
      if (!conv) {
        const id = uid(); conv = { id, title: titleFrom(text || "Studio generation"), updatedAt: Date.now(), messages: [] };
        setActiveId(id);
      }
      const convId = conv.id;
      const gen: GenerationState = { modelId: model.id, modelName: model.name, endpoint: model.endpoint, provider: "fal", providerName: "fal.ai", status: "submitting", prompt: text, createdAt: Date.now() };
      const assistantId = appendStudioMessages(conv, convId, text, media, gen);
      setPrompt(""); setAttachments([]); setStudioMedia([]); setBusy(true); setActivePending(null);
      try {
        const res = await fetch("/api/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ modelId: model.id, prompt: text || "Create from the attached reference", params: genParams, media, clientId: assistantId }) });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error?.message || data?.error || "Generation request failed");
        const next: GenerationState = { ...gen, requestId: data.requestId, status: "queued" };
        patchMessage(convId, assistantId, { generation: next, content: `Queued on ${model.name} — waiting for fal.ai…` });
        upsertLibraryRecord(next);
      } catch (e: any) {
        const failed: GenerationState = { ...gen, status: "failed", error: { code: "SUBMIT_FAILED", message: e.message || "Submit failed" } };
        patchMessage(convId, assistantId, { status: "error", content: "The generation request failed.", error: e.message, generation: failed });
        upsertLibraryRecord(failed);
        setBusy(false); setToast(e.message || "Generation request failed");
      }
    };

    if (!model.allowance.apiVerified) {
      setCostAck(false);
      setCostGate({ model, run });
      return;
    }
    await run();
  };

  // Poll in-flight studio generations in the active conversation.
  useEffect(() => {
    if (!active) return;
    const inflight = messages.filter(m => m.generation && ["submitting", "queued", "in_progress"].includes(m.generation.status) && m.generation.requestId);
    if (!inflight.length) return;
    const t = setTimeout(async () => {
      for (const m of inflight) {
        const g = m.generation!;
        const isClod = g.provider === "clod";
        try {
          const res = await fetch(isClod ? `/api/clod/videos/${g.requestId}` : `/api/generation/${g.requestId}?model=${g.modelId}`);
          const data = await res.json();
          if (data.status === "COMPLETED") {
            let media = data.media ?? [];
            // CLōD: persist the video bytes into IndexedDB via our authenticated
            // proxy — the signed download_url expires after ~24 h.
            if (isClod) {
              try {
                const c = await fetch(`/api/clod/videos/${g.requestId}/content`);
                if (c.ok) {
                  const blob = await c.blob();
                  const name = media[0]?.name ?? `clod-${g.requestId}.mp4`;
                  const mime = blob.type || "video/mp4";
                  const localKey = `clod-${uid()}`;
                  await idbPut(localKey, blob, { name, mimeType: mime, source: "clod", size: blob.size });
                  media = [{ url: URL.createObjectURL(blob), kind: "video", mimeType: mime, name, localKey, source: "clod", size: blob.size }];
                }
              } catch { /* keep the signed URL as fallback */ }
            }
            const next: GenerationState = { ...g, status: "completed", media };
            patchMessage(active.id, m.id, { status: "complete", content: `Done — ${next.media?.length ?? 0} file(s) generated.`, generation: next });
            upsertLibraryRecord(next);
          } else if (data.status === "FAILED" || data.status === "ERROR") {
            const next: GenerationState = { ...g, status: "failed", error: data.error ?? { code: "FAILED", message: "Generation failed." } };
            patchMessage(active.id, m.id, { status: "error", content: "Generation failed.", error: typeof next.error === "string" ? next.error : next.error?.message, generation: next });
            upsertLibraryRecord(next);
          } else {
            const next: GenerationState = { ...g, status: data.status === "IN_QUEUE" ? "queued" : "in_progress", queuePosition: data.queuePosition ?? null };
            patchMessage(active.id, m.id, { generation: next });
            upsertLibraryRecord(next);
          }
        } catch { /* transient poll failure — retry on next tick */ }
      }
      setBusy(false);
    }, 4000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, messages]);

  const cancelGeneration = async (convId: string, messageId: string, gen: GenerationState) => {
    if (gen.requestId) {
      const url = gen.provider === "clod" ? `/api/clod/videos/${gen.requestId}/cancel` : `/api/generation/${gen.requestId}/cancel?model=${gen.modelId}`;
      await fetch(url, { method: "POST" }).catch(() => {});
    }
    const next: GenerationState = { ...gen, status: "cancelled" };
    patchMessage(convId, messageId, { status: "error", content: "Generation cancelled.", generation: next });
    upsertLibraryRecord(next);
    setBusy(false);
  };

  const useAsReference = (media: { url: string; kind?: string; mimeType?: string; name?: string }) => {
    if (studioMedia.length + attachments.length >= 10) { setToast("Reference limit reached for this model."); return; }
    setStudioMedia(prev => [...prev, { url: media.url, kind: media.kind, mimeType: media.mimeType, name: media.name }]);
    setToast("Added as a reference for your next generation");
  };

  // ── fal Create handoff (browser workflow — no API call) ──
  const openFalCreate = async () => {
    const model = selectedModel;
    if (!model) { setToast("Choose a model first."); return; }
    const text = prompt.trim();
    setFalCreateContext({ modelId: model.id, prompt: text });
    try { if (text) await navigator.clipboard.writeText(text); } catch { /* clipboard unavailable */ }
    window.open(`https://fal.ai/models/${model.endpoint}`, "_blank", "noopener,noreferrer");
    setToast("Opened fal Create — generate there, download the result, then import it below. MuseFlow's API was not called.");
  };

  // Native picker where supported; falls back to input[type=file].
  const pickImportFiles = async () => {
    const picker = (window as unknown as { showOpenFilePicker?: (opts: unknown) => Promise<{ getFile: () => Promise<File> }[]> }).showOpenFilePicker;
    if (picker) {
      try {
        const handles = await picker({
          multiple: true,
          types: [{ description: "Media files", accept: { "image/*": [".png", ".jpg", ".jpeg", ".webp", ".gif"], "video/*": [".mp4", ".mov", ".webm"] } }],
        });
        const files = await Promise.all(handles.map(h => h.getFile()));
        if (files.length) await importMediaFiles(files);
        return;
      } catch (e) {
        if ((e as Error)?.name === "AbortError") return; // user cancelled
      }
    }
    importRef.current?.click();
  };

  const IMPORT_ACCEPT = "image/png,image/jpeg,image/webp,image/gif,video/mp4,video/quicktime,video/webm";
  const IMPORT_MAX_IMAGE = 25 * 1024 * 1024;
  const IMPORT_MAX_VIDEO = 100 * 1024 * 1024;

  const importMediaFiles = async (files: FileList | File[]) => {
    const ctx = falCreateContext ?? { modelId: selectedModelId, prompt: "" };
    const model = models.find(m => m.id === ctx.modelId) ?? selectedModel;
    let imported = 0, skipped = 0;
    for (const file of Array.from(files)) {
      const isImage = file.type.startsWith("image/");
      const isVideo = file.type.startsWith("video/");
      const extOk = /\.(png|jpe?g|webp|gif|mp4|mov|webm)$/i.test(file.name);
      if (!isImage && !isVideo) { skipped++; continue; }
      if (!extOk) { skipped++; continue; }
      const max = isVideo ? IMPORT_MAX_VIDEO : IMPORT_MAX_IMAGE;
      if (file.size > max) { setToast(`${file.name} is too large (max ${Math.round(max / 1048576)} MB).`); skipped++; continue; }
      // Dedup: same name+size already in library.
      const dup = library.some(g => (g.media ?? []).some(m => m.name === file.name && m.size === file.size));
      if (dup) { skipped++; continue; }
      try {
        const localKey = `import-${uid()}`;
        await idbPut(localKey, file, { name: file.name, mimeType: file.type, size: file.size });
        const kind = isVideo ? "video" : "image";
        const gen: GenerationState = {
          modelId: ctx.modelId || model?.id || "imported",
          modelName: model?.name,
          endpoint: model?.endpoint ?? "fal-create-import",
          provider: "fal-create", providerName: "fal Create",
          status: "completed",
          prompt: ctx.prompt || `Imported from fal Create: ${file.name}`,
          createdAt: Date.now(),
          media: [{ url: URL.createObjectURL(file), kind, mimeType: file.type, name: file.name, localKey, source: "fal-create", size: file.size }],
        };
        upsertLibraryRecord(gen);
        // Append a completed media card to the active conversation.
        let conv = active;
        if (!conv) {
          const id = uid(); conv = { id, title: titleFrom(gen.prompt), updatedAt: Date.now(), messages: [] };
          setActiveId(id);
        }
        const convId = conv.id;
        const userMessage: Message = { id: uid(), role: "user", content: gen.prompt, createdAt: Date.now() };
        const assistantMessage: Message = { id: uid(), role: "assistant", content: `Imported from fal Create — ${file.name}`, createdAt: Date.now(), status: "complete", generation: gen };
        updateConversation(convId, c => ({ ...c, title: c.messages.length ? c.title : titleFrom(gen.prompt), updatedAt: Date.now(), messages: [...c.messages, userMessage, assistantMessage] }));
        imported++;
      } catch {
        skipped++;
        setToast(`Could not import ${file.name}.`);
      }
    }
    if (imported) setToast(`Imported ${imported} file${imported > 1 ? "s" : ""} into your library`);
    if (skipped) setToast(`${skipped} file${skipped > 1 ? "s" : ""} skipped (unsupported, duplicate, or too large)`);
  };

  // Persist fal Create context across reloads so imports stay associated.
  useEffect(() => {
    try { if (falCreateContext) sessionStorage.setItem("museflow.falcreate.v1", JSON.stringify(falCreateContext)); else sessionStorage.removeItem("museflow.falcreate.v1"); } catch { /* storage unavailable */ }
  }, [falCreateContext]);

  // Resolve IndexedDB blobs to object URLs when the library opens.
  useEffect(() => {
    if (!libraryOpen) return;
    let cancelled = false;
    (async () => {
      for (const g of library) {
        for (const m of g.media ?? []) {
          if (!m.localKey || !m.url.startsWith("blob:")) continue;
          try {
            const rec = await idbGet(m.localKey);
            if (rec && !cancelled) {
              const url = URL.createObjectURL(rec.blob);
              setLibrary(prev => prev.map(x => x === g ? { ...x, media: x.media?.map(mm => mm === m ? { ...mm, url } : mm) } : x));
            }
          } catch { /* blob missing — leave as-is */ }
        }
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libraryOpen]);

  const sendPrompt = async (override?: string) => {
    if (engine === "studio") { await sendStudio(override); return; }
    const text = (override ?? prompt).trim(); if ((!text && !attachments.length && !referenceUrl.trim()) || busy) return;
    let conv = active;
    if (!conv) {
      const id = uid(); conv = { id, title: titleFrom(text || "Creative reference"), updatedAt: Date.now(), messages: [] };
      setActiveId(id);
    }
    const convId = conv.id;
    const finalPrompt = `${mode === "image" ? "Please prioritize image generation. " : mode === "video" ? "Please prioritize video generation. " : ""}${text || "Use the attached reference to create a polished visual."}`;
    const userMessage: Message = { id: uid(), role: "user", content: text || "Create from my reference", createdAt: Date.now(), attachments: [...attachments] };
    const assistantMessage: Message = { id: uid(), role: "assistant", content: "Connecting to your creative agent…", createdAt: Date.now(), status: "working" };
    if (active) {
      updateConversation(convId, c => ({ ...c, title: c.messages.length ? c.title : titleFrom(text || "Creative reference"), updatedAt: Date.now(), messages: [...c.messages, userMessage, assistantMessage] }));
    } else {
      setConversations(prev => [{ ...conv!, title: titleFrom(text || "Creative reference"), messages: [userMessage, assistantMessage] }, ...prev]);
    }
    setPrompt(""); setAttachments([]); setReferenceUrl(""); setSelectedArtifactId(null); setBusy(true); setActivePending(null);
    try {
      await readSSE(await fetch("/api/agent/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: finalPrompt, conversationId: conv.falId, attachments: userMessage.attachments, referenceUrl, artifactId: selectedArtifactId }) }), event => {
        if (event.type === "conversation") {
          updateConversation(convId, c => ({ ...c, falId: event.conversationId }));
          setRemoteStatus("connected");
        } else if (event.type === "snapshot" || event.type === "complete") {
          processSnapshot(convId, assistantMessage.id, event);
          if (event.type === "complete") {
            setBusy(false);
            const response = event.response;
            if (response?.pending_inputs?.length && response.id) setActivePending({ messageId: assistantMessage.id, responseId: response.id, inputs: response.pending_inputs });
            else setActivePending(null);
          }
        } else if (event.type === "error") {
          patchMessage(convId, assistantMessage.id, { status: "error", content: "I couldn't complete that creative run.", error: event.error }); setBusy(false);
        }
      });
      setBusy(false);
    } catch (e: any) {
      patchMessage(convId, assistantMessage.id, { status: "error", content: "Something interrupted this run.", error: e.message }); setBusy(false); setToast(e.message || "Agent request failed");
    }
  };

  const submitPendingAnswer = async (input: PendingInput, approval?: "approve" | "reject") => {
    if (!active || !activePending || busy) return;
    const requestId = input.id ?? input.input_request_id ?? input.request_id;
    const responseId = activePending.responseId;
    if (!requestId) { setToast("This question is missing its request ID. Refresh the conversation and try again."); return; }
    let answer: any;
    if (approval) answer = { kind: "approval", decision: approval };
    else {
      const questions = input.questions ?? [];
      if (!questions.length) { setToast("No answerable questions were returned."); return; }
      const answers = questions.map((q: any) => ({ question_id: q.id, selected_option_ids: selectedOptions[q.id] ?? [], ...(answerText[q.id]?.trim() ? { text: answerText[q.id].trim() } : {}) }));
      if (answers.some((a: any) => !a.selected_option_ids.length && !a.text)) { setToast("Please answer each question before continuing."); return; }
      answer = { kind: "answers", answers };
    }
    setBusy(true);
    try {
      await readSSE(await fetch("/api/agent/answer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ responseId, inputRequestId: requestId, answer, idempotencyKey: uid() }) }), event => {
        if (event.type === "snapshot" || event.type === "complete") processSnapshot(active.id, activePending.messageId, event);
        if (event.type === "complete") {
          setBusy(false);
          const r = event.response;
          if (r?.pending_inputs?.length) setActivePending({ messageId: activePending.messageId, responseId: r.id, inputs: r.pending_inputs });
          else setActivePending(null);
        }
        if (event.type === "error") { setToast(event.error); setBusy(false); }
      });
      setBusy(false);
    } catch (e: any) { setToast(e.message); setBusy(false); }
  };

  const cancelRun = async () => {
    const running = [...messages].reverse().find(m => m.role === "assistant" && m.status === "working" && m.responseId);
    if (!running?.responseId) { setToast("The run is still starting. Try again in a moment."); return; }
    try { await fetch("/api/agent/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ responseId: running.responseId }) }); setBusy(false); patchMessage(active!.id, running.id, { status: "error", error: "Generation cancelled." }); }
    catch { setToast("Could not cancel this run."); }
  };

  const loadRemote = async () => {
    setRemoteStatus("loading");
    try {
      const res = await fetch("/api/agent/conversations"); const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      const remote = (data.conversations ?? []).map((c: any) => ({ id: `fal-${c.id}`, falId: c.id, title: c.title || "Untitled conversation", updatedAt: Date.now(), messages: [] as Message[] }));
      setConversations(prev => {
        const localIds = new Set(prev.map(c => c.falId).filter(Boolean));
        return [...prev, ...remote.filter((c: Conversation) => !localIds.has(c.falId))];
      });
      setRemoteStatus("connected"); setToast("Synced your fal conversations");
    } catch (e: any) { setRemoteStatus("local"); setToast(e.message || "Could not sync remote history"); }
  };

  const openConversation = async (conversation: Conversation) => {
    setActiveId(conversation.id); setMobileSidebar(false); setActivePending(null);
    if (!conversation.messages.length && conversation.falId) {
      try {
        const res = await fetch(`/api/agent/history?id=${encodeURIComponent(conversation.falId)}`); const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        const rows = (data.items ?? []);
        const reconstructed: Message[] = [];
        for (const item of rows) {
          const payload = item.input ?? item.output ?? item.answer ?? {};
          const text = typeof payload === "string" ? payload : payload.text ?? payload.content?.map?.((p: any) => p.text).filter(Boolean).join(" ") ?? payload.output_text ?? "";
          if (item.type === "input") reconstructed.push({ id: item.id, role: "user", content: text || "Creative request", createdAt: Date.now() });
          if (item.type === "output") {
            const response = item.response_id ? data.responses?.[item.response_id] : null;
            reconstructed.push({ id: item.id, role: "assistant", content: response?.output_text || text || "Completed creative response", createdAt: Date.now(), status: "complete", artifacts: response?.artifacts ?? [], responseId: response?.id });
          }
        }
        updateConversation(conversation.id, c => ({ ...c, messages: reconstructed }));
      } catch (e: any) { setToast(e.message || "Could not reopen conversation"); }
    }
  };

  const deleteConversation = async (conversation: Conversation) => {
    if (!confirm(`Delete “${conversation.title}”?`)) return;
    if (conversation.falId) fetch("/api/agent/conversations", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: conversation.falId }) }).catch(() => {});
    setConversations(prev => prev.filter(c => c.id !== conversation.id));
    if (activeId === conversation.id) setActiveId(null);
  };

  const copyText = async (text: string) => { await navigator.clipboard.writeText(text); setToast("Copied to clipboard"); };
  const downloadFile = async (file: MediaFile) => {
    try { const a = document.createElement("a"); a.href = file.url; a.target = "_blank"; a.rel = "noreferrer"; a.download = file.name || "museflow-creation"; a.click(); }
    catch { window.open(file.url, "_blank", "noopener,noreferrer"); }
  };

  const sidebar = (
    <aside className={`sidebar ${mobileSidebar ? "mobile-open" : ""} ${sidebarOpen ? "" : "sidebar-collapsed"}`}>
      <div className="brand-row">
        <div className="brand-mark"><Aperture size={21} strokeWidth={2.2}/></div>
        <span className="brand-name">museflow<span className="brand-dot">.</span></span>
        <button className="icon-button sidebar-close" onClick={() => setMobileSidebar(false)} aria-label="Close sidebar"><X size={18}/></button>
      </div>
      <button className="new-chat" onClick={createConversation}><Plus size={17}/><span>New creation</span><kbd>⌘ K</kbd></button>
      <div className="sidebar-tools">
        <button className="side-link" onClick={() => { setShowSearch(v => !v); setSearch(""); }}><Search size={16}/><span>Search history</span></button>
        <button className="side-link" onClick={() => setSkillsOpen(true)}><Sparkles size={16}/><span>Creative skills</span><span className="tiny-pill">4</span></button>
        <button className="side-link" onClick={() => setLibraryOpen(true)}><Layers3 size={16}/><span>Media library</span><span className="tiny-pill">{library.filter(g => g.media?.length).length}</span></button>
        <button className="side-link" onClick={loadRemote}><Layers3 size={16}/><span>Sync fal history</span><span className={`sync-dot ${remoteStatus === "connected" ? "online" : ""}`}/></button>
      </div>
      <div className="history-heading"><span>YOUR WORKSPACE</span><button className="icon-button mini" onClick={() => setShowSearch(v => !v)}><MoreHorizontal size={17}/></button></div>
      {showSearch && <div className="search-wrap"><Search size={14}/><input placeholder="Find a creation…" value={search} onChange={e => setSearch(e.target.value)}/><button onClick={() => { setShowSearch(false); setSearch(""); }}><X size={13}/></button></div>}
      <div className="history-list">
        {filtered.length === 0 ? <div className="history-empty">{search ? "No matching creations" : "Your creations will appear here."}</div> : filtered.map(c => (
          <div className={`history-item ${activeId === c.id ? "active" : ""}`} key={c.id}>
            <button className="history-main" onClick={() => openConversation(c)}><MessageSquare size={15}/><span>{c.title}</span></button>
            <button className="history-delete" title="Delete conversation" onClick={() => deleteConversation(c)}><Trash2 size={14}/></button>
          </div>
        ))}
      </div>
      <div className="sidebar-bottom">
        <div className="plan-card"><div className="plan-icon"><Zap size={16}/></div><div><strong>Creative mode</strong><span>Powered by fal Agent</span></div><span className="live-indicator"/></div>
        <button className="profile-row" onClick={() => setSettingsOpen(true)}><div className="avatar">M</div><div className="profile-copy"><strong>My workspace</strong><span>Personal studio</span></div><Settings2 size={17}/></button>
      </div>
    </aside>
  );

  return (
    <main className="app-shell" onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={e => { if (e.currentTarget === e.target) setDragging(false); }} onDrop={e => { e.preventDefault(); setDragging(false); if (!e.dataTransfer.files.length) return; if (engine === "studio") importMediaFiles(e.dataTransfer.files); else addFiles(e.dataTransfer.files); }}>
      {sidebar}
      {mobileSidebar && <div className="mobile-scrim" onClick={() => setMobileSidebar(false)}/>}
      <section className="workspace">
        <header className="topbar">
          <div className="topbar-left"><button className="icon-button mobile-menu" onClick={() => setMobileSidebar(true)}><Menu size={19}/></button><button className="icon-button desktop-toggle" onClick={() => setSidebarOpen(v => !v)}><PanelIcon collapsed={!sidebarOpen}/></button><div className="breadcrumb"><span>Workspace</span><ChevronRight size={14}/><strong>{active?.title || "New creation"}</strong></div></div>
          <div className="topbar-right"><div className="agent-pill"><span className="pulse-dot"/> <span>Agent online</span></div><button className="topbar-action" onClick={() => setSettingsOpen(true)}><Settings2 size={16}/><span>Settings</span></button><div className="top-avatar">M</div></div>
        </header>
        <div className="workspace-scroll">
          {!active || messages.length === 0 ? (
            <div className="welcome-view">
              <div className="welcome-glow glow-one"/><div className="welcome-glow glow-two"/>
              <div className="welcome-content">
                <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .55 }} className="eyebrow"><span className="eyebrow-star"><Sparkles size={13}/></span> THE CREATIVE STUDIO, REIMAGINED <span className="eyebrow-line"/></motion.div>
                <motion.h1 initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .08, duration: .65 }}>Big ideas deserve<br/><span className="gradient-text">beautiful execution.</span></motion.h1>
                <motion.p className="welcome-subtitle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: .2 }}>Your creative partner for images, videos and everything in between.<br className="desktop-break"/> Just describe what you imagine. We'll bring it to life.</motion.p>
                <motion.div className="composer-outer" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .28 }}>
                  <Composer prompt={prompt} setPrompt={setPrompt} mode={mode} setMode={setMode} attachments={attachments} removeAttachment={i => setAttachments(p => p.filter((_, n) => n !== i))} onSend={() => sendPrompt()} onAttach={() => fileRef.current?.click()} onUrl={() => setUrlOpen(v => !v)} urlOpen={urlOpen} referenceUrl={referenceUrl} setReferenceUrl={setReferenceUrl} busy={busy} textareaRef={textareaRef}
                    engine={engine} setEngine={setEngine} models={activeModels} selectedModelId={selectedModelId} setSelectedModelId={setSelectedModelId} selectedModel={selectedModel} genParams={genParams} setGenParams={setGenParams} studioMedia={studioMedia} removeStudioMedia={i => setStudioMedia(p => p.filter((_, n) => n !== i))} onFalCreate={openFalCreate} onImport={pickImportFiles} falContext={falCreateContext} onClearFalContext={() => setFalCreateContext(null)} provider={provider} onSwitchProvider={switchProvider} />
                </motion.div>
                <motion.div className="prompt-suggestions" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: .38 }}>
                  <span className="suggestion-label">START WITH A SPARK</span>
                  <div className="suggestion-grid">{PROMPTS.map((p, i) => <button className="suggestion-card" key={p.label} onClick={() => { setMode(p.mode); setPrompt(p.prompt); textareaRef.current?.focus(); }}><span className={`suggestion-icon icon-${i}`}><p.icon size={18}/></span><span>{p.label}</span><ArrowUpRightIcon/></button>)}</div>
                </motion.div>
                <div className="welcome-footnote"><span><CheckCircle2 size={13}/> No prompt engineering required</span><i/><span><Zap size={13}/> Powered by fal Agent</span><i/><span><ShieldIcon/> Your creative flow, uninterrupted</span></div>
              </div>
            </div>
          ) : (
            <div className="conversation-view">
              <div className="conversation-heading"><div><div className="conversation-kicker"><span className="pulse-dot"/> CREATIVE SESSION</div><h2>{active.title}</h2></div><button className="share-button" onClick={() => copyText(window.location.href)}><Copy size={15}/> Copy app link</button></div>
              <div className="thread">
                {messages.map(message => <MessageBubble key={message.id} message={message} convId={active.id} onCopy={copyText} onDownload={downloadFile} onPreview={setLightbox} onCancelGeneration={(gen) => cancelGeneration(active.id, message.id, gen)} onUseAsReference={useAsReference} onRefine={(file, artifactId) => { setSelectedArtifactId(artifactId || null); setPrompt("Refine this result with the change I describe: "); textareaRef.current?.focus(); }} />)}
                {activePending && activePending.inputs.map((input: any, i: number) => <PendingCard key={input.id ?? i} input={input} answerText={answerText} setAnswerText={setAnswerText} selectedOptions={selectedOptions} setSelectedOptions={setSelectedOptions} onSubmit={approval => submitPendingAnswer(input, approval)} busy={busy}/>)}
                <div ref={bottomRef}/>
              </div>
              <div className="thread-composer"><Composer prompt={prompt} setPrompt={setPrompt} mode={mode} setMode={setMode} attachments={attachments} removeAttachment={i => setAttachments(p => p.filter((_, n) => n !== i))} onSend={() => sendPrompt()} onAttach={() => fileRef.current?.click()} onUrl={() => setUrlOpen(v => !v)} urlOpen={urlOpen} referenceUrl={referenceUrl} setReferenceUrl={setReferenceUrl} busy={busy} textareaRef={textareaRef}
                    engine={engine} setEngine={setEngine} models={activeModels} selectedModelId={selectedModelId} setSelectedModelId={setSelectedModelId} selectedModel={selectedModel} genParams={genParams} setGenParams={setGenParams} studioMedia={studioMedia} removeStudioMedia={i => setStudioMedia(p => p.filter((_, n) => n !== i))} onFalCreate={openFalCreate} onImport={pickImportFiles} falContext={falCreateContext} onClearFalContext={() => setFalCreateContext(null)} provider={provider} onSwitchProvider={switchProvider} />{busy && <button className="stop-run" onClick={cancelRun}><Square size={12} fill="currentColor"/> Stop generation</button>}</div>
            </div>
          )}
        </div>
        <footer className="workspace-footer"><span className="footer-credit">Developed by Poovarasu V</span><span><span className="footer-status"/> All systems operational <i/> MuseFlow v1.0</span></footer>
      </section>

      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/quicktime,video/webm" multiple hidden onChange={e => { if (e.target.files) addFiles(e.target.files); e.currentTarget.value = ""; }}/>
      <input ref={importRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/quicktime,video/webm" multiple hidden onChange={e => { if (e.target.files) importMediaFiles(e.target.files); e.currentTarget.value = ""; }}/>
      {dragging && <div className="drop-overlay"><div><Upload size={32}/><strong>{engine === "studio" ? "Drop your generated media to import into MuseFlow" : "Drop your references here"}</strong><span>{engine === "studio" ? "PNG, JPG, WEBP, GIF, MP4, MOV, WEBM — saved to your library automatically" : "Images and videos up to 25 MB"}</span></div></div>}
      <AnimatePresence>{toast && <motion.div className="toast" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}><CheckCircle2 size={16}/>{toast}</motion.div>}</AnimatePresence>
      <AnimatePresence>{lightbox && <motion.div className="lightbox" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setLightbox(null)}><button className="lightbox-close"><X size={22}/></button>{isVideo(lightbox) ? <video src={lightbox.url} controls autoPlay onClick={e => e.stopPropagation()}/> : <img src={lightbox.url} alt="Generated creative" onClick={e => e.stopPropagation()}/>}</motion.div>}</AnimatePresence>
      <AnimatePresence>{skillsOpen && <Modal title="Creative skills" subtitle="A few starting points for your next idea." onClose={() => setSkillsOpen(false)}><div className="skill-list">{PROMPTS.map((p, i) => <button key={p.label} className="skill-row" onClick={() => { setMode(p.mode); setPrompt(p.prompt); setSkillsOpen(false); textareaRef.current?.focus(); }}><span className={`suggestion-icon icon-${i}`}><p.icon size={18}/></span><span><strong>{p.label}</strong><small>{p.prompt.slice(0, 84)}…</small></span><ArrowRight size={16}/></button>)}</div><p className="modal-note">Skills are editable prompt recipes. The fal Agent decides how to execute each creative request.</p></Modal>}</AnimatePresence>
      <AnimatePresence>{settingsOpen && <Modal title="Workspace settings" subtitle="Your studio, your way." onClose={() => setSettingsOpen(false)}><div className="settings-list"><div><span><strong>Agent connection</strong><small>Server-side fal Agent SDK</small></span><span className="settings-connected"><span className="footer-status"/> Connected when FAL_KEY is configured</span></div><div><span><strong>Conversation storage</strong><small>Local browser history + fal conversation IDs</small></span><span className="settings-value">Enabled</span></div><div><span><strong>Reference uploads</strong><small>Images and video · up to 25 MB each</small></span><span className="settings-value">Enabled</span></div><div><span><strong>Privacy</strong><small>Your fal key is only used on the server.</small></span><span className="settings-value">Protected</span></div></div><button className="modal-primary" onClick={() => { setSettingsOpen(false); loadRemote(); }}>Sync conversations <RefreshCw size={15}/></button></Modal>}</AnimatePresence>
      <AnimatePresence>{costGate && <Modal title="Confirm generation" subtitle="Review the model and billing status before submitting." onClose={() => setCostGate(null)}>
        <div className="cost-gate">
          <div className="cost-gate-row"><span>Model</span><strong>{costGate.model.name} <small>({costGate.model.provider})</small></strong></div>
          <div className="cost-gate-row"><span>Endpoint</span><code>{costGate.model.endpoint}</code></div>
          <div className="cost-gate-row"><span>Allowance</span><strong className="allowance-warn">{costGate.model.allowance.label}</strong></div>
          <div className="cost-gate-row"><span>Pricing note</span><span>{costGate.model.priceNote}</span></div>
          <p className="modal-note">A pricing estimate is not proof the request runs for free. If your {costGate.model.vendor === "clod" ? "CLōD" : "fal.ai"} account has no usable credits or free eligibility, the API will reject the request — MuseFlow will not retry automatically or switch to a paid model.</p>
          <label className="cost-ack"><input type="checkbox" checked={costAck} onChange={e => setCostAck(e.target.checked)}/><span>I understand this request may consume paid {costGate.model.vendor === "clod" ? "CLōD" : "fal.ai"} credits.</span></label>
          <button className="modal-primary" disabled={!costAck} onClick={() => { const run = costGate.run; setCostGate(null); run(); }}>Submit generation <ArrowRight size={15}/></button>
        </div>
      </Modal>}</AnimatePresence>
      <AnimatePresence>{libraryOpen && <Modal title="Media library" subtitle="Everything you've generated or imported, stored locally in this browser." onClose={() => setLibraryOpen(false)}>
        <div className="library-toolbar"><button className="fal-create-button secondary" onClick={pickImportFiles}><Import size={13}/> Import from fal Create</button><span className="fal-create-hint">PNG, JPG, WEBP, GIF, MP4, MOV, WEBM</span></div>
        {library.length === 0 ? <p className="modal-note">No generations yet. Switch to Studio mode and create something.</p> : (
          <div className="library-grid">
            {library.map(g => (
              <div className="library-item" key={g.requestId ?? `${g.prompt}-${g.createdAt}`}>
                <div className="library-media">
                  {(g.media ?? []).slice(0, 1).map((m, i) => m.kind === "video"
                    ? <video key={i} src={m.url} muted playsInline preload="metadata"/>
                    : <img key={i} src={m.url} alt={g.prompt || "generation"}/>)}
                  {!(g.media ?? []).length && <div className="library-empty-thumb"><Film size={18}/><span>{g.status}</span></div>}
                </div>
                <div className="library-meta">
                  <strong>Generation</strong>
                  <small>{g.prompt?.slice(0, 60) || "Untitled"}{g.prompt?.length > 60 ? "…" : ""}</small>
                  <span className={`gen-status status-${g.status}`}>{g.status}</span>
                </div>
                <div className="library-actions">
                  {(g.media ?? []).map((m, i) => (
                    <span key={i} className="library-action-row">
                      <button title="Preview" onClick={() => setLightbox({ url: m.url, mime_type: m.mimeType, name: m.name })}><ExternalLink size={13}/></button>
                      <button title="Download" onClick={() => downloadFile({ url: m.url, name: m.name })}><Download size={13}/></button>
                      <button title="Use as reference" onClick={() => useAsReference(m)}><WandSparkles size={13}/></button>
                    </span>
                  ))}
                  <button title="Remove from library" onClick={() => { g.media?.forEach(m => m.localKey && idbDelete(m.localKey).catch(() => {})); setLibrary(prev => prev.filter(x => x !== g)); }}><Trash2 size={13}/></button>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="modal-note">fal.ai output URLs are hosted by the provider and may expire. Download anything you want to keep — a permanent storage backend is planned for V2.</p>
      </Modal>}</AnimatePresence>
    </main>
  );
}

function PanelIcon({ collapsed }: { collapsed: boolean }) { return <span className={`panel-icon ${collapsed ? "collapsed" : ""}`}><span/><span/></span>; }
function ArrowUpRightIcon() { return <ArrowUpRight size={15}/>; }
function ArrowUpRight(props: any) { return <ArrowRight {...props} className="arrow-up-right"/>; }
function ShieldIcon() { return <BadgeCheck size={13}/>; }

function Composer({ prompt, setPrompt, mode, setMode, attachments, removeAttachment, onSend, onAttach, onUrl, urlOpen, referenceUrl, setReferenceUrl, busy, textareaRef, engine, setEngine, models, selectedModelId, setSelectedModelId, selectedModel, genParams, setGenParams, studioMedia, removeStudioMedia, onFalCreate, onImport, falContext, onClearFalContext, provider, onSwitchProvider }: any) {
  const [plusOpen, setPlusOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const studio = engine === "studio";
  const ready = (prompt.trim() || attachments.length || studioMedia.length || referenceUrl.trim()) && !busy && (!studio || !!selectedModel);
  const imageModels = models.filter((m: ModelInfo) => m.kind === "image");
  const videoModels = models.filter((m: ModelInfo) => m.kind === "video");
  const visibleParams = (selectedModel?.params ?? []).filter((p: ModelParamInfo) => p.key !== "prompt");
  const setParam = (key: string, value: unknown) => setGenParams((prev: Record<string, unknown>) => ({ ...prev, [key]: value }));
  const chipLabel = studio ? `${provider === "fal" ? "fal.ai" : provider === "clod" ? "CLōD" : "Free API"}${selectedModel ? ` · ${selectedModel.name}` : ""}` : "Agent";

  useEffect(() => {
    if (!plusOpen && !settingsOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setPlusOpen(false); setSettingsOpen(false); } };
    const onClick = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest(".composer")) { setPlusOpen(false); setSettingsOpen(false); } };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onClick); };
  }, [plusOpen, settingsOpen]);

  return <div className={`composer ${busy ? "composer-busy" : ""}`}>
    {settingsOpen && (
      <div className="gen-settings">
        <div className="engine-toggle">
          <button className={!studio ? "engine-active" : ""} onClick={() => setEngine("agent")} type="button"><Sparkles size={13}/> Agent</button>
          <button className={studio ? "engine-active" : ""} onClick={() => setEngine("studio")} type="button"><WandSparkles size={13}/> Studio</button>
        </div>
        {studio ? (
          <>
            <div className="provider-toggle">
              <button type="button" className={provider === "fal" ? "provider-active" : ""} onClick={() => onSwitchProvider?.("fal")}>fal.ai</button>
              <button type="button" className={provider === "pollinations" ? "provider-active" : ""} onClick={() => onSwitchProvider?.("pollinations")}>Free API</button>
              <button type="button" className={provider === "clod" ? "provider-active" : ""} onClick={() => onSwitchProvider?.("clod")}>CLōD</button>
            </div>
            <div className="model-select model-select-wide"><select value={selectedModelId} onChange={e => { setSelectedModelId(e.target.value); setGenParams({}); }} aria-label="Model">
              <optgroup label="Image models">{imageModels.map((m: ModelInfo) => <option key={m.id} value={m.id}>{m.name} — {m.capability.replace(/-/g, " ")}</option>)}</optgroup>
              <optgroup label="Video models">{videoModels.map((m: ModelInfo) => <option key={m.id} value={m.id}>{m.name} — {m.capability.replace(/-/g, " ")}</option>)}</optgroup>
            </select><ChevronDown size={13}/></div>
            {selectedModel && <div className="model-meta"><span>{selectedModel.endpoint}</span><span className={`allowance-tag ${selectedModel.allowance.apiVerified ? "verified" : "unverified"}`}>{selectedModel.allowance.apiVerified ? "Free verified" : selectedModel.vendor === "clod" ? "3 free/day" : "Free not verified"}</span></div>}
            {visibleParams.length > 0 && <div className="param-row">
              {visibleParams.map((p: ModelParamInfo) => p.type === "enum" ? (
                <label key={p.key} className="param-control"><span>{p.label}</span><select value={String(genParams[p.key] ?? p.default ?? "")} onChange={e => setParam(p.key, e.target.value)}>{(p.options ?? []).map(o => <option key={o} value={o}>{o}</option>)}</select></label>
              ) : p.type === "boolean" ? (
                <label key={p.key} className="param-control param-check"><input type="checkbox" checked={Boolean(genParams[p.key] ?? p.default ?? false)} onChange={e => setParam(p.key, e.target.checked)}/><span>{p.label}</span></label>
              ) : p.type === "integer" || p.type === "number" ? (
                <label key={p.key} className="param-control"><span>{p.label}</span><input type="number" min={p.min} max={p.max} value={genParams[p.key] !== undefined ? String(genParams[p.key]) : ""} placeholder={String(p.default ?? "")} onChange={e => setParam(p.key, e.target.value === "" ? undefined : Number(e.target.value))}/></label>
              ) : p.type === "string" && !p.required ? (
                <label key={p.key} className="param-control"><span>{p.label}</span><input type="text" value={String(genParams[p.key] ?? "")} placeholder={p.label} onChange={e => setParam(p.key, e.target.value)}/></label>
              ) : null)}
            </div>}
            {studioMedia.length > 0 && <div className="attachment-tray">{studioMedia.map((m: StudioMedia, i: number) => <div className="attachment-chip" key={m.url}><ImageIcon size={14}/><span>{m.name ?? "reference"}</span><button onClick={() => removeStudioMedia(i)}><X size={13}/></button></div>)}</div>}
            {provider === "fal" && <div className="fal-create-row">
              <button type="button" className="fal-create-button" onClick={onFalCreate} disabled={!selectedModel} title="Opens fal.ai in a new tab — generation happens on fal's website, not through MuseFlow's API"><ExternalLink size={13}/> Generate using fal Create</button>
              <button type="button" className="fal-create-button secondary" onClick={onImport} title="Import a file you downloaded from fal Create"><Import size={13}/> Import result</button>
              <span className="fal-create-hint">fal Create runs on fal.ai — download the result, then import it here.</span>
              {falContext && <span className="fal-waiting"><span className="pulse-dot"/> Waiting for fal Create result <button type="button" onClick={onClearFalContext} title="Clear"><X size={11}/></button></span>}
            </div>}
          </>
        ) : (
          <div className="mode-select"><WandSparkles size={15}/><select value={mode} onChange={e => setMode(e.target.value)} aria-label="Creative output mode"><option value="auto">Auto mode</option><option value="image">Image</option><option value="video">Video</option></select><ChevronDown size={13}/></div>
        )}
      </div>
    )}
    {plusOpen && (
      <div className="plus-menu">
        <button type="button" onClick={() => { setPlusOpen(false); onAttach(); }}><Paperclip size={15}/> Attach files</button>
        <button type="button" onClick={() => { setPlusOpen(false); onUrl(); }}><Globe2 size={15}/> Add link</button>
        {studio && <button type="button" onClick={() => { setPlusOpen(false); onImport(); }}><Import size={15}/> Import result</button>}
      </div>
    )}
    <div className="composer-bar">
      <button type="button" className={`icon-btn composer-plus-btn ${plusOpen ? "active" : ""}`} onClick={() => { setPlusOpen(v => !v); setSettingsOpen(false); }} title="Add attachments and links" aria-label="Add attachments"><Plus size={19}/></button>
      <textarea ref={textareaRef} value={prompt} onChange={e => setPrompt(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (ready) onSend(); } }} placeholder={studio ? "Describe what you want to generate…" : "Describe what you want to create…"} rows={1} disabled={busy}/>
      <span className="composer-chip" title="Current engine and model">{chipLabel}</span>
      <button type="button" className={`icon-btn composer-settings-btn ${settingsOpen ? "active" : ""}`} onClick={() => { setSettingsOpen(v => !v); setPlusOpen(false); }} title="Generation settings" aria-label="Generation settings"><SlidersHorizontal size={17}/></button>
      <button className="send-button" onClick={onSend} disabled={!ready} aria-label="Send prompt">{busy ? <LoaderCircle className="spin" size={18}/> : <ArrowUp size={19}/>}</button>
    </div>
    {attachments.length > 0 && <div className="attachment-tray">{attachments.map((a: Attachment, i: number) => <div className="attachment-chip" key={a.url}>{a.kind === "image" ? <ImageIcon size={14}/> : <Video size={14}/>}<span>{a.name}</span><button onClick={() => removeAttachment(i)}><X size={13}/></button></div>)}</div>}
    {urlOpen && <div className="url-entry"><Globe2 size={16}/><input value={referenceUrl} onChange={e => setReferenceUrl(e.target.value)} placeholder="Paste a public image, video or reference URL…"/><button onClick={onUrl}><X size={14}/></button></div>}
  </div>;
}

function MessageBubble({ message, convId, onCopy, onDownload, onPreview, onRefine, onCancelGeneration, onUseAsReference }: any) {
  const files = extractFiles(message.artifacts);
  return <motion.article className={`message-row ${message.role}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .3 }}>
    {message.role === "assistant" && <div className="assistant-avatar"><Aperture size={17}/></div>}
    <div className="message-body">
      <div className="message-meta"><strong>{message.role === "user" ? "You" : "MuseFlow Agent"}</strong><span>{formatTime(message.createdAt)}</span>{message.status === "working" && <span className="working-label"><span className="pulse-dot"/> Working</span>}</div>
      <div className={`message-content ${message.role === "user" ? "user-content" : "assistant-content"}`}>
        <p>{message.content}</p>
        {message.generation && <GenerationCard generation={message.generation} onCancel={() => onCancelGeneration?.(message.generation)} onPreview={onPreview} onDownload={onDownload} onUseAsReference={onUseAsReference} busy={message.status === "working"}/>}
        {message.attachments?.length > 0 && <div className="message-attachments">{message.attachments.map((a: Attachment) => <a key={a.url} href={a.url} target="_blank" rel="noreferrer">{a.kind === "image" ? <ImageIcon size={14}/> : <Video size={14}/>} {a.name} <ExternalLink size={12}/></a>)}</div>}
        {message.status === "working" && <div className="agent-progress"><span className="progress-orbit"><Sparkles size={15}/></span><div><strong>Creating your vision</strong><small>The agent is working through your request. This can take a little while for video.</small></div><div className="progress-track"><i/></div></div>}
        {message.error && <div className="error-card"><CircleHelp size={16}/><span>{typeof message.error === "string" ? message.error : JSON.stringify(message.error)}</span></div>}
        {files.length > 0 && <div className={`media-grid ${files.length > 1 ? "multi" : ""}`}>{files.map((file, i) => <div className="media-card" key={`${file.url}-${i}`}>{isVideo(file) ? <div className="video-wrap"><video src={file.url} controls preload="metadata"/><button className="media-expand" onClick={() => onPreview(file)}><ExternalLink size={14}/></button></div> : <button className="image-preview" onClick={() => onPreview(file)}><img src={file.url} alt={file.name || "AI generated artwork"}/><span className="image-open"><ExternalLink size={15}/></span></button>}<div className="media-card-footer"><span><span className="media-type-dot"/>{isVideo(file) ? "VIDEO" : "IMAGE"} · READY</span><div><button title="Refine this result" onClick={() => onRefine(file, message.artifacts?.find((a: Artifact) => a.files?.some(f => f.url === file.url))?.id)}><WandSparkles size={14}/></button><button title="Download" onClick={() => onDownload(file)}><Download size={14}/></button></div></div></div>)}</div>}
        {message.status === "complete" && !files.length && message.content && <div className="no-media-note"><Sparkles size={14}/> Agent response</div>}
      </div>
      {message.role === "assistant" && <div className="message-actions"><button onClick={() => onCopy(message.content)}><Copy size={13}/> Copy</button>{files.length > 0 && <button onClick={() => onDownload(files[0])}><Download size={13}/> Download</button>}</div>}
    </div>
    {message.role === "user" && <div className="user-avatar">M</div>}
  </motion.article>;
}

function PendingCard({ input, answerText, setAnswerText, selectedOptions, setSelectedOptions, onSubmit, busy }: any) {
  const approval = input.kind === "approval" || input.type === "approval" || !!input.target;
  const questions = input.questions ?? [];
  return <div className="pending-card"><div className="pending-head"><span className="pending-icon"><CircleHelp size={17}/></span><div><strong>{approval ? "One quick approval" : "A little more direction"}</strong><small>Your creative agent needs your input to continue.</small></div><span className="awaiting-pill">AWAITING YOU</span></div>{input.text && <p className="pending-description">{input.text}</p>}
    {approval ? <div className="approval-actions"><button className="approve-button" disabled={busy} onClick={() => onSubmit("approve")}><Check size={15}/> Approve & continue</button><button className="reject-button" disabled={busy} onClick={() => onSubmit("reject")}>Decline</button></div> : questions.map((q: any) => <div className="question-block" key={q.id}><label>{q.text ?? q.question ?? "Choose an option"}</label><div className="option-list">{(q.options ?? []).map((o: any) => { const id = o.id ?? o.option_id; const selected = (selectedOptions[q.id] ?? []).includes(id); return <button key={id} className={`option-chip ${selected ? "selected" : ""}`} onClick={() => setSelectedOptions((prev: any) => ({ ...prev, [q.id]: q.multiple ? selected ? prev[q.id].filter((x: string) => x !== id) : [...(prev[q.id] ?? []), id] : [id] }))}><span className="option-check">{selected && <Check size={12}/>}</span>{o.label ?? o.text ?? o.title ?? id}</button>; })}</div>{q.allow_text && <input className="answer-input" value={answerText[q.id] ?? ""} onChange={e => setAnswerText((p: any) => ({ ...p, [q.id]: e.target.value }))} placeholder="Or describe what you have in mind…"/>}</div>)}
    {!approval && <button className="approve-button continue-button" disabled={busy} onClick={() => onSubmit()}>{busy ? <LoaderCircle className="spin" size={15}/> : <ArrowRight size={15}/>} Send answers</button>}
  </div>;
}

function Modal({ title, subtitle, onClose, children }: any) { return <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}><motion.div className="modal-panel" initial={{ opacity: 0, y: 16, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12 }} onClick={e => e.stopPropagation()}><div className="modal-header"><div><h3>{title}</h3><p>{subtitle}</p></div><button className="icon-button" onClick={onClose}><X size={18}/></button></div>{children}</motion.div></motion.div>; }

function GenerationCard({ generation: g, onCancel, onPreview, onDownload, onUseAsReference, busy }: any) {
  const active = ["submitting", "queued", "in_progress"].includes(g.status);
  const statusLabel: Record<string, string> = { submitting: "Submitting", queued: "Queued", in_progress: "Generating", completed: "Completed", failed: "Failed", cancelled: "Cancelled" };
  const errMsg = typeof g.error === "string" ? g.error : g.error?.message;
  return <div className={`gen-card status-${g.status}`}>
    <div className="gen-card-head">
      <span className="gen-card-icon"><WandSparkles size={15}/></span>
      <div className="gen-card-title"><strong>Generation</strong></div>
      <span className={`gen-status status-${g.status}`}>{statusLabel[g.status] ?? g.status}{g.queuePosition != null && g.status === "queued" ? ` · #${g.queuePosition}` : ""}</span>
      {active && <button className="gen-cancel" onClick={onCancel} title="Cancel generation"><Square size={11} fill="currentColor"/></button>}
    </div>
    {active && <div className="gen-progress"><i/></div>}
    {g.status === "failed" && <div className="error-card"><CircleHelp size={16}/><span>{errMsg || "Generation failed."}</span></div>}
    {g.status === "cancelled" && <div className="error-card"><CircleHelp size={16}/><span>Generation cancelled.</span></div>}
    {(g.media ?? []).length > 0 && <div className={`media-grid ${g.media.length > 1 ? "multi" : ""}`}>{g.media.map((m: any, i: number) => (
      <div className="media-card" key={m.url + i}>
        {m.kind === "video"
          ? <div className="video-wrap"><video src={m.url} controls preload="metadata"/><button className="media-expand" onClick={() => onPreview({ url: m.url, mime_type: m.mimeType, name: m.name })}><ExternalLink size={14}/></button></div>
          : <button className="image-preview" onClick={() => onPreview({ url: m.url, mime_type: m.mimeType, name: m.name })}><img src={m.url} alt={m.name || "AI generated"}/><span className="image-open"><ExternalLink size={15}/></span></button>}
        <div className="media-card-footer"><span><span className="media-type-dot"/>{m.kind === "video" ? "VIDEO" : "IMAGE"} · READY</span><div>
          <button title="Use as reference" onClick={() => onUseAsReference?.(m)}><WandSparkles size={14}/></button>
          <button title="Download" onClick={() => onDownload({ url: m.url, name: m.name })}><Download size={14}/></button>
        </div></div>
      </div>
    ))}</div>}
    {g.status === "completed" && !(g.media ?? []).length && <div className="no-media-note"><CircleHelp size={14}/> Completed with no media output.</div>}
  </div>;
}
