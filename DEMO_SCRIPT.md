# MuseFlow — 3–5 minute demo recording plan

## 0:00–0:30 — Product introduction

"MuseFlow is a conversational AI creative studio. Instead of asking users to pick a model or learn prompt syntax, it lets them describe a creative outcome and collaborates with them through the fal Agent."

Show the welcome screen, prompt recipes and image/video mode selector.

## 0:30–1:30 — Image generation end to end

1. Start a new creation.
2. Enter: `Create a premium editorial product photograph of a sculptural cobalt-blue glass perfume bottle on a warm travertine surface, soft directional sunlight, luxury art direction.`
3. Show the streamed agent activity and the generated image in the conversation.
4. Open the media preview and demonstrate download.

## 1:30–2:20 — Refine the same artifact

1. Click the refine action on the generated image.
2. Enter: `Make the light warmer and add a subtle reflection, while keeping the bottle shape and composition unchanged.`
3. Explain that the app sends the previous fal artifact ID as a `fal.input_artifact` content part and continues the same conversation.

## 2:20–3:10 — Video generation and references

1. Start another creation and switch to Video mode.
2. Enter a concise text-to-video brief.
3. If time permits, attach a small reference image/video or paste a public reference URL.
4. Show the video player when the task completes.

## 3:10–3:50 — Studio mode and free API (optional)

1. Open the composer settings (sliders icon) and switch to **Studio** mode.
2. Show the provider toggle: **fal.ai** vs **Free API** (Pollinations — no key needed).
3. Pick a model, show the cost-confirmation gate for fal.ai, or generate with Free API to show keyless image generation with provider/model attribution on the card.

## 3:50–4:20 — Agent questions and conversation history

1. Use a prompt that is likely to require a creative choice, such as a brand campaign with unspecified style or aspect ratio.
2. If fal returns pending questions, answer the returned options and resume the response.
3. Show the history list, reopen a conversation and demonstrate fal history sync.

## 4:20–4:40 — Engineering and product decisions

Briefly show the README architecture and Version 1 / Version 2 lists. Explain server-side API key protection, fal storage uploads, streamed snapshots, approval handling and why authentication/database/team features were deferred.

## Recording tips

- Use a real fal API key and test each flow before recording.
- Use one image request and one short video request; video generation may take longer and incur additional charges.
- Do not record the `.env.local` file, API key or account billing details.
- If a task takes longer than the demo, show the running state honestly rather than using a fabricated result.
