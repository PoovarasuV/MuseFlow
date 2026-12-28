# MuseFlow — AI Creative Studio

A polished, conversational AI creative workspace powered by the **fal Agent SDK**. Users describe a creative goal in natural language, collaborate with the agent, generate images and videos, attach references, answer agent questions and return to previous conversations.

> **Important:** The fal Agent SDK is currently alpha. This project pins the SDK version used in fal's official quickstart: `@fal-ai/client@1.11.0-alpha.4`. The application requires a fal API key with the **AGENT** permission preset. Media generation can incur charges.

## Version 1 — what ships

1. **Conversational creative agent** — natural-language prompts and follow-up turns in the same fal conversation.
2. **Image and video generation** — ask for either or let the agent choose the creative workflow.
3. **Live progress** — server-sent events stream agent snapshots and task state to the chat.
4. **Agent questions and approvals** — render pending questions/options and approval decisions, submit answers with `responses.answer()`, and resume the same response.
5. **Reference uploads** — attach images and videos; files are uploaded to fal storage and referenced in the agent input. Public reference URLs can also be supplied.
6. **Media in the thread** — generated image previews, playable video, lightbox preview, download and refine actions.
7. **Conversation history** — browser-local conversation history plus fal conversation IDs; sync and reopen accessible fal conversations.
8. **Creative prompt recipes** — built-in reusable starting points for product imagery, video, photo editing and campaigns.
9. **Responsive product UI** — desktop/mobile layouts, drag-and-drop upload, loading/error/empty states, cancellation and toasts.
10. **Server-side credentials** — the fal API key is never sent to the browser.

## Version 2 — next priorities

1. **Authentication and user accounts** — multi-user identity, workspace ownership and cross-device sync.
2. **Persistent application database** — store local app metadata, message snapshots and media references in Postgres rather than browser storage.
3. **Custom saved skills** — create, edit, share and invoke user-defined fal skills.
4. **Project memory and collections** — group conversations and assets by brand/client/project.
5. **Audio and 3D generation** — extend the same agent workspace to additional modalities.
6. **Team collaboration** — shared projects, comments, approvals and roles.
7. **Usage and billing controls** — quotas, cost estimates and generation spend reporting.
8. **Advanced model controls** — expose model preferences and generation settings when useful, while keeping automatic agent selection as the default.

## Stack

- Next.js App Router + React + TypeScript
- Bespoke responsive CSS design system
- fal Agent SDK (`@fal-ai/client@1.11.0-alpha.4`)
- Framer Motion and Lucide React
- Browser localStorage for local conversation snapshots
- Next.js route handlers for secure server-side SDK calls and file uploads

## Requirements

- Node.js **22.22 or later** (the official Agent SDK examples specify this minimum)
- npm
- A fal account and API key with **AGENT** permission
- Network access to fal services

## Run locally (macOS)

```bash
# 1. Extract the ZIP and enter the project folder
cd museflow

# 2. Install dependencies
npm install

# 3. Create your local environment file
cp .env.example .env.local

# 4. Edit .env.local and set your fal API key
# FAL_KEY=your_fal_agent_api_key

# 5. Start the development server
npm run dev
```

Open http://localhost:3000.

Useful verification commands:

```bash
npm run typecheck
npm run build
```

## Environment variables

| Variable | Required | Description |
|---|---:|---|
| `FAL_KEY` | Yes | fal API key with the **AGENT** permission preset. Server-only. |

Do not prefix `FAL_KEY` with `NEXT_PUBLIC_`. Never commit `.env.local`.

## fal setup

1. Sign in at [fal Dashboard](https://fal.ai/dashboard/keys).
2. Create a new API key.
3. Select the **AGENT** permission preset (not a browser-exposed key).
4. Copy the key into `.env.local` as `FAL_KEY=...`.
5. Restart `npm run dev` after editing environment variables.
6. Send a short test prompt such as: `Create a cinematic product photograph of a cobalt-blue glass perfume bottle on a warm stone surface.`
7. Test a video request and a follow-up refinement in the same conversation.

Official docs:
- [Agent SDK overview](https://fal.ai/docs/documentation/agent/sdk)
- [Agent SDK quickstart](https://fal.ai/docs/documentation/agent/sdk/quickstart)
- [Client configuration](https://fal.ai/docs/documentation/agent/sdk/configuration)
- [Responses and recovery](https://fal.ai/docs/documentation/agent/sdk/responses)
- [Questions and approvals](https://fal.ai/docs/documentation/agent/sdk/inputs)
- [Media and costs](https://fal.ai/docs/documentation/agent/sdk/media)
- [Conversations and history](https://fal.ai/docs/documentation/agent/sdk/resources)

## How the core flow works

1. The browser sends a prompt, optional reference uploads and optional public URL to `/api/agent/run`.
2. The server creates a fal conversation if this is a new session.
3. The server calls `createFalClient().agent.stream()` and streams complete response snapshots to the browser using SSE.
4. The UI renders assistant text, artifact files, status and any pending input requests.
5. For a clarification or approval, the UI sends the exact returned request IDs and selected option IDs to `/api/agent/answer`.
6. The server calls `agent.responses.answer()` and resumes the same response with `agent.responses.stream()`.
7. Uploaded files are validated server-side and uploaded to fal storage; only their returned URLs are passed into agent input content parts.
8. Browser history keeps a local snapshot for convenience. The fal conversation ID is also saved so the app can sync and reopen conversations available to that fal account.

## API routes

| Route | Method | Purpose |
|---|---|---|
| `/api/agent/run` | POST | Create/reuse a fal conversation and stream a new agent turn |
| `/api/agent/answer` | POST | Submit an answer/approval and stream the resumed response |
| `/api/agent/cancel` | POST | Cancel an active response |
| `/api/agent/conversations` | GET / DELETE | List or delete fal conversations |
| `/api/agent/history?id=...` | GET | Read fal conversation history |
| `/api/upload` | POST | Validate and upload image/video references to fal storage |

## Upload limits and accepted files

- Maximum 4 MB per file (kept below common serverless request-body limits).
- Images: PNG, JPEG, WEBP, GIF.
- Videos: MP4, QuickTime/MOV, WEBM.
- Up to five attachments per prompt.
- Public URLs can be pasted into the Link field. The user must ensure that the URL is publicly accessible to fal's runtime.

## Production deployment (Vercel)

1. Push the project to a public or reviewer-accessible GitHub repository.
2. Import the repository into [Vercel](https://vercel.com/new).
3. In Vercel Project Settings → Environment Variables, add `FAL_KEY` for Production (and Preview if you want previews to generate media).
4. Deploy. Use Node.js 22.22+ in the build/runtime environment.
5. The agent routes are configured for up to 300 seconds because video generation can be long-running. Your hosting plan must support that function duration; otherwise lower `maxDuration` in the route handlers or use a Node host that supports longer requests.
6. Test generation on the deployed URL. Verify the API key is set in the correct Vercel environment.
7. Do not include `.env.local` in the repository.

## Troubleshooting

- **Missing FAL_KEY:** add it to `.env.local` and restart the dev server.
- **Permission denied / 401 / 403:** create a key with the fal **AGENT** permission preset.
- **SDK package mismatch:** do not upgrade the alpha SDK casually; use the pinned version in `package.json` and the version in fal's quickstart.
- **Generation fails:** inspect the returned error, verify the fal account has Agent access/credits, and try a shorter prompt.
- **Upload fails:** check file type/size and ensure your key can upload files.
- **Video is slow:** video generation may take longer than images; keep the tab open while the request is streaming.
- **Conversation not visible after clearing browser data:** use “Sync fal history” to list conversations accessible to the configured fal account.

## Security and production notes

This is an assignment-ready prototype, not a hardened multi-tenant production SaaS. The fal key is server-side and uploads are size/type validated. Before opening the app to untrusted public traffic, add authentication, per-user authorization, rate limits, abuse controls, CSRF/origin policy, durable database storage, audit logging and a user-level spend budget. The localStorage history is specific to the current browser profile.

## License

Created as a hiring-assignment prototype for evaluation. Review fal's terms and the terms of any selected model before production use.
