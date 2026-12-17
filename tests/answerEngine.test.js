import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { answerFromEvidence, createPlanChatService } from '../src/ai/answerEngine.js';
import assistantData from '../src/ai/knowledge-base/assistant-data.json' with { type: 'json' };

const root = new URL('../src/ai/knowledge-base/', import.meta.url);
const knowledgeBase = {
  products: JSON.parse(await readFile(new URL('products.json', root), 'utf8')),
  glossary: await readFile(new URL('glossary.md', root), 'utf8'),
  assistantData,
};

test('grounds selected-product responses in official product fields', () => {
  const product = knowledgeBase.products[0];
  const result = answerFromEvidence({
    message: 'What are the key features and term?',
    selectedProductId: product.product_id,
    knowledgeBase,
  });

  assert.match(result.answer, new RegExp(product.key_features.slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(result.answer, /Policy term and cover range:/);
  assert.ok(result.citations.some((citation) => citation.includes(product.product_id)));
});

test('lists all supplied sample products when asked broadly', () => {
  const result = answerFromEvidence({
    message: 'What plans do you have available?',
    knowledgeBase,
  });
  assert.match(result.answer, /14 plans/);
  assert.match(result.answer, /Saffron Kesaro Term/);
  assert.match(result.answer, /Saffron Varnex Wealth/);
  assert.ok(result.citations.includes('Sample product catalogue'));
});

test('filters the catalogue by requested product category', () => {
  const result = answerFromEvidence({
    message: 'Which plans are term life?',
    knowledgeBase,
  });

  assert.match(result.answer, /Saffron Kesaro Term/);
  assert.match(result.answer, /Saffron Kesaro Mini/);
  assert.doesNotMatch(result.answer, /Saffron Varnex Wealth/);
});

test('answers advisor questions from the fictional advisor dataset', () => {
  const result = answerFromEvidence({
    message: 'Who can speak Hindi and offer a video consultation?',
    knowledgeBase,
  });

  assert.match(result.answer, /Advisor .*languages:.*Hindi/i);
  assert.match(result.answer, /consultation modes:.*video/i);
  assert.ok(result.citations.includes('Sample data: advisors.csv'));
});

test('answers general customer-goal questions without exposing profile identities', () => {
  const result = answerFromEvidence({
    message: 'What financial goals do the sample customers have?',
    knowledgeBase,
  });

  assert.match(result.answer, /child education/);
  assert.match(result.answer, /retirement/);
  assert.doesNotMatch(result.answer, /Abhishek Saxena|CUS-/);
  assert.ok(result.citations.includes('Sample data: customer_goals.csv'));
});

test('answers an ID-specific sample profile without returning excluded identity or health data', () => {
  const profile = assistantData.customer_profiles[0];
  const result = answerFromEvidence({
    message: `Tell me about customer profile ${profile.profile_id}`,
    knowledgeBase,
  });

  assert.match(result.answer, new RegExp(profile.profile_id));
  assert.match(result.answer, new RegExp(`age ${profile.age}`));
  assert.match(result.answer, /annual income ₹/);
  assert.doesNotMatch(result.answer, /Abhishek Saxena|type2_diabetes|full_name/i);
  assert.ok(result.citations.some((citation) => citation.includes('customer_profiles.csv')));
});

test('answers advisor-slot questions with the historical snapshot caveat', () => {
  const result = answerFromEvidence({
    message: 'Are there consultation slots available?',
    knowledgeBase,
  });

  assert.match(result.answer, /historical sample snapshot/i);
  assert.match(result.answer, /not live or bookable/i);
  assert.ok(result.citations.includes('Sample data: advisor_slots.csv'));
});

test('answers ULIP fund questions from the supplied fund data', () => {
  const result = answerFromEvidence({
    message: 'What ULIP funds and risk levels are in the sample?',
    knowledgeBase,
  });

  assert.match(result.answer, /Saffron Varnex .* Fund/i);
  assert.match(result.answer, /risk level/i);
  assert.ok(result.citations.includes('Sample data: ulip_funds.csv'));
});

test('refuses to infer premium prices without an official quote in context', () => {
  const result = answerFromEvidence({
    message: 'What is the monthly premium amount?',
    selectedProductId: knowledgeBase.products[0].product_id,
    knowledgeBase,
  });
  assert.match(result.answer, /cannot be calculated from this chat alone/);
  assert.deepEqual(result.citations, ['Official premium-rate table is required for a quote']);
});

test('answers questions about product-specific premium rate-table coverage', () => {
  const product = knowledgeBase.products[0];
  const result = answerFromEvidence({
    message: `What is in the rate table for ${product.product_id}?`,
    selectedProductId: product.product_id,
    knowledgeBase,
  });

  assert.match(result.answer, /Premium rate-table coverage/);
  assert.match(result.answer, /rate rows/);
  assert.ok(result.citations.includes('Sample data: premium_rates.csv'));
});

test('defines premium separately from premium quote requests', () => {
  const result = answerFromEvidence({
    message: 'What is a premium?',
    knowledgeBase,
  });

  assert.match(result.answer, /amount paid to keep an insurance policy/);
  assert.doesNotMatch(result.answer, /cannot be calculated from this chat alone/);
});

test('explains how the supplied sample premium rates work', () => {
  const result = answerFromEvidence({
    message: 'How are premiums worked out?',
    knowledgeBase,
  });

  assert.match(result.answer, /39,588 rows for 11 products/);
  assert.match(result.answer, /per ₹1,000 of cover/);
  assert.match(result.answer, /smoking status/);
  assert.ok(result.citations.includes('Sample data: premium_rates.csv'));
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
  assert.match(result.answer, /cannot be calculated from this chat alone/);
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
  assert.match(result.answer, /estimates cover from the income an earner would have contributed/);
  assert.ok(result.citations.some((citation) => citation.includes('Human Life Value')));
});

test('matches informal HLV questions to the HLV glossary entry, not unrelated wording', () => {
  const result = answerFromEvidence({
    message: 'Can you explain HLV in simple words?',
    knowledgeBase,
  });

  assert.match(result.answer, /HLV estimates cover from the income an earner/);
  assert.ok(result.citations.some((citation) => citation.includes('Human Life Value')));
  assert.doesNotMatch(result.answer, /customer information sheet/i);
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
  assert.match(result.answer, /In simple terms: the amount the policy promises to pay/);
  assert.equal(result.notice, undefined);
});

test('handles greetings without searching for policy facts', async () => {
  const service = createPlanChatService({ knowledgeBase });
  const result = await service.askPlanChatbot({ message: 'hi' });

  assert.match(result.answer, /Hi! I can help explain/);
  assert.deepEqual(result.citations, []);
  assert.equal(result.notice, undefined);
});

test('answers a greeting directly without requesting policy evidence', () => {
  const result = answerFromEvidence({
    message: 'Hi!',
    knowledgeBase,
  });

  assert.match(result.answer, /Hi! I can help explain/);
  assert.deepEqual(result.citations, []);
});

test('Gemini creates a short answer grounded in selected evidence', async () => {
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
            content: {
              parts: [{
                text: JSON.stringify({
                  answer: 'Sum assured is the amount the policy promises to pay.',
                  evidenceIds: [selectedId],
                }),
              }],
            },
          }],
        }),
      };
    },
  });
  const result = await service.askPlanChatbot({ message: 'What does sum assured mean?' });

  assert.equal(result.mode, 'gemini-grounded');
  assert.equal(result.answer, 'Sum assured is the amount the policy promises to pay.');
  assert.equal(result.citations.length, 1);
  assert.match(result.citations[0], /Glossary: Sum assured/);
  assert.doesNotMatch(result.answer, /guaranteed return|claim approval/i);
});

test('rejects generated numeric claims that are absent from selected evidence', async () => {
  const service = createPlanChatService({
    apiKey: 'test-key',
    knowledgeBase,
    fetchImpl: async (_url, options) => {
      const request = JSON.parse(options.body);
      const evidence = JSON.parse(request.contents[0].parts[0].text).evidence;
      return {
        ok: true,
        json: async () => ({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  answer: 'The policy pays ₹50 lakh.',
                  evidenceIds: [evidence[0].id],
                }),
              }],
            },
          }],
        }),
      };
    },
  });
  const result = await service.askPlanChatbot({ message: 'What does sum assured mean?' });

  assert.equal(result.mode, 'grounded-fallback');
  assert.doesNotMatch(result.answer, /50 lakh/);
});

test('asks the user to select a plan before answering product-specific exclusions', () => {
  const result = answerFromEvidence({
    message: 'What exclusions are listed?',
    knowledgeBase,
  });
  assert.match(result.answer, /Select a product or name its product ID/);
});

test('asks which plan the user means instead of picking an unrelated glossary term', () => {
  const result = answerFromEvidence({
    message: 'What does this plan cover?',
    knowledgeBase,
  });

  assert.match(result.answer, /don’t know which sample plan you mean yet/);
  assert.deepEqual(result.citations, []);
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

test('answers product rider questions with the matching rider source', () => {
  const product = knowledgeBase.products.find((item) => item.product_name === 'Saffron Kesaro Mini');
  const result = answerFromEvidence({
    message: 'Does this plan offer an accidental death rider?',
    selectedProductId: product.product_id,
    knowledgeBase,
  });

  assert.match(result.answer, /Available riders:/);
  assert.match(result.answer, /Accidental Death Benefit Rider/);
  assert.ok(result.citations.includes('Sample data: riders.csv'));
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

test('asks for goals instead of inventing a best product recommendation', () => {
  const result = answerFromEvidence({
    message: 'What is the best insurance plan for my family?',
    knowledgeBase,
  });

  assert.match(result.answer, /There isn’t one best plan for everyone/);
  assert.match(result.answer, /protect a loan/);
});

test('falls back safely when the Gemini provider fails', async () => {
  const service = createPlanChatService({
    apiKey: 'test-key',
    knowledgeBase,
    fetchImpl: async () => { throw new Error('offline'); },
  });
  const result = await service.askPlanChatbot({ message: 'Explain sum assured.' });

  assert.equal(result.mode, 'grounded-fallback');
  assert.match(result.notice, /Gemini is temporarily unavailable/);
  assert.ok(result.citations.length > 0);
});

test('prefers an explicitly named product over selectedProductId', () => {
  const loanCover = knowledgeBase.products.find((p) => p.product_id === 'PRD-24CQIR');
  const kesaroTerm = knowledgeBase.products.find((p) => p.product_id === 'PRD-X4CBUF');
  const result = answerFromEvidence({
    message: `What are the benefits of ${kesaroTerm.product_name}?`,
    selectedProductId: loanCover.product_id,
    knowledgeBase,
  });

  assert.match(result.answer, /Saffron Kesaro Term/);
  assert.doesNotMatch(result.answer, /Saffron Kesaro Loan Cover/);
  assert.match(result.answer, /Death benefit:/);
  assert.ok(result.citations.some((c) => c.includes(kesaroTerm.product_id)));
});

test('does not let "Term" in Saffron Kesaro Term hijack NRI eligibility questions', () => {
  const result = answerFromEvidence({
    message: 'Can an NRI buy Saffron Kesaro Term?',
    knowledgeBase,
  });

  assert.match(result.answer, /NRI eligibility: Eligible \(yes\)/i);
});

test('does not let selectedProductId hijack catalogue or ULIP mortality dataset queries', () => {
  const loanCover = knowledgeBase.products[0];
  const listResult = answerFromEvidence({
    message: 'What plans do you have available?',
    selectedProductId: loanCover.product_id,
    knowledgeBase,
  });
  assert.match(listResult.answer, /14 plans/);
  assert.doesNotMatch(listResult.answer, /advisor slots/i);

  const mortalityResult = answerFromEvidence({
    message: 'Tell me about ULIP mortality charges at age 35',
    selectedProductId: loanCover.product_id,
    knowledgeBase,
  });
  assert.match(mortalityResult.answer, /ULIP mortality rate at attained age 35/);
  assert.ok(mortalityResult.citations.includes('Sample data: ulip_mortality_charges.csv'));
});

test('does not treat "my plan" rider questions as missing calculation context', () => {
  const result = answerFromEvidence({
    message: 'What riders does my plan have?',
    selectedProductId: 'PRD-X4CBUF',
    knowledgeBase,
  });

  assert.match(result.answer, /Available riders:/);
  assert.doesNotMatch(result.answer, /Complete the coverage assessment/);
});

test('includes full calculation context and glossary meaning when explaining HLV and protection gap', () => {
  const result = answerFromEvidence({
    message: 'What does my HLV and protection gap mean?',
    selectedProductId: 'PRD-24CQIR',
    calculationContext: {
      hlv: 10000000,
      needsApproach: 8000000,
      existingCoverage: 2000000,
      protectionGap: 8000000,
    },
    knowledgeBase,
  });

  assert.match(result.answer, /Human Life Value estimate: 1,00,00,000/);
  assert.match(result.answer, /Protection gap: 80,00,000/);
});

test('directs life-event what-if questions to the simulator without guessing numbers', () => {
  const result = answerFromEvidence({
    message: 'What changes if I have a child?',
    knowledgeBase,
  });

  assert.match(result.answer, /Life-Event Simulator|coverage assessment/i);
  assert.doesNotMatch(result.answer, /Saffron Nanhika Child Plan/);
});

test('passes explanationMode guidance to Gemini when provided', async () => {
  let capturedInstruction = '';
  const service = createPlanChatService({
    apiKey: 'test-key',
    knowledgeBase,
    fetchImpl: async (_url, options) => {
      const request = JSON.parse(options.body);
      capturedInstruction = request.systemInstruction.parts[0].text;
      const selectedId = JSON.parse(request.contents[0].parts[0].text).evidence[0].id;
      return {
        ok: true,
        json: async () => ({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  answer: 'Sum assured is the promised payout.',
                  evidenceIds: [selectedId],
                }),
              }],
            },
          }],
        }),
      };
    },
  });

  const result = await service.askPlanChatbot({
    message: 'What does sum assured mean?',
    explanationMode: 'experienced',
  });
  assert.equal(result.mode, 'gemini-grounded');
  assert.match(capturedInstruction, /concise and direct/i);
});

test('answers student / no-income eligibility questions from product rules instead of glossary', () => {
  const result = answerFromEvidence({
    message: 'i am a student is there any insurance i can take',
    knowledgeBase,
  });

  assert.match(result.answer, /does not have a dedicated student category/i);
  assert.match(result.answer, /no income/i);
  assert.match(result.answer, /spouse works/i);
  assert.deepEqual(result.citations, ['Sample product catalogue']);
});

test('handles conversational closings politely without searching policy facts', () => {
  const result = answerFromEvidence({ message: 'thanks', knowledgeBase });
  assert.match(result.answer, /welcome/i);
  assert.deepEqual(result.citations, []);
});

test('retrieves both concepts for HLV vs Needs and Whole Life vs Term comparisons', () => {
  const hlvVsNeeds = answerFromEvidence({
    message: 'What is the difference between HLV and Needs Approach?',
    knowledgeBase,
  });
  assert.match(hlvVsNeeds.answer, /Human Life Value/i);
  assert.match(hlvVsNeeds.answer, /Needs approach/i);
  assert.ok(hlvVsNeeds.citations.some((c) => c.includes('Human Life Value')));
  assert.ok(hlvVsNeeds.citations.some((c) => c.includes('Needs approach')));

  const wholeVsTerm = answerFromEvidence({
    message: 'What is the difference between whole life and term plan?',
    knowledgeBase,
  });
  assert.match(wholeVsTerm.answer, /Whole life insurance/i);
  assert.match(wholeVsTerm.answer, /Term insurance/i);
  assert.doesNotMatch(wholeVsTerm.answer, /Group term life/i);
});

test('compares two named products side by side instead of dropping the first', () => {
  const result = answerFromEvidence({
    message: 'Compare Saffron Kesaro Term and Saffron Kesaro Return',
    knowledgeBase,
  });
  assert.match(result.answer, /Saffron Kesaro Term/);
  assert.match(result.answer, /Saffron Kesaro Return/);
  assert.ok(result.citations.some((c) => c.includes('PRD-X4CBUF')));
  assert.ok(result.citations.some((c) => c.includes('PRD-VDIJSF')));
});

test('lists ULIP charge concepts and product sum-assured / suicide / smoker facts accurately', () => {
  const ulipCharges = answerFromEvidence({
    message: 'What are the charges in ULIP?',
    knowledgeBase,
  });
  assert.match(ulipCharges.answer, /allocation charge/i);
  assert.match(ulipCharges.answer, /Mortality charge/i);

  const saRange = answerFromEvidence({
    message: 'What is the minimum and maximum sum assured?',
    selectedProductId: 'PRD-X4CBUF',
    knowledgeBase,
  });
  assert.match(saRange.answer, /₹25,00,000 to ₹25,00,00,000/);

  const suicideClause = answerFromEvidence({
    message: 'What is the waiting period or suicide clause?',
    selectedProductId: 'PRD-X4CBUF',
    knowledgeBase,
  });
  assert.match(suicideClause.answer, /Suicide within 12 months/i);

  const smokerQuery = answerFromEvidence({
    message: 'Can a smoker buy this plan?',
    selectedProductId: 'PRD-X4CBUF',
    knowledgeBase,
  });
  assert.match(smokerQuery.answer, /Medical underwriting/i);
  assert.doesNotMatch(smokerQuery.answer, /ULIP/);
});

test('refuses unrelated out-of-domain queries instead of single-word false matches', () => {
  const result = answerFromEvidence({
    message: 'How do I file a tax return?',
    knowledgeBase,
  });
  assert.match(result.answer, /couldn’t find (?:that detail|tax-filing)/i);
  assert.deepEqual(result.citations, []);
});
