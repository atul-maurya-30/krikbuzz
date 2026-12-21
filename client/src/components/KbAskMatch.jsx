import React, { useRef, useState } from 'react';
import { Info, Mic, MicOff, Sparkles } from 'lucide-react';
import { kbFetch } from '../api/kbClient.js';

const QUICK_QUESTIONS = [
  'Who is the top scorer?',
  'What is the current run rate?',
  'Who has the most wickets?',
  'How many wides have been bowled?',
  'What is the weather in Mumbai?'
];

function looksLikeRefusal(text) {
  const t = String(text || '').toLowerCase();
  return t.includes('cannot answer') || t.includes('does not contain') || t.includes('no balls have been bowled');
}

export function KbAskMatch({ matchId, latestSeq }) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ask me anything about this match! Every answer is strictly grounded in stored ball-by-ball data.',
      seq: latestSeq || null,
      grounded: true
    }
  ]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef(null);

  async function ask(e, presetText) {
    if (e) e.preventDefault();
    const q = (presetText ?? question).trim();
    if (!q || busy) return;
    setBusy(true);
    setError('');
    if (!presetText) setQuestion('');

    const qId = `q-${Date.now()}`;
    setHistory((prev) => [...prev, { id: qId, role: 'user', text: q }]);

    try {
      const data = await kbFetch(`/api/matches/${matchId}/ask`, {
        method: 'POST',
        body: { question: q }
      });
      setHistory((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.answer,
          seq: latestSeq || 0,
          grounded: !looksLikeRefusal(data.answer)
        }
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
    <section className="kb-card kb-panel" aria-label="Ask the Match AI">
      <div className="kb-card__header">
        <span className="kb-card__eyebrow">
          <Sparkles size={14} color="#009270" aria-hidden="true" />
          Ask the Match (Grounded AI)
        </span>
        <span className="kb-ask__guard">Strict Data Guardrail</span>
      </div>

      <div className="kb-chips">
        {QUICK_QUESTIONS.map((q) => (
          <button key={q} type="button" className="kb-chip" disabled={busy} onClick={() => ask(null, q)}>
            {q}
          </button>
        ))}
      </div>

      <div className="kb-panel__scroll">
        {history.map((item) => (
          <div key={item.id} className={`kb-ask__row ${item.role === 'user' ? 'kb-ask__row--user' : ''}`}>
            <div
              className={`kb-ask__bubble ${
                item.role === 'user'
                  ? 'kb-ask__bubble--user'
                  : item.grounded
                  ? 'kb-ask__bubble--grounded'
                  : 'kb-ask__bubble--refused'
              }`}
            >
              <p>{item.text}</p>
              {item.role === 'assistant' && item.seq !== null && (
                <div className="kb-ask__meta">
                  <Info size={11} aria-hidden="true" />
                  <span>
                    {item.grounded
                      ? `Grounded in match data (seq #${item.seq})`
                      : `Refused · Ungrounded query (seq #${item.seq})`}
                  </span>
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && <div className="kb-feed__pending">Checking stored match data...</div>}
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
