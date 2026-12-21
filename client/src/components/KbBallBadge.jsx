import React from 'react';

export function KbBallBadge({ runs, isWicket, extraType, size = 'md' }) {
  const sizeClass = size === 'sm' ? 'kb-ball kb-ball--sm' : 'kb-ball';

  if (isWicket) {
    return <span className={`${sizeClass} kb-ball--wicket`} aria-label="Wicket">W</span>;
  }
  if (extraType === 'wide') {
    return <span className={`${sizeClass} kb-ball--extra`} aria-label="Wide">Wd</span>;
  }
  if (extraType === 'noball') {
    return <span className={`${sizeClass} kb-ball--extra`} aria-label="No ball">Nb</span>;
  }
  if (runs === 6) {
    return <span className={`${sizeClass} kb-ball--six`} aria-label="Six">6</span>;
  }
  if (runs === 4) {
    return <span className={`${sizeClass} kb-ball--four`} aria-label="Four">4</span>;
  }
  return <span className={sizeClass} aria-label={`${runs} runs`}>{runs}</span>;
}
