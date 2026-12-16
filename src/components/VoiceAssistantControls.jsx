import React, { useEffect, useRef, useState } from 'react';

function getRecognitionConstructor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

export default function VoiceAssistantControls({ onTranscript, speechText }) {
  const [listening, setListening] = useState(false);
  const [muted, setMuted] = useState(true);
  const [message, setMessage] = useState('');
  const recognitionRef = useRef(null);
  const Recognition = getRecognitionConstructor();

  useEffect(() => {
    if (!speechText || muted || typeof window === 'undefined' || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(speechText);
    utterance.lang = 'en-IN';
    window.speechSynthesis.speak(utterance);
    return () => window.speechSynthesis.cancel();
  }, [speechText, muted]);

  useEffect(() => () => {
    recognitionRef.current?.stop();
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
  }, []);

  function startListening() {
    if (!Recognition) {
      setMessage('Speech recognition is not available in this browser. You can still type your question.');
      return;
    }

    setMessage('Your browser will ask for microphone permission. Voice is processed for this question only.');
    const recognition = new Recognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        onTranscript(transcript);
        setMessage('Speech converted to text. Review it, then send when ready.');
      }
    };
    recognition.onerror = (event) => {
      setListening(false);
      setMessage(event.error === 'not-allowed' || event.error === 'service-not-allowed'
        ? 'Microphone permission was not granted. Type your question instead.'
        : 'Speech recognition could not complete. Type your question instead.');
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;

    try {
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
      setMessage('The microphone could not be started. Type your question instead.');
    }
  }

  function stopSpeaking() {
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
  }

  return (
    <div className="pp-voice-controls">
      <div className="pp-voice-buttons">
        <button type="button" onClick={listening ? () => recognitionRef.current?.stop() : startListening}>
          {listening ? 'Stop microphone' : 'Use microphone'}
        </button>
        <button
          type="button"
          aria-pressed={!muted}
          onClick={() => setMuted((value) => !value)}
        >
          {muted ? 'Enable spoken replies' : 'Mute spoken replies'}
        </button>
        <button type="button" onClick={stopSpeaking}>Stop speaking</button>
      </div>
      <p className="pp-privacy-note">
        Microphone starts only after you press the button. PolicyPoint does not record or store audio;
        your browser may process speech under its own privacy rules. Use text input if unsure.
      </p>
      {message && <p className="pp-status" role="status">{message}</p>}
      {!Recognition && (
        <p className="pp-status">Speech recognition is unsupported here; text chat remains available.</p>
      )}
      {typeof window !== 'undefined' && !window.speechSynthesis && (
        <p className="pp-status">Text-to-speech is unsupported in this browser.</p>
      )}
    </div>
  );
}
