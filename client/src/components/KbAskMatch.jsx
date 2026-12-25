import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, Mic, MicOff, RotateCcw, Send, Sparkles, X } from 'lucide-react';
import { kbFetch } from '../api/kbClient.js';

const QUICK_QUESTIONS = [
  'Who is the top scorer?',
  'What is the current run rate?',
  'Who has the most wickets?',
  'How many wides have been bowled?',
  'What is the score right now?'
];

export function KbAskMatch({ matchId, onClose, isOpen = true }) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef(null);
  const transcriptRef = useRef('');
  const scrollRef = useRef(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [history.length, busy]);

  useEffect(() => {
    if (!isOpen) {
      if (recRef.current) {
        try { recRef.current.abort(); } catch {}
        recRef.current = null;
      }
      transcriptRef.current = '';
      setListening(false);
    }
    setError('');
  }, [isOpen]);

  async function ask(e, presetText) {
    if (e) e.preventDefault();
    const q = (presetText ?? question).trim();
    if (!q || busy) return;
    setBusy(true);
    setError('');
    if (!presetText) setQuestion('');

    setHistory((prev) => [...prev, { id: `q-${Date.now()}`, role: 'user', text: q }]);

    try {
      const data = await kbFetch(`/api/matches/${matchId}/ask`, {
        method: 'POST',
        body: { question: q }
      });
      setHistory((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', text: data.answer }
      ]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function toggleVoice() {
    if (listening && recRef.current) {
      recRef.current.stop();
      return;
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Voice recognition is not supported in this browser.');
      return;
    }
    const rec = new SpeechRec();
    recRef.current = rec;
    transcriptRef.current = '';
    rec.lang = 'en-IN';
    rec.interimResults = true;
    rec.continuous = false;
    setError('');
    setQuestion('');
    setListening(true);

    rec.onresult = (evt) => {
      let combined = '';
      for (let i = 0; i < evt.results.length; i += 1) {
        combined += evt.results[i][0].transcript;
      }
      const clean = combined.trim();
      transcriptRef.current = clean;
      setQuestion(clean);
    };
    rec.onerror = (evt) => {
      if (evt.error !== 'no-speech' && evt.error !== 'aborted') {
        setError('Could not hear that. Please try again.');
      }
      transcriptRef.current = '';
      setListening(false);
    };
    rec.onend = () => {
      const spoken = transcriptRef.current.trim();
      transcriptRef.current = '';
      setListening(false);
      recRef.current = null;
      if (spoken) {
        ask(null, spoken);
      }
    };
    rec.start();
  }

  return (
    <section className={`kb-card kb-panel ${onClose ? 'kb-ai-drawer__panel' : ''}`} aria-label="Ask the Match AI">
      <div className={onClose ? 'kb-ai-drawer__header' : 'kb-card__header'}>
        <span className={onClose ? 'kb-ai-drawer__title' : 'kb-card__eyebrow'}>
          <Sparkles size={15} color={onClose ? '#ffffff' : 'var(--kb-emerald-text)'} aria-hidden="true" />
          Ask the Match
        </span>
        <div className="kb-ask__actions">
          {history.length > 0 && (
            <button
              type="button"
              className="kb-ask__reset"
              onClick={() => { setHistory([]); setError(''); }}
              aria-label="New chat"
              title="New chat"
            >
              <RotateCcw size={14} aria-hidden="true" />
            </button>
          )}
          {onClose ? (
            <button type="button" className="kb-modal__close" onClick={onClose} aria-label="Close Ask the Match">
              <X size={18} aria-hidden="true" />
            </button>
          ) : (
            <span className="kb-ask__guard">Match stats only</span>
          )}
        </div>
      </div>

      <div ref={scrollRef} className={`kb-panel__scroll ${history.length === 0 ? 'kb-ask__scroll--welcome' : ''}`}>
        {history.length === 0 ? (
          <div className="kb-ask__welcome">
            <div className="kb-ask__hero">
              <span className="kb-ask__hero-icon" aria-hidden="true">
                <Sparkles size={20} />
              </span>
              <h3 className="kb-ask__hero-title">Ask anything about the live match</h3>
              <p className="kb-ask__hero-sub">Strictly grounded in stored ball-by-ball stats.</p>
            </div>
            <div className="kb-ask__suggestions" aria-label="Suggested questions">
              {QUICK_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="kb-ask__suggest-btn"
                  disabled={busy}
                  onClick={() => ask(null, q)}
                >
                  <span>{q}</span>
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          history.map((item) => (
            <div key={item.id} className={`kb-ask__row ${item.role === 'user' ? 'kb-ask__row--user' : ''}`}>
              <div className={`kb-ask__bubble ${item.role === 'user' ? 'kb-ask__bubble--user' : 'kb-ask__bubble--grounded'}`}>
                <p>{item.text}</p>
              </div>
            </div>
          ))
        )}
        {busy && (
          <div className="kb-ask__row" role="status" aria-label="Checking match data">
            <div className="kb-ask__bubble kb-ask__bubble--grounded kb-skel-group" style={{ width: '78%', gap: 6 }}>
              <span className="kb-skel kb-skel--sm" style={{ width: '92%' }} />
              <span className="kb-skel kb-skel--sm" style={{ width: '68%' }} />
            </div>
          </div>
        )}
      </div>

      {listening && (
        <div className="kb-voice-bar" role="status" aria-live="polite">
          <span className="kb-voice-ball" aria-hidden="true">
            <span className="kb-voice-ball__ring" />
            <span className="kb-voice-ball__ring kb-voice-ball__ring--delay" />
            <svg viewBox="0 0 24 24" width="22" height="22" className="kb-voice-ball__svg">
              <circle cx="12" cy="12" r="10" fill="#c62828" />
              <path d="M5.5 6.5C9.5 9.5 9.5 14.5 5.5 17.5" fill="none" stroke="#ffffff" strokeWidth="1.4" strokeDasharray="2 1.6" />
              <path d="M18.5 6.5C14.5 9.5 14.5 14.5 18.5 17.5" fill="none" stroke="#ffffff" strokeWidth="1.4" strokeDasharray="2 1.6" />
            </svg>
          </span>
          <span className="kb-voice-bar__text">Listening… pause or tap mic to send</span>
        </div>
      )}

      {error && (
        <div className="kb-banner kb-banner--red" style={{ margin: '0 12px 8px' }} role="alert">
          <span>{error}</span>
        </div>
      )}

      <form className="kb-panel__form" onSubmit={ask}>
        <button
          type="button"
          onClick={toggleVoice}
          aria-label={listening ? 'Stop voice input' : 'Voice Ask the Match'}
          aria-pressed={listening}
          className={`kb-btn-icon ${listening ? 'kb-btn-icon--listening' : ''}`}
          title={listening ? 'Listening... click to stop' : 'Voice Ask'}
        >
          {listening ? <MicOff size={16} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
        </button>
        <input
          className="kb-input"
          type="text"
          maxLength={300}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about this match..."
          aria-label="Ask the match question"
        />
        <button
          type="submit"
          className="kb-btn-primary kb-ask__send"
          disabled={busy || !question.trim()}
          aria-label="Send question"
        >
          <Send size={15} aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}
