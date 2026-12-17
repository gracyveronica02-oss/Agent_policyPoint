import { findNamedProducts, retrieveEvidence, sanitizeCalculationContext } from './retriever.js';
import { buildPlanChatSystemInstruction, buildPlanChatUserPrompt } from './promptTemplates/planChatPrompt.js';

const CLAIMS_OUTCOME_PATTERN = /\b(will\s+(?:my|the)\s+claim|is\s+my\s+claim|claim\s+(?:be\s+)?(?:approved|accepted|paid|settled|rejected)|(?:guarantee|guaranteed)\s+(?:a\s+)?claim|will\s+(?:the\s+)?insurer\s+pay)\b/i;
const PREMIUM_PATTERN = /\b(?:premium\s+(?:amount|cost|quote|rate)|how\s+much\s+(?:is|will|do)\s+(?:a|the)?\s*premium|(?:monthly|annual|modal|total|base)\s+premium|what(?:'s| is)\s+(?:my|the|a)?\s*(?:total|base|monthly|annual|modal)?\s*premium|my\s+(?:total|base|monthly|annual|modal)?\s*premium|what\s+premium\s+will\s+i\s+pay)\b/i;
const PREMIUM_DEFINITION_PATTERN = /\b(?:what\s+is\s+(?:a\s+)?premium|what\s+does\s+premium\s+mean|define\s+premium)\b/i;
const PREMIUM_METHOD_PATTERN = /\b(?:how\s+(?:are|is)\s+premiums?\s+(?:worked out|calculated|determined)|what\s+affects\s+(?:the\s+)?premium|how\s+does\s+(?:the\s+)?premium\s+(?:work|change))\b/i;
const BOOKING_INTENT_PATTERN = /\b(?:book|reserve|schedule|make)\b.{0,50}\b(?:advisor|adviser|consultation|appointment|call)\b|\b(?:advisor|adviser|consultation|appointment)\b.{0,50}\b(?:book|reserve|schedule)\b/i;
const RATE_TABLE_PATTERN = /\b(rate\s+table|rate\s+per|per\s+1,?000|rate\s+range|modal\s+factor)\b/i;
const PERSONAL_CALCULATION_PATTERN = /\b(?:(?:my|our)\s+(?:coverage|cover|hlv|needs(?:\s+approach)?|protection\s+gap|gap|calculation|assessment|results?|estimate|requirements?)|personalized\s+(?:coverage|calculation|result)|protection\s+gap)\b/i;
const CALCULATION_QUERY_PATTERN = /\b(calculation|calculated)\b/i;
const DEFINITION_PATTERN = /\b(define|meaning|explain|what\s+is)\b/i;
const PERSONAL_RECOMMENDATION_PATTERN = /\b(?:why\s+(?:was\s+)?(?:this|my)\s+(?:plan|product|recommendation)|reason\s+for\s+(?:this|my)\s+recommendation|why\s+(?:was\s+)?(?:it|this)\s+recommended)\b/i;
const BEST_PLAN_PATTERN = /\b(?:best\s+(?:.{0,24}\s)?(?:plan|policy|product|insurance|cover)|(?:right|suitable)\s+(?:.{0,24}\s)?(?:plan|policy|product|insurance|cover)|which\s+(?:plan|policy|product)\s+(?:should|would)\s+i\s+(?:choose|buy|get)|which\s+(?:plan|policy|product)\b.{0,30}\b(?:right|suitable|best)\b)\b/i;
const LIFE_EVENT_PATTERN = /\b(?:what\s+(?:changes|happens)\s+if|life\s+event|add\s+a\s+(?:dependant|dependent)|if\s+i\s+(?:get\s+married|have\s+a\s+child|add\s+a\s+(?:dependant|dependent)|take\s+a\s+(?:home\s+)?loan|change\s+(?:my\s+)?income))\b/i;
const PRODUCT_LIST_PATTERN = /\b(which|what|list|show|available|have)\b/i;
const PRODUCT_CATEGORY_PATTERNS = [
  { pattern: /\bterm\s+(?:life|insurance|plans?|policies)\b/i, type: 'Term Life' },
  { pattern: /\bwhole\s+life\b/i, type: 'Whole Life' },
  { pattern: /\bendowment|money.?back\b/i, type: 'Endowment' },
  { pattern: /\bulip|unit.linked\b/i, type: 'ULIP' },
];
const COMPARISON_PATTERN = /\b(compare|comparison|difference\s+between|versus|vs\.?)\b/i;
const NUMBER_PATTERN = /\b\d[\d,]*(?:\.\d+)?\s*(?:%|years?|months?)?|₹\s*\d[\d,]*(?:\.\d+)?/gi;
const GREETING_PATTERN = /^(?:hi|hello|hey|good morning|good afternoon|good evening)[!. ,]*$/i;
const CLOSING_PATTERN = /^(?:thanks|thank you|thankyou|thx|ok|okay|got it|cool|bye|goodbye)[!. ,]*$/i;

export function isSimpleGreeting(message) {
  return GREETING_PATTERN.test(String(message ?? '').trim());
}

export function isSimpleClosing(message) {
  return CLOSING_PATTERN.test(String(message ?? '').trim());
}

function stripMarkup(value) {
  return String(value ?? '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function conciseText(value, maxLength = 280) {
  const text = stripMarkup(value);
  if (text.length <= maxLength) return text;
  const firstSentence = text.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text;
  if (firstSentence.length <= maxLength) return firstSentence;
  return `${firstSentence.slice(0, maxLength - 1).trimEnd()}…`;
}

function fallbackAnswer(evidence, explanationMode, question = '') {
  if (evidence[0].kind === 'catalogue') {
    return `The sample catalogue has ${evidence.length} plans:\n${evidence.map((fact) => {
      const [name, detail = ''] = fact.text.split(': ');
      const [type = 'Insurance plan'] = detail.split('.');
      return `• ${name} — ${type}`;
    }).join('\n')}`;
  }

  const facts = evidence.slice(0, 5);
  const first = facts[0];
  if (first.kind === 'glossary') {
    const firstTerm = stripMarkup(first.term ?? '').toLowerCase();
    if (facts.length > 1 && firstTerm !== 'premium'
      && (COMPARISON_PATTERN.test(question) || !first.score || ((facts[1]?.score ?? 0) >= first.score - 2))) {
      return facts.map((fact) => {
        const termLabel = stripMarkup(fact.term ?? 'Term');
        const detailText = stripMarkup(fact.text.replace(/^[^:]+:\s*/, ''));
        return `${termLabel}: ${conciseText(detailText, 240)}`;
      }).join('\n');
    }
    const term = stripMarkup(first.term ?? '').toLowerCase();
    const detail = stripMarkup(first.text.replace(/^[^:]+:\s*/, ''));
    if (term.includes('human life value')) {
      return explanationMode === 'experienced'
        ? 'HLV estimates required cover as the present value of future family-supporting income minus personal expenses, based on chosen assumptions.'
        : 'HLV estimates cover from the income an earner would have contributed to their family. It uses the estimated value of future family-supporting income, after personal expenses; results depend on the assumptions used.';
    }
    if (term.startsWith('needs approach')) {
      return explanationMode === 'experienced'
        ? 'Needs Approach sums family obligations (living expenses, liabilities, goals) less existing cover and usable assets.'
        : 'The Needs Approach adds up what a family may need (such as living costs, loans and future goals), then subtracts resources they already have (such as savings and existing cover).';
    }
    if (term === 'premium') {
      return 'A premium is the amount paid to keep an insurance policy. The exact amount must come from an official quote for the specific product and customer details; I won’t estimate it.';
    }
    return explanationMode === 'experienced'
      ? conciseText(detail, 240)
      : `In simple terms: ${conciseText(detail, 360)}`;
  }
  if (first.kind === 'calculation') {
    const summary = facts.map((fact) => conciseText(fact.text, 240)).join('\n');
    return `Based on the information in your assessment:\n${summary}`;
  }

  if (first.kind === 'product') {
    const uniqueSources = [...new Set(evidence.slice(0, 8).map((fact) => fact.source))];
    if (uniqueSources.length > 1) {
      return evidence.slice(0, 8).map((fact) => {
        const planName = fact.productName ?? fact.source.match(/:\s*(.+)$/)?.[1] ?? 'Plan';
        const [, label = 'Plan detail', detail = ''] = fact.text.match(/^([^:]+):\s*(.*)$/) ?? [];
        return `${planName} — ${label}: ${conciseText(detail, 200)}`;
      }).join('\n');
    }
    const productName = first.source.match(/:\s*(.+)$/)?.[1];
    const productFacts = facts.map((fact) => {
      if (fact.kind !== 'product') return conciseText(fact.text, 420);
      const [, label = 'Plan detail', detail = ''] = fact.text.match(/^([^:]+):\s*(.*)$/) ?? [];
      return `${label}: ${conciseText(detail, 260)}`;
    });
    return `${productName ? `For ${productName} (fictional sample plan):\n` : ''}${productFacts.join('\n')}`;
  }

  return facts.map((fact) => conciseText(fact.text, first.kind === 'dataset' ? 460 : 240)).join('\n');
}

function hasUnsupportedNumbers(answer, evidence) {
  const supportedNumbers = new Set(
    evidence.flatMap((item) => stripMarkup(item.text).match(NUMBER_PATTERN) ?? []),
  );
  return (String(answer).match(NUMBER_PATTERN) ?? [])
    .some((value) => !supportedNumbers.has(value.replace(/\s+/g, ' ').trim()));
}

export function answerFromEvidence({
  message,
  selectedProductId,
  calculationContext,
  explanationMode,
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

  if (isSimpleGreeting(question)) {
    return {
      answer: 'Hi! I can help explain the sample insurance plans, common terms, and your coverage results. What would you like to know?',
      citations: [],
    };
  }

  if (isSimpleClosing(question)) {
    return {
      answer: 'You’re welcome! Let me know if you have any questions about the sample plans, insurance terms, or your coverage results.',
      citations: [],
    };
  }

  const namedProductsInQuestion = findNamedProducts(question, knowledgeBase?.products);
  const namedProductInQuestion = namedProductsInQuestion[0] ?? null;
  if (PRODUCT_LIST_PATTERN.test(question)
    && /\b(plans?|products?|policies)\b/i.test(question)
    && !/\b(funds?|mortality|charges?|riders?)\b/i.test(question)
    && !/\b(compare|comparison|difference\s+between|versus|vs\.?)\b/i.test(question)
    && !namedProductInQuestion) {
    const category = PRODUCT_CATEGORY_PATTERNS.find(({ pattern }) => pattern.test(question));
    if (category) {
      const matches = (knowledgeBase?.products ?? [])
        .filter((product) => product.product_type === category.type)
        .map((product) => `• ${product.product_name} — ${product.product_type}`)
        .join('\n');
      return {
        answer: matches
          ? `These sample ${category.type} plans are in the catalogue:\n${matches}`
          : `I couldn’t find a ${category.type} plan in the sample catalogue.`,
        citations: ['Sample product catalogue'],
      };
    }
  }

  if (BOOKING_INTENT_PATTERN.test(question)) {
    const snapshot = knowledgeBase?.assistantData?.advisor_slot_snapshot;
    if (snapshot) {
      return {
        answer: `I can’t book an appointment from this chat. The sample file shows ${snapshot.status_counts?.available ?? 0} slots marked available between ${snapshot.date_range?.[0]} and ${snapshot.date_range?.[1]}, but those dates are historical and are not live availability.`,
        citations: ['Sample data: advisor_slots.csv'],
      };
    }
  }

  if (CLAIMS_OUTCOME_PATTERN.test(question)) {
    return {
      answer: 'I can’t determine or guarantee claim approval, settlement, or payout outcomes. This sample catalogue does not establish a real claim decision. Please verify policy terms with the insurer or a licensed advisor.',
      citations: [],
    };
  }

  if (PREMIUM_METHOD_PATTERN.test(question)) {
    const rateProducts = knowledgeBase?.assistantData?.premium_rate_summary ?? [];
    const rowCount = rateProducts.reduce((total, item) => total + item.row_count, 0);
    return {
      answer: `The sample rate table has ${rowCount.toLocaleString('en-IN')} rows for ${rateProducts.length} products. A rate is listed per ₹1,000 of cover and varies by product, age, gender, smoking status, policy term, and payment option. Product-specific cover-band and payment-frequency factors may also apply. This explains the fictional sample method; it is not a personal quote.`,
      citations: ['Sample data: premium_rates.csv', 'Insurance glossary: Premium mode'],
    };
  }

  if (BEST_PLAN_PATTERN.test(question)) {
    return {
      answer: 'There isn’t one best plan for everyone. The sample products differ by goal, cover type, term and benefits. Tell me what you want the cover to do (for example protect a loan, support family income, or build savings), and I can compare relevant sample plans. This chat can explain the samples, but it does not make a personal recommendation.',
      citations: ['Sample product catalogue'],
    };
  }

  const context = sanitizeCalculationContext(calculationContext, selectedProductId);
  const hasProvidedPremium = context?.premiumSource === 'premium_rates.csv' && (
    (typeof context.premium === 'number' && Number.isFinite(context.premium))
    || (typeof context.annualPremium === 'number' && Number.isFinite(context.annualPremium))
    || (typeof context.monthlyPremium === 'number' && Number.isFinite(context.monthlyPremium))
    || (typeof context.totalPremium === 'number' && Number.isFinite(context.totalPremium))
    || (typeof context.basePremium === 'number' && Number.isFinite(context.basePremium))
  );
  if (PREMIUM_PATTERN.test(question) && !PREMIUM_DEFINITION_PATTERN.test(question)) {
    const requestedPremium = /\bmonthly\b/i.test(question)
      ? ['monthlyPremium', 'Monthly']
      : /\bannual\b/i.test(question)
        ? ['annualPremium', 'Annual']
        : context?.premium != null
          ? ['premium', 'Selected']
          : context?.totalPremium != null
            ? ['totalPremium', 'Total']
            : context?.basePremium != null
              ? ['basePremium', 'Base']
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
    if (RATE_TABLE_PATTERN.test(question)) {
      const rateEvidence = retrieveEvidence({
        question,
        selectedProductId,
        calculationContext,
        knowledgeBase,
      }).filter((fact) => fact.source === 'Sample data: premium_rates.csv');
      if (rateEvidence.length) {
        return {
          answer: rateEvidence.map((fact) => conciseText(fact.text, 360)).join('\n'),
          citations: ['Sample data: premium_rates.csv'],
        };
      }
    }
    return {
      answer: 'An exact premium cannot be calculated from this chat alone. It needs the product, age, gender, smoking status, policy term, payment option, and sum assured matched to the rate table, with the product-specific factors applied. Use the pricing flow for a quote; these sample rates are fictional.',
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
  if (PERSONAL_RECOMMENDATION_PATTERN.test(question) && hasRecommendationContext) {
    const reasons = [
      context.recommendationExplanation,
      ...(Array.isArray(context.recommendationReasons) ? context.recommendationReasons : []),
    ].filter((reason) => typeof reason === 'string' && reason.trim());
    return {
      answer: `The sample recommendation was based on: ${reasons.join('; ')}`,
      citations: ['Provided calculation result'],
    };
  }

  if (!namedProductInQuestion && LIFE_EVENT_PATTERN.test(question)
    && context?.afterGap == null && context?.beforeGap == null) {
    return {
      answer: 'Life events such as marriage, having a child, taking a loan, or an income change can shift your required cover and protection gap. Use the Life-Event Simulator or coverage assessment to recalculate before-and-after estimates; this chat will not guess updated cover numbers without a calculation result.',
      citations: [],
    };
  }

  const productContext = Boolean(namedProductInQuestion)
    || (selectedProductId
      ? knowledgeBase?.products?.some((product) => product.product_id === selectedProductId)
      : false);
  const asksForSpecificPlan = /\b(?:this|that|the)\s+(?:plan|policy|product)\b/i.test(question)
    && /\b(cover|benefit|feature|term|eligib|exclusion|premium|detail|payout)\b/i.test(question);
  if (!productContext && asksForSpecificPlan) {
    return {
      answer: 'I don’t know which sample plan you mean yet. Select a plan from the list above or include its name in your question, and I can look up its cover, benefits, term, eligibility, or exclusions.',
      citations: [],
    };
  }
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

  if (/\b(?:file|filing|submit)\b.{0,20}\btax\b|\btax\s+return\b/i.test(question)) {
    return {
      answer: 'I couldn’t find tax-filing or tax-return guidance in the sample information available to this assistant. This assistant only covers the fictional Saffron Life plans, glossary terms, and sample coverage results.',
      citations: [],
    };
  }

  const retrieved = retrieveEvidence({
    question,
    selectedProductId,
    calculationContext: context,
    knowledgeBase,
  });
  const allowedIds = evidenceIds ? new Set(evidenceIds) : null;
  const evidence = allowedIds
    ? retrieved.filter((item) => allowedIds.has(item.id))
    : retrieved;

  if (evidence.length === 0) {
    return {
      answer: 'I couldn’t find that detail in the sample information available to this assistant. Try asking about a plan’s benefits, exclusions, eligibility, premium-payment options, policy term, or an insurance term such as HLV. I won’t guess when the sample data doesn’t say.',
      citations: [],
    };
  }

  if ((productContext || /\bloan\b/i.test(question))
    && !/\b(funds?|mortality|advisors?|slots?|goals?|profiles?)\b/i.test(question)
    && /\b(?:tell me about|describe|overview|what does .{1,40}\b(?:plan|product|policy) do|what is .{1,40}\b(?:plan|product|policy)|what is (?:the )?loan cover)\b/i.test(question)) {
    const productEvidence = evidence.filter((fact) => fact.kind === 'product');
    if (productEvidence.length) {
      return {
        answer: fallbackAnswer(productEvidence, explanationMode, question),
        citations: [...new Set(productEvidence.slice(0, 5).map((fact) => fact.source))],
      };
    }
  }

  return {
    answer: fallbackAnswer(evidence, explanationMode, question),
    citations: [...new Set(evidence.slice(0, 5).map((item) => item.source))],
  };
}

export function createPlanChatService({
  apiKey = '',
  model = 'gemini-3.1-flash-lite',
  fallbackModels = [],
  fetchImpl = globalThis.fetch,
  knowledgeBase,
  onProviderError = () => {},
} = {}) {
  async function requestGemini({ modelName, message, candidates, explanationMode }) {
    const response = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{
              text: buildPlanChatSystemInstruction(explanationMode),
            }],
          },
          contents: [{
            role: 'user',
            parts: [{
              text: buildPlanChatUserPrompt({
                question: message,
                candidates,
                explanationMode,
              }),
            }],
          }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0 },
        }),
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!response.ok) {
      const err = new Error(`Gemini returned HTTP ${response.status}.`);
      err.status = response.status;
      throw err;
    }
    return response.json();
  }

  return {
    async askPlanChatbot(input) {
      const message = String(input?.message ?? '').trim();
      if (!message || message.length > 1000) {
        const error = new Error('Message must be between 1 and 1000 characters.');
        error.status = 400;
        throw error;
      }

      const explanationMode = ['beginner', 'experienced'].includes(input?.explanationMode)
        ? input.explanationMode
        : undefined;
      const base = {
        message,
        selectedProductId: input.selectedProductId ?? null,
        calculationContext: sanitizeCalculationContext(input.calculationContext, input.selectedProductId ?? null),
        explanationMode,
        knowledgeBase,
      };
      const fallback = answerFromEvidence(base);
      const fallbackResponse = (notice) => ({
        ...fallback,
        mode: 'grounded-fallback',
        ...(notice ? { notice } : {}),
      });

      if (isSimpleGreeting(message)) {
        return {
          answer: 'Hi! I can help explain the sample insurance plans, common terms, and your coverage results. What would you like to know?',
          citations: [],
          mode: 'grounded-fallback',
        };
      }

      if (isSimpleClosing(message)) {
        return {
          answer: 'You’re welcome! Let me know if you have any questions about the sample plans, insurance terms, or your coverage results.',
          citations: [],
          mode: 'grounded-fallback',
        };
      }

      if (!apiKey || typeof fetchImpl !== 'function') {
        return fallbackResponse();
      }

      const candidates = retrieveEvidence({
        question: message,
        selectedProductId: base.selectedProductId,
        calculationContext: base.calculationContext,
        knowledgeBase: base.knowledgeBase,
        limit: 8,
      });
      if (candidates.length === 0) return fallbackResponse();
      if (fallback.citations.length === 0
        || fallback.citations.includes('Official premium-rate table is required for a quote')) {
        return fallbackResponse();
      }

      const modelsToTry = [model, ...fallbackModels.filter((candidate) => candidate && candidate !== model)];
      let lastError = null;
      for (let index = 0; index < modelsToTry.length; index += 1) {
        try {
          const payload = await requestGemini({
            modelName: modelsToTry[index],
            message,
            candidates,
            explanationMode,
          });
          const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
          const generated = JSON.parse(text);
          const validIds = new Set(candidates.map((item) => item.id));
          const selectedIds = Array.isArray(generated?.evidenceIds)
            ? [...new Set(generated.evidenceIds.filter((id) => validIds.has(id)))]
            : [];
          const selectedEvidence = candidates.filter((item) => selectedIds.includes(item.id));
          const answer = typeof generated?.answer === 'string' ? stripMarkup(generated.answer) : '';
          if (!answer || answer.length > 900 || selectedIds.length === 0
            || hasUnsupportedNumbers(answer, selectedEvidence)) {
            return fallbackResponse();
          }

          return {
            answer,
            citations: [...new Set(selectedEvidence.map((item) => item.source))],
            mode: 'gemini-grounded',
          };
        } catch (error) {
          lastError = error;
          const retryable = error?.status === 503 || error?.status === 429 || error?.name === 'TimeoutError';
          if (!retryable || index === modelsToTry.length - 1) break;
        }
      }

      onProviderError(lastError);
      return fallbackResponse('Gemini is temporarily unavailable; answered from verified sample sources.');
    },
  };
}
