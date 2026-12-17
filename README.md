# PolicyPoint AI and Trust Tools

Member D's mergeable module for PolicyPoint Advisor: a plan-aware assistant with useful local sample-data answers, optional plain-language Gemini responses, browser voice controls, local OCR, document consistency reports, and repeatable tests.

## Run the standalone module preview

Requirements: Node.js 20.19+ and npm.

```powershell
npm install
Copy-Item .env.example .env
# Optional: add a Gemini API key to GEMINI_API_KEY in .env (server only).
npm run dev
npm test
npm run build
```

`npm run dev` starts the Vite website and its local API together. The local assistant answers from the bundled sample sources without any API key. If you later add a valid `GEMINI_API_KEY`, Gemini can rephrase retrieved facts in simpler language; it still cannot provide unsupported policy claims. Keep the key in `.env` or the deployment's server secrets—never in a `VITE_*` setting or browser code.

To enable Gemini later, create a key in [Google AI Studio](https://aistudio.google.com/apikey), add it to the local ignored `.env` file, then restart `npm run dev`. Do not send the key in chat or commit it.

The demo is a lightweight preview of the Member D features. Integration instructions and the API contract are in:

- [AI and document-check contract](./docs/05-ai-and-document-check-contract.md)
- [Integration and test checklist](./docs/06-integration-and-test-checklist.md)

## Privacy and accuracy

- Use only fictional sample customer and policy information.
- Chat questions and calculation values are not persisted by this module.
- Gemini is optional and its API key belongs only on the backend. Gemini writes brief plain-language responses from retrieved evidence; unsupported answers, new numeric claims, or invalid results fall back to source-grounded summaries.
- Without the Gemini key, the deterministic assistant can answer from the supplied 14-product catalogue, glossary, and indexed synthetic sample data: advisor specialties, consultation-slot snapshot, customer-goal/profile aggregates, anonymized profiles queried by sample ID, premium-rate-table coverage, riders, ULIP funds, and mortality-charge rows. It asks for clarification or says when the sample does not contain an answer instead of guessing.
- If Gemini is enabled, the chat question and limited allowlisted calculation values are sent to Google's Gemini API along with retrieved fictional/project source excerpts. Do not enter real personal, financial, or policy details.
- Voice recognition starts only after a user action; voice and transcripts are not recorded or stored by the module.
- OCR is performed in the browser using local assets. Policy documents are not uploaded or persisted. Use fictional sample documents only.
- The Claims Trust Test checks document consistency. It does not determine coverage or claim approval.
- Exact premium amounts still require a matching quote from the official rate calculation service; the assistant will not guess or interpolate rates. The sample consultation slots are historical fixture data, not live availability or a booking confirmation.

The bundled products, glossary, and anonymized sample-data index are derived from the supplied BFSI-02 fictional resource pack. See `src/ai/knowledge-base/`.
