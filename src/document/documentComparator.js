export const POLICY_FIELDS = Object.freeze([
  ['insuredName', 'Insured name'],
  ['dob', 'Date of birth'],
  ['nomineeName', 'Nominee name'],
  ['nomineeRelationship', 'Nominee relationship'],
  ['policyNumber', 'Policy number'],
  ['sumAssured', 'Sum assured'],
  ['premium', 'Premium'],
  ['paymentFrequency', 'Payment frequency'],
  ['policyStartDate', 'Policy start date'],
]);

function normalizeValue(field, value) {
  const text = String(value ?? '').trim().toLowerCase();
  if (['sumAssured', 'premium'].includes(field)) return text.replace(/[^\d.]/g, '');
  if (field === 'paymentFrequency' || field === 'nomineeRelationship') {
    return text.replace(/[^a-z]/g, '');
  }
  if (field === 'dob' || field === 'policyStartDate') {
    const isoDate = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (isoDate) return `${isoDate[1]}-${isoDate[2].padStart(2, '0')}-${isoDate[3].padStart(2, '0')}`;
    const localDate = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (localDate) return `${localDate[3]}-${localDate[2].padStart(2, '0')}-${localDate[1].padStart(2, '0')}`;
  }
  return text.replace(/\s+/g, ' ');
}

export function comparePolicyFields(enteredFields = {}, extractedFields = {}) {
  return POLICY_FIELDS.map(([key, label]) => {
    const enteredValue = String(enteredFields[key] ?? '').trim();
    const extracted = extractedFields[key];
    const extractedValue = typeof extracted === 'string' ? extracted : extracted?.value ?? '';
    const status = !extractedValue
      ? 'missing'
      : normalizeValue(key, enteredValue) === normalizeValue(key, extractedValue)
        ? 'matching'
        : 'mismatching';
    const nextAction = status === 'matching'
      ? 'No discrepancy detected; verify against the original policy.'
      : status === 'missing'
        ? 'Check the original policy or ask the insurer to confirm this field.'
        : 'Review the original policy and request a correction if the discrepancy is confirmed.';

    return {
      key,
      field: label,
      enteredValue,
      extractedValue,
      status,
      page: extracted?.page ?? null,
      nextAction,
    };
  });
}

export function buildClaimsTrustReport(fields) {
  return {
    fields,
    matchingFields: fields.filter((row) => row.status === 'matching'),
    mismatchingFields: fields.filter((row) => row.status === 'mismatching'),
    missingFields: fields.filter((row) => row.status === 'missing'),
    disclaimer: 'This is a document consistency check only; it does not guarantee claim approval or replace insurer verification.',
  };
}
