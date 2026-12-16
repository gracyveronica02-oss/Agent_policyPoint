# Member D: AI and document-check contract

## Scope and trust boundary

- The bundled catalogue and glossary are the supplied fictional Saffron Life sample data; see `src/ai/knowledge-base/`.
- The assistant does not create, estimate, or interpolate policy terms, exclusions, claim outcomes, or premiums. A premium answer is permitted only when an official quote is supplied by the pricing service.
- To expose an exact premium in chat, the calculation result must include a numeric `premium`, `annualPremium`, or `monthlyPremium` and `premiumSource: "premium_rates.csv"`. Without that provenance field the assistant refuses premium requests.
- Gemini is optional. Its server-side request may only select IDs from the evidence retrieved by this module. The displayed answer is assembled from those verified evidence snippets; model-generated free text is never shown.
- Without `GEMINI_API_KEY`, with no relevant evidence, or when Gemini fails, the same deterministic local answer flow remains available.
- Calculation context is allowlisted to numeric result fields and a small set of non-identifying calculation labels. Do not send customer names, contact details, account identifiers, uploaded documents, or other personal data.
- For a personalized recommendation explanation, the recommendation service may provide `recommendationExplanation` (up to 300 characters) or `recommendationReasons` (up to five short, deterministic rule explanations). Keep these synthetic and free of identifiers; without these fields the assistant explicitly declines to infer a recommendation reason.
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

Successful responses have `{ answer, citations, mode, notice? }`. `mode` is either `grounded-fallback` or `gemini-evidence-selection`. The adapter calls `POST /api/ai/chat` when `VITE_API_BASE_URL` is configured, then falls back locally if that service is unavailable.

Mount the route in the Express API without moving the Gemini secret to the browser:

```js
import { readFile } from 'node:fs/promises';
import { createPlanChatService } from './src/ai/answerEngine.js';
import { createAiChatHandler } from './src/server/aiChatRoute.js';

const knowledgeBase = {
  products: JSON.parse(await readFile(new URL('./src/ai/knowledge-base/products.json', import.meta.url), 'utf8')),
  glossary: await readFile(new URL('./src/ai/knowledge-base/glossary.md', import.meta.url), 'utf8'),
};
const chatService = createPlanChatService({
  apiKey: process.env.GEMINI_API_KEY ?? '',
  model: process.env.GEMINI_MODEL ?? 'gemini-2.5-flash',
  knowledgeBase,
  onProviderError: (error) => logger.warn({ message: error.message }, 'Gemini evidence selection failed'),
});
app.post('/api/ai/chat', createAiChatHandler({ chatService }));
```

Do not log question contents or calculation values. Configure the API key only in the server environment. If Gemini is disabled, leave the key unset; the deterministic path remains available.

## Voice controls

`PlanAwareAssistant` includes browser speech input and output controls. Speech recognition starts only from the user's microphone-button click. Unsupported recognition falls back to typed input. Speech is held only in component state long enough to fill the question box and is not recorded or stored by the application. Browser speech-recognition implementations may process audio according to the browser provider's privacy rules; use text input if that is not acceptable. Text-to-speech can be muted or stopped.

## Claims Trust Test

`aiTrustAdapter.runClaimsTrustCheck({ fields, file, onProgress })` validates and processes PDF, PNG, and JPEG samples in the browser. PDF text extraction and OCR are local; no file bytes are sent to the server. Files are limited to 10 MB and PDFs to 10 pages. OCR uses the local English model. The report compares nine fields and returns matching, mismatching, and missing rows with page references where available.

The checker is a consistency aid only. It does not interpret policy validity, coverage entitlement, or claim approval. OCR may be inaccurate; users must verify the original document.
