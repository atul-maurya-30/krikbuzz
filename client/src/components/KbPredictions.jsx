import React, { useState } from 'react';
import { CheckCircle2, Lock, Zap } from 'lucide-react';
import { kbFetch } from '../api/kbClient.js';

const BUCKETS = [
  { id: '0-5', label: '0–5 runs' },
  { id: '6-10', label: '6–10 runs' },
  { id: '11+', label: '11+ runs' }
];

export function KbPredictions({
  matchId,
  view,
  token,
  myPreds,
  setMyPreds,
  lastOverResult,
  onNeedAuth,
  onAuthExpired
}) {
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);

  const target = view.nextPredictable;
  const activePick = myPreds.find(
    (p) => Number(p.innings) === view.innings && Number(p.over) === view.currentOver
  );
  const nextPick = target
    ? myPreds.find((p) => Number(p.innings) === target.innings && Number(p.over) === target.over)
    : null;

  async function predict(bucket) {
    setMessage('');
    setIsError(false);
    if (!token) {
      onNeedAuth();
      return;
    }
    if (!target || nextPick) return;
    setBusy(true);
    try {
      const data = await kbFetch(`/api/matches/${matchId}/predictions`, {
        method: 'POST',
        token,
        body: { innings: target.innings, over: target.over, bucket }
      });
      setMyPreds((prev) => [...prev, data.prediction]);
      setMessage(`Locked "${bucket}" for Innings ${target.innings}, Over ${target.over}.`);
    } catch (err) {
      if (err.status === 401) {
        onAuthExpired?.();
        return;
      }
      setIsError(true);
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="kb-section" aria-label="Over Predictions">
      <div className="kb-card">
        <div className="kb-pred-active">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span className="kb-card__eyebrow">Active Over {view.currentOver}</span>
              <span className="kb-pred-lock">
                <Lock size={11} aria-hidden="true" /> Locked
              </span>
            </div>
            <div style={{ fontSize: '0.88rem' }}>
              Runs in current over: <strong className="kb-tabular">{view.currentOverRuns}</strong> ·{' '}
              <span className="kb-muted">
                {activePick ? `Your pick: ${activePick.bucket} runs` : 'No prediction placed'}
              </span>
            </div>
          </div>
          <div className="kb-pred-balls">
            <span className="kb-muted" style={{ display: 'block' }}>Balls left</span>
            <span className="kb-pred-balls__val">{view.ballsLeftInOver}</span>
          </div>
        </div>
      </div>

      {lastOverResult && (
        <div className="kb-banner kb-banner--green" role="status">
          <span>
            <strong>Over {lastOverResult.over} Result:</strong> {lastOverResult.overRuns} runs ({lastOverResult.actualBucket})
          </span>
          <span className="kb-muted" style={{ color: 'inherit', fontWeight: 700 }}>
            Innings {lastOverResult.innings}
          </span>
        </div>
      )}

      <div className="kb-card kb-card__pad">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '0.92rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Zap size={16} color="#009270" aria-hidden="true" />
              {target ? `Predict Innings ${target.innings}, Over ${target.over} Runs` : 'Predictions Closed (Match Ending)'}
            </h2>
            <div className="kb-muted">
              Exact bucket: <strong>+10 pts</strong> · Adjacent bucket: <strong>+3 pts</strong> (1 pick per over)
            </div>
          </div>
          {nextPick && (
            <span className="kb-pred-locked-in">
              <CheckCircle2 size={14} aria-hidden="true" /> Locked In
            </span>
          )}
        </div>

        <div className="kb-buckets">
          {BUCKETS.map((b) => {
            const selected = nextPick?.bucket === b.id;
            return (
              <button
                key={b.id}
                type="button"
                disabled={!target || busy || Boolean(nextPick)}
                className={`kb-bucket-btn ${selected ? 'kb-bucket-btn--selected' : ''}`}
                onClick={() => predict(b.id)}
              >
                {b.label}
              </button>
            );
          })}
        </div>

        {message && (
          <div className={`kb-banner ${isError ? 'kb-banner--red' : 'kb-banner--green'}`} style={{ marginTop: 12 }} role="status">
            <span>{message}</span>
          </div>
        )}
      </div>

      {myPreds.length > 0 && (
        <div className="kb-card kb-card__pad">
          <strong style={{ display: 'block', marginBottom: 6, fontSize: '0.86rem' }}>Your Picks (Current Cycle)</strong>
          <div className="kb-picks-list">
            {myPreds.map((p) => (
              <div key={p.id}>
                Inn {p.innings}, Over {p.over}: <strong>{p.bucket}</strong> {p.scored ? `→ ${p.points} pts` : '(pending)'}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
