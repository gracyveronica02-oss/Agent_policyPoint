# Integration and repeatable test checklist

## Merge into PolicyPoint Advisor

The reference frontend is React 18 + Vite + Tailwind and currently calls `aiTrustAdapter.askPlanChatbot` from `PlanChatbotDrawer`. Keep that public call shape; replace the service implementation with this module's `src/services/aiTrustServiceAdapter.js` and resolve its imports when cherry-picking.

Render `PlanAwareAssistant` where `PlanChatbotDrawer` is currently mounted. Pass the selected product ID/name, current calculation result, `isOpen`, and `onClose` from the existing journey context. The component remains self-contained and does not change routes or global state.

Replace the placeholder `/claims-check` page with `ClaimsTrustChecker` or render it inside the existing page shell. Its file handling is browser-local and does not use Member A's storage or upload APIs.

Mount the Express route from `src/server/aiChatRoute.js` at `POST /api/ai/chat`. Keep `GEMINI_API_KEY` on the server. The route returns the current frontend contract and falls back without Gemini.

The standalone Vite entry in this repository is a small integration preview, not a replacement for the main PolicyPoint app. Copy only the Member D modules and update project imports when merging.

## Automated tests

Run:

```sh
npm test
npm run build
```

## Manual checklist

- [ ] Ask a glossary question, and confirm the answer cites the project glossary.
- [ ] Ask about a selected product's benefit/exclusion and verify the cited product ID and text.
- [ ] Ask for a premium without an official quote; confirm the assistant refuses to estimate.
- [ ] Ask whether a claim will be approved; confirm the assistant declines to predict an outcome.
- [ ] Test a question unrelated to supplied sources; confirm an explicit unsupported-answer response.
- [ ] Run without `GEMINI_API_KEY`; confirm deterministic chat still answers.
- [ ] Simulate a Gemini/API failure; confirm fallback mode and visible notice.
- [ ] Allow microphone access after pressing its button, dictate a sample-only question, edit the transcript, then send it.
- [ ] Deny microphone access or use a browser without recognition; confirm text input still works.
- [ ] Enable spoken replies, confirm a response is read aloud, then test mute and stop controls.
- [ ] Run OCR on a fictional image and a fictional text/scanned PDF; check page numbers and extracted fields.
- [ ] Compare matching, mismatching, and missing values; verify next actions and the no-claim-decision disclaimer.
- [ ] Inspect browser network requests to confirm policy files are never uploaded; do not use speech input if the browser's speech-recognition privacy terms are not acceptable.
- [ ] Confirm no conversation, audio, or selected document is written to persistent storage.

## Known limitations

- The bundled OCR is English-only; low-quality scans, handwriting, or non-English text can be inaccurate.
- Voice recognition is provided by the browser and availability varies by browser/platform. The application does not persist audio.
- The chatbot does not replace the official price calculator, insurer policy wording, or a licensed advisor.
