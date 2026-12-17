# Member D: AI and document-check contract

## Scope and trust boundary

- The bundled catalogue and glossary are the supplied fictional Saffron Life sample data; see `src/ai/knowledge-base/`.
- The assistant does not create, estimate, or interpolate policy terms, exclusions, claim outcomes, or premiums. A premium answer is permitted only when an official quote is supplied by the pricing service.
- To expose an exact premium in chat, the calculation result must include a numeric `premium`, `annualPremium`, `monthlyPremium`, `basePremium`, or `totalPremium` and `premiumSource: "premium_rates.csv"` (or Member C's `quoteWeb` `rateSource` provenance object). Without that provenance field the assistant refuses premium requests.
- Gemini is optional. It receives only retrieved project evidence and is instructed to produce a short, plain-language answer with IDs for the evidence it used. The server verifies all cited IDs and rejects empty, oversized, or unsupported numeric answers; invalid responses use the deterministic source summary instead.
- Without `GEMINI_API_KEY`, with no relevant evidence, or when Gemini fails (even after optional backup model retries such as `gemini-3-flash-preview`), the deterministic local assistant remains available. It includes greeting, glossary, official product detail, and allowlisted calculation responses.
- Calculation context is allowlisted to numeric result fields (`hlvCover`/`hlv`, `needsCover`/`needsApproach`, `recommendedRequiredCover`, `existingLifeCover`/`existingCoverage`, `protectionGap`, `needsBreakdown`, `assumptions`, `explanations`, `beforeGap`/`afterGap`) and non-identifying calculation labels. Do not send customer names, contact details, account identifiers, uploaded documents, or other personal data.
- For a personalized recommendation explanation, the recommendation service may provide `recommendationExplanation` (up to 400 characters), `recommendationReasons` (up to five short, deterministic rule explanations), or Member C's `recommendations[]` (`matchReason`, `reasons`, `tradeOffs`) matched by `selectedProductId`. Keep these synthetic and free of identifiers; without these fields the assistant explicitly declines to infer a recommendation reason.
- The sample dataset and all example policy details are fictional. Never test with real policy, Aadhaar, PAN, or other personal documents.

## Chat service

`aiTrustAdapter.askPlanChatbot` keeps the website-facing signature:

```js
await aiTrustAdapter.askPlanChatbot({
  message,
  selectedProductId, // product_id from the official catalogue, or null
  calculationContext, // numeric HLV/Needs/coverage result fields
  explanationMode,
});
```

Successful responses have `{ answer, citations, mode, notice? }`. `mode` is either `grounded-fallback` or `gemini-grounded`. The adapter calls `POST /api/ai/chat`, then falls back locally if that service is unavailable. The grounded knowledge base includes the fictional product catalogue and glossary plus anonymized profile/goal summaries, advisor and slot data, and indexed rate, rider, fund, and mortality-charge facts. Advisor slot data is historical and is never represented as live bookable availability.

Mount the route in the Express API without moving the Gemini secret to the browser:

```js
import { readFile } from 'node:fs/promises';
import { createPlanChatService } from './src/ai/answerEngine.js';
import { createAiChatHandler } from './src/server/aiChatRoute.js';

const knowledgeBase = {
  products: JSON.parse(await readFile(new URL('./src/ai/knowledge-base/products.json', import.meta.url), 'utf8')),
  glossary: await readFile(new URL('./src/ai/knowledge-base/glossary.md', import.meta.url), 'utf8'),
  assistantData: JSON.parse(await readFile(new URL('./src/ai/knowledge-base/assistant-data.json', import.meta.url), 'utf8')),
};
const chatService = createPlanChatService({
  apiKey: process.env.GEMINI_API_KEY ?? '',
  model: process.env.GEMINI_MODEL ?? 'gemini-3.1-flash-lite',
  fallbackModels: ['gemini-3-flash-preview', 'gemini-flash-lite-latest'],
  knowledgeBase,
  onProviderError: (error) => logger.warn({ message: error.message }, 'Gemini evidence selection failed'),
});
app.post('/api/ai/chat', createAiChatHandler({ chatService }));
```

Do not log question contents or calculation values. Configure the API key only in the server environment. If Gemini is disabled, leave the key unset; the deterministic path remains available. When enabled, the question, selected evidence excerpts, and allowlisted calculation values are sent to Google's Gemini API. Do not send real customer or policy information.

## Voice controls

`PlanAwareAssistant` includes browser speech input and output controls. Speech recognition starts only from the user's microphone-button click. Unsupported recognition falls back to typed input. Speech is held only in component state long enough to fill the question box and is not recorded or stored by the application. Browser speech-recognition implementations may process audio according to the browser provider's privacy rules; use text input if that is not acceptable. Text-to-speech can be muted or stopped.

## Claims Trust Test

`aiTrustAdapter.runClaimsTrustCheck` accepts either `{ fields, file, onProgress }` or a `FormData` payload (containing `document` and the nine policy fields, matching Member B's `ClaimsTrustTestPage`). It validates and processes PDF, PNG, and JPEG samples locally in the browser. PDF text extraction and OCR are local; no file bytes are sent to the server. Files are limited to 5 MB (aligned with Member A's `policy-documents-private` bucket limit) and PDFs to 10 pages. OCR uses the local English model.

The report (`src/document/reportBuilder.js`) compares nine fields and returns statuses `"MATCH"`, `"MISMATCH"`, `"NOT FOUND"`, or `"NEEDS MANUAL REVIEW"` (used when OCR confidence is low, an OCR-confusable reading is detected, or an extracted value was found for a blank entered field) with page references, suggested next actions, OCR warnings, and the no-claim-decision disclaimer.

The checker is a consistency aid only. It does not interpret policy validity, coverage entitlement, or claim approval. OCR may be inaccurate; users must verify the original document.
