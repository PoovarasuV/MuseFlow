"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Aperture, ArrowRight, ArrowUp, BadgeCheck, Check, CheckCircle2, ChevronDown,
  ChevronRight, CircleHelp, Copy, Download, ExternalLink, Film, Globe2,
  Image as ImageIcon, Layers3, LoaderCircle, Menu, MessageSquare, MoreHorizontal,
  Paperclip, Plus, RefreshCw, Search, Settings2, Sparkles, Square, Trash2,
  Upload, Video, WandSparkles, X, Zap
} from "lucide-react";

type Attachment = { url: string; name: string; mimeType: string; kind: string; size?: number };
type MediaFile = { url: string; mime_type?: string; role?: string; name?: string };
type Artifact = { id?: string; title?: string; type?: string; files?: MediaFile[] };
type PendingInput = any;
type Message = {
  id: string; role: "user" | "assistant"; content: string; createdAt: number;
  status?: "working" | "complete" | "error"; artifacts?: Artifact[]; pendingInputs?: PendingInput[];
  responseId?: string; attachments?: Attachment[]; error?: string;
};
type Conversation = { id: string; title: string; updatedAt: number; messages: Message[]; falId?: string };

const STORAGE_KEY = "museflow.conversations.v2";
const PROMPTS = [
  { icon: ImageIcon, label: "Create an image", prompt: "Create a premium editorial product photograph of a sculptural glass perfume bottle on a warm travertine surface, soft directional sunlight, subtle shadows, luxury art direction.", mode: "image" },
  { icon: Film, label: "Make a video", prompt: "Create a cinematic 6-second brand film for a contemporary design studio. Slow camera movement, beautiful natural light, atmospheric details, premium commercial direction.", mode: "video" },
  { icon: WandSparkles, label: "Edit a photo", prompt: "Please refine this reference image. Preserve the main subject and composition, improve the lighting and visual polish, and make it feel like a premium campaign.", mode: "image" },
  { icon: Layers3, label: "Build a campaign", prompt: "Develop a cohesive visual campaign with a hero image and supporting creative directions for a modern lifestyle brand. Keep the visual language consistent.", mode: "auto" },
];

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

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [activeId, conversations, busy]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(""), 3200); return () => clearTimeout(t); } }, [toast]);

  const active = conversations.find(c => c.id === activeId) ?? null;
  const messages = active?.messages ?? [];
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

  const sendPrompt = async (override?: string) => {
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
    <main className="app-shell" onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={e => { if (e.currentTarget === e.target) setDragging(false); }} onDrop={e => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); }}>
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
                  <Composer prompt={prompt} setPrompt={setPrompt} mode={mode} setMode={setMode} attachments={attachments} removeAttachment={i => setAttachments(p => p.filter((_, n) => n !== i))} onSend={() => sendPrompt()} onAttach={() => fileRef.current?.click()} onUrl={() => setUrlOpen(v => !v)} urlOpen={urlOpen} referenceUrl={referenceUrl} setReferenceUrl={setReferenceUrl} busy={busy} textareaRef={textareaRef} />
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
                {messages.map(message => <MessageBubble key={message.id} message={message} onCopy={copyText} onDownload={downloadFile} onPreview={setLightbox} onRefine={(file, artifactId) => { setSelectedArtifactId(artifactId || null); setPrompt("Refine this result with the change I describe: "); textareaRef.current?.focus(); }} />)}
                {activePending && activePending.inputs.map((input: any, i: number) => <PendingCard key={input.id ?? i} input={input} answerText={answerText} setAnswerText={setAnswerText} selectedOptions={selectedOptions} setSelectedOptions={setSelectedOptions} onSubmit={approval => submitPendingAnswer(input, approval)} busy={busy}/>)}
                <div ref={bottomRef}/>
              </div>
              <div className="thread-composer"><Composer prompt={prompt} setPrompt={setPrompt} mode={mode} setMode={setMode} attachments={attachments} removeAttachment={i => setAttachments(p => p.filter((_, n) => n !== i))} onSend={() => sendPrompt()} onAttach={() => fileRef.current?.click()} onUrl={() => setUrlOpen(v => !v)} urlOpen={urlOpen} referenceUrl={referenceUrl} setReferenceUrl={setReferenceUrl} busy={busy} textareaRef={textareaRef}/>{busy && <button className="stop-run" onClick={cancelRun}><Square size={12} fill="currentColor"/> Stop generation</button>}</div>
            </div>
          )}
        </div>
        <footer className="workspace-footer"><span className="footer-credit">Developed by Poovarasu V</span><span><span className="footer-status"/> All systems operational <i/> MuseFlow v1.0</span></footer>
      </section>

      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/quicktime,video/webm" multiple hidden onChange={e => { if (e.target.files) addFiles(e.target.files); e.currentTarget.value = ""; }}/>
      {dragging && <div className="drop-overlay"><div><Upload size={32}/><strong>Drop your references here</strong><span>Images and videos up to 25 MB</span></div></div>}
      <AnimatePresence>{toast && <motion.div className="toast" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}><CheckCircle2 size={16}/>{toast}</motion.div>}</AnimatePresence>
      <AnimatePresence>{lightbox && <motion.div className="lightbox" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setLightbox(null)}><button className="lightbox-close"><X size={22}/></button>{isVideo(lightbox) ? <video src={lightbox.url} controls autoPlay onClick={e => e.stopPropagation()}/> : <img src={lightbox.url} alt="Generated creative" onClick={e => e.stopPropagation()}/>}</motion.div>}</AnimatePresence>
      <AnimatePresence>{skillsOpen && <Modal title="Creative skills" subtitle="A few starting points for your next idea." onClose={() => setSkillsOpen(false)}><div className="skill-list">{PROMPTS.map((p, i) => <button key={p.label} className="skill-row" onClick={() => { setMode(p.mode); setPrompt(p.prompt); setSkillsOpen(false); textareaRef.current?.focus(); }}><span className={`suggestion-icon icon-${i}`}><p.icon size={18}/></span><span><strong>{p.label}</strong><small>{p.prompt.slice(0, 84)}…</small></span><ArrowRight size={16}/></button>)}</div><p className="modal-note">Skills are editable prompt recipes. The fal Agent decides how to execute each creative request.</p></Modal>}</AnimatePresence>
      <AnimatePresence>{settingsOpen && <Modal title="Workspace settings" subtitle="Your studio, your way." onClose={() => setSettingsOpen(false)}><div className="settings-list"><div><span><strong>Agent connection</strong><small>Server-side fal Agent SDK</small></span><span className="settings-connected"><span className="footer-status"/> Connected when FAL_KEY is configured</span></div><div><span><strong>Conversation storage</strong><small>Local browser history + fal conversation IDs</small></span><span className="settings-value">Enabled</span></div><div><span><strong>Reference uploads</strong><small>Images and video · up to 25 MB each</small></span><span className="settings-value">Enabled</span></div><div><span><strong>Privacy</strong><small>Your fal key is only used on the server.</small></span><span className="settings-value">Protected</span></div></div><button className="modal-primary" onClick={() => { setSettingsOpen(false); loadRemote(); }}>Sync conversations <RefreshCw size={15}/></button></Modal>}</AnimatePresence>
    </main>
  );
}

function PanelIcon({ collapsed }: { collapsed: boolean }) { return <span className={`panel-icon ${collapsed ? "collapsed" : ""}`}><span/><span/></span>; }
function ArrowUpRightIcon() { return <ArrowUpRight size={15}/>; }
function ArrowUpRight(props: any) { return <ArrowRight {...props} className="arrow-up-right"/>; }
function ShieldIcon() { return <BadgeCheck size={13}/>; }

function Composer({ prompt, setPrompt, mode, setMode, attachments, removeAttachment, onSend, onAttach, onUrl, urlOpen, referenceUrl, setReferenceUrl, busy, textareaRef }: any) {
  const ready = (prompt.trim() || attachments.length || referenceUrl.trim()) && !busy;
  return <div className={`composer ${busy ? "composer-busy" : ""}`}>
    {attachments.length > 0 && <div className="attachment-tray">{attachments.map((a: Attachment, i: number) => <div className="attachment-chip" key={a.url}>{a.kind === "image" ? <ImageIcon size={14}/> : <Video size={14}/>}<span>{a.name}</span><button onClick={() => removeAttachment(i)}><X size={13}/></button></div>)}</div>}
    {urlOpen && <div className="url-entry"><Globe2 size={16}/><input value={referenceUrl} onChange={e => setReferenceUrl(e.target.value)} placeholder="Paste a public image, video or reference URL…"/><button onClick={onUrl}><X size={14}/></button></div>}
    <textarea ref={textareaRef} value={prompt} onChange={e => setPrompt(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (ready) onSend(); } }} placeholder="Describe what you want to create…" rows={3} disabled={busy}/>
    <div className="composer-bottom"><div className="composer-tools"><button className="tool-button" onClick={onAttach} title="Attach reference"><Paperclip size={17}/><span>Attach</span></button><button className={`tool-button ${urlOpen ? "tool-active" : ""}`} onClick={onUrl} title="Add reference URL"><Globe2 size={16}/><span>Link</span></button><span className="tool-divider"/><div className="mode-select"><WandSparkles size={15}/><select value={mode} onChange={e => setMode(e.target.value)} aria-label="Creative output mode"><option value="auto">Auto mode</option><option value="image">Image</option><option value="video">Video</option></select><ChevronDown size={13}/></div></div><div className="composer-send"><span className="enter-hint">↵ to send</span><button className="send-button" onClick={onSend} disabled={!ready} aria-label="Send prompt">{busy ? <LoaderCircle className="spin" size={18}/> : <ArrowUp size={19}/>}</button></div></div>
  </div>;
}

function MessageBubble({ message, onCopy, onDownload, onPreview, onRefine }: any) {
  const files = extractFiles(message.artifacts);
  return <motion.article className={`message-row ${message.role}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .3 }}>
    {message.role === "assistant" && <div className="assistant-avatar"><Aperture size={17}/></div>}
    <div className="message-body">
      <div className="message-meta"><strong>{message.role === "user" ? "You" : "MuseFlow Agent"}</strong><span>{formatTime(message.createdAt)}</span>{message.status === "working" && <span className="working-label"><span className="pulse-dot"/> Working</span>}</div>
      <div className={`message-content ${message.role === "user" ? "user-content" : "assistant-content"}`}>
        <p>{message.content}</p>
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
