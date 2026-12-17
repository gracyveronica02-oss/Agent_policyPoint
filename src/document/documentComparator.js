import { buildClaimsTrustReport } from './reportBuilder.js';

export const COMPARISON_STATUSES = Object.freeze({
  MATCH: 'MATCH',
  MISMATCH: 'MISMATCH',
  NOT_FOUND: 'NOT FOUND',
  NEEDS_MANUAL_REVIEW: 'NEEDS MANUAL REVIEW',
});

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

const MONTHS = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12',
};

function normalizeCurrencyAmount(text) {
  const cleaned = text
    .replace(/^(?:rs\.?|inr|₹)\s*/i, '')
    .replace(/\/-$/g, '')
    .replace(/,/g, '');
  const numericMatch = cleaned.match(/\d+(?:\.\d+)?/);
  if (!numericMatch) return text.replace(/[^\d]/g, '');
  const parsed = Number(numericMatch[0]);
  return Number.isFinite(parsed) ? String(parsed) : numericMatch[0];
}

function normalizeDate(text) {
  const isoDate = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (isoDate) return `${isoDate[1]}-${isoDate[2].padStart(2, '0')}-${isoDate[3].padStart(2, '0')}`;
  const localDate = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (localDate) return `${localDate[3]}-${localDate[2].padStart(2, '0')}-${localDate[1].padStart(2, '0')}`;
  const dayMonthYear = text.match(/^(\d{1,2})[\s,-]+([a-z]{3,9})[\s,-]+(\d{4})$/i);
  if (dayMonthYear && MONTHS[dayMonthYear[2].toLowerCase()]) {
    return `${dayMonthYear[3]}-${MONTHS[dayMonthYear[2].toLowerCase()]}-${dayMonthYear[1].padStart(2, '0')}`;
  }
  const monthDayYear = text.match(/^([a-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/i);
  if (monthDayYear && MONTHS[monthDayYear[1].toLowerCase()]) {
    return `${monthDayYear[3]}-${MONTHS[monthDayYear[1].toLowerCase()]}-${monthDayYear[2].padStart(2, '0')}`;
  }
  return text.replace(/\s+/g, ' ');
}

function normalizeValue(field, value) {
  const text = String(value ?? '').trim().toLowerCase();
  if (['sumAssured', 'premium'].includes(field)) return normalizeCurrencyAmount(text);
  if (field === 'paymentFrequency' || field === 'nomineeRelationship') {
    return text.replace(/[^a-z]/g, '');
  }
  if (field === 'dob' || field === 'policyStartDate') return normalizeDate(text);
  return text.replace(/\s+/g, ' ');
}

function levenshteinDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j += 1) dp[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function normalizeOcrConfusables(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/rn/g, 'm')
    .replace(/[0]/g, 'o')
    .replace(/[1|l]/g, 'i')
    .replace(/[5]/g, 's')
    .replace(/[8]/g, 'b')
    .replace(/\s+/g, ' ')
    .trim();
}

function isLikelyOcrUncertainty(field, enteredNormalized, extractedNormalized, extractedMeta) {
  if (extractedMeta?.uncertain) return true;
  if (typeof extractedMeta?.confidence === 'number' && extractedMeta.confidence < 75) return true;
  if (!enteredNormalized || !extractedNormalized) return false;

  if (normalizeOcrConfusables(enteredNormalized) === normalizeOcrConfusables(extractedNormalized)) {
    return true;
  }
  if (!['sumAssured', 'premium', 'dob', 'policyStartDate'].includes(field)
    && Math.max(enteredNormalized.length, extractedNormalized.length) >= 5
    && levenshteinDistance(enteredNormalized, extractedNormalized) <= 2) {
    return true;
  }
  return false;
}

export function comparePolicyFields(enteredFields = {}, extractedFields = {}) {
  return POLICY_FIELDS.map(([key, label]) => {
    const enteredValue = String(enteredFields[key] ?? '').trim();
    const extracted = extractedFields[key];
    const extractedMeta = typeof extracted === 'object' && extracted ? extracted : null;
    const extractedValue = typeof extracted === 'string' ? extracted : extracted?.value ?? '';
    const enteredNorm = normalizeValue(key, enteredValue);
    const extractedNorm = normalizeValue(key, extractedValue);

    let status;
    let nextAction;

    if (!extractedValue) {
      status = COMPARISON_STATUSES.NOT_FOUND;
      nextAction = 'Check the original policy or ask the insurer to confirm this field.';
    } else if (!enteredValue) {
      status = COMPARISON_STATUSES.NEEDS_MANUAL_REVIEW;
      nextAction = 'Entered value was blank while text was found in the document; verify against the original policy.';
    } else if (enteredNorm === extractedNorm) {
      if (extractedMeta?.uncertain || (typeof extractedMeta?.confidence === 'number' && extractedMeta.confidence < 75)) {
        status = COMPARISON_STATUSES.NEEDS_MANUAL_REVIEW;
        nextAction = 'OCR scan confidence is low; confirm this reading against the original policy.';
      } else {
        status = COMPARISON_STATUSES.MATCH;
        nextAction = 'No discrepancy detected; verify against the original policy.';
      }
    } else if (isLikelyOcrUncertainty(key, enteredNorm, extractedNorm, extractedMeta)) {
      status = COMPARISON_STATUSES.NEEDS_MANUAL_REVIEW;
      nextAction = 'Uncertain OCR reading or minor text difference detected; verify manually against the original policy.';
    } else {
      status = COMPARISON_STATUSES.MISMATCH;
      nextAction = 'Review the original policy and request a correction if the discrepancy is confirmed.';
    }

    return {
      key,
      field: label,
      enteredValue,
      extractedValue,
      status,
      page: extractedMeta?.page ?? null,
      ...(typeof extractedMeta?.confidence === 'number' ? { confidence: extractedMeta.confidence } : {}),
      ...(extractedMeta?.uncertain ? { uncertain: true } : {}),
      nextAction,
    };
  });
}

export { buildClaimsTrustReport };
