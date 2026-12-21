import React, { useRef, useState } from 'react';
import { Mic } from 'lucide-react';
import { kbFetch } from '../api/kbClient.js';

export function KbAskMatch({ matchId }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef(null);

  async function ask(e, voiceText) {
    if (e) e.preventDefault();
    const q = (voiceText ?? question).trim();
    if (!q) return;
    setBusy(true);
    setAnswer('');
    try {
      const data = await kbFetch(`/api/matches/${matchId}/ask`, {
        method: 'POST',
        body: { question: q }
      });
      setAnswer(data.answer);
    } catch (err) {
      setAnswer(err.message);
    } finally {
      setBusy(false);
    }
  }

  function startVoice() {
    if (listening && recRef.current) {
      recRef.current.stop();
      return;
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      setAnswer('Voice recognition is not supported in this browser.');
      return;
    }
    const rec = new SpeechRec();
    recRef.current = rec;
    rec.lang = 'en-IN';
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
    <section className="kb-card" aria-label="Ask the Match AI">
      <div className="kb-muted" style={{ marginBottom: 8 }}>
        Ask stats strictly from recorded balls (e.g. &ldquo;Who is the top scorer?&rdquo; or &ldquo;What is the current run rate?&rdquo;).
      </div>
      <form className="kb-row" onSubmit={ask} style={{ marginBottom: 10 }}>
        <input
          className="kb-input"
          placeholder="Ask about the match..."
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          aria-label="Ask the match question"
        />
        <button
          type="button"
          className={`kb-btn kb-btn--secondary ${listening ? 'kb-ask__mic--listening' : ''}`}
          onClick={startVoice}
          aria-label="Voice Ask the Match"
          title="Voice Ask"
        >
          <Mic size={16} aria-hidden="true" />
        </button>
        <button type="submit" className="kb-btn" disabled={busy}>
          {busy ? '...' : 'Ask'}
        </button>
      </form>
      {answer && (
        <div className="kb-summary" style={{ marginBottom: 0 }} role="status">
          {answer}
        </div>
      )}
    </section>
  );
}
