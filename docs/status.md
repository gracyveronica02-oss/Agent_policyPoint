# PolicyPlan Project Status Tracker

Last verified: 2026-12-17 (Audit against `anumalastettyakshaya/PolicyPoint` and `feature/ai-trust-tools`)

## Cross-Repo Integration Status

| Feature | Owner | Upstream Repo Status (`anumalastettyakshaya/PolicyPoint`) | Member D Branch Status (`feature/ai-trust-tools`) | Notes |
| --- | --- | --- | --- | --- |
| Supabase schema, migrations, Auth, RLS, Storage (`001`, `002`) | Member A | Done (`main`, `feature/backend-database`) | Not duplicated here | `ocrService` aligned to Member A's 5 MB / PDF-PNG-JPEG limit. |
| Assessment, Coverage, Recommendations, Sliders, Booking UI | Member B | Done (`feature/frontend-journey`), Partial (`main` still has older sample pages) | Not duplicated here | `PlanChatbotDrawer` and `ClaimsTrustTestPage` call `aiTrustAdapter`. |
| Official 14 products, 39,588 rates, HLV/Needs/Gap, Matcher, Life Events (`src/engine/*`, `/api/engine/*`) | Member C | Done (`main`, `feature/member-c-engine`) | Not duplicated here | Member D `retriever.js` & `answerEngine.js` now directly parse Member C's `evaluateWeb`, `quoteWeb`, and `simulateWeb` contracts. |
| Plan-aware AI chatbot (Gemini RAG + deterministic fallback + guardrails) | Member D | Not Started (placeholder adapter in `main`) | Done | `src/ai/answerEngine.js`, `src/ai/chatService.js`, `src/ai/retriever.js`, `src/ai/promptTemplates/planChatPrompt.js`, `src/server/aiChatRoute.js`. |
| Beginner & Experienced explanation modes in chatbot | Member D | Partial (`JourneyContext` passes `explanationMode`) | Done | Wired through `aiTrustServiceAdapter`, `answerEngine`, and `planChatPrompt`. |
| Voice input & spoken replies | Member D | Not present in upstream drawer | Done | Implemented in `VoiceAssistantControls.jsx` and `PlanAwareAssistant.jsx`. |
| Claims Trust Test (local browser OCR, 9-field extraction, `MATCH` / `MISMATCH` / `NOT FOUND` / `NEEDS MANUAL REVIEW` report) | Member D | Placeholder in `main`, `FormData` caller in `feature/frontend-journey` | Done | `aiTrustAdapter.runClaimsTrustCheck` accepts both `{ fields, file, onProgress }` and `FormData` locally; `reportBuilder.js` generates full report. |
| Automated AI, Route, Document, and E2E Tests | Member D | Member C engine tests only (`64` tests) | Done (Member D scope) | `tests/aiChatRoute.test.js`, `tests/answerEngine.test.js`, `tests/documentComparator.test.js`, `tests/ai/memberCContract.test.js`, `tests/e2e/claimsAndChatE2E.test.js`. |

## Remaining Cross-Team Merge Steps

1. Merge Member B's `feature/frontend-journey` into `main` (replacing older `Abhaya` placeholder pages on `main` with `JourneyContext`-connected pages).
2. Mount Member D's `POST /api/ai/chat` and `GET /api/ai/status` in `anumalastettyakshaya/PolicyPoint`'s `server/index.js` alongside Member A and Member C's routes.
3. Copy Member D's `src/ai/`, `src/document/`, `src/components/PlanAwareAssistant.jsx`, `src/components/ClaimsTrustChecker.jsx`, `src/components/VoiceAssistantControls.jsx`, `src/services/aiTrustServiceAdapter.js`, `public/tessdata/eng.traineddata.gz`, and `tests/` into `PolicyPoint`, and optionally connect Member A's `storageService.saveDocumentRecordConsent` to an explicit user-consent "Save checked record" button.
4. Run full 4-stage browser E2E verification once A, B, C, and D are merged in the unified `PolicyPoint` repository.
