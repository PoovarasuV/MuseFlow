# MuseFlow — AI Creative Studio

MuseFlow is a conversational AI creative workspace for image and video generation. Users describe a creative outcome in natural language and iterate in a single conversation, powered by the official **fal Agent SDK** and a curated registry of fal.ai generation models — plus a keyless free image provider (Pollinations) for zero-setup text-to-image.

## Problem statement

Creative AI tools often force users to translate an idea into model names, prompt syntax and disconnected generation steps. MuseFlow starts with the user's goal instead: describe the outcome, let an agent coordinate the work, and keep the creative iteration in one conversation — with transparent model choice, cost controls and media management built in.

## Application Screenshots

### MuseFlow Dashboard

![MuseFlow Dashboard](screenshots/dashboard.png)

The welcome view with prompt recipes, mode selection and the compact composer.

### Prompting & Creative Generation

![Prompting & Creative Generation](screenshots/prompt.png)

Describing a creative brief in the composer and choosing generation settings.

### AI Response & Generated Results

![AI Response & Generated Results](screenshots/response.png)

Streamed agent activity and generated media rendered as cards in the conversation.

### Media Library

![Media Library](screenshots/media.png)

Generated assets with preview, download, reuse-as-reference and delete actions.

## Key features

- **Conversational creative agent** — natural-language prompts, follow-ups, clarifying questions and approvals in one fal conversation.
- **Studio mode** — a direct model pipeline: pick a verified fal endpoint, set parameters, queue a generation, and watch it complete in the thread.
- **Free image generation** — Pollinations Classic (`image.pollinations.ai`): no API key, no account. Signature-validated image bytes are returned to the browser; rate-limited (~1 image / 45 s per IP, 768×768 max).
- **16 verified fal models** — text-to-image, image editing, text-to-video, image-to-video and reference-to-video via fal queue APIs.
- **Central model registry** (`src/lib/fal/models.ts`) — every endpoint and parameter verified against official fal docs; unknown params are rejected, never forwarded.
- **Async queue pipeline** — `queue.submit → status → result → cancel`; the browser polls every 4s and never blocks on long video jobs.
- **Live generation cards** — queued/in-progress/completed/failed states, queue position, cancel button, media grid with video player, download, lightbox and "use as reference".
- **Reference uploads** — images and video uploaded to fal storage (4 MB limit, MIME allowlist) or public https URLs; SSRF-guarded server-side.
- **Media library** — every generation recorded locally with preview, download, reuse-as-reference and delete. fal CDN URLs may expire; download to keep.
- **Cost protection** — confirmation gate showing endpoint, allowance status and pricing note before every unverified-free submission.
- **Conversation history** — local browser history + fal conversation sync/reopen (Agent mode).
- **Server-side credentials** — `FAL_KEY` never reaches the browser.
- **fal Create handoff** — when the API account is restricted, Studio mode can open the official fal model page in a new tab (prompt copied to clipboard), and the user downloads the result and imports it back: PNG/JPG/WEBP/GIF/MP4/MOV/WEBM, persisted in IndexedDB, shown as a completed media card, added to the media library with preview/download/reuse/delete. No API call is made for this path.

## How MuseFlow works

Two generation engines share one chat, plus a free provider for keyless images:

- **Agent mode** — the official fal Agent SDK (`@fal-ai/client` alpha) plans, asks questions, generates conversationally, and resumes the same conversation for follow-ups. Requires a fal API key created with the **AGENT** permission preset.
- **Studio mode** — a direct fal queue pipeline: pick a verified endpoint, set parameters, queue a generation, and poll for results. Works with standard model API permissions.
- **Free API** — Pollinations Classic for text-to-image only. It is an image-generation provider, **not** a conversational agent: it accepts a prompt and returns one image. No key required; subject to upstream rate limits and occasional 502/503 responses.

The provider is always explicit — every generated card shows its provider and model, and the app never silently switches providers or upgrades to paid generation.

## Technology stack

- Next.js 15 App Router + React 19 + TypeScript
- `@fal-ai/client@1.11.0-alpha.4` — Agent SDK **and** queue/storage APIs
- Bespoke responsive CSS design system (dark theme)
- Framer Motion, Lucide React
- localStorage for conversation + generation history (browser-local, not cloud)
- IndexedDB for imported media blobs

## Architecture overview

```
src/lib/fal/
  client.ts       server-only fal client (queue + storage + agent)
  models.ts       central registry: 16 models, verified endpoints & params, allowance status
  validation.ts   request parsing, param/media validation, SSRF guard
  queue.ts        submit/status/result/cancel wrappers (no retries)
  generation.ts   fal input builder + output normalizer
  errors.ts       fal error → safe user-facing messages
src/lib/fal.ts    Agent SDK client (optional, isolated)
src/lib/providers/
  types.ts        provider-independent generation types
  pollinations.ts Pollinations Classic adapter (validated bytes → base64)
src/app/api/
  models/                 GET  model catalog for the selector
  generate/               POST validate + submit to fal queue
  generation/[requestId]/ GET  poll status/result · POST .../cancel
  upload/                 POST validate + upload reference media to fal storage
  free-generate/          POST Pollinations text-to-image (no key required)
  agent/*                 Agent SDK routes (run, answer, cancel, conversations, history)
```

## Installation and setup

**Prerequisites:** Node.js **≥ 22.22**, npm, and a fal API key (required for Agent mode and fal.ai Studio models; not needed for the Free API).

```bash
git clone YOUR_REPOSITORY_URL
cd museflow
npm install
cp .env.example .env.local
npm run dev                  # http://localhost:3000
```

Then open `.env.local` and set `FAL_KEY` to your fal API key. **Never commit `.env.local`** — it is gitignored, and `FAL_KEY` must never be prefixed with `NEXT_PUBLIC_` or exposed to the browser.

- **Agent mode** requires a key created with the **AGENT** permission preset (`fal.ai/dashboard/keys`).
- **Studio mode (fal.ai)** works with standard model API permissions.
- **Free API (Pollinations)** needs no key at all — it works even without `FAL_KEY`.

Verification:

```bash
npm run typecheck   # tsc --noEmit
npm run test        # mocked unit tests, no fal calls, no credits used
npm run build
```

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `FAL_KEY` | For Agent/fal.ai modes | fal API key. Server-only. Never prefix with `NEXT_PUBLIC_`. |

## Important API routes

| Route | Method | Purpose |
|---|---|---|
| `/api/models` | GET | Model catalog (no secrets) |
| `/api/generate` | POST | Validate + `queue.submit`; returns `requestId` |
| `/api/generation/[requestId]` | GET | Poll status; returns normalized media on completion |
| `/api/generation/[requestId]/cancel` | POST | Cancel a queued/running request |
| `/api/upload` | POST | Upload reference media to fal storage (≤4 MB) |
| `/api/agent/run` | POST | Agent SDK stream (SSE) |
| `/api/agent/answer` | POST | Answer agent questions/approvals |
| `/api/agent/cancel` | POST | Cancel agent response |
| `/api/agent/conversations` | GET/DELETE | List/delete fal conversations |
| `/api/agent/history` | GET | Reopen fal conversation history |
| `/api/free-generate` | POST | Pollinations text-to-image; returns validated base64 image |

## Model registry (all endpoints verified against fal docs, Dec 2026)

| Model | Endpoint | Capability |
|---|---|---|
| Nano Banana 3 | `google/nano-banana-3` | text-to-image (1K–8K) |
| Nano Banana 3 Edit | `google/nano-banana-3/edit` | image edit (≤14 refs) |
| FLUX.3 Klein | `blackforestlabs/flux-3/klein/text-to-image` | text-to-image |
| FLUX.3 Klein Edit | `blackforestlabs/flux-3/klein/edit-image` | image edit (≤10 refs) |
| Krea 3 | `krea/v3/text-to-image` | text-to-image |
| Krea 3 Edit | `krea/v3/edit` | image edit (≤8 refs) |
| Z Image Turbo | `fal-ai/z-image/turbo` | text-to-image |
| FLUX.2 Klein 9B | `fal-ai/flux-2/klein/9b` + `/edit` | text-to-image / edit |
| HappyWan | `alibaba/happy-wan/text-to-video` + `/image-to-video` | video (≤1080p, 2–45s) |
| HappyWan Prime | `alibaba/happy-wan/prime/*` | video (≤4K, HDR option) |
| MiniMax H3 | `minimax/h3/text-to-video`, `/image-to-video`, `/reference-to-video` | video (2K, native audio) |

> Naming note: "MiniMax H3 Max" / "H3 Max Turbo" map to fal's **MiniMax H3** endpoints (`minimax/h3/*`). "Krea 3" is `krea/v3/*`.

## Free allowance & cost protection

- The fal dashboard shows promotional free allowances, but **the API does not expose remaining quota**, and dashboard listings do not prove API eligibility. Every model is therefore marked `apiVerified: false` and labeled *"Free allowance availability not verified"* in the UI.
- Before any Studio submission, a confirmation modal shows the **endpoint**, **allowance status** and **pricing note**, and requires an explicit acknowledgement.
- No automatic retries, no model switching after failure, no paid fallback — by design.
- Published list prices are shown as notes only; they are not free-eligibility proof.

## Version 1 — implemented features

1. **Conversational creative agent** (fal Agent SDK) — natural-language prompts, follow-ups, clarifying questions and approvals in one fal conversation.
2. **Studio mode with 16 verified models** — text-to-image, image editing, text-to-video, image-to-video and reference-to-video via fal queue APIs.
3. **Central model registry** — every endpoint and parameter verified against official fal docs; unknown params are rejected, never forwarded.
4. **Async queue pipeline** — `queue.submit → status → result → cancel`; the browser polls every 4s and never blocks on long video jobs.
5. **Live generation cards** — queued/in-progress/completed/failed states, queue position, cancel button, media grid with video player, download, lightbox and "use as reference".
6. **Reference uploads** — images and video uploaded to fal storage (4 MB limit, MIME allowlist) or public https URLs; SSRF-guarded server-side.
7. **Media library** — every generation recorded locally with preview, download, reuse-as-reference and delete. fal CDN URLs may expire; download to keep.
8. **Cost protection** — confirmation gate showing endpoint, allowance status and pricing note before every unverified-free submission.
9. **Conversation history** — local browser history + fal conversation sync/reopen (Agent mode).
10. **Server-side credentials** — `FAL_KEY` never reaches the browser.
11. **fal Create handoff** — open the official fal model page with the prompt copied, then import the downloaded result back into the media library. No API call is made for this path.
12. **Free image generation** — Pollinations Classic adapter (`src/lib/providers/`) with provider switching in Studio mode, explicit provider/model attribution on every card, and byte-level image validation (JPEG/PNG/WebP/GIF signatures) so error responses are never saved as images.

## Version 2 — planned / deferred features

1. **Authentication and accounts** — multi-user identity, ownership and cross-device sync.
2. **Persistent database** — Postgres for conversations, generation records and media metadata (the code is already shaped for it).
3. **Permanent media storage** — copy fal CDN outputs to owned storage before URLs expire.
4. **Custom saved skills** — user-defined reusable recipes.
5. **Audio and 3D generation** — additional modalities through the same Studio pipeline.
6. **Team collaboration** — shared projects, comments, approvals.
7. **Usage/billing dashboard** — real allowance tracking if fal exposes it.
8. **Agent ↔ Studio handoff** — let Agent mode invoke Studio models as tools.

## Limitations and technical notes

- **Agent mode** requires a fal API key with the **AGENT** permission preset; end-to-end agent generation should be verified with such a key.
- **fal.ai account standing** — fal may lock accounts without credits; Studio mode surfaces lock/balance errors clearly and never retries or falls back to paid generation.
- **Pollinations limitations** — keyless and rate-limited (~1 image / 45 s per IP), fixed 768×768 output, occasional upstream 502/503 responses, and no queue/cancel semantics. It is an image provider only, not an agent.
- **No silent provider switching** — the selected provider/model is shown on every generation card; failures are reported, never retried against a different paid service.
- **Local-first persistence** — conversations live in the browser (localStorage) plus fal conversation IDs; media blobs persist in IndexedDB. fal CDN URLs may expire, so downloads are recommended for keepsakes.
- **Security** — `FAL_KEY` is server-only; all fal calls happen in route handlers. Model IDs are restricted to the registry, params are whitelisted per model, media URLs must be public `https://`, uploads are MIME-allowlisted and capped at 4 MB, and errors are normalized so credentials and raw internals are never returned.

## Deployment (Vercel)

1. Push to a reviewer-accessible repo, import into Vercel.
2. Add `FAL_KEY` in project env vars.
3. Node 22.22+; agent routes allow `maxDuration = 300`.
