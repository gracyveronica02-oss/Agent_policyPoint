import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { answerFromEvidence, createPlanChatService } from '../../src/ai/chatService.js';
import assistantData from '../../src/ai/knowledge-base/assistant-data.json' with { type: 'json' };

const root = new URL('../../src/ai/knowledge-base/', import.meta.url);
const knowledgeBase = {
  products: JSON.parse(await readFile(new URL('products.json', root), 'utf8')),
  glossary: await readFile(new URL('glossary.md', root), 'utf8'),
  assistantData,
};

const memberCEvaluatePayload = {
  calculation: {
    hlvCover: 19420045,
    needsCover: 13021784,
    recommendedRequiredCover: 13500000,
    existingLifeCover: 2000000,
    protectionGap: 11500000,
    needsBreakdown: [
      { key: 'liabilities', label: 'Outstanding loans', amount: 2500000, type: 'need', detail: 'other loan' },
      { key: 'living_expenses', label: 'Family living expenses', amount: 7836540, type: 'need', detail: '28 yrs' },
    ],
    assumptions: [
      { key: 'Retirement age', value: '60 years' },
      { key: 'Discount rate', value: '7%' },
    ],
    explanations: {
      hlv: ['Present value of all contributions = 1,94,20,045.'],
      needs: ['Needs = loans + family expenses + goals + emergency fund + final expenses, less liquid savings.'],
      protectionGap: ['Additional cover required = 1,15,00,000.'],
    },
  },
  recommendations: [
    {
      productId: 'PRD-X4CBUF',
      productName: 'Saffron Kesaro Term',
      matchReason: 'Pure protection: the most cover for each rupee of premium. Term matches your preferred 25 years.',
      reasons: [
        'Pure protection: the most cover for each rupee of premium.',
        'Offers ₹1,15,00,000 of cover, 100% of your ₹1,15,00,000 protection gap.',
      ],
      tradeOffs: null,
      recommendedSumAssured: 11500000,
      recommendedTenure: 25,
    },
  ],
};

test('reads Member C evaluateWeb calculation and recommendation context accurately', () => {
  const gapResult = answerFromEvidence({
    message: 'Explain my protection gap and HLV calculation',
    selectedProductId: 'PRD-X4CBUF',
    calculationContext: memberCEvaluatePayload,
    knowledgeBase,
  });

  assert.match(gapResult.answer, /1,94,20,045/);
  assert.match(gapResult.answer, /1,15,00,000/);
  assert.ok(gapResult.citations.includes('Provided calculation result'));

  const recResult = answerFromEvidence({
    message: 'Why was this plan recommended for me?',
    selectedProductId: 'PRD-X4CBUF',
    calculationContext: memberCEvaluatePayload,
    knowledgeBase,
  });

  assert.match(recResult.answer, /Pure protection: the most cover for each rupee of premium/);
  assert.deepEqual(recResult.citations, ['Provided calculation result']);
});

test('accepts Member C quoteWeb response with rateSource provenance and rejects unverified premiums', () => {
  const verifiedQuote = answerFromEvidence({
    message: 'What is my total premium?',
    selectedProductId: 'PRD-X4CBUF',
    calculationContext: {
      available: true,
      basePremium: 1059,
      totalPremium: 1200,
      paymentFrequency: 'Monthly',
      rateSource: { product_id: 'PRD-X4CBUF', entry_age: 32 },
    },
    knowledgeBase,
  });

  assert.match(verifiedQuote.answer, /₹1,200/);
  assert.deepEqual(verifiedQuote.citations, ['Official premium-rate table (premium_rates.csv)']);

  const unverifiedQuote = answerFromEvidence({
    message: 'What is my total premium?',
    selectedProductId: 'PRD-X4CBUF',
    calculationContext: { totalPremium: 1200 },
    knowledgeBase,
  });

  assert.match(unverifiedQuote.answer, /cannot be calculated from this chat alone/);
  assert.doesNotMatch(unverifiedQuote.answer, /1,200/);
});

test('explains Member C life-event simulation context without guessing numbers', () => {
  const result = answerFromEvidence({
    message: 'What changes if I add a dependant or home loan?',
    calculationContext: {
      eventType: 'home_loan',
      beforeGap: 11500000,
      afterGap: 14000000,
      beforeHlv: 19420045,
      afterHlv: 19420045,
    },
    knowledgeBase,
  });

  assert.match(result.answer, /1,15,00,000/);
  assert.match(result.answer, /1,40,00,000/);
});

test('retries fallback Gemini model on HTTP 503 and returns gemini-grounded response', async () => {
  const calledModels = [];
  const service = createPlanChatService({
    apiKey: 'test-key',
    model: 'primary-model',
    fallbackModels: ['backup-model'],
    knowledgeBase,
    fetchImpl: async (url, options) => {
      calledModels.push(url);
      if (url.includes('primary-model')) {
        return { ok: false, status: 503 };
      }
      const req = JSON.parse(options.body);
      const id = JSON.parse(req.contents[0].parts[0].text).evidence[0].id;
      return {
        ok: true,
        json: async () => ({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  answer: 'Sum assured is the promised life cover payout.',
                  evidenceIds: [id],
                }),
              }],
            },
          }],
        }),
      };
    },
  });

  const result = await service.askPlanChatbot({ message: 'What is sum assured?' });
  assert.equal(calledModels.length, 2);
  assert.equal(result.mode, 'gemini-grounded');
  assert.match(result.answer, /Sum assured is the promised life cover payout/);
});
