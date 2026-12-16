# PolicyPoint AI and Trust Tools

Member D's mergeable module for the PolicyPoint Advisor project: a plan-aware, evidence-grounded assistant with optional Gemini evidence selection, browser voice controls, local OCR, a document consistency report, and repeatable tests.

## Run the standalone module preview

Requirements: Node.js 20.19+ and npm.

```sh
npm install
npm run dev
npm test
npm run build
```

The demo is a lightweight preview of the Member D features. Integration instructions and the API contract are in:

- [AI and document-check contract](./docs/05-ai-and-document-check-contract.md)
- [Integration and test checklist](./docs/06-integration-and-test-checklist.md)

## Privacy and accuracy

- Use only fictional sample customer and policy information.
- Chat questions and calculation values are not persisted by this module.
- Gemini is optional and its API key belongs only on the backend. Gemini chooses evidence identifiers; the application renders answers from supplied evidence instead of displaying model-generated policy claims.
- Without the Gemini key or API, deterministic grounded responses remain available.
- Voice recognition starts only after a user action; voice and transcripts are not recorded or stored by the module.
- OCR is performed in the browser using local assets. Policy documents are not uploaded or persisted. Use fictional sample documents only.
- The Claims Trust Test checks document consistency. It does not determine coverage or claim approval.
- Exact premium amounts must come from the official rate calculation service; the assistant will not guess or interpolate rates.

The bundled products and glossary are copied from the supplied BFSI-02 fictional resource pack. See `src/ai/knowledge-base/`.
