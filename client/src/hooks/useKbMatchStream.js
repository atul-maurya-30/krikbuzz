import { useCallback, useEffect, useRef, useState } from 'react';

export function useKbMatchStream({
  matchId = 'demo',
  initialCycle = 1,
  ready = true,
  wicketAlertsRef,
  onChat,
  onLeaderboard,
  onSummary,
  onCycleReset,
  onReconnect,
  onReplayComplete
}) {
  const [balls, setBalls] = useState([]);
  const [wsStatus, setWsStatus] = useState('connecting');
  const [manualPaused, setManualPaused] = useState(false);

  const lastSeqRef = useRef(0);
  const currentCycleRef = useRef(initialCycle);
  const wsRef = useRef(null);
  const connectFnRef = useRef(null);
  const manualPausedRef = useRef(false);
  const replayTrackingRef = useRef(null);

  useEffect(() => {
    if (initialCycle > currentCycleRef.current) {
      currentCycleRef.current = initialCycle;
    }
  }, [initialCycle]);

  useEffect(() => {
    if (!ready) return;
    let reconnectTimer;
    let closedByUser = false;
    let attempt = 0;

    function notifyWicket(msg) {
      if (!wicketAlertsRef?.current || !('Notification' in window) || Notification.permission !== 'granted') {
        return;
      }
      const body = `${msg.bowler} dismissed ${msg.batsman} (${msg.wicketType || 'out'})!`;
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.ready
          .then((reg) => reg.showNotification('WICKET! Krikbuzz Live', { body }))
          .catch(() => new Notification('WICKET! Krikbuzz Live', { body }));
      } else {
        new Notification('WICKET! Krikbuzz Live', { body });
      }
    }

    function connect(isManualReconnect = false) {
      if (closedByUser || manualPausedRef.current) return;
      const sinceSeq = lastSeqRef.current;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws?matchId=${matchId}&since=${sinceSeq}`;
      setWsStatus(attempt > 0 || isManualReconnect ? 'reconnecting' : 'connecting');

      if (isManualReconnect) {
        const tracker = { sinceSeq, seqs: [], timer: null };
        tracker.timer = setTimeout(() => {
          if (replayTrackingRef.current === tracker) {
            replayTrackingRef.current = null;
            onReplayComplete?.({ sinceSeq: tracker.sinceSeq, seqs: tracker.seqs });
          }
        }, 650);
        replayTrackingRef.current = tracker;
      }

      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        const wasReconnect = attempt > 0 || isManualReconnect;
        attempt = 0;
        setWsStatus('live');
        if (wasReconnect && !isManualReconnect) onReconnect?.();
        if (isManualReconnect) onReconnect?.();
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'ball') {
            if (msg.seq > lastSeqRef.current) {
              lastSeqRef.current = msg.seq;
              localStorage.setItem(`kb_last_seq_${matchId}`, String(msg.seq));
            }
            if (replayTrackingRef.current && msg.seq > replayTrackingRef.current.sinceSeq) {
              replayTrackingRef.current.seqs.push(msg.seq);
            }
            const ballCycle = Number(msg.cycle || 1);
            if (ballCycle < currentCycleRef.current) return;
            if (ballCycle > currentCycleRef.current) {
              currentCycleRef.current = ballCycle;
              setBalls([msg]);
              onCycleReset?.(ballCycle);
              return;
            }
            setBalls((prev) => {
              if (prev.some((b) => b.seq === msg.seq)) return prev;
              return [...prev, msg].sort((a, b) => a.seq - b.seq);
            });
            if (msg.isWicket) notifyWicket(msg);
          } else if (msg.type === 'commentary') {
            setBalls((prev) => prev.map((b) => (b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b)));
          } else if (msg.type === 'chat' && msg.message) {
            onChat?.(msg.message);
          } else if (msg.type === 'leaderboard') {
            onLeaderboard?.(msg);
          } else if (msg.type === 'summary') {
            if (!msg.cycle || Number(msg.cycle) === currentCycleRef.current) {
              onSummary?.({ innings: msg.innings, summary: msg.summary });
            }
          } else if (msg.type === 'match_reset') {
            const nextCycle = Number(msg.cycle || currentCycleRef.current + 1);
            if (nextCycle > currentCycleRef.current) {
              currentCycleRef.current = nextCycle;
              setBalls([]);
              onCycleReset?.(nextCycle);
            }
          }
        } catch {}
      };

      ws.onclose = () => {
        if (closedByUser || manualPausedRef.current) return;
        attempt += 1;
        const delay = Math.min(8000, 1000 * 2 ** Math.min(attempt - 1, 3));
        setWsStatus(navigator.onLine ? 'reconnecting' : 'offline');
        reconnectTimer = setTimeout(() => connect(false), delay);
      };
    }

    connectFnRef.current = connect;
    connect(false);

    return () => {
      closedByUser = true;
      clearTimeout(reconnectTimer);
      if (replayTrackingRef.current?.timer) clearTimeout(replayTrackingRef.current.timer);
      wsRef.current?.close();
    };
  }, [matchId, ready]);

  const disconnect = useCallback(() => {
    manualPausedRef.current = true;
    setManualPaused(true);
    setWsStatus('disconnected');
    if (replayTrackingRef.current?.timer) {
      clearTimeout(replayTrackingRef.current.timer);
      replayTrackingRef.current = null;
    }
    wsRef.current?.close();
    return lastSeqRef.current;
  }, []);

  const reconnect = useCallback(() => {
    manualPausedRef.current = false;
    setManualPaused(false);
    connectFnRef.current?.(true);
  }, []);

  return { balls, wsStatus, manualPaused, lastSeqRef, setBalls, disconnect, reconnect };
}
