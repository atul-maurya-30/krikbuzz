import React, { useState } from 'react';
import { Trophy } from 'lucide-react';
import { kbFetch } from '../api/kbClient.js';

export function KbPredictions({
  matchId,
  scoreboard,
  token,
  myPreds,
  setMyPreds,
  leaderboard,
  lastOverResult,
  onNeedAuth,
  onAuthExpired
}) {
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const target = scoreboard.nextPredictable;
  const alreadyPredicted = Boolean(
    target && myPreds.some((p) => Number(p.innings) === target.innings && Number(p.over) === target.over)
  );

  async function predict(bucket) {
    setMessage('');
    setIsError(false);
    if (!token) {
      onNeedAuth();
      return;
    }
    if (!target || alreadyPredicted) return;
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
    <section className="kb-card" aria-label="Over Predictions and Leaderboard">
      <div style={{ marginBottom: 14 }}>
        <strong>
          {target ? `Predict Runs · Innings ${target.innings}, Over ${target.over}` : 'Predictions Closed (Match Ending)'}
        </strong>
        <div className="kb-muted" style={{ marginBottom: 8 }}>
          Exact = 10 pts · Adjacent = 3 pts · Locks when the over starts
        </div>
        <div className="kb-row kb-row--wrap">
          {['0-5', '6-10', '11+'].map((bucket) => (
            <button
              key={bucket}
              type="button"
              className="kb-btn kb-btn--secondary"
              disabled={!target || busy || alreadyPredicted}
              onClick={() => predict(bucket)}
            >
              {bucket} runs
            </button>
          ))}
        </div>
        {alreadyPredicted && (
          <div className="kb-muted" style={{ marginTop: 8 }}>
            Pick already locked for Innings {target.innings}, Over {target.over}.
          </div>
        )}
        {message && (
          <div className={`kb-alert ${isError ? 'kb-alert--error' : 'kb-alert--ok'}`} style={{ marginTop: 10 }} role="status">
            {message}
          </div>
        )}
        {lastOverResult && (
          <div className="kb-alert kb-alert--ok" style={{ marginTop: 10 }} role="status">
            Scored Inn {lastOverResult.innings}, Over {lastOverResult.over}: <strong>{lastOverResult.overRuns} runs</strong> ({lastOverResult.actualBucket})
          </div>
        )}
      </div>

      {myPreds.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <strong>Your Picks (Current Cycle)</strong>
          <div className="kb-muted">
            {myPreds.map((p) => (
              <div key={p.id}>
                Inn {p.innings}, Over {p.over}: <strong>{p.bucket}</strong> {p.scored ? `→ ${p.points} pts` : '(pending)'}
              </div>
            ))}
          </div>
        </div>
      )}

      <div>
        <div className="kb-row" style={{ marginBottom: 6 }}>
          <Trophy size={16} color="#f59e0b" aria-hidden="true" />
          <strong>Live Leaderboard (All-Time)</strong>
        </div>
        {leaderboard.length === 0 ? (
          <div className="kb-muted">No scored predictions yet.</div>
        ) : (
          leaderboard.map((row, idx) => (
            <div key={row.userId} className="kb-leaderboard__row">
              <span>#{idx + 1} {row.name}</span>
              <strong>{row.points} pts</strong>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
