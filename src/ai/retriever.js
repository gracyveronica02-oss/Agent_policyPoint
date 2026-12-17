const STOP_WORDS = new Set([
  'a', 'about', 'an', 'and', 'are', 'can', 'do', 'does', 'for', 'from', 'how',
  'i', 'in', 'is', 'it', 'me', 'my', 'of', 'on', 'or', 'please', 'the', 'this',
  'to', 'what', 'when', 'where', 'which', 'who', 'why', 'with', 'you', 'your',
]);

const RELATED_TERMS = [
  ['age', 'old', 'entry', 'eligible', 'eligibility'],
  ['benefit', 'payout', 'paid', 'pays'],
  ['cover', 'coverage', 'sum assured', 'life cover'],
  ['death', 'dies', 'die'],
  ['duration', 'length', 'term', 'tenure'],
  ['exclusion', 'excluded', 'exclusions'],
  ['feature', 'features', 'includes', 'include'],
  ['frequency', 'often', 'monthly', 'quarterly', 'annual', 'yearly', 'half-yearly'],
  ['investment', 'market', 'fund', 'ulip'],
  ['language', 'languages', 'speak', 'speaks', 'fluent'],
  ['loan', 'mortgage'],
  ['availability', 'available', 'slot', 'slots', 'schedule', 'booking', 'appointment'],
  ['premium', 'cost', 'price', 'pricing'],
  ['profit', 'bonus', 'participating'],
  ['risk', 'risky', 'risk level', 'risk appetite'],
  ['survive', 'survival', 'alive', 'maturity'],
  ['surrender', 'cancel', 'cancellation'],
  ['type', 'category', 'kind'],
];

const RELATED_TERM_INDEX = new Map(
  RELATED_TERMS.flatMap((group) => {
    const terms = [...new Set(group.flatMap((term) => tokenize(term)))];
    return terms.map((term) => [term, terms.filter((related) => related !== term)]);
  }),
);

const CALCULATION_FIELDS = [
  ['requiredCoverage', 'Estimated required coverage'],
  ['requiredCover', 'Estimated required coverage'],
  ['recommendedRequiredCover', 'Estimated required coverage'],
  ['existingCoverage', 'Existing life cover'],
  ['existingLifeCover', 'Existing life cover'],
  ['additionalCoverage', 'Additional cover required'],
  ['protectionGap', 'Protection gap'],
  ['recommendedCover', 'Recommended cover'],
  ['hlv', 'Human Life Value estimate'],
  ['hlvCover', 'Human Life Value estimate'],
  ['needsApproach', 'Needs Approach estimate'],
  ['needsCover', 'Needs Approach estimate'],
  ['grossNeeds', 'Gross family needs'],
  ['usableAssets', 'Usable savings and investments'],
  ['overInsuredBy', 'Over-insured amount'],
  ['supportYears', 'Dependant support years'],
  ['requiredBasis', 'Required cover basis'],
  ['recommendedSumAssured', 'Recommended sum assured'],
  ['recommendedTenure', 'Recommended policy term in years'],
  ['beforeHlv', 'Before-event HLV estimate'],
  ['afterHlv', 'After-event HLV estimate'],
  ['beforeNeeds', 'Before-event Needs estimate'],
  ['afterNeeds', 'After-event Needs estimate'],
  ['beforeGap', 'Before-event protection gap'],
  ['afterGap', 'After-event protection gap'],
  ['eventType', 'Simulated life event'],
  ['premium', 'Premium from the selected official quote'],
  ['annualPremium', 'Annual premium from the selected official quote'],
  ['monthlyPremium', 'Monthly premium from the selected official quote'],
  ['basePremium', 'Base premium from the selected official quote'],
  ['totalPremium', 'Total payable premium from the selected official quote'],
  ['termYears', 'Selected policy term in years'],
  ['premiumFrequency', 'Selected premium frequency'],
  ['premiumSource', 'Premium quote source'],
  ['method', 'Calculation method'],
  ['recommendationExplanation', 'Provided recommendation explanation'],
  ['tradeOffs', 'Provided recommendation trade-offs'],
];

const PREMIUM_VALUE_KEYS = new Set(['premium', 'annualPremium', 'monthlyPremium', 'basePremium', 'totalPremium']);

function hasOfficialRateProvenance(sourceObj) {
  if (!sourceObj || typeof sourceObj !== 'object') return false;
  if (sourceObj.premiumSource === 'premium_rates.csv') return true;
  if (sourceObj.rateSource === 'premium_rates.csv') return true;
  if (sourceObj.rateSource && typeof sourceObj.rateSource === 'object') {
    return typeof sourceObj.rateSource.product_id === 'string'
      || sourceObj.rateSource.source === 'premium_rates.csv';
  }
  return false;
}

function tokenize(value) {
  return String(value ?? '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu)
    ?.filter((word) => word.length > 1 && !STOP_WORDS.has(word)) ?? [];
}

function scoreText(queryTokens, text) {
  const normalize = (token) => token.length > 4 && token.endsWith('s') ? token.slice(0, -1) : token;
  const query = queryTokens.map(normalize);
  const words = new Set(tokenize(text).map(normalize));
  return query.reduce((score, token) => {
    if (words.has(token)) return score + 2;
    return score + ((RELATED_TERM_INDEX.get(token) ?? []).some((related) => words.has(related)) ? 0.35 : 0);
  }, 0);
}

function toCalculationEvidence(calculationContext) {
  if (!calculationContext || typeof calculationContext !== 'object') return [];

  const facts = CALCULATION_FIELDS.flatMap(([key, label]) => {
    const value = calculationContext[key];
    if (PREMIUM_VALUE_KEYS.has(key)
      && calculationContext.premiumSource !== 'premium_rates.csv') {
      return [];
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return [{ label, value: new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(value) }];
    }
    if (typeof value === 'string' && value.trim()
      && value.length <= (key === 'recommendationExplanation' || key === 'tradeOffs' ? 400 : 120)) {
      return [{ label, value: value.trim() }];
    }
    return [];
  });
  if (Array.isArray(calculationContext.recommendationReasons)) {
    for (const reason of calculationContext.recommendationReasons.slice(0, 5)) {
      if (typeof reason === 'string' && reason.trim() && reason.length <= 200) {
        facts.push({ label: 'Provided recommendation rule', value: reason.trim() });
      }
    }
  }
  if (calculationContext.explanations && typeof calculationContext.explanations === 'object') {
    for (const [section, lines] of Object.entries(calculationContext.explanations)) {
      if (!Array.isArray(lines)) continue;
      for (const line of lines.slice(0, 4)) {
        if (typeof line === 'string' && line.trim() && line.length <= 240) {
          facts.push({ label: `${section.toUpperCase()} calculation note`, value: line.trim() });
        }
      }
    }
  }
  if (Array.isArray(calculationContext.needsBreakdown)) {
    for (const item of calculationContext.needsBreakdown.slice(0, 8)) {
      if (item && typeof item.label === 'string' && typeof item.amount === 'number' && Number.isFinite(item.amount)) {
        facts.push({
          label: `Needs breakdown (${item.label})`,
          value: `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(item.amount)}${item.detail ? ` — ${item.detail}` : ''}`,
        });
      }
    }
  }
  if (Array.isArray(calculationContext.assumptions)) {
    for (const item of calculationContext.assumptions.slice(0, 10)) {
      if (item && typeof item.key === 'string' && typeof item.value === 'string') {
        facts.push({ label: `Calculation assumption (${item.key})`, value: item.value });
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
  const deathBenefit = product.variant === 'decreasing_cover_term'
    ? 'If the insured dies during the term, the cover decreases over time to match the remaining loan balance, using the sample 9% annual loan-rate assumption.'
    : product.death_benefit;
  const facts = [
    ['type', 'Plan type', product.product_type],
    ['variant', 'Plan style', String(product.variant ?? '').replaceAll('_', ' ')],
    ['participation', 'Bonus type', product.participation === 'par' ? 'Participating; may share in bonuses, which are not guaranteed.' : 'Non-participating; benefits do not share in bonuses.'],
    ['overview', 'Overview', product.plain_language_summary],
    ['features', 'Key features', product.key_features],
    ['death-benefit', 'Death benefit', deathBenefit],
    ['maturity-benefit', 'Maturity benefit', product.maturity_benefit],
    ['term', 'Policy term and cover range', `${product.policy_term_rule}; sum assured from ₹${new Intl.NumberFormat('en-IN').format(product.min_sum_assured_inr)} to ₹${new Intl.NumberFormat('en-IN').format(product.max_sum_assured_inr)}.`],
    ['eligibility', 'Eligibility', `Entry age ${product.min_entry_age}–${product.max_entry_age}; maximum maturity age ${product.max_maturity_age}${product.min_annual_income_inr ? `; minimum annual income ₹${new Intl.NumberFormat('en-IN').format(product.min_annual_income_inr)}` : ''}.`],
    ['income-limits', 'Income-based cover limit', Array.isArray(product.income_multiple_limits)
      ? product.income_multiple_limits.map((rule) => `ages ${rule.min_age}–${rule.max_age}: up to ${rule.max_multiple_of_annual_income} times annual income`).join('; ')
      : product.max_new_non_term_sa_multiple_of_income
        ? `Up to ${product.max_new_non_term_sa_multiple_of_income} times annual income.`
        : 'No income multiple is listed for this sample product.'],
    ['applicant-rules', 'Applicant rules', product.non_earning_applicant_rule ?? 'No separate non-earning-applicant rule is listed.'],
    ['nri-eligibility', 'NRI eligibility', product.nri_eligible ? 'Eligible (yes) for NRIs under sample product rules.' : 'Not eligible (no) for NRIs under sample product rules.'],
    ['premium-options', 'Premium payment options and frequency', `${product.premium_payment_options ?? ''}; ${product.premium_modes ?? ''}`],
    ['premium-rules', 'Premium payment rules', product.premium_payment_rules],
    ['premium-limits', 'Annual premium limits', [
      product.min_annual_premium_inr != null ? `minimum ₹${new Intl.NumberFormat('en-IN').format(product.min_annual_premium_inr)}` : null,
      product.max_annual_premium_inr != null ? `maximum ₹${new Intl.NumberFormat('en-IN').format(product.max_annual_premium_inr)}` : null,
      product.sa_multiple_of_annual_premium != null ? `sum assured multiple ${product.sa_multiple_of_annual_premium}` : null,
    ].filter(Boolean).join('; ') || 'The sample product record does not list a fixed annual premium limit.'],
    ['survival-benefits', 'Survival benefits', product.survival_benefits],
    ['surrender', 'Surrender and lock-in', `${product.surrender_and_lock_in ?? ''}${product.lock_in_years != null ? ` Lock-in: ${product.lock_in_years} years.` : ''}`],
    ['riders', 'Available riders', Array.isArray(product.riders_allowed) && product.riders_allowed.length
      ? product.riders_allowed.join(', ')
      : 'No riders are listed in the sample data.'],
    ['underwriting', 'Medical underwriting', product.medical_underwriting],
    ['ulip-funds', 'Available ULIP fund IDs', Array.isArray(product.ulip_fund_ids) && product.ulip_fund_ids.length
      ? product.ulip_fund_ids.join(', ')
      : null],
    ['ulip-charges', 'ULIP charges', typeof product.ulip_charges === 'object' && product.ulip_charges
      ? JSON.stringify(product.ulip_charges)
      : product.ulip_charges],
  ];
  const productDocuments = facts
    .filter(([, , text]) => typeof text === 'string' && text.trim())
    .map(([key, label, text]) => ({
      id: `product-${product.product_id}-${key}`,
      source: `Product ${product.product_id}: ${product.product_name}`,
      text: `${label}: ${text}`,
      kind: 'product',
      productId: product.product_id,
      productName: product.product_name,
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

function assistantDataFacts(data, question) {
  if (!data || typeof data !== 'object') return [];
  const facts = [];
  const profiles = data.customer_profile_summary;
  if (profiles) {
    facts.push({
      id: 'dataset-customer-profile-summary',
      source: 'Sample data: customer_profiles.csv (anonymized summary)',
      text: `Customer profile sample: ${profiles.profile_count} synthetic profiles; ages ${profiles.age_range?.join(' to ')} (average ${profiles.average_age}); annual incomes ₹${new Intl.NumberFormat('en-IN').format(profiles.annual_income_range_inr?.[0])} to ₹${new Intl.NumberFormat('en-IN').format(profiles.annual_income_range_inr?.[1])} (median ₹${new Intl.NumberFormat('en-IN').format(profiles.median_annual_income_inr)}); ${profiles.city_count} cities. Risk appetite counts: ${JSON.stringify(profiles.risk_appetite_counts)}. Smoker-status counts: ${JSON.stringify(profiles.smoker_status_counts)}. Employment-type counts: ${JSON.stringify(profiles.employment_type_counts)}.`,
      kind: 'dataset',
    });
  }
  const requestedProfileId = String(question ?? '').match(/\bCUS-[A-Z0-9]{8}\b/i)?.[0]?.toUpperCase();
  const requestedProfile = requestedProfileId
    ? (data.customer_profiles ?? []).find((profile) => profile.profile_id === requestedProfileId)
    : null;
  if (requestedProfile) {
    const profile = requestedProfile;
    const money = (value) => typeof value === 'number'
      ? `₹${new Intl.NumberFormat('en-IN').format(value)}`
      : null;
    const loans = (profile.liabilities ?? []).map((loan) => (
      `${loan.loan_type} loan: ${money(loan.outstanding_principal_inr)} outstanding, ${loan.remaining_tenure_months} months remaining`
    ));
    const goals = (profile.goals ?? []).map((goal) => (
      `${goal.goal_type.replaceAll('_', ' ')}: ${money(goal.target_amount_today_inr)} target for ${goal.target_year} (${goal.priority} priority)`
    ));
    const cover = profile.existing_life_cover ?? {};
    const savings = profile.savings_and_investments ?? {};
    facts.push({
      id: `dataset-${profile.profile_id}`,
      source: 'Sample data: customer_profiles.csv (anonymized synthetic record)',
      text: `Synthetic sample profile ${profile.profile_id}: age ${profile.age}, ${profile.gender}, city ${profile.city}, ${profile.marital_status}, ${profile.employment_type}; annual income ${money(profile.annual_income_inr)}; monthly household expenses ${money(profile.monthly_household_expenses_inr)}; ${profile.dependents} dependents. Loans: ${loans.join('; ') || 'none listed'}. Existing cover: employer ${money(cover.employer_group_inr)}, individual ${money(cover.individual_inr)}. Savings and investments: liquid ${money(savings.liquid_savings_inr)}, market ${money(savings.market_investments_inr)}, retirement ${money(savings.retirement_savings_inr)}. Goals: ${goals.join('; ') || 'none listed'}. Risk appetite ${profile.risk_appetite}; monthly premium budget ${money(profile.monthly_premium_budget_inr)}; preferred policy term ${profile.preferred_policy_term_years} years; preferred language ${profile.preferred_language}.`,
      kind: 'dataset',
    });
  }
  if (data.goal_counts) {
    facts.push({
      id: 'dataset-customer-goals',
      source: 'Sample data: customer_goals.csv',
      text: `Customer financial goals in the sample: ${Object.entries(data.goal_counts)
        .map(([goal, count]) => `${goal.replaceAll('_', ' ')}: ${count}`)
        .join('; ')}.`,
      kind: 'dataset',
    });
  }
  for (const advisor of data.advisors ?? []) {
    facts.push({
      id: `dataset-${advisor.advisor_id}`,
      source: 'Sample data: advisors.csv',
      text: `Advisor ${advisor.advisor_name} (${advisor.advisor_id}); languages: ${advisor.languages}; specialisations: ${advisor.specialisations.replaceAll('_', ' ')}; consultation modes: ${advisor.consultation_modes}; experience: ${advisor.years_experience} years; sample rating: ${advisor.rating} from ${advisor.review_count} reviews; working days: ${advisor.working_days}; hours: ${advisor.shift_start}–${advisor.shift_end}.`,
      kind: 'dataset',
    });
  }
  const slots = data.advisor_slot_snapshot;
  if (slots) {
    facts.push({
      id: 'dataset-advisor-slot-snapshot',
      source: 'Sample data: advisor_slots.csv',
      text: `Historical sample snapshot for advisor slots (not live or bookable): ${slots.status_counts?.available ?? 0} marked available and ${slots.status_counts?.booked ?? 0} booked out of ${slots.total_slots}; sample dates ${slots.date_range?.[0]} to ${slots.date_range?.[1]}.`,
      kind: 'dataset',
    });
  }
  for (const rates of data.premium_rate_summary ?? []) {
    facts.push({
      id: `dataset-premium-rates-${rates.product_id}`,
      source: 'Sample data: premium_rates.csv',
      text: `Premium rate-table coverage for ${rates.product_id}: ${rates.row_count} sample rate rows; rate per ₹1,000 sum assured ranges from ₹${rates.rate_per_1000_sa_range_inr[0]} to ₹${rates.rate_per_1000_sa_range_inr[1]}; entry ages ${rates.entry_age_range.join(' to ')}; policy terms ${rates.policy_term_range.join(' to ')} years; payment options ${rates.payment_options.join(', ')}. These are table rates, not a complete customer quote.`,
      kind: 'dataset',
    });
  }
  for (const rider of data.riders ?? []) {
    facts.push({
      id: `dataset-${rider.rider_id}`,
      source: 'Sample data: riders.csv',
      text: `Rider ${rider.rider_name} (${rider.rider_id}); category ${rider.rider_category}; benefit: ${rider.benefit}; available on product IDs ${rider.available_on_product_ids}; entry ages ${rider.min_entry_age} to ${rider.max_entry_age}; rule: ${rider.rider_sa_rule}; exclusions: ${rider.key_exclusions}.`,
      kind: 'dataset',
    });
  }
  for (const fund of data.ulip_funds ?? []) {
    facts.push({
      id: `dataset-${fund.fund_id}`,
      source: 'Sample data: ulip_funds.csv',
      text: `ULIP fund ${fund.fund_name} (${fund.fund_id}); asset class ${fund.asset_class}; risk level ${fund.risk_level}; equity allocation ${fund.equity_pct_min}–${fund.equity_pct_max}%; debt allocation ${fund.debt_pct_min}–${fund.debt_pct_max}%; fund management charge ${fund.fmc_pct_pa}% per year; objective: ${fund.objective}; available on product IDs ${fund.available_on_product_ids}.`,
      kind: 'dataset',
    });
  }
  for (const charge of data.ulip_mortality_charges ?? []) {
    facts.push({
      id: `dataset-mortality-${charge.attained_age}-${charge.gender}-${charge.smoker_status}`,
      source: 'Sample data: ulip_mortality_charges.csv',
      text: `ULIP mortality rate at attained age ${charge.attained_age}, ${charge.gender}, ${charge.smoker_status.replaceAll('_', ' ')}: ₹${charge.annual_rate_per_1000_sum_at_risk_inr} per ₹1,000 sum at risk per year.`,
      kind: 'dataset',
    });
  }
  if (data.reference_assumptions) {
    for (const [section, value] of Object.entries(data.reference_assumptions.assumptions ?? {})) {
      facts.push({
        id: `dataset-assumption-${section}`,
        source: 'Sample data: reference_assumptions.json',
        text: `${section.replaceAll('_', ' ')} assumption: ${typeof value === 'string' ? value : JSON.stringify(value)}`,
        kind: 'dataset',
      });
    }
  }
  return facts;
}

export function sanitizeCalculationContext(calculationContext, selectedProductId = null) {
  if (!calculationContext || typeof calculationContext !== 'object') return null;

  const innerCalc = calculationContext.calculation && typeof calculationContext.calculation === 'object'
    ? calculationContext.calculation
    : {};
  const matchedRec = Array.isArray(calculationContext.recommendations) && selectedProductId
    ? calculationContext.recommendations.find((rec) => (
      rec?.productId === selectedProductId || rec?.product_id === selectedProductId
    ))
    : null;
  const quoteObj = calculationContext.quote && typeof calculationContext.quote === 'object'
    ? calculationContext.quote
    : {};

  const merged = {
    ...innerCalc,
    ...calculationContext,
    ...(matchedRec ? {
      recommendationExplanation: calculationContext.recommendationExplanation ?? matchedRec.matchReason,
      recommendationReasons: calculationContext.recommendationReasons ?? matchedRec.reasons,
      tradeOffs: calculationContext.tradeOffs ?? matchedRec.tradeOffs,
      recommendedSumAssured: calculationContext.recommendedSumAssured ?? matchedRec.recommendedSumAssured,
      recommendedTenure: calculationContext.recommendedTenure ?? matchedRec.recommendedTenure,
    } : {}),
    ...(quoteObj.available === true ? {
      basePremium: calculationContext.basePremium ?? quoteObj.basePremium,
      totalPremium: calculationContext.totalPremium ?? quoteObj.totalPremium,
      rateSource: calculationContext.rateSource ?? quoteObj.rateSource,
      paymentFrequency: calculationContext.paymentFrequency ?? quoteObj.paymentFrequency,
    } : {}),
  };

  if (merged.recommendationExplanation == null && typeof merged.matchReason === 'string') {
    merged.recommendationExplanation = merged.matchReason;
  }
  if (merged.recommendationReasons == null && Array.isArray(merged.reasons)) {
    merged.recommendationReasons = merged.reasons;
  }
  if (merged.premiumFrequency == null && typeof merged.paymentFrequency === 'string') {
    merged.premiumFrequency = merged.paymentFrequency;
  }

  const officialProvenance = hasOfficialRateProvenance(merged);
  const safeContext = Object.fromEntries(
    CALCULATION_FIELDS
      .filter(([key]) => Object.hasOwn(merged, key))
      .map(([key]) => [key, merged[key]])
      .filter(([key, value]) => {
        if (PREMIUM_VALUE_KEYS.has(key)) {
          return typeof value === 'number' && Number.isFinite(value) && officialProvenance;
        }
        if (key === 'premiumSource') return officialProvenance;
        if (key === 'method' || key === 'requiredBasis' || key === 'eventType') {
          return typeof value === 'string' && /^[a-z _-]{1,40}$/i.test(value);
        }
        if (key === 'recommendationExplanation' || key === 'tradeOffs') {
          return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 400;
        }
        if (key === 'premiumFrequency') {
          return typeof value === 'string'
            && ['annual', 'half-yearly', 'quarterly', 'monthly', 'single', 'single premium'].includes(value.trim().toLowerCase());
        }
        return typeof value === 'number' && Number.isFinite(value);
      }),
  );

  if (officialProvenance) {
    safeContext.premiumSource = 'premium_rates.csv';
  }
  if (typeof safeContext.premiumFrequency === 'string') {
    safeContext.premiumFrequency = safeContext.premiumFrequency.trim().toLowerCase();
  }

  const reasons = Array.isArray(merged.recommendationReasons)
    ? merged.recommendationReasons
      .filter((reason) => typeof reason === 'string' && reason.trim() && reason.length <= 200)
      .slice(0, 5)
    : [];
  if (reasons.length) safeContext.recommendationReasons = reasons;

  if (merged.explanations && typeof merged.explanations === 'object') {
    const safeExplanations = {};
    for (const section of ['hlv', 'needs', 'protectionGap']) {
      if (Array.isArray(merged.explanations[section])) {
        const lines = merged.explanations[section]
          .filter((line) => typeof line === 'string' && line.trim() && line.length <= 240)
          .slice(0, 4);
        if (lines.length) safeExplanations[section] = lines;
      }
    }
    if (Object.keys(safeExplanations).length) safeContext.explanations = safeExplanations;
  }

  if (Array.isArray(merged.needsBreakdown)) {
    const safeBreakdown = merged.needsBreakdown
      .filter((item) => item && typeof item.label === 'string' && typeof item.amount === 'number' && Number.isFinite(item.amount))
      .slice(0, 8)
      .map((item) => ({
        label: item.label.slice(0, 80),
        amount: item.amount,
        type: item.type === 'deduction' ? 'deduction' : 'need',
        ...(typeof item.detail === 'string' && item.detail.trim() ? { detail: item.detail.trim().slice(0, 120) } : {}),
      }));
    if (safeBreakdown.length) safeContext.needsBreakdown = safeBreakdown;
  }

  if (Array.isArray(merged.assumptions)) {
    const safeAssumptions = merged.assumptions
      .filter((item) => item && typeof item.key === 'string' && typeof item.value === 'string')
      .slice(0, 10)
      .map((item) => ({
        key: item.key.trim().slice(0, 80),
        value: item.value.trim().slice(0, 120),
      }));
    if (safeAssumptions.length) safeContext.assumptions = safeAssumptions;
  }

  return Object.keys(safeContext).length ? safeContext : null;
}

const BRAND_PRODUCT_TOKENS = new Set(['kesaro', 'amarvel', 'nanhika', 'sanvela', 'varnex']);
const GENERIC_PRODUCT_TOKENS = new Set(['saffron', 'plan', 'policy', 'product', 'insurance']);
const APPLICANT_ELIGIBILITY_PATTERN = /\b(student|students|no\s+income|non.?earning|unemployed|homemaker|housewife|without\s+income|zero\s+income|can\s+i\s+(?:take|buy|get|apply)|is\s+there\s+any\s+(?:insurance|plan|policy)\s+i\s+can\s+(?:take|buy|get)|who\s+can\s+(?:buy|apply))\b/i;

function buildApplicantEligibilityEvidence(products) {
  if (!Array.isArray(products) || products.length === 0) return [];
  const spouseEligible = products.filter((p) => /spouse works/i.test(String(p.non_earning_applicant_rule ?? '')));
  const requiresOwnIncome = products.filter((p) => /not available to people with no income/i.test(String(p.non_earning_applicant_rule ?? '')));
  const minIncomes = products.map((p) => p.min_annual_income_inr).filter((v) => typeof v === 'number');
  const minAges = products.map((p) => p.min_entry_age).filter((v) => typeof v === 'number');
  const lowestAge = minAges.length ? Math.min(...minAges) : 18;
  const lowestIncome = minIncomes.length ? new Intl.NumberFormat('en-IN').format(Math.min(...minIncomes)) : '1,00,000';
  const highestMinIncome = minIncomes.length ? new Intl.NumberFormat('en-IN').format(Math.max(...minIncomes)) : '5,00,000';

  return [
    {
      id: 'catalogue-eligibility-summary',
      source: 'Sample product catalogue',
      text: `The sample catalogue does not have a dedicated student category; eligibility uses entry age (starting at age ${lowestAge}) and annual income (minimum ₹${lowestIncome} to ₹${highestMinIncome} depending on the plan).`,
      kind: 'dataset',
      score: 10,
    },
    {
      id: 'catalogue-no-income-excluded',
      source: 'Sample product catalogue',
      text: `If you have no income: ${requiresOwnIncome.length} plans (${requiresOwnIncome.map((p) => p.product_name).join(', ')}) are not available without income.`,
      kind: 'dataset',
      score: 9,
    },
    {
      id: 'catalogue-spouse-income-eligible',
      source: 'Sample product catalogue',
      text: `The other ${spouseEligible.length} plans (${spouseEligible.map((p) => p.product_name).join(', ')}) allow a non-earning applicant only if their spouse works and has income.`,
      kind: 'dataset',
      score: 9,
    },
  ];
}

export function findNamedProducts(question, products) {
  const list = Array.isArray(products) ? products : [];
  const lowerQuestion = String(question ?? '').toLowerCase();
  const byLength = [...list].sort(
    (a, b) => String(b.product_name ?? '').length - String(a.product_name ?? '').length,
  );

  const matched = [];
  let remaining = lowerQuestion;
  for (const product of byLength) {
    const name = String(product.product_name ?? '').toLowerCase();
    const id = String(product.product_id ?? '').toLowerCase();
    if ((name && remaining.includes(name)) || (id && remaining.includes(id))) {
      matched.push(product);
      if (name) remaining = remaining.replaceAll(name, ' ');
      if (id) remaining = remaining.replaceAll(id, ' ');
    }
  }
  if (matched.length > 0) return matched;

  const queryWords = new Set(tokenize(question));
  const similarProducts = list
    .map((product) => {
      const nameTokens = tokenize(product.product_name).filter((token) => !GENERIC_PRODUCT_TOKENS.has(token));
      const matchedTokens = nameTokens.filter((token) => queryWords.has(token));
      const hasBrandToken = matchedTokens.some((token) => BRAND_PRODUCT_TOKENS.has(token));
      const score = matchedTokens.length >= 2 || hasBrandToken ? matchedTokens.length : 0;
      return { product, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  if (similarProducts.length > 0 && similarProducts[0].score > (similarProducts[1]?.score ?? 0)) {
    return [similarProducts[0].product];
  }
  return [];
}

export function findNamedProduct(question, products) {
  return findNamedProducts(question, products)[0] ?? null;
}

function escapeRegExp(value) {
  return String(value ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripMatchedProductNames(question, matchedProducts) {
  let result = String(question ?? '');
  for (const product of matchedProducts ?? []) {
    if (!product) continue;
    result = result
      .replace(new RegExp(escapeRegExp(product.product_name), 'ig'), ' ')
      .replace(new RegExp(escapeRegExp(product.product_id), 'ig'), ' ');
  }
  return result.replace(/\s+/g, ' ').trim();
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
  const namedProducts = findNamedProducts(question, products);
  const namedProduct = namedProducts[0] ?? null;
  const targetProduct = namedProduct ?? selectedProduct;
  const explicitPlanReference = namedProducts.length > 0
    || /\b(?:this|that|the|selected|current)\s+(?:plan|policy|product)\b/i.test(question)
    || /\bloan cover\b/i.test(question);
  const datasetTopicIntent = /\b(advisor|adviser|consultation|slots?|goals?|profiles?|CUS-[A-Z0-9]{8}|ulip\s+funds?|funds?|mortality|rate\s+table|assumptions?)\b/i.test(question);
  const comparisonIntent = /\b(compare|comparison|difference\s+between|versus|vs\.?)\b/i.test(question);

  if (namedProducts.length >= 2) {
    const perProductLimit = Math.max(2, Math.floor(Math.max(limit, 8) / namedProducts.length));
    return namedProducts
      .flatMap((product) => productFacts(product, products).filter((fact) => (
        ['overview', 'death-benefit', 'maturity-benefit', 'term', 'eligibility']
          .some((field) => fact.id.endsWith(`-${field}`))
      )).slice(0, perProductLimit))
      .slice(0, Math.max(limit, 8));
  }

  const catalogueIntent = /\b(list|show|available|offer|have|all)\b/i.test(question)
    && /\b(plan|plans|product|products|option|options|catalogue|catalog|policies)\b/i.test(question)
    && !namedProduct
    && !/\b(?:this|that|selected|current)\s+(?:plan|policy|product)\b/i.test(question)
    && !/\b(ulip\s+funds?|funds?|riders?|slots?|advisors?)\b/i.test(question);
  if (catalogueIntent) {
    return products.map((product) => ({
      id: `catalogue-${product.product_id}`,
      source: 'Sample product catalogue',
      text: `${product.product_name}: ${product.product_type}. ${product.plain_language_summary}`,
      kind: 'catalogue',
      score: 1,
    })).slice(0, 14);
  }

  if (!namedProduct && APPLICANT_ELIGIBILITY_PATTERN.test(question)) {
    const eligibilityEvidence = buildApplicantEligibilityEvidence(products);
    if (eligibilityEvidence.length > 0) return eligibilityEvidence;
  }

  const questionForFields = stripMatchedProductNames(question, namedProducts.length ? namedProducts : [targetProduct]);
  const productDetailIntent = /\b(exclusion|exclusions|suicide|waiting\s+period|feature|features|benefit|benefits|payout|death|maturity|eligib|age|nri|rider|riders|surrender|lock.?in|underwriting|smoker|tobacco|minimum|maximum|cover\s+range|payment|monthly|quarterly|annual|yearly)\b/i.test(questionForFields)
    || (Boolean(targetProduct) && /\bsum\s+assured\b/i.test(questionForFields)
      && !/^\s*(?:what\s+(?:is|does)|define|explain)\s+(?:a\s+)?sum\s+assured\b/i.test(questionForFields));
  const requestedProductFields = new Set();
  if (/\b(feature|features|include|includes)\b/i.test(questionForFields)) requestedProductFields.add('features');
  if (/\b(benefit|benefits)\b/i.test(questionForFields)) {
    requestedProductFields.add('death-benefit');
    requestedProductFields.add('maturity-benefit');
    requestedProductFields.add('survival-benefits');
    requestedProductFields.add('features');
  }
  if (/\b(policy\s+term|term\s+range|tenure|duration|length|how\s+long|term)\b/i.test(questionForFields)
    || (targetProduct && (/\b(minimum|maximum|min|max|range)\b.{0,20}\b(sum\s+assured|cover)\b|\b(sum\s+assured|cover)\s+range\b/i.test(questionForFields)
      || (/\bsum\s+assured\b/i.test(questionForFields) && !/\b(what\s+is|what\s+does|define|meaning)\b/i.test(questionForFields))))) {
    requestedProductFields.add('term');
  }
  if (/\b(exclusion|exclusions|suicide|waiting\s+period|contestab|non.?disclosure|criminal|clause)\b/i.test(questionForFields)) {
    requestedProductFields.add('exclusions');
  }
  if (/\b(death|dies|die|payout)\b/i.test(questionForFields)) requestedProductFields.add('death-benefit');
  if (/\b(maturity|survival|survive|alive)\b/i.test(questionForFields)) {
    requestedProductFields.add('maturity-benefit');
    requestedProductFields.add('survival-benefits');
  }
  if (/\b(rider|riders|add.on|accidental death|critical illness|waiver of premium)\b/i.test(questionForFields)) {
    requestedProductFields.add('riders');
  }
  if (/\b(eligibility|eligible|entry\s+age|how\s+old|minimum.*age|maximum.*age)\b/i.test(questionForFields)) {
    requestedProductFields.add('eligibility');
  }
  if (/\b(nri|non.?earning|homemaker|housewife|applicant|who\s+can\s+buy)\b/i.test(questionForFields)) {
    if (/\bnri\b/i.test(questionForFields)) requestedProductFields.add('nri-eligibility');
    if (/\b(non.?earning|homemaker|housewife|applicant|who\s+can\s+buy)\b/i.test(questionForFields)) {
      requestedProductFields.add('applicant-rules');
    }
    requestedProductFields.add('eligibility');
  }
  if (/\b(income\s+multiple|annual\s+income|salary)\b/i.test(questionForFields)) {
    requestedProductFields.add('income-limits');
    requestedProductFields.add('eligibility');
  }
  if (/\b(payment|pay|frequency|often|monthly|quarterly|annual|yearly|half.yearly)\b/i.test(questionForFields)) {
    requestedProductFields.add('premium-options');
  }
  if (/\b(min|minimum|max|maximum)\s+(?:annual\s+)?premium\b/i.test(questionForFields)) {
    requestedProductFields.add('premium-limits');
    requestedProductFields.add('premium-rules');
  }
  if (/\b(bonus|participating|par)\b/i.test(questionForFields)) requestedProductFields.add('participation');
  if (/\b(surrender|cancel|cancellation|lock.in)\b/i.test(questionForFields)) requestedProductFields.add('surrender');
  if (/\b(underwriting|medical|health\s+test|smoker|smoking|tobacco)\b/i.test(questionForFields)) {
    requestedProductFields.add('underwriting');
    requestedProductFields.add('eligibility');
  }
  if (/\b(ulip|fund|funds|fmc|charge|charges)\b/i.test(questionForFields)) {
    requestedProductFields.add('ulip-funds');
    requestedProductFields.add('ulip-charges');
  }

  const shouldSearchProducts = Boolean(namedProduct) || !(datasetTopicIntent && !explicitPlanReference);
  const productDocs = shouldSearchProducts
    ? (targetProduct ? [targetProduct] : products)
      .flatMap((product) => productFacts(product, products))
      .map((fact) => ({
        ...fact,
        score: scoreText(queryTokens, `${fact.productName ?? ''} ${fact.text}`),
      }))
      .filter((fact) => targetProduct || fact.score > 0)
      .sort((a, b) => b.score - a.score)
    : [];

  const specificGlossaryQuery = /\b(hlv|human life value|needs approach|free.?look|grace period|lock.?in|paid.?up|surrender value|nominee|mortality charge)\b/i.test(question)
    || (/^\s*(?:what\s+(?:is|does)|define|explain)\s+(?:a\s+)?sum\s+assured\b/i.test(questionForFields));
  const suppressGlossary = Boolean(targetProduct && explicitPlanReference && productDetailIntent && !specificGlossaryQuery);
  const asksGroupTerm = /\b(group|employer)\b/i.test(question);
  const asksSpecificAge = /\b(?:age\s+\d+|\d+\s*(?:year|yr)s?\s*old)\b/i.test(question);
  const asksUlipCharges = /\bulip\b/i.test(question) && /\bcharges?\b/i.test(question) && !asksSpecificAge;
  const glossaryDocs = (suppressGlossary ? [] : glossaryEntries(knowledgeBase?.glossary))
    .map((entry) => {
      const termLower = entry.term.toLowerCase();
      let boost = 0;
      if (/\bhlv\b/i.test(question) && /human life value/i.test(termLower)) boost += 8;
      if (/\b(?:needs approach|need approach)\b/i.test(question) && /needs approach/i.test(termLower)) boost += 8;
      if (termLower === 'premium' && /\b(?:what\s+is\s+(?:a\s+)?premium|define\s+premium|what\s+does\s+premium\s+mean)\b/i.test(question)) {
        boost += 6;
      }
      if (/\bterm\s+(?:plan|insurance|policy|cover)\b/i.test(question) && !asksGroupTerm) {
        if (termLower === 'term insurance') boost += 6;
        if (termLower.startsWith('group term life')) boost -= 5;
      }
      if (/\bwhole\s+life\b/i.test(question) && termLower.startsWith('whole life')) boost += 6;
      if (/\bsmoker|tobacco\b/i.test(question) && termLower.includes('smoker')) boost += 6;
      if (asksUlipCharges && /(allocation charge|administration charge|mortality charge|fund management charge)/i.test(termLower)) {
        boost += 6;
      }
      return {
        ...entry,
        score: scoreText(queryTokens, entry.text) + scoreText(queryTokens, entry.term) + boost,
      };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
  const recommendationIntent = /\b(recommendation|recommended|recommend)\b/i.test(question);
  const allCalcDocs = toCalculationEvidence(calculationContext)
    .map((entry) => ({
      ...entry,
      score: scoreText(queryTokens, entry.text)
        + (recommendationIntent && /recommendation/i.test(entry.text) ? 3 : 0),
    }));
  const calcDocs = allCalcDocs.filter((entry) => entry.score > 0);
  const datasetDocs = assistantDataFacts(knowledgeBase?.assistantData, question)
    .map((entry) => ({
      ...entry,
      score: scoreText(queryTokens, entry.text)
        + (/\b(advisor|adviser|consultation|appointment)\b/i.test(question)
          && /advisors\.csv|advisor_slots\.csv/.test(entry.source) ? 3 : 0)
        + (/\b(slot|availability|available|booking|schedule)\b/i.test(question)
          && /advisor_slots\.csv/.test(entry.source) ? 4 : 0)
        + (/\b(goal|goals)\b/i.test(question) && /customer_goals\.csv/.test(entry.source) ? 4 : 0)
        + (/\b(customer|customers|profile|profiles)\b/i.test(question)
          && /customer_profiles\.csv/.test(entry.source) ? 4 : 0)
        + (/\b(rider|riders)\b/i.test(question) && /riders\.csv/.test(entry.source) ? 4 : 0)
        + (/\b(fund|funds|nav)\b/i.test(question) && /ulip_funds\.csv/.test(entry.source) ? 4 : 0)
        + (/\b(mortality)\b/i.test(question) && /ulip_mortality_charges\.csv/.test(entry.source)
          ? (asksSpecificAge ? 8 : 4)
          : 0)
        + (/\b(rate table|rate per|premium rates|rate range)\b/i.test(question)
          && /premium_rates\.csv/.test(entry.source) ? 4 : 0),
    }))
    .filter((entry) => entry.score > 0);

  const personalCalculationQuestion = /\b(?:(?:my|our)\s+(?:coverage|cover|hlv|needs(?:\s+approach)?|protection\s+gap|gap|calculation|assessment|results?|estimate|requirements?)|personalized\s+(?:coverage|calculation|result)|protection\s+gap)\b/i.test(question);
  const lifeEventCalculationQuestion = /\b(?:what\s+(?:changes|happens)\s+if|life\s+event|add\s+a\s+(?:dependant|dependent)|if\s+i\s+(?:get\s+married|have\s+a\s+child|add\s+a\s+(?:dependant|dependent)|take\s+a\s+(?:home\s+)?loan|change\s+(?:my\s+)?income))\b/i.test(question)
    && (calculationContext?.beforeGap != null || calculationContext?.afterGap != null);
  if ((personalCalculationQuestion || lifeEventCalculationQuestion) && allCalcDocs.length > 0) {
    const sortedCalc = [...allCalcDocs].sort((a, b) => b.score - a.score);
    const asksMeaning = /\b(explain|mean|meaning|what\s+is|what\s+does)\b/i.test(question);
    const relatedGlossary = asksMeaning ? glossaryDocs.slice(0, 2) : [];
    return [...sortedCalc, ...relatedGlossary].slice(0, Math.max(1, Math.min(limit, 10)));
  }

  const explicitlyRequestedProductDocs = targetProduct && (explicitPlanReference || !datasetTopicIntent)
    ? productDocs.filter((fact) => [...requestedProductFields].some(
      (field) => fact.id.endsWith(`-${field}`),
    ))
    : [];
  if (explicitlyRequestedProductDocs.length > 0) {
    const relevantRiders = requestedProductFields.has('riders')
      ? datasetDocs.filter((fact) => fact.source === 'Sample data: riders.csv'
        && fact.text.includes(targetProduct.product_id))
      : [];
    const smokerGlossary = /\bsmoker|tobacco|smoking\b/i.test(questionForFields)
      ? glossaryDocs.filter((entry) => /smoker/i.test(entry.term)).slice(0, 1)
      : [];
    return [...explicitlyRequestedProductDocs, ...relevantRiders, ...smokerGlossary, ...calcDocs]
      .slice(0, Math.max(1, Math.min(limit, 10)));
  }

  if (asksUlipCharges && !targetProduct) {
    const ulipChargeGlossary = glossaryDocs.filter((entry) => (
      /(allocation charge|administration charge|mortality charge|fund management charge|ulip)/i.test(entry.term)
    ));
    const ulipFundDocs = datasetDocs.filter((fact) => fact.source === 'Sample data: ulip_funds.csv');
    if (ulipChargeGlossary.length > 0 || ulipFundDocs.length > 0) {
      return [...ulipChargeGlossary, ...ulipFundDocs].slice(0, Math.max(1, Math.min(limit, 10)));
    }
  }

  if (comparisonIntent && glossaryDocs.length >= 2) {
    return glossaryDocs.slice(0, Math.max(1, Math.min(limit, 8)));
  }

  const productOverviewIntent = Boolean(targetProduct)
    && explicitPlanReference
    && !datasetTopicIntent
    && /\b(?:tell me about|describe|overview|what does .{1,40}\b(?:plan|product|policy) do|what is .{1,40}\b(?:plan|product|policy)|what is (?:the )?loan cover)\b/i.test(question);
  if (productOverviewIntent) {
    return productDocs
      .filter((fact) => ['overview', 'features', 'death-benefit', 'maturity-benefit'].some(
        (field) => fact.id.endsWith(`-${field}`),
      ))
      .slice(0, Math.max(1, Math.min(limit, 10)));
  }

  const glossaryIntent = !explicitPlanReference
    && /\b(define|meaning|explain|what\s+is|what\s+does\b.*\bmean)\b/i.test(question);
  const ranked = [...calcDocs, ...productDocs, ...glossaryDocs, ...datasetDocs]
    .sort((a, b) => b.score - a.score
      || (glossaryIntent ? Number(b.kind === 'glossary') - Number(a.kind === 'glossary') : 0));
  const bestScore = ranked[0]?.score ?? 0;
  if (bestScore < 2.5 && !explicitPlanReference) {
    return [];
  }
  return ranked
    .filter((entry) => entry.score >= bestScore - 1)
    .slice(0, Math.max(1, Math.min(limit, 10)));
}
