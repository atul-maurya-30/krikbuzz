import { useEffect, useRef, useState } from 'react';

export function useKbMatchStream({
  matchId = 'demo',
  initialCycle = 1,
  ready = true,
  wicketAlertsRef,
  onChat,
  onLeaderboard,
  onSummary,
  onCycleReset,
  onReconnect
}) {
  const [balls, setBalls] = useState([]);
  const [wsStatus, setWsStatus] = useState('connecting');
  const lastSeqRef = useRef(0);
  const currentCycleRef = useRef(initialCycle);

  useEffect(() => {
    if (initialCycle > currentCycleRef.current) {
      currentCycleRef.current = initialCycle;
    }
  }, [initialCycle]);

  useEffect(() => {
    if (!ready) return;
    let ws;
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

    function connect() {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws?matchId=${matchId}&since=${lastSeqRef.current}`;
      setWsStatus(attempt > 0 ? 'reconnecting' : 'connecting');
      ws = new WebSocket(url);

      ws.onopen = () => {
        const isReconnect = attempt > 0;
        attempt = 0;
        setWsStatus('live');
        if (isReconnect) onReconnect?.();
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'ball') {
            if (msg.seq > lastSeqRef.current) {
              lastSeqRef.current = msg.seq;
              localStorage.setItem(`kb_last_seq_${matchId}`, String(msg.seq));
            }
            const ballCycle = Number(msg.cycle || 1);
            if (ballCycle < currentCycleRef.current) {
              return;
            }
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
        if (closedByUser) return;
        attempt += 1;
        const delay = Math.min(8000, 1000 * 2 ** Math.min(attempt - 1, 3));
        setWsStatus(navigator.onLine ? 'reconnecting' : 'offline');
        reconnectTimer = setTimeout(connect, delay);
      };
    }

    connect();
    return () => {
      closedByUser = true;
      clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [matchId, ready]);

  return { balls, wsStatus, setBalls };
}
