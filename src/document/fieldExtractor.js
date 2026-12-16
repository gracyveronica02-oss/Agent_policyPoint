const LABELS = {
  insuredName: ['insured full name', 'insured name', 'life assured', 'name of life assured', 'policyholder name', 'name of insured'],
  dob: ['date of birth', 'dob', 'birth date'],
  nomineeName: ['nominee name', 'nominee'],
  nomineeRelationship: ['nominee relationship', 'relationship with nominee', 'relationship'],
  policyNumber: ['policy number', 'policy no', 'policy no.'],
  sumAssured: ['sum assured', 'sum insured', 'basic sum assured'],
  premium: ['premium amount', 'modal premium', 'premium'],
  paymentFrequency: ['payment frequency', 'premium frequency', 'premium mode', 'payment mode'],
  policyStartDate: ['policy start date', 'commencement date', 'inception date'],
};

function normalizeLabel(label) {
  return label.toLowerCase().replace(/[^a-z]/g, '');
}

function stripValue(value) {
  return value.trim().replace(/^[\s:=-]+|[\s;|]+$/g, '').slice(0, 160);
}

export function extractPolicyFields(pages) {
  const extracted = {};
  const normalizedLabels = Object.entries(LABELS)
    .flatMap(([field, labels]) => labels.map((label) => [field, normalizeLabel(label)]))
    .sort((a, b) => b[1].length - a[1].length);

  for (const page of pages ?? []) {
    const pageText = typeof page === 'string' ? page : page?.text;
    const pageNumber = typeof page === 'string' ? 1 : page?.pageNumber ?? 1;
    for (const line of String(pageText ?? '').split(/\r?\n/)) {
      const separator = line.match(/^\s*[\W]*([^:|]{2,60})\s*[:|]\s*(.*?)\s*$/);
      if (!separator) continue;
      const label = normalizeLabel(separator[1]);
      const matchingField = normalizedLabels.find(([, normalized]) => (
        label === normalized || label.startsWith(normalized)
      ));
      if (!matchingField) continue;
      const [field] = matchingField;
      const value = stripValue(separator[2]);
      if (value && !extracted[field]) extracted[field] = { value, page: pageNumber };
    }
  }
  return extracted;
}
