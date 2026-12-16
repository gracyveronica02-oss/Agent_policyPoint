import test from 'node:test';
import assert from 'node:assert/strict';
import { extractPolicyFields } from '../src/document/fieldExtractor.js';
import { buildClaimsTrustReport, comparePolicyFields } from '../src/document/documentComparator.js';

test('extracts labelled fields and remembers page references', () => {
  const fields = extractPolicyFields([
    { pageNumber: 1, text: 'Insured Name: Neel Sample\nDate of Birth: 1990-02-03\nPolicy Number: DEMO-123' },
    { pageNumber: 2, text: 'Nominee Name: Mira Sample\nSum Assured: Rs 1,000,000' },
  ]);
  assert.deepEqual(fields.insuredName, { value: 'Neel Sample', page: 1 });
  assert.deepEqual(fields.nomineeName, { value: 'Mira Sample', page: 2 });
  assert.deepEqual(fields.sumAssured, { value: 'Rs 1,000,000', page: 2 });
});

test('compares all requested fields into matching, mismatching and missing states', () => {
  const entered = {
    insuredName: 'Neel Sample',
    dob: '1990-02-03',
    policyNumber: 'DEMO-123',
    sumAssured: '1000000',
    premium: '12000',
  };
  const extracted = {
    insuredName: { value: 'Neel Sample', page: 1 },
    dob: { value: '1990-02-03', page: 1 },
    policyNumber: { value: 'DEMO-999', page: 1 },
    sumAssured: { value: 'Rs 1,000,000', page: 2 },
    premium: { value: 'Rs 10,000', page: 2 },
  };
  const rows = comparePolicyFields(entered, extracted);
  const report = buildClaimsTrustReport(rows);

  assert.equal(rows.length, 9);
  assert.equal(rows.find((row) => row.key === 'insuredName').status, 'matching');
  assert.equal(rows.find((row) => row.key === 'policyNumber').status, 'mismatching');
  assert.equal(rows.find((row) => row.key === 'premium').status, 'mismatching');
  assert.equal(rows.find((row) => row.key === 'nomineeName').status, 'missing');
  assert.equal(rows.find((row) => row.key === 'sumAssured').page, 2);
  assert.equal(report.matchingFields.length, 3);
  assert.equal(report.mismatchingFields.length, 2);
  assert.equal(report.missingFields.length, 4);
  assert.match(report.disclaimer, /does not guarantee claim approval/);
});

test('does not treat two empty values as a match', () => {
  const rows = comparePolicyFields({}, {});
  assert.ok(rows.every((row) => row.status === 'missing'));
});

test('normalizes ISO and day-first dates to the same calendar date', () => {
  const rows = comparePolicyFields(
    { dob: '1990-02-03' },
    { dob: { value: '03/02/1990', page: 1 } },
  );
  assert.equal(rows.find((row) => row.key === 'dob').status, 'matching');
});
