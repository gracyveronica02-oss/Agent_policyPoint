const STOP_WORDS = new Set([
  'a', 'about', 'an', 'and', 'are', 'can', 'do', 'does', 'for', 'from', 'how',
  'i', 'in', 'is', 'it', 'me', 'my', 'of', 'on', 'or', 'please', 'the', 'this',
  'to', 'what', 'when', 'where', 'which', 'who', 'why', 'with', 'you', 'your',
]);

const CALCULATION_FIELDS = [
  ['requiredCoverage', 'Estimated required coverage'],
  ['requiredCover', 'Estimated required coverage'],
  ['existingCoverage', 'Existing life cover'],
  ['additionalCoverage', 'Additional cover required'],
  ['protectionGap', 'Protection gap'],
  ['recommendedCover', 'Recommended cover'],
  ['hlv', 'Human Life Value estimate'],
  ['needsApproach', 'Needs Approach estimate'],
  ['premium', 'Premium from the selected official quote'],
  ['annualPremium', 'Annual premium from the selected official quote'],
  ['monthlyPremium', 'Monthly premium from the selected official quote'],
  ['termYears', 'Selected policy term in years'],
  ['premiumFrequency', 'Selected premium frequency'],
  ['premiumSource', 'Premium quote source'],
  ['method', 'Calculation method'],
  ['recommendationExplanation', 'Provided recommendation explanation'],
];

function tokenize(value) {
  return String(value ?? '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu)
    ?.filter((word) => word.length > 1 && !STOP_WORDS.has(word)) ?? [];
}

function scoreText(queryTokens, text) {
  const words = new Set(tokenize(text));
  return queryTokens.reduce((score, token) => score + (words.has(token) ? 1 : 0), 0);
}

function toCalculationEvidence(calculationContext) {
  if (!calculationContext || typeof calculationContext !== 'object') return [];

  const facts = CALCULATION_FIELDS.flatMap(([key, label]) => {
    const value = calculationContext[key];
    if (['premium', 'annualPremium', 'monthlyPremium'].includes(key)
      && calculationContext.premiumSource !== 'premium_rates.csv') {
      return [];
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return [{ label, value: new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(value) }];
    }
    if (typeof value === 'string' && value.trim()
      && value.length <= (key === 'recommendationExplanation' ? 300 : 120)) {
      return [{ label, value: value.trim() }];
    }
    return [];
  });
  if (Array.isArray(calculationContext.recommendationReasons)) {
    for (const reason of calculationContext.recommendationReasons.slice(0, 5)) {
      if (typeof reason === 'string' && reason.trim() && reason.length <= 160) {
        facts.push({ label: 'Provided recommendation rule', value: reason.trim() });
      }
    }
  }
  return facts.map((fact, index) => ({
    id: `calculation-${index}`,
    source: 'Provided calculation result',
    text: `${fact.label}: ${fact.value}`,
    score: 0,
    kind: 'calculation',
  }));
}

function glossaryEntries(markdown) {
  return String(markdown ?? '')
    .split(/\r?\n/)
    .flatMap((line, index) => {
      const match = line.match(/^\s*-\s+\*\*(.+?)\*\*:?\s*(.+)$/);
      if (!match) return [];
      return [{
        id: `glossary-${index}`,
        term: match[1].replace(/:$/, ''),
        source: `Glossary: ${match[1].replace(/:$/, '')}`,
        text: `${match[1].replace(/:$/, '')}: ${match[2]}`,
        kind: 'glossary',
      }];
    });
}

function productFacts(product, products) {
  const exclusionReference = String(product.key_exclusions ?? '').match(/^As for (.+?)\.$/i);
  const referencedProduct = exclusionReference && products.find(
    (candidate) => candidate.product_name.toLowerCase() === exclusionReference[1].toLowerCase(),
  );
  const exclusions = referencedProduct
    ? {
      source: `Product ${product.product_id} reference and Product ${referencedProduct.product_id}: ${referencedProduct.product_name}`,
      text: `Key exclusions (referenced by ${product.product_name}): ${referencedProduct.key_exclusions}`,
    }
    : {
      source: `Product ${product.product_id}: ${product.product_name}`,
      text: `Key exclusions: ${product.key_exclusions}`,
    };
  const facts = [
    ['overview', 'Overview', product.plain_language_summary],
    ['features', 'Key features', product.key_features],
    ['death-benefit', 'Death benefit', product.death_benefit],
    ['maturity-benefit', 'Maturity benefit', product.maturity_benefit],
    ['term', 'Policy term', product.policy_term_rule],
    ['eligibility', 'Entry-age eligibility', `Entry age ${product.min_entry_age}–${product.max_entry_age}; maximum maturity age ${product.max_maturity_age}.`],
    ['premium-options', 'Premium payment options', product.premium_payment_options],
  ];
  const productDocuments = facts
    .filter(([, , text]) => typeof text === 'string' && text.trim())
    .map(([key, label, text]) => ({
      id: `product-${product.product_id}-${key}`,
      source: `Product ${product.product_id}: ${product.product_name}`,
      text: `${label}: ${text}`,
      kind: 'product',
      productId: product.product_id,
    }));
  if (product.key_exclusions?.trim()) {
    productDocuments.push({
      id: `product-${product.product_id}-exclusions`,
      source: exclusions.source,
      text: exclusions.text,
      kind: 'product',
      productId: product.product_id,
    });
  }
  return productDocuments;
}

export function sanitizeCalculationContext(calculationContext) {
  const safeContext = Object.fromEntries(
    CALCULATION_FIELDS
      .filter(([key]) => Object.hasOwn(calculationContext ?? {}, key))
      .map(([key]) => [key, calculationContext[key]])
      .filter(([key, value]) => {
        if (['premium', 'annualPremium', 'monthlyPremium'].includes(key)) {
          return typeof value === 'number' && Number.isFinite(value)
            && calculationContext?.premiumSource === 'premium_rates.csv';
        }
        if (key === 'premiumSource') return value === 'premium_rates.csv';
        if (key === 'method') return typeof value === 'string' && /^[a-z -]{1,40}$/i.test(value);
        if (key === 'recommendationExplanation') {
          return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 300;
        }
        if (key === 'premiumFrequency') {
          return ['annual', 'half-yearly', 'quarterly', 'monthly'].includes(value);
        }
        return typeof value === 'number' && Number.isFinite(value);
      }),
  );
  const reasons = Array.isArray(calculationContext?.recommendationReasons)
    ? calculationContext.recommendationReasons
      .filter((reason) => typeof reason === 'string' && reason.trim() && reason.length <= 160)
      .slice(0, 5)
    : [];
  if (reasons.length) safeContext.recommendationReasons = reasons;
  return Object.keys(safeContext).length ? safeContext : null;
}

export function retrieveEvidence({
  question,
  selectedProductId,
  calculationContext,
  knowledgeBase,
  limit = 6,
}) {
  const queryTokens = tokenize(question);
  const products = Array.isArray(knowledgeBase?.products) ? knowledgeBase.products : [];
  const selectedProduct = selectedProductId
    ? products.find((product) => product.product_id === selectedProductId)
    : null;
  const namedProduct = !selectedProduct && products.find((product) => (
    String(question).toLowerCase().includes(String(product.product_name).toLowerCase())
    || String(question).toLowerCase().includes(String(product.product_id).toLowerCase())
  ));
  const targetProduct = selectedProduct ?? namedProduct;
  const productDetailIntent = /\b(exclusion|exclusions|key\s+features|death\s+benefit|maturity\s+benefit|eligibility)\b/i.test(question);
  const requestedProductFields = new Set();
  if (/\b(feature|features)\b/i.test(question)) requestedProductFields.add('features');
  if (/\b(term|tenure)\b/i.test(question)) requestedProductFields.add('term');
  if (/\b(exclusion|exclusions)\b/i.test(question)) requestedProductFields.add('exclusions');
  if (/\bdeath\s+benefit\b/i.test(question)) requestedProductFields.add('death-benefit');
  if (/\b(maturity|survival)\s+benefit\b/i.test(question)) requestedProductFields.add('maturity-benefit');
  if (/\b(eligibility|eligible|entry\s+age)\b/i.test(question)) requestedProductFields.add('eligibility');
  if (/\b(payment\s+options|payment\s+frequency|premium\s+mode)\b/i.test(question)) {
    requestedProductFields.add('premium-options');
  }

  const productDocs = (targetProduct ? [targetProduct] : products)
    .flatMap((product) => productFacts(product, products))
    .map((fact) => ({
      ...fact,
      score: scoreText(queryTokens, fact.text),
    }))
    .filter((fact) => targetProduct || fact.score > 0)
    .sort((a, b) => b.score - a.score);
  const glossaryDocs = (targetProduct && productDetailIntent ? [] : glossaryEntries(knowledgeBase?.glossary))
    .map((entry) => ({
      ...entry,
      score: scoreText(queryTokens, entry.text) + scoreText(queryTokens, entry.term),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
  const recommendationIntent = /\b(recommendation|recommended|recommend)\b/i.test(question);
  const calcDocs = toCalculationEvidence(calculationContext)
    .map((entry) => ({
      ...entry,
      score: scoreText(queryTokens, entry.text)
        + (recommendationIntent && /recommendation/i.test(entry.text) ? 3 : 0),
    }))
    .filter((entry) => entry.score > 0);

  const explicitlyRequestedProductDocs = targetProduct
    ? productDocs.filter((fact) => [...requestedProductFields].some(
      (field) => fact.id.endsWith(`-${field}`),
    ))
    : [];
  if (explicitlyRequestedProductDocs.length > 0) {
    return [...explicitlyRequestedProductDocs, ...calcDocs]
      .slice(0, Math.max(1, Math.min(limit, 10)));
  }

  const glossaryIntent = !targetProduct
    && /\b(define|meaning|explain|what\s+is|what\s+does\b.*\bmean)\b/i.test(question);
  const ranked = [...calcDocs, ...productDocs, ...glossaryDocs]
    .sort((a, b) => b.score - a.score
      || (glossaryIntent ? Number(b.kind === 'glossary') - Number(a.kind === 'glossary') : 0));
  const bestScore = ranked[0]?.score ?? 0;
  return ranked
    .filter((entry) => entry.score >= bestScore - 1)
    .slice(0, Math.max(1, Math.min(limit, 10)));
}
