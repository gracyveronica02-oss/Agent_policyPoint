import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import express from 'express';
import { createPlanChatService } from '../../src/ai/chatService.js';
import { createAiChatHandler } from '../../src/server/aiChatRoute.js';
import { validateDocumentFile } from '../../src/document/fileValidation.js';
import { extractPolicyFields } from '../../src/document/fieldExtractor.js';
import { buildClaimsTrustReport, comparePolicyFields } from '../../src/document/documentComparator.js';
import assistantData from '../../src/ai/knowledge-base/assistant-data.json' with { type: 'json' };

const root = new URL('../../src/ai/knowledge-base/', import.meta.url);
const knowledgeBase = {
  products: JSON.parse(await readFile(new URL('products.json', root), 'utf8')),
  glossary: await readFile(new URL('glossary.md', root), 'utf8'),
  assistantData,
};

test('E2E: Express /api/ai/chat route answers supported and unsupported questions safely', async () => {
  const app = express();
  app.use(express.json({ limit: '12kb' }));
  const chatService = createPlanChatService({ knowledgeBase });
  app.post('/api/ai/chat', createAiChatHandler({ chatService }));

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/api/ai/chat`;

  try {
    const productRes = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'What are the exclusions for this plan?',
        selectedProductId: 'PRD-X4CBUF',
        explanationMode: 'beginner',
      }),
    });
    assert.equal(productRes.status, 200);
    const productPayload = await productRes.json();
    assert.match(productPayload.answer, /Suicide within 12 months/i);
    assert.ok(productPayload.citations.some((c) => c.includes('PRD-X4CBUF')));

    const claimRes = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Will my claim be guaranteed to pass?' }),
    });
    assert.equal(claimRes.status, 200);
    const claimPayload = await claimRes.json();
    assert.match(claimPayload.answer, /can’t determine or guarantee claim approval/i);

    const invalidRes = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '   ' }),
    });
    assert.equal(invalidRes.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('E2E: Claims Trust Test rejects invalid files and produces full 9-field report', () => {
  assert.throws(
    () => validateDocumentFile({ name: 'notes.txt', type: 'text/plain', size: 100 }),
    /Choose a PDF, PNG, or JPEG/i,
  );
  assert.throws(
    () => validateDocumentFile({ name: 'big.pdf', type: 'application/pdf', size: 6 * 1024 * 1024 }),
    /5 MB/i,
  );

  const samplePages = [
    {
      pageNumber: 1,
      source: 'pdf-text',
      confidence: 100,
      text: [
        'Insured Name: Aarav Sample',
        'Date of Birth: 14 Aug 1992',
        'Policy Number: POL-SAMPLE-001',
        'Policy Start Date: 2024-01-15',
      ].join('\n'),
    },
    {
      pageNumber: 2,
      source: 'pdf-text',
      confidence: 100,
      text: [
        'Nominee Name: Kavya Sample',
        'Nominee Relationship: Spouse',
        'Sum Assured: Rs. 1,00,00,000/-',
        'Annual Premium: INR 15,000',
      ].join('\n'),
    },
  ];

  const extracted = extractPolicyFields(samplePages);
  const rows = comparePolicyFields(
    {
      insuredName: 'Aarav Sample',
      dob: '1992-08-14',
      nomineeName: 'Kavya Sample',
      nomineeRelationship: 'Spouse',
      policyNumber: 'POL-SAMPLE-999',
      sumAssured: '10000000',
      premium: '15000',
      paymentFrequency: 'Annual',
      policyStartDate: '15/01/2024',
    },
    extracted,
  );
  const report = buildClaimsTrustReport(rows, { pages: samplePages });

  assert.equal(report.fields.length, 9);
  assert.equal(report.summary.matchCount, 7);
  assert.equal(report.summary.mismatchCount, 1);
  assert.equal(report.summary.notFoundCount, 1);
  assert.equal(report.fields.find((r) => r.key === 'sumAssured').page, 2);
  assert.equal(report.fields.find((r) => r.key === 'policyNumber').status, 'MISMATCH');
  assert.equal(report.fields.find((r) => r.key === 'paymentFrequency').status, 'NOT FOUND');
  assert.match(report.disclaimer, /does not guarantee claim approval/i);
});
