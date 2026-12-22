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
      if (!navigator.onLine) {
        setWsStatus('offline');
        return;
      }
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws?matchId=${matchId}&since=${lastSeqRef.current}`;
      setWsStatus(attempt > 0 ? 'reconnecting' : 'connecting');
      ws = new WebSocket(url);

      ws.onopen = () => {
        const wasReconnect = attempt > 0;
        attempt = 0;
        setWsStatus('live');
        if (wasReconnect) onReconnect?.();
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'ball') {
            if (msg.seq > lastSeqRef.current) lastSeqRef.current = msg.seq;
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
        if (closedByUser) return;
        if (!navigator.onLine) {
          setWsStatus('offline');
          return;
        }
        attempt += 1;
        const delay = Math.min(8000, 1000 * 2 ** Math.min(attempt - 1, 3));
        setWsStatus('reconnecting');
        reconnectTimer = setTimeout(connect, delay);
      };
    }

    function handleOnline() {
      clearTimeout(reconnectTimer);
      attempt = Math.max(attempt, 1);
      connect();
    }

    function handleOffline() {
      clearTimeout(reconnectTimer);
      setWsStatus('offline');
      ws?.close();
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();
    return () => {
      closedByUser = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [matchId, ready]);

  return { balls, wsStatus, setBalls };
}
