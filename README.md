# MuseFlow — AI Creative Studio

A conversational AI creative workspace powered by **fal.ai**. Two engines share one chat:

- **Agent mode** — the fal Agent SDK (`@fal-ai/client` alpha) plans, asks questions, and generates conversationally.
- **Studio mode** — a direct model pipeline: pick a verified fal endpoint, set parameters, queue a generation, and watch it complete in the thread.

> **Cost safety:** MuseFlow never retries failed requests, never switches models after a failure, and never substitutes a paid fallback. Every Studio generation shows the endpoint and billing status and requires explicit confirmation because fal free-allowance eligibility cannot be verified through the API.

## Version 1 — what ships

1. **Conversational creative agent** (fal Agent SDK) — natural-language prompts, follow-ups, clarifying questions and approvals in one fal conversation.
2. **Studio mode with 16 verified models** — text-to-image, image editing, text-to-video, image-to-video and reference-to-video via fal queue APIs.
3. **Central model registry** (`src/lib/fal/models.ts`) — every endpoint and parameter verified against official fal docs; unknown params are rejected, never forwarded.
4. **Async queue pipeline** — `queue.submit → status → result → cancel`; the browser polls every 4s and never blocks on long video jobs.
5. **Live generation cards** — queued/in-progress/completed/failed states, queue position, cancel button, media grid with video player, download, lightbox and "use as reference".
6. **Reference uploads** — images and video uploaded to fal storage (4 MB limit, MIME allowlist) or public https URLs; SSRF-guarded server-side.
7. **Media library** — every generation recorded locally with preview, download, reuse-as-reference and delete. fal CDN URLs may expire; download to keep.
8. **Cost protection** — confirmation gate showing endpoint, allowance status and pricing note before every unverified-free submission.
9. **Conversation history** — local browser history + fal conversation sync/reopen (Agent mode).
10. **Server-side credentials** — `FAL_KEY` never reaches the browser.
11. **fal Create handoff** — when the API account is restricted, Studio mode can open the official fal model page in a new tab (prompt copied to clipboard), and the user downloads the result and imports it back: PNG/JPG/WEBP/GIF/MP4/MOV/WEBM, persisted in IndexedDB, shown as a completed media card, added to the media library with preview/download/reuse/delete. No API call is made for this path.

## Version 2 — next priorities

1. **Authentication and accounts** — multi-user identity, ownership and cross-device sync.
2. **Persistent database** — Postgres for conversations, generation records and media metadata (the code is already shaped for it).
3. **Permanent media storage** — copy fal CDN outputs to owned storage before URLs expire.
4. **Custom saved skills** — user-defined reusable recipes.
5. **Audio and 3D generation** — additional modalities through the same Studio pipeline.
6. **Team collaboration** — shared projects, comments, approvals.
7. **Usage/billing dashboard** — real allowance tracking if fal exposes it.
8. **Agent ↔ Studio handoff** — let the Agent mode invoke Studio models as tools.

## Stack

- Next.js 15 App Router + React 19 + TypeScript
- Bespoke responsive CSS design system (dark theme)
- `@fal-ai/client@1.11.0-alpha.4` — Agent SDK **and** queue/storage APIs
- Framer Motion, Lucide React
- localStorage for conversation + generation history (browser-local, not cloud)

## Requirements

- Node.js **22.22+**, npm
- A fal API key. For **Agent mode** it needs the **AGENT** permission preset; for **Studio mode** standard model API permissions. Note: fal may lock accounts without credits — Studio mode surfaces lock/balance errors clearly and never retries.

## Run locally

```bash
cd museflow
npm install
cp .env.example .env.local   # then set FAL_KEY
npm run dev                  # http://localhost:3000
```

Verification:

```bash
npm run typecheck   # tsc --noEmit
npm run test        # mocked unit tests, no fal calls, no credits used
npm run build
```

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `FAL_KEY` | Yes | fal API key. Server-only. Never prefix with `NEXT_PUBLIC_`. |

## Architecture

```
src/lib/fal/
  client.ts       server-only fal client (queue + storage + agent)
  models.ts       central registry: 16 models, verified endpoints & params, allowance status
  validation.ts   request parsing, param/media validation, SSRF guard
  queue.ts        submit/status/result/cancel wrappers (no retries)
  generation.ts   fal input builder + output normalizer
  errors.ts       fal error → safe user-facing messages
src/lib/fal.ts    Agent SDK client (optional, isolated)
src/app/api/
  models/                 GET  model catalog for the selector
  generate/               POST validate + submit to fal queue
  generation/[requestId]/ GET  poll status/result · POST .../cancel
  upload/                 POST validate + upload reference media to fal storage
  agent/*                 Agent SDK routes (run, answer, cancel, conversations, history)
```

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

> Naming note: the brief's "MiniMax H3 Max" / "H3 Max Turbo" map to fal's **MiniMax H3** endpoints (`minimax/h3/*`). "Krea 3" is `krea/v3/*`.

## Free allowance & cost protection

- The fal dashboard shows promotional free allowances, but **the API does not expose remaining quota**, and dashboard listings do not prove API eligibility. Every model is therefore marked `apiVerified: false` and labeled *"Free allowance availability not verified"* in the UI.
- Before any Studio submission, a confirmation modal shows the **endpoint**, **allowance status** and **pricing note**, and requires an explicit acknowledgement.
- No automatic retries, no model switching after failure, no paid fallback — by design.
- Published list prices are shown as notes only; they are not free-eligibility proof.

## API routes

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

## Security

- `FAL_KEY` is server-only; all fal calls happen in route handlers.
- Model IDs are restricted to the registry — endpoint URLs can never come from user input.
- Params are whitelisted per model; unknown keys are dropped, enums/ranges enforced.
- Media URLs must be public `https://` (no credentials, no private hosts, no non-default ports).
- Uploads: MIME allowlist + 4 MB cap.
- Errors are normalized; credentials and raw internals are never returned.

## Current implementation status

- ✅ Agent mode end-to-end (requires AGENT-preset key + account in good standing)
- ✅ Studio mode: registry, validation, queue submit/poll/cancel, generation cards, media library, cost gate
- ✅ 39 mocked unit tests (`npm run test`) — no fal calls
- ⚠️ **Not yet verified with a real generation** — awaiting your approval for one controlled test
- ⚠️ fal account must have AGENT preset (Agent mode) and usable credits/free eligibility (Studio mode)

## Deployment (Vercel)

1. Push to a reviewer-accessible repo, import into Vercel.
2. Add `FAL_KEY` in project env vars.
3. Node 22.22+; agent routes allow `maxDuration = 300`.

## License

Hiring-assignment prototype. Review fal's terms before production use.
