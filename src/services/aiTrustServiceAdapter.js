import { answerFromEvidence, isSimpleClosing, isSimpleGreeting } from '../ai/answerEngine.js';
import { officialKnowledgeBase } from '../ai/knowledgeBase.js';
import { sanitizeCalculationContext } from '../ai/retriever.js';

const MAX_CHAT_MESSAGE_LENGTH = 1000;

async function askPlanChatbot({
  message,
  selectedProductId = null,
  calculationContext = null,
  explanationMode,
}) {
  const trimmed = String(message ?? '').trim();
  if (!trimmed || trimmed.length > MAX_CHAT_MESSAGE_LENGTH) {
    throw new Error(`Enter a question up to ${MAX_CHAT_MESSAGE_LENGTH} characters.`);
  }
  const safeSelectedProductId = officialKnowledgeBase.products.some(
    (product) => product.product_id === selectedProductId,
  ) ? selectedProductId : null;
  const safeCalculationContext = sanitizeCalculationContext(calculationContext, safeSelectedProductId);
  const safeExplanationMode = ['beginner', 'experienced'].includes(explanationMode)
    ? explanationMode
    : undefined;

  const fallback = (notice) => ({
    ...answerFromEvidence({
      message: trimmed,
      selectedProductId: safeSelectedProductId,
      calculationContext: safeCalculationContext,
      explanationMode: safeExplanationMode,
      knowledgeBase: officialKnowledgeBase,
    }),
    mode: 'grounded-fallback',
    ...(notice ? { notice } : {}),
  });

  if (isSimpleGreeting(trimmed) || isSimpleClosing(trimmed)) return fallback();

  const baseUrl = import.meta.env.VITE_API_BASE_URL || '/api';

  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: trimmed,
        selectedProductId: safeSelectedProductId,
        calculationContext: safeCalculationContext,
        explanationMode: safeExplanationMode,
      }),
    });
    if (!response.ok) throw new Error(`Assistant API returned HTTP ${response.status}.`);
    const payload = await response.json();
    if (typeof payload?.answer !== 'string' || !Array.isArray(payload.citations)) {
      throw new Error('Assistant API returned an invalid response.');
    }
    return {
      ...payload,
      mode: payload.mode ?? 'grounded-fallback',
    };
  } catch (requestError) {
    return fallback('I answered from the sample information saved in this app. Some details may not be available.');
  }
}

function normalizeClaimsTrustInput(input) {
  if (typeof FormData !== 'undefined' && input instanceof FormData) {
    const file = input.get('document') ?? input.get('file') ?? null;
    const fields = {};
    for (const [key, value] of input.entries()) {
      if (key !== 'document' && key !== 'file' && typeof value === 'string') {
        fields[key] = value;
      }
    }
    return { fields, file, onProgress: undefined };
  }
  return input ?? {};
}

async function runClaimsTrustCheck(input) {
  const { fields, file, onProgress } = normalizeClaimsTrustInput(input);
  if (!file) throw new Error('Choose a fictional sample policy document.');
  const [
    { extractDocumentText },
    { extractPolicyFields },
    { buildClaimsTrustReport, comparePolicyFields },
  ] = await Promise.all([
    import('../document/ocrService.js'),
    import('../document/fieldExtractor.js'),
    import('../document/documentComparator.js'),
  ]);
  const pages = await extractDocumentText(file, { onProgress });
  const extracted = extractPolicyFields(pages);
  return {
    ...buildClaimsTrustReport(comparePolicyFields(fields, extracted), { pages }),
    pages,
  };
}

export const aiTrustAdapter = Object.freeze({
  askPlanChatbot,
  runClaimsTrustCheck,
});
