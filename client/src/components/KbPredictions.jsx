import React, { useEffect, useState } from 'react';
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
  const isInningsBreak = Boolean(view.inningsEnded && view.innings === 1);
  const isCurrentLocked = !isInningsBreak && (!target || target.innings !== view.innings || target.over !== view.currentOver);
  const activePick = myPreds.find(
    (p) => Number(p.innings) === view.innings && Number(p.over) === view.currentOver
  );
  const nextPick = target
    ? myPreds.find((p) => Number(p.innings) === target.innings && Number(p.over) === target.over)
    : null;

  useEffect(() => {
    setMessage('');
    setIsError(false);
  }, [target?.innings, target?.over]);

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

  if (!view.latestSeq) {
    return (
      <section className="kb-section" aria-label="Over Predictions">
        <div className="kb-card kb-pred-compact kb-skel-group" role="status" aria-label="Loading predictions">
          <div className="kb-skel-row kb-skel-row--between">
            <span className="kb-skel kb-skel--sm" style={{ width: 120 }} />
            <span className="kb-skel kb-skel--sm" style={{ width: 64 }} />
          </div>
          <span className="kb-skel kb-skel--md" style={{ width: '56%' }} />
          <div className="kb-buckets kb-buckets--compact">
            <span className="kb-skel" style={{ height: 34 }} />
            <span className="kb-skel" style={{ height: 34 }} />
            <span className="kb-skel" style={{ height: 34 }} />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="kb-section" aria-label="Over Predictions">
      <div className="kb-card kb-pred-compact">
        <div className="kb-pred-compact__row">
          <div className="kb-pred-compact__meta">
            <span className="kb-pred-compact__over">
              {isInningsBreak ? 'INNINGS BREAK' : `OVER ${Math.min(view.currentOver, view.maxOvers)}`}
            </span>
            {isInningsBreak ? (
              <span className="kb-pred-open">Open</span>
            ) : isCurrentLocked ? (
              <span className="kb-pred-lock">
                <Lock size={10} aria-hidden="true" /> Locked
              </span>
            ) : (
              <span className="kb-pred-open">Open</span>
            )}
            <span className="kb-muted">
              Runs: <strong className="kb-tabular" style={{ color: 'var(--kb-text)' }}>{view.currentOverRuns}</strong>
              {activePick ? ` · Pick: ${activePick.bucket}` : ''}
            </span>
          </div>
          <span className="kb-muted kb-tabular">
            Balls left: <strong style={{ color: 'var(--kb-emerald)' }}>{view.ballsLeftInOver}</strong>
          </span>
        </div>

        <div className="kb-pred-compact__prompt">
          <span className="kb-pred-compact__title">
            <Zap size={13} color="var(--kb-emerald-text)" aria-hidden="true" />
            {target ? `Predict Inn ${target.innings}, Over ${target.over}` : 'Predictions Closed'}
          </span>
          {nextPick ? (
            <span className="kb-pred-locked-in">
              <CheckCircle2 size={12} aria-hidden="true" /> Locked In
            </span>
          ) : (
            <span className="kb-muted" style={{ fontSize: '0.7rem' }}>Exact +10 · Adj +3</span>
          )}
        </div>

        <div className="kb-buckets kb-buckets--compact">
          {BUCKETS.map((b) => {
            const selected = nextPick?.bucket === b.id;
            return (
              <button
                key={b.id}
                type="button"
                disabled={!target || busy || Boolean(nextPick)}
                className={`kb-bucket-btn kb-bucket-btn--compact ${selected ? 'kb-bucket-btn--selected' : ''}`}
                onClick={() => predict(b.id)}
              >
                {b.label}
              </button>
            );
          })}
        </div>

        {message && (
          <div className={`kb-banner ${isError ? 'kb-banner--red' : 'kb-banner--green'}`} style={{ marginTop: 8, padding: '6px 10px', fontSize: '0.76rem' }} role="status">
            <span>{message}</span>
          </div>
        )}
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

      {myPreds.length > 0 && (
        <div className="kb-card kb-card__pad">
          <strong style={{ display: 'block', marginBottom: 6, fontSize: '0.86rem' }}>Your Picks (This Match)</strong>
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
