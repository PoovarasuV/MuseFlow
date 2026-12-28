# MuseFlow — Product Engineering Assignment Write-up

## Product thesis

Creative AI tools often make users translate an idea into model names, prompt syntax and disconnected generation steps. MuseFlow starts with the user's goal instead: describe the outcome in natural language, let an agent coordinate the work, and keep the creative iteration in one conversation.

## User problems prioritised

1. **Getting started is intimidating.** Users may not know which model, prompt structure or settings to choose. MuseFlow uses a conversational agent and prompt recipes so the first interaction is approachable.
2. **Creative iteration loses context.** Users should not have to restate the original brief every time they refine a result. MuseFlow reuses the same fal conversation for follow-up instructions.
3. **Generation feels opaque.** Long-running image/video work needs clear feedback. MuseFlow streams agent snapshots and presents working, completed and failed states.
4. **The agent may need clarification.** Rather than failing on ambiguity, the product renders fal pending questions and approval requests as interactive controls, then resumes the same response.
5. **Users need to bring their own material.** MuseFlow supports reference images/videos and public URLs, and keeps generated media in the conversation with preview and download actions.

## Version 1 shipped

- Conversational fal Agent SDK integration with streamed progress.
- Image/video creative requests with automatic agent orchestration and simple output-mode preference.
- Same-conversation follow-up refinement.
- Agent clarification and approval UI wired to `responses.answer()` and response streaming.
- Image/video uploads to fal storage with file type and size validation.
- URL references, media cards, video playback, lightbox preview and downloads.
- Browser-local conversation snapshots plus fal conversation sync, history retrieval and deletion.
- Prompt recipe shortcuts, responsive layout, drag-and-drop, error states and cancellation.
- Server-side API key handling.
- **Studio mode:** a direct fal queue pipeline with a central registry of 16 verified models (text-to-image, image edit, text-to-video, image-to-video, reference-to-video), per-model parameter validation, async submit/poll/cancel, live generation cards and a local media library.
- **Free image API:** a keyless Pollinations Classic adapter with provider switching, explicit provider/model attribution, and byte-level image validation so error responses are never stored as media.
- **Cost protection:** a confirmation gate shows endpoint, allowance status and pricing notes before every Studio submission; no automatic retries, model switching or paid fallback.

## Version 2 — intentionally deferred

1. **Authentication and user accounts:** essential for a public multi-user product, but not needed to validate the core creative loop.
2. **Database-backed persistence:** browser history and fal conversation IDs are enough for a prototype; Postgres is the next step for cross-device reliability.
3. **Custom saved skills:** reusable recipes are present as starter prompts; user-authored skill management can follow once usage patterns are known.
4. **Project memory, collections and collaboration:** valuable for agencies and teams, but broader than the first end-to-end flow.
5. **Audio and 3D generation:** expand modalities after image/video usability is proven.
6. **Billing, spend controls and advanced model preferences:** important before public scale; the first release keeps model choice simple and delegates orchestration to the agent.

## Product and engineering trade-offs

I chose to make the core path real before adding a wide feature surface. The fal Agent SDK is used for orchestration, conversation continuity, streamed snapshots, pending inputs, approvals and artifacts. A server-side Next.js layer protects credentials. Uploads are sent to fal storage so reference URLs are usable by the agent. The UI does not fabricate task progress: it renders actual streamed response snapshots and uses a lightweight working indicator while a response is active.

For this assignment prototype, localStorage stores the UI transcript and the fal conversation ID; fal remains the source for remote conversation history. This avoids building a full authentication/database layer in the limited scope, while making the trade-off explicit.

## What I learned / what I would validate next

The key product lesson is that an AI creative agent is more than a prompt box connected to a model. The experience depends on conversation continuity, clear handling of pauses and approvals, useful progress feedback, and a smooth way to reuse media. Next I would test first-time task completion with users, measure where they need clarification, compare image/video generation costs and latency, and decide which creative skills deserve first-class templates.
