import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { answerFromEvidence, createPlanChatService } from '../src/ai/answerEngine.js';

const root = new URL('../src/ai/knowledge-base/', import.meta.url);
const knowledgeBase = {
  products: JSON.parse(await readFile(new URL('products.json', root), 'utf8')),
  glossary: await readFile(new URL('glossary.md', root), 'utf8'),
};

test('grounds selected-product responses in official product fields', () => {
  const product = knowledgeBase.products[0];
  const result = answerFromEvidence({
    message: 'What are the key features and term?',
    selectedProductId: product.product_id,
    knowledgeBase,
  });

  assert.match(result.answer, new RegExp(product.key_features.slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(result.answer, /Policy term:/);
  assert.ok(result.citations.some((citation) => citation.includes(product.product_id)));
});

test('refuses to infer premium prices without an official quote in context', () => {
  const result = answerFromEvidence({
    message: 'What is the monthly premium amount?',
    selectedProductId: knowledgeBase.products[0].product_id,
    knowledgeBase,
  });
  assert.match(result.answer, /exact match in the official rate table/);
  assert.deepEqual(result.citations, ['Official premium-rate table is required for a quote']);
});

test('uses a premium only when the calculation marks its official rate-table source', () => {
  const result = answerFromEvidence({
    message: 'What is the annual premium amount?',
    calculationContext: { annualPremium: 12000, premiumSource: 'premium_rates.csv' },
    knowledgeBase,
  });
  assert.match(result.answer, /Annual premium from the official rate-table quote: ₹12,000/);
});

test('does not expose a premium value when provenance is missing', () => {
  const result = answerFromEvidence({
    message: 'What is my premium?',
    calculationContext: { annualPremium: 12000 },
    knowledgeBase,
  });
  assert.match(result.answer, /exact match in the official rate table/);
  assert.doesNotMatch(result.answer, /12,000/);
});

test('does not make claim approval or settlement predictions', () => {
  const result = answerFromEvidence({
    message: 'Will my claim be approved?',
    knowledgeBase,
  });
  assert.match(result.answer, /can’t determine or guarantee claim approval/);
});

test('answers HLV definitions from the glossary without requiring a personal calculation', () => {
  const result = answerFromEvidence({
    message: 'What is HLV?',
    knowledgeBase,
  });
  assert.match(result.answer, /present value of the money/);
  assert.ok(result.citations.some((citation) => citation.includes('Human Life Value')));
});

test('requires a calculation result for personalized protection-gap questions', () => {
  const result = answerFromEvidence({
    message: 'What is my protection gap?',
    knowledgeBase,
  });
  assert.match(result.answer, /Complete the coverage assessment/);
});

test('uses supplied numeric coverage results and ignores unapproved context fields', () => {
  const result = answerFromEvidence({
    message: 'Explain my protection gap',
    calculationContext: {
      protectionGap: 1250000,
      insuredName: 'Should not be included',
      privateNote: 'Do not expose',
    },
    knowledgeBase,
  });
  assert.match(result.answer, /Protection gap: 12,50,000/);
  assert.doesNotMatch(result.answer, /Should not be included|Do not expose/);
});

test('uses deterministic fallback if Gemini has no server key', async () => {
  const service = createPlanChatService({ knowledgeBase });
  const result = await service.askPlanChatbot({
    message: 'Explain sum assured.',
  });
  assert.equal(result.mode, 'grounded-fallback');
  assert.ok(result.citations.length > 0);
});

test('Gemini can select evidence IDs but cannot add generated policy claims', async () => {
  const service = createPlanChatService({
    apiKey: 'test-key',
    knowledgeBase,
    fetchImpl: async (_url, options) => {
      const request = JSON.parse(options.body);
      const selectedId = JSON.parse(request.contents[0].parts[0].text).evidence[0].id;
      assert.equal(options.headers['x-goog-api-key'], 'test-key');
      assert.doesNotMatch(_url, /test-key/);
      return {
        ok: true,
        json: async () => ({
          candidates: [{
            content: { parts: [{ text: JSON.stringify({ evidenceIds: [selectedId] }) }] },
          }],
        }),
      };
    },
  });
  const result = await service.askPlanChatbot({ message: 'What does sum assured mean?' });

  assert.equal(result.mode, 'gemini-evidence-selection');
  assert.match(result.answer, /Sum assured.*amount the policy promises/i);
  assert.equal(result.citations.length, 1);
  assert.match(result.citations[0], /Glossary: Sum assured/);
  assert.doesNotMatch(result.answer, /guaranteed return|claim approval/i);
});

test('asks the user to select a plan before answering product-specific exclusions', () => {
  const result = answerFromEvidence({
    message: 'What exclusions are listed?',
    knowledgeBase,
  });
  assert.match(result.answer, /Select a product or name its product ID/);
});

test('resolves an official product exclusion reference without inventing terms', () => {
  const product = knowledgeBase.products[0];
  const result = answerFromEvidence({
    message: 'What exclusions are listed?',
    selectedProductId: product.product_id,
    knowledgeBase,
  });
  assert.match(result.answer, /Suicide within 12 months/);
  assert.ok(result.citations.some((citation) => citation.includes('Saffron Kesaro Term')));
});

test('uses only supplied rule-based explanation for a personalized recommendation', () => {
  const result = answerFromEvidence({
    message: 'Why was this plan recommended?',
    selectedProductId: knowledgeBase.products[0].product_id,
    calculationContext: {
      recommendationExplanation: 'The result matches the stated loan protection goal.',
      insuredName: 'Do not expose',
    },
    knowledgeBase,
  });
  assert.match(result.answer, /The result matches the stated loan protection goal/);
  assert.doesNotMatch(result.answer, /Do not expose/);
});

test('falls back safely when the Gemini provider fails', async () => {
  const service = createPlanChatService({
    apiKey: 'test-key',
    knowledgeBase,
    fetchImpl: async () => { throw new Error('offline'); },
  });
  const result = await service.askPlanChatbot({ message: 'Explain sum assured.' });

  assert.equal(result.mode, 'grounded-fallback');
  assert.match(result.notice, /Gemini was unavailable/);
  assert.ok(result.citations.length > 0);
});
