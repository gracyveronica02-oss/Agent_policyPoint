const LABELS = {
  insuredName: ['insured full name', 'insured name', 'life assured', 'name of life assured', 'policyholder name', 'name of insured'],
  dob: ['date of birth', 'dob', 'birth date'],
  nomineeName: ['nominee name', 'nominee'],
  nomineeRelationship: ['nominee relationship', 'relationship with nominee', 'relationship'],
  policyNumber: ['policy number', 'policy no', 'policy no.'],
  sumAssured: ['sum assured', 'sum insured', 'basic sum assured'],
  premium: ['premium amount', 'modal premium', 'annual premium', 'premium'],
  paymentFrequency: ['payment frequency', 'premium frequency', 'premium mode', 'payment mode'],
  policyStartDate: ['policy start date', 'commencement date', 'date of commencement', 'inception date'],
};

function normalizeLabel(label) {
  return label.toLowerCase().replace(/[^a-z]/g, '');
}

function stripValue(value) {
  return value.trim().replace(/^[\s:=-]+|[\s;|]+$/g, '').slice(0, 160);
}

const LOW_OCR_CONFIDENCE_THRESHOLD = 75;

function isUncertainOcrValue(field, value, confidence, source) {
  if (typeof confidence === 'number' && confidence < LOW_OCR_CONFIDENCE_THRESHOLD) {
    return true;
  }
  if (/[\uFFFD]|\?{2,}/.test(value)) return true;
  if (source === 'ocr' && ['sumAssured', 'premium'].includes(field) && /[ol]/i.test(value.replace(/^(?:rs\.?|inr|₹)/i, ''))) {
    return true;
  }
  return false;
}

export function extractPolicyFields(pages) {
  const extracted = {};
  const normalizedLabels = Object.entries(LABELS)
    .flatMap(([field, labels]) => labels.map((label) => [field, normalizeLabel(label)]))
    .sort((a, b) => b[1].length - a[1].length);

  for (const page of pages ?? []) {
    const pageText = typeof page === 'string' ? page : page?.text;
    const pageNumber = typeof page === 'string' ? 1 : page?.pageNumber ?? 1;
    const pageSource = typeof page === 'string' ? null : page?.source ?? null;
    const pageConfidence = typeof page === 'string' ? null : page?.confidence ?? null;
    const ocrLines = typeof page === 'string' || !Array.isArray(page?.lines) ? null : page.lines;

    const lines = String(pageText ?? '').split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const separator = line.match(/^\s*[\W]*([^:|—–-]{2,60})\s*(?:[:|—–]|\s-\s)\s*(.*?)\s*$/)
        ?? line.match(/^\s*[\W]*([A-Za-z][A-Za-z .]{2,40}?)\s{2,}(.*?)\s*$/);
      if (!separator) continue;
      const label = normalizeLabel(separator[1]);
      const matchingField = normalizedLabels.find(([, normalized]) => (
        label === normalized || label.startsWith(normalized)
      ));
      if (!matchingField) continue;
      const [field] = matchingField;
      const value = stripValue(separator[2]);
      if (!value || extracted[field]) continue;

      const matchedOcrLine = ocrLines?.find((entry) => entry.text && line.trim() && entry.text.includes(line.trim()))
        ?? ocrLines?.[index];
      const confidence = typeof matchedOcrLine?.confidence === 'number'
        ? matchedOcrLine.confidence
        : pageConfidence;
      const uncertain = isUncertainOcrValue(field, value, confidence, pageSource);
      extracted[field] = {
        value,
        page: pageNumber,
        ...(typeof confidence === 'number' ? { confidence: Math.round(confidence) } : {}),
        ...(uncertain ? { uncertain: true } : {}),
      };
    }
  }
  return extracted;
}
