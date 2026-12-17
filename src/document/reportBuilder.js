import { COMPARISON_STATUSES } from './documentComparator.js';

export function buildClaimsTrustReport(fields, { pages = [] } = {}) {
  const pageList = Array.isArray(pages) ? pages : [];
  const totalExtractedChars = pageList.reduce((sum, page) => {
    const text = typeof page === 'string' ? page : page?.text ?? '';
    return sum + text.trim().length;
  }, 0);
  const ocrPages = pageList.filter((page) => typeof page === 'object' && page?.source === 'ocr' && typeof page.confidence === 'number');
  const avgOcrConfidence = ocrPages.length > 0
    ? Math.round(ocrPages.reduce((sum, page) => sum + page.confidence, 0) / ocrPages.length)
    : null;

  let ocrWarning = null;
  if (pageList.length > 0 && totalExtractedChars === 0) {
    ocrWarning = 'No readable text could be extracted from this document. Verify every field manually against the original policy.';
  } else if (avgOcrConfidence != null && avgOcrConfidence < 70) {
    ocrWarning = `OCR scan confidence is low (${avgOcrConfidence}%). Uncertain fields are marked for manual review rather than treated as definite mismatches.`;
  }

  const matchingFields = fields.filter((row) => row.status === COMPARISON_STATUSES.MATCH);
  const mismatchingFields = fields.filter((row) => row.status === COMPARISON_STATUSES.MISMATCH);
  const missingFields = fields.filter((row) => row.status === COMPARISON_STATUSES.NOT_FOUND);
  const manualReviewFields = fields.filter((row) => row.status === COMPARISON_STATUSES.NEEDS_MANUAL_REVIEW);

  return {
    fields,
    matchingFields,
    mismatchingFields,
    missingFields,
    manualReviewFields,
    summary: {
      total: fields.length,
      matchCount: matchingFields.length,
      mismatchCount: mismatchingFields.length,
      notFoundCount: missingFields.length,
      manualReviewCount: manualReviewFields.length,
      ...(avgOcrConfidence != null ? { avgOcrConfidence } : {}),
    },
    ...(ocrWarning ? { ocrWarning } : {}),
    disclaimer: 'This is a document consistency check only; it does not guarantee claim approval or replace insurer verification.',
  };
}
