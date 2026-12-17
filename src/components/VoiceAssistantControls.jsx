import React, { useEffect, useRef, useState } from 'react';

function getRecognitionConstructor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

export default function VoiceAssistantControls({ onTranscript }) {
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState('');
  const recognitionRef = useRef(null);
  const Recognition = getRecognitionConstructor();

  useEffect(() => () => {
    recognitionRef.current?.stop();
  }, []);

  function startListening() {
    if (!Recognition) {
      setMessage('Voice typing is not supported in this browser. You can still type your question.');
      return;
    }

    setMessage('Allow microphone access when your browser asks. Your voice is not saved by PolicyPoint.');
    const recognition = new Recognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        onTranscript(transcript);
        setMessage('Voice typed into the question box. Review it, then send.');
      }
    };
    recognition.onerror = (event) => {
      setListening(false);
      setMessage(event.error === 'not-allowed' || event.error === 'service-not-allowed'
        ? 'Microphone access was not allowed. You can still type your question.'
        : 'Voice typing could not start. You can still type your question.');
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;

    try {
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
      setMessage('The microphone could not be started. You can still type your question.');
    }
  }

  return (
    <>
      <button
        type="button"
        className="pp-mic-button"
        onClick={listening ? () => recognitionRef.current?.stop() : startListening}
        aria-label={listening ? 'Stop voice typing' : 'Use voice typing'}
        title={listening ? 'Stop voice typing' : 'Speak your question'}
      >
        <span aria-hidden="true">{listening ? '■' : '🎙'}</span>
      </button>
      {message && <span className="pp-voice-status" role="status">{message}</span>}
      {!Recognition && !message && (
        <span className="pp-voice-status" role="status">Voice typing is not available; type your question.</span>
      )}
    </>
  );
}

export function VoiceReplyControls({ speechText }) {
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    if (!speechText || muted || typeof window === 'undefined' || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(speechText);
    utterance.lang = 'en-IN';
    window.speechSynthesis.speak(utterance);
    return () => window.speechSynthesis.cancel();
  }, [speechText, muted]);

  useEffect(() => () => {
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
  }, []);

  function stopSpeaking() {
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
  }

  return (
    <div className="pp-speech-output-controls">
      <button
        type="button"
        className="pp-icon-button pp-speech-button"
        aria-pressed={!muted}
        onClick={() => setMuted((value) => !value)}
      >
        {muted ? 'Read aloud' : 'Mute'}
      </button>
      <button type="button" className="pp-icon-button pp-speech-button" onClick={stopSpeaking}>Stop audio</button>
      {typeof window !== 'undefined' && !window.speechSynthesis && (
        <p className="pp-status">Text-to-speech is unsupported in this browser.</p>
      )}
    </div>
  );
}
