import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Sparkles, X } from 'lucide-react';
import { kbFetch } from '../api/kbClient.js';

const QUICK_QUESTIONS = [
  'Who is the top scorer?',
  'What is the current run rate?',
  'Who has the most wickets?',
  'How many wides have been bowled?',
  'What is the score right now?'
];

export function KbAskMatch({ matchId, onClose }) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ask about scores, batters, bowlers, boundaries, or extras from this match.'
    }
  ]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef(null);
  const scrollRef = useRef(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [history.length, busy]);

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
    rec.lang = 'en-IN';
    setError('');
    setListening(true);
    rec.onresult = (evt) => {
      const transcript = evt.results[0][0].transcript;
      setQuestion(transcript);
      ask(null, transcript);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => {
      setListening(false);
      recRef.current = null;
    };
    rec.start();
  }

  return (
    <section className={`kb-card kb-panel ${onClose ? 'kb-ai-drawer__panel' : ''}`} aria-label="Ask the Match AI">
      <div className={onClose ? 'kb-ai-drawer__header' : 'kb-card__header'}>
        <span className={onClose ? 'kb-ai-drawer__title' : 'kb-card__eyebrow'}>
          <Sparkles size={14} color={onClose ? '#ffffff' : '#009270'} aria-hidden="true" />
          {onClose ? 'Krikbuzz AI Analyst' : 'Ask the Match'}
        </span>
        {onClose ? (
          <button type="button" className="kb-modal__close" onClick={onClose} aria-label="Close Ask AI">
            <X size={16} aria-hidden="true" />
          </button>
        ) : (
          <span className="kb-ask__guard">Match stats only</span>
        )}
      </div>

      <div className="kb-chips">
        {QUICK_QUESTIONS.map((q) => (
          <button key={q} type="button" className="kb-chip" disabled={busy} onClick={() => ask(null, q)}>
            {q}
          </button>
        ))}
      </div>

      <div ref={scrollRef} className="kb-panel__scroll">
        {history.map((item) => (
          <div key={item.id} className={`kb-ask__row ${item.role === 'user' ? 'kb-ask__row--user' : ''}`}>
            <div className={`kb-ask__bubble ${item.role === 'user' ? 'kb-ask__bubble--user' : 'kb-ask__bubble--grounded'}`}>
              <p>{item.text}</p>
            </div>
          </div>
        ))}
        {busy && <div className="kb-feed__pending">Checking match data...</div>}
        {listening && <div className="kb-muted" role="status">Listening...</div>}
      </div>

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
          placeholder="Ask about top scorer, run rate, wickets, wides..."
          aria-label="Ask the match question"
        />
        <button type="submit" className="kb-btn-primary" disabled={busy || !question.trim()}>
          {busy ? '...' : 'Ask'}
        </button>
      </form>
    </section>
  );
}
