import React, { useEffect, useState } from 'react';
import { aiTrustAdapter } from '../services/aiTrustServiceAdapter.js';
import VoiceAssistantControls, { VoiceReplyControls } from './VoiceAssistantControls.jsx';

const SUGGESTED_QUESTIONS = [
  'How is life cover estimated?',
  'What does sum assured mean?',
  'What exclusions does this plan list?',
  'Why was this plan recommended?',
  'What changes if I have a child?',
  'How are premiums worked out?',
  'What ULIP funds are available?',
];

function formatCitation(citation) {
  if (citation === 'Provided calculation result') return 'Your coverage results';
  if (citation.startsWith('Glossary:')) return 'Insurance glossary';
  const sampleSource = citation.match(/^Sample data: (.+)\.csv(?: .+)?$/);
  if (sampleSource) {
    const labels = {
      advisors: 'advisors',
      advisor_slots: 'consultation slots',
      customer_goals: 'customer goals',
      customer_profiles: 'customer profile summary',
      premium_rates: 'premium rates',
      riders: 'riders',
      ulip_funds: 'ULIP funds',
      ulip_mortality_charges: 'ULIP cover charges',
    };
    const key = sampleSource[1].split(' ')[0];
    return `Sample ${labels[key] ?? key.replaceAll('_', ' ')} data`;
  }
  const productName = citation.match(/^Product (?:.*?: )(.+)$/)?.[1];
  if (productName) return `Sample plan details: ${productName}`;
  return citation;
}

export default function PlanAwareAssistant({
  isOpen = true,
  onClose,
  selectedProductId = null,
  selectedProductName = null,
  calculationContext = null,
  explanationMode,
  service = aiTrustAdapter,
}) {
  const [messages, setMessages] = useState([{
    role: 'assistant',
    text: 'Hi! I can help with sample plans, insurance terms, advisors, customer goals, riders, ULIP funds, and your coverage results. Ask in your own words; if the sample data doesn’t have an answer, I’ll say so.',
    citations: [],
    mode: null,
  }]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [spokenResponse, setSpokenResponse] = useState('');
  const [error, setError] = useState('');
  const [assistantStatus, setAssistantStatus] = useState('checking');

  useEffect(() => {
    let active = true;
    const baseUrl = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
    fetch(`${baseUrl}/ai/status`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        setAssistantStatus(data?.mode === 'gemini' ? 'gemini' : 'local');
      })
      .catch(() => {
        if (active) setAssistantStatus('local');
      });
    return () => { active = false; };
  }, []);

  if (!isOpen) return null;

  async function sendMessage(value = input) {
    const message = value.trim();
    if (!message || sending) return;
    setError('');
    setMessages((current) => [...current, { role: 'user', text: message }]);
    setInput('');
    setSending(true);

    try {
      const response = await service.askPlanChatbot({
        message,
        selectedProductId,
        calculationContext,
        explanationMode,
      });
      setMessages((current) => [...current, {
        role: 'assistant',
        text: response.answer,
        citations: response.citations ?? [],
        notice: response.notice,
        mode: response.mode,
      }]);
      setSpokenResponse(response.answer);
    } catch (requestError) {
      setError(requestError.message || 'The assistant could not answer this question.');
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="pp-assistant" aria-label="PolicyPoint plan assistant">
      <header className="pp-panel-header">
        <div>
          <span className="pp-eyebrow">
            SAMPLE PLAN HELPER · {assistantStatus === 'gemini' ? 'GEMINI GROUNDED' : assistantStatus === 'local' ? 'LOCAL GROUNDED' : 'CHECKING MODE'}
          </span>
          <h2>Ask PolicyPoint</h2>
          <p>{selectedProductName ? `Selected plan: ${selectedProductName}` : 'Ask about plans, insurance terms, or your cover results'}</p>
        </div>
        <div className="pp-assistant-actions">
          <VoiceReplyControls speechText={spokenResponse} />
          {onClose && <button type="button" className="pp-icon-button" onClick={onClose} aria-label="Close assistant">×</button>}
        </div>
      </header>

      <div className="pp-messages" aria-live="polite">
        {messages.map((message, index) => (
          <article className={`pp-message pp-message-${message.role}`} key={`${message.role}-${index}`}>
            <p>{message.text}</p>
            {Array.isArray(message.citations) && message.citations.length > 0 && (
              <p className="pp-citations">Based on: {[...new Set(message.citations.map(formatCitation))].join(' · ')}</p>
            )}
            {message.notice && <p className="pp-notice">{message.notice}</p>}
          </article>
        ))}
        {sending && <p className="pp-status" role="status">Looking up your answer…</p>}
        {error && <p className="pp-error" role="alert">{error}</p>}
      </div>

      <div className="pp-question-chips">
        {SUGGESTED_QUESTIONS.map((question) => (
          <button type="button" key={question} onClick={() => sendMessage(question)} disabled={sending}>
            {question}
          </button>
        ))}
      </div>
      <form
        className="pp-chat-form"
        onSubmit={(event) => {
          event.preventDefault();
          sendMessage();
        }}
      >
        <label className="pp-sr-only" htmlFor="pp-question">Type your question</label>
        <input
          id="pp-question"
          maxLength={1000}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="For example: What does sum assured mean?"
        />
        <VoiceAssistantControls onTranscript={setInput} />
        <button type="submit" disabled={sending || !input.trim()}>Send</button>
      </form>
      <p className="pp-privacy-note">
        Use only fictional sample details. Microphone starts after you tap it; browser speech recognition may use its own processing.
      </p>
    </section>
  );
}
