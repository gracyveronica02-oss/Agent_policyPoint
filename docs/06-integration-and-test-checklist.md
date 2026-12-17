# Integration and repeatable test checklist

## Merge into PolicyPoint Advisor

The reference frontend (`anumalastettyakshaya/PolicyPoint`, `feature/frontend-journey` / `main`) is React 18 + Vite + Tailwind and currently calls `aiTrustAdapter.askPlanChatbot` from `PlanChatbotDrawer` and `aiTrustAdapter.runClaimsTrustCheck(formData)` from `ClaimsTrustTestPage`. Keep those public call shapes; replace `src/services/aiTrustServiceAdapter.js` with this module's implementation (which supports both `{ fields, file, onProgress }` and `FormData` locally without needing a `/api/claims-check/verify` backend route) and resolve its imports when cherry-picking.

Render `PlanAwareAssistant` where `PlanChatbotDrawer` is currently mounted (or keep `PlanChatbotDrawer` wired to the updated `aiTrustAdapter`). Pass `selectedProduct?.productId`, `selectedProduct?.productName`, `calculationResult` (or combined Member C `{ calculation, recommendations }` context), `explanationMode`, `isOpen`, and `onClose` from `JourneyContext`.

On `/claims-check`, `ClaimsTrustChecker` (or Member B's `ClaimsTrustTestPage` calling `aiTrustAdapter.runClaimsTrustCheck(formData)`) runs PDF/image OCR locally in the browser and renders `MATCH`, `MISMATCH`, `NOT FOUND`, and `NEEDS MANUAL REVIEW` rows. If the user opts to save the checked policy record, integrate Member A's `storageService.uploadPrivatePolicyDocument` / `saveDocumentRecordConsent` (`policy-documents-private`, 5 MB limit) behind explicit consent.

Mount the Express route from `src/server/aiChatRoute.js` at `POST /api/ai/chat` (and `GET /api/ai/status`) inside Member A's `server/index.js`. Keep `GEMINI_API_KEY` on the server. The route returns the current frontend contract and falls back without Gemini.

The standalone Vite entry in this repository is a small integration preview, not a replacement for the main PolicyPoint app. Copy only the Member D modules and update project imports when merging.

For the standalone preview, `npm run dev` launches the local Express API and Vite together. Configure `GEMINI_API_KEY` in a local `.env` or deployment server secret; never use a `VITE_*` key. The UI shows whether Gemini is available or the local source-grounded path is active.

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
- [ ] Simulate an assistant-server failure; confirm the local answer uses sample sources and a plain-language notice.
- [ ] Allow microphone access after pressing its button, dictate a sample-only question, edit the transcript, then send it.
- [ ] Deny microphone access or use a browser without recognition; confirm text input still works.
- [ ] Enable spoken replies, confirm a response is read aloud, then test mute and stop controls.
- [ ] Run OCR on a fictional image and a fictional text/scanned PDF; check page numbers, OCR confidence warnings, and extracted fields.
- [ ] Compare `MATCH`, `MISMATCH`, `NOT FOUND`, and `NEEDS MANUAL REVIEW` values; verify next actions and the no-claim-decision disclaimer.
- [ ] Inspect browser network requests to confirm policy files are never uploaded; do not use speech input if the browser's speech-recognition privacy terms are not acceptable.
- [ ] Confirm no conversation, audio, or selected document is written to persistent storage.

## Known limitations

- The bundled OCR is English-only; low-quality scans, handwriting, or non-English text can be inaccurate.
- Voice recognition is provided by the browser and availability varies by browser/platform. The application does not persist audio.
- The chatbot does not replace the official price calculator, insurer policy wording, or a licensed advisor.
