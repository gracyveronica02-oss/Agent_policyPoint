import { retrieveEvidence, sanitizeCalculationContext } from './retriever.js';

const CLAIMS_OUTCOME_PATTERN = /\b(will\s+(?:my|the)\s+claim|is\s+my\s+claim|claim\s+(?:be\s+)?(?:approved|accepted|paid|settled|rejected)|(?:guarantee|guaranteed)\s+(?:a\s+)?claim|will\s+(?:the\s+)?insurer\s+pay)\b/i;
const PREMIUM_PATTERN = /\b(?:premium\s+(?:amount|cost|quote|rate)|how\s+much\s+(?:is|will|do)\s+(?:the\s+)?premium|(?:monthly|annual|modal)\s+premium|what(?:'s| is)\s+(?:my|the)\s+premium|my\s+premium|what\s+premium\s+will\s+i\s+pay)\b/i;
const PERSONAL_CALCULATION_PATTERN = /\b(my|our|personalized|protection\s+gap)\b/i;
const CALCULATION_QUERY_PATTERN = /\b(calculation|calculated)\b/i;
const DEFINITION_PATTERN = /\b(define|meaning|explain|what\s+is)\b/i;
const PERSONAL_RECOMMENDATION_PATTERN = /\b(?:why\s+(?:was\s+)?(?:this|my)\s+(?:plan|product|recommendation)|reason\s+for\s+(?:this|my)\s+recommendation|why\s+(?:was\s+)?(?:it|this)\s+recommended)\b/i;

export function answerFromEvidence({
  message,
  selectedProductId,
  calculationContext,
  knowledgeBase,
  evidenceIds,
}) {
  const question = String(message ?? '').trim();
  if (!question) {
    return {
      answer: 'Ask about a catalogue product, a glossary term, or a provided coverage calculation.',
      citations: [],
    };
  }

  if (CLAIMS_OUTCOME_PATTERN.test(question)) {
    return {
      answer: 'I can’t determine or guarantee claim approval, settlement, or payout outcomes. This sample catalogue does not establish a real claim decision. Please verify policy terms with the insurer or a licensed advisor.',
      citations: [],
    };
  }

  const context = calculationContext && typeof calculationContext === 'object'
    ? calculationContext
    : null;
  const hasProvidedPremium = context?.premiumSource === 'premium_rates.csv' && (
    (typeof context.premium === 'number' && Number.isFinite(context.premium))
    || (typeof context.annualPremium === 'number' && Number.isFinite(context.annualPremium))
    || (typeof context.monthlyPremium === 'number' && Number.isFinite(context.monthlyPremium))
  );
  if (PREMIUM_PATTERN.test(question)) {
    const requestedPremium = /\bmonthly\b/i.test(question)
      ? ['monthlyPremium', 'Monthly']
      : /\bannual\b/i.test(question)
        ? ['annualPremium', 'Annual']
        : context?.premium != null
          ? ['premium', 'Selected']
          : context?.annualPremium != null
            ? ['annualPremium', 'Annual']
            : ['monthlyPremium', 'Monthly'];
    const amount = context?.[requestedPremium[0]];
    if (hasProvidedPremium && typeof amount === 'number' && Number.isFinite(amount)) {
      return {
        answer: `${requestedPremium[1]} premium from the official rate-table quote: ${new Intl.NumberFormat('en-IN', {
          style: 'currency',
          currency: 'INR',
          maximumFractionDigits: 2,
        }).format(amount)}.`,
        citations: ['Official premium-rate table (premium_rates.csv)'],
      };
    }
    return {
      answer: 'I can’t quote or estimate a premium from the product description. Premiums must come from an exact match in the official rate table for the product and rating inputs; use the product comparison/pricing service for a quote.',
      citations: ['Official premium-rate table is required for a quote'],
    };
  }

  const hasRecommendationContext = Boolean(
    context?.recommendationExplanation
    || (Array.isArray(context?.recommendationReasons) && context.recommendationReasons.length),
  );
  if (PERSONAL_RECOMMENDATION_PATTERN.test(question) && !hasRecommendationContext) {
    return {
      answer: 'The rule-based recommendation explanation is not included in the current chat context. I won’t infer why a plan was selected; connect the recommendation service’s explanation to this assistant.',
      citations: [],
    };
  }

  const productContext = selectedProductId
    ? knowledgeBase?.products?.some((product) => product.product_id === selectedProductId)
    : knowledgeBase?.products?.some((product) => (
      question.toLowerCase().includes(String(product.product_name).toLowerCase())
      || question.toLowerCase().includes(String(product.product_id).toLowerCase())
    ));
  if (!productContext && /\b(exclusion|exclusions|key\s+features|death\s+benefit|maturity\s+benefit|eligibility)\b/i.test(question)) {
    return {
      answer: 'Select a product or name its product ID to get product-specific benefits, exclusions, or eligibility details. I won’t combine terms from different plans.',
      citations: [],
    };
  }

  const asksForPersonalResult = PERSONAL_CALCULATION_PATTERN.test(question)
    || (CALCULATION_QUERY_PATTERN.test(question) && !DEFINITION_PATTERN.test(question));
  if (asksForPersonalResult && !context) {
    return {
      answer: 'There is no calculation result in this chat context yet. Complete the coverage assessment to receive an explanation based on its HLV and Needs Approach results.',
      citations: [],
    };
  }

  const retrieved = retrieveEvidence({
    question,
    selectedProductId,
    calculationContext,
    knowledgeBase,
  });
  const allowedIds = evidenceIds ? new Set(evidenceIds) : null;
  const evidence = allowedIds
    ? retrieved.filter((item) => allowedIds.has(item.id))
    : retrieved;

  if (evidence.length === 0) {
    return {
      answer: 'I can’t verify that from the provided product catalogue, glossary, or calculation result. I won’t infer policy terms, exclusions, returns, premiums, or claim outcomes that are not in those sources.',
      citations: [],
    };
  }

  const facts = evidence.slice(0, 4).map((item) => item.text);
  return {
    answer: `${facts.join('\n')}\n\nThis explanation is limited to the supplied sample data; confirm policy wording with the insurer or an advisor.`,
    citations: [...new Set(evidence.slice(0, 4).map((item) => item.source))],
  };
}

export function createPlanChatService({
  apiKey = '',
  model = 'gemini-2.5-flash',
  fetchImpl = globalThis.fetch,
  knowledgeBase,
  onProviderError = () => {},
} = {}) {
  return {
    async askPlanChatbot(input) {
      const message = String(input?.message ?? '').trim();
      if (!message || message.length > 1000) {
        const error = new Error('Message must be between 1 and 1000 characters.');
        error.status = 400;
        throw error;
      }

      const base = {
        message,
        selectedProductId: input.selectedProductId ?? null,
        calculationContext: sanitizeCalculationContext(input.calculationContext),
        knowledgeBase,
      };
      const fallback = answerFromEvidence(base);
      const fallbackResponse = (notice) => ({
        ...fallback,
        mode: 'grounded-fallback',
        ...(notice ? { notice } : {}),
      });

      if (!apiKey || typeof fetchImpl !== 'function') {
        return fallbackResponse('Gemini is not configured; answered using deterministic project data.');
      }

      const candidates = retrieveEvidence({
        question: message,
        selectedProductId: base.selectedProductId,
        calculationContext: base.calculationContext,
        knowledgeBase: base.knowledgeBase,
        limit: 8,
      });
      if (candidates.length === 0) return fallbackResponse();

      try {
        const response = await fetchImpl(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            body: JSON.stringify({
              systemInstruction: {
                parts: [{
                  text: 'Select only relevant evidence IDs for answering the user. Return JSON only: {"evidenceIds":["..."]}. Do not write an answer or add facts. If none are relevant, return {"evidenceIds":[]}.',
                }],
              },
              contents: [{
                role: 'user',
                parts: [{
                  text: JSON.stringify({
                    question: message,
                    evidence: candidates.map(({ id, source, text }) => ({ id, source, text })),
                  }),
                }],
              }],
              generationConfig: { responseMimeType: 'application/json', temperature: 0 },
            }),
            signal: AbortSignal.timeout(8000),
          },
        );
        if (!response.ok) throw new Error(`Gemini returned HTTP ${response.status}.`);
        const payload = await response.json();
        const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
        const selection = JSON.parse(text);
        const validIds = new Set(candidates.map((item) => item.id));
        const selectedIds = Array.isArray(selection?.evidenceIds)
          ? [...new Set(selection.evidenceIds.filter((id) => validIds.has(id)))]
          : [];
        if (selectedIds.length === 0) return fallbackResponse();

        return {
          ...answerFromEvidence({ ...base, evidenceIds: selectedIds }),
          mode: 'gemini-evidence-selection',
        };
      } catch (error) {
        onProviderError(error);
        return fallbackResponse('Gemini was unavailable; answered using deterministic project data.');
      }
    },
  };
}
