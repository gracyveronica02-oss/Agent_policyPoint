import React, { useState } from 'react';
import { aiTrustAdapter } from '../services/aiTrustServiceAdapter.js';
import VoiceAssistantControls from './VoiceAssistantControls.jsx';

const SUGGESTED_QUESTIONS = [
  'Why was this plan recommended?',
  'What exclusions are listed?',
  'Explain sum assured.',
  'What is my protection gap?',
];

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
    text: 'Ask about the supplied sample catalogue, glossary, or coverage result. I will not invent policy details, prices, returns, or claim outcomes.',
    citations: [],
  }]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [spokenResponse, setSpokenResponse] = useState('');
  const [error, setError] = useState('');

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
          <span className="pp-eyebrow">OPTIONAL AI · GROUNDED ANSWERS</span>
          <h2>PolicyPoint assistant</h2>
          <p>{selectedProductName ? `Selected plan: ${selectedProductName}` : 'Official sample catalogue and glossary'}</p>
        </div>
        {onClose && <button type="button" className="pp-icon-button" onClick={onClose} aria-label="Close assistant">×</button>}
      </header>

      <div className="pp-messages" aria-live="polite">
        {messages.map((message, index) => (
          <article className={`pp-message pp-message-${message.role}`} key={`${message.role}-${index}`}>
            <p>{message.text}</p>
            {Array.isArray(message.citations) && message.citations.length > 0 && (
              <p className="pp-citations">Sources: {message.citations.join(' · ')}</p>
            )}
            {message.notice && <p className="pp-notice">{message.notice}</p>}
          </article>
        ))}
        {sending && <p className="pp-status" role="status">Checking supplied sources…</p>}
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
          placeholder="Ask about a plan, term, or calculation…"
        />
        <button type="submit" disabled={sending || !input.trim()}>Send</button>
      </form>
      <VoiceAssistantControls onTranscript={setInput} speechText={spokenResponse} />
    </section>
  );
}
