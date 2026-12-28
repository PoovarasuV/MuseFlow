# MuseFlow — AI Creative Studio

MuseFlow is a conversational AI creative workspace for image and video generation. Users describe a creative outcome in natural language and iterate in a single conversation, powered by the official **fal Agent SDK** and a curated registry of fal.ai generation models — plus a keyless free image provider (Pollinations) for zero-setup text-to-image, and **CLōD** for dedicated video generation.

## Problem statement

Creative AI tools often force users to translate an idea into model names, prompt syntax and disconnected generation steps. MuseFlow starts with the user's goal instead: describe the outcome, let an agent coordinate the work, and keep the creative iteration in one conversation — with transparent model choice, cost controls and media management built in.

## Application Screenshots

### MuseFlow Dashboard

![MuseFlow Dashboard](screenshots/dashboard.png)

### Prompting & Creative Generation

![Prompting & Creative Generation](screenshots/prompt.png)

### AI Response & Generated Results

![AI Response & Generated Results](screenshots/response.png)

### Media Library

![Media Library](screenshots/media.png)

### Creative Generation

![Prompting & Creative Generation](screenshots/prompt1.png)

### AI Response

![AI Response & Generated Results](screenshots/response1.png)


## Key features

- **Conversational creative agent** — powered by the official fal Agent SDK: natural-language prompts, follow-ups, clarifying questions and approvals in one conversation.
- **Studio mode** — direct image and video generation: pick a model, set parameters, queue a generation, and watch it complete in the thread.
- **fal.ai integration** — 16 verified generation models across text-to-image, image editing, text-to-video, image-to-video and reference-to-video.
- **Pollinations AI** — free, keyless image generation (text-to-image only; an image provider, not a conversational agent).
- **CLōD integration** — dedicated video generation supporting text-to-video and image-to-video across 12 curated models.
- **Media library** — generated assets with video/image previews, downloads and reuse-as-reference.
- **Asynchronous generation tracking** — queued/in-progress/completed/failed states with status updates and cancellation.
- **Secure server-side credentials** — provider API keys never reach the browser; a cost confirmation gate precedes every paid submission.

## How MuseFlow works

MuseFlow offers three generation paths that share one chat:

- **Agent mode** — a conversational creative workflow powered by the official fal Agent SDK. It plans, asks questions and generates iteratively within a single fal conversation. Requires a fal API key created with the **AGENT** permission preset.
- **Studio mode** — direct generation through fal.ai (16 verified models) and Pollinations AI (free image generation). Pollinations is an image-generation provider only — it accepts a prompt and returns one image; it is not a conversational agent.
- **CLōD** — a dedicated video-generation provider supporting text-to-video and image-to-video, with asynchronous job tracking.

The provider is always explicit — every generated card shows its provider and model, and the app never silently switches providers or upgrades to paid generation.

## Technology stack

- Next.js 15 App Router + React 19 + TypeScript
- `@fal-ai/client@1.11.0-alpha.4` — fal Agent SDK, queue and storage APIs
- CLōD REST API (`api.clod.io/v1`) — video generation jobs
- Pollinations Classic API — keyless image generation
- Bespoke responsive CSS design system (dark theme)
- Framer Motion, Lucide React
- localStorage for conversation + generation history (browser-local, not cloud)
- IndexedDB for media blobs and imported/generated assets

## Architecture overview

```
MuseFlow/
│
├── src/
│   │
│   ├── app/
│   │   ├── api/
│   │   │   ├── models/route.ts              # model catalog (fal + CLōD)
│   │   │   ├── generate/route.ts            # fal queue submit
│   │   │   ├── generation/[requestId]/      # fal status poll + cancel
│   │   │   ├── upload/route.ts              # reference media → fal storage
│   │   │   ├── free-generate/route.ts       # Pollinations text-to-image
│   │   │   ├── clod/videos/route.ts         # CLōD video submit
│   │   │   ├── clod/videos/[id]/route.ts    # CLōD status poll
│   │   │   ├── clod/videos/[id]/cancel/     # CLōD cancel
│   │   │   ├── clod/videos/[id]/content/    # CLōD video retrieval
│   │   │   ├── clod/videos/estimate/        # CLōD cost estimate
│   │   │   └── agent/                       # Agent SDK run/answer/cancel/history
│   │   ├── layout.tsx
│   │   └── page.tsx                         # chat UI, Studio mode, media library
│   └── lib/
│       ├── fal/                             # fal client, models, queue, validation
│       ├── providers/
│       │   ├── types.ts                     # shared provider types
│       │   ├── pollinations.ts              # Pollinations adapter
│       │   └── clod.ts                      # CLōD adapter + video model catalog
│       ├── fal.ts
│       └── media-db.ts                      # IndexedDB media persistence
│
├── scripts/                                 # mocked unit tests (no credits used)
├── screenshots/
├── public/
├── .env.example
├── package.json
├── tsconfig.json
├── next.config.ts
└── README.md
```

## Installation and setup

**Prerequisites:** Node.js **≥ 22.22**, npm, and API keys for the providers you want to use (fal key required for Agent mode and fal.ai Studio models; `CLOD_API_KEY` for CLōD video; neither needed for the Free API).

```bash
git clone MuseFlow
cd museflow
npm install
cp .env.example .env.local
npm run dev                  # http://localhost:3000
```

Then open `.env.local` and set your keys. **Never commit `.env.local`** — it is gitignored.

- **Agent mode** requires a fal key created with the **AGENT** permission preset (`fal.ai/dashboard/keys`).
- **Studio mode (fal.ai)** works with standard model API permissions.
- **CLōD** requires `CLOD_API_KEY` from `app.clod.io`.
- **Free API (Pollinations)** needs no key at all — it works even without any credentials.

Verification:

```bash
npm run typecheck   # tsc --noEmit
npm run test        # mocked unit tests, no fal calls, no credits used
npm run build
```

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `FAL_KEY` | For Agent/fal.ai modes | fal API key. Server-only. |
| `CLOD_API_KEY` | For CLōD video | CLōD API key. Server-only. |

Both are **server-side credentials**: they are read only in API route handlers, must never be exposed in frontend code, and must never be prefixed with `NEXT_PUBLIC_` or committed to GitHub.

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
| `/api/clod/videos` | POST | Submit CLōD video generation |
| `/api/clod/videos/[id]` | GET | Check CLōD generation status |
| `/api/clod/videos/[id]/cancel` | POST | Cancel a queued CLōD generation |
| `/api/clod/videos/[id]/content` | GET | Retrieve the generated video |
| `/api/clod/videos/estimate` | GET | Retrieve CLōD cost estimates |

## Free allowance & cost protection

- The fal dashboard shows promotional free allowances, but **the API does not expose remaining quota**, and dashboard listings do not prove API eligibility. Paid or unverified submissions are gated behind a confirmation modal showing the endpoint, allowance status and pricing note.
- CLōD advertises a free daily video allowance, but **this has not been verified for our account** — generation requires sufficient account balance or an applicable provider allowance.
- No automatic retries, no model switching after failure, no paid fallback — by design.

## Version 1 — implemented features

1. **Conversational creative agent** (fal Agent SDK) — natural-language prompts, follow-ups, clarifying questions and approvals in one fal conversation.
2. **Studio mode with 16 verified fal models** — text-to-image, image editing, text-to-video, image-to-video and reference-to-video via fal queue APIs.
3. **CLōD video generation** — 12 curated video models with text-to-video and image-to-video, asynchronous job tracking, video preview and download, media library persistence, cost estimation and normalized error handling.
4. **Pollinations free image generation** — keyless text-to-image with byte-level image validation.
5. **Central model registries** — fal endpoints/parameters verified against official docs; CLōD models verified against the official catalog; unknown params are rejected, never forwarded.
6. **Async generation pipeline** — submit → status → result → cancel for both fal and CLōD; the browser polls and never blocks on long video jobs.
7. **Live generation cards** — queued/in-progress/completed/failed states, queue position, cancel button, media grid with video player, download, lightbox and "use as reference".
8. **Reference uploads** — images and video uploaded to fal storage or supplied as public https URLs / data URIs; SSRF-guarded server-side.
9. **Media library** — every generation recorded locally with preview, download, reuse-as-reference and delete. Provider CDN URLs may expire; CLōD videos are persisted to IndexedDB via an authenticated retrieval route.
10. **Cost protection** — confirmation gate before every unverified-free submission; CLōD cost estimates available before generating.
11. **Conversation history** — local browser history + fal conversation sync/reopen (Agent mode).
12. **Server-side credentials** — `FAL_KEY` and `CLOD_API_KEY` never reach the browser.
13. **fal Create handoff** — open the official fal model page with the prompt copied, then import the downloaded result back into the media library. No API call is made for this path.

## Version 2 — planned / deferred features

1. **Authentication and accounts** — multi-user identity, ownership and cross-device sync.
2. **Persistent database** — Postgres for conversations, generation records and media metadata (the code is already shaped for it).
3. **Permanent media storage** — copy fal CDN outputs to owned storage before URLs expire.
4. **Custom saved skills** — user-defined reusable recipes.
5. **Audio and 3D generation** — additional modalities through the same Studio pipeline.
6. **Team collaboration** — shared projects, comments, approvals.
7. **Usage/billing dashboard** — real allowance tracking if fal exposes it.
8. **Agent ↔ Studio handoff** — let Agent mode invoke Studio models as tools.

## Limitations & Technical Notes

- **fal.ai:** Account balance or restrictions may affect generation availability.
- **CLōD:** Integration and automated tests are complete; live video generation requires sufficient account balance and is not yet verified.
- **Pollinations:** Free, keyless image generation with rate limits and a fixed 768×768 output.
- **Provider control:** No automatic provider switching, retries or paid fallback.
- **Storage:** Conversations and media are stored locally using localStorage and IndexedDB. External media URLs may expire.
- **Security:** API keys remain server-side, with validated inputs, restricted model parameters and protected error handling.


