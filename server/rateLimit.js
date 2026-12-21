const allMaps = [];
const MAX_KEYS = 1000;

export function createSlidingRateLimiter({ limit = 5, windowMs = 10_000 } = {}) {
  const windows = new Map();
  allMaps.push(windows);

  return function allow(key) {
    const now = Date.now();
    if (windows.size > MAX_KEYS) {
      for (const [k, list] of windows) {
        const active = list.filter((ts) => now - ts < windowMs);
        if (active.length === 0) windows.delete(k);
        else windows.set(k, active);
      }
    }
    const recent = (windows.get(key) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= limit) {
      windows.set(key, recent);
      return false;
    }
    recent.push(now);
    windows.set(key, recent);
    return true;
  };
}

export function resetRateLimits() {
  for (const map of allMaps) map.clear();
}
