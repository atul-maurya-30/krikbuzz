import React from 'react';
import { calcEconomy, calcStrikeRate, formatOvers } from '../utils/kbScoreboard.js';

const SQUADS = [
  {
    team: 'India Playing XI',
    players: [
      { name: 'Rohit Sharma', role: 'C · Batter' },
      { name: 'Shubman Gill', role: 'Batter' },
      { name: 'Virat Kohli', role: 'Batter' },
      { name: 'Suryakumar Yadav', role: 'Batter' },
      { name: 'Rishabh Pant', role: 'WK · Batter' },
      { name: 'Hardik Pandya', role: 'All-rounder · Pace' },
      { name: 'Ravindra Jadeja', role: 'All-rounder' },
      { name: 'Axar Patel', role: 'All-rounder' },
      { name: 'Kuldeep Yadav', role: 'Bowler · Spin' },
      { name: 'Jasprit Bumrah', role: 'Bowler · Pace' },
      { name: 'Arshdeep Singh', role: 'Bowler · Pace' }
    ]
  },
  {
    team: 'Australia Playing XI',
    players: [
      { name: 'Travis Head', role: 'Batter' },
      { name: 'Mitchell Marsh', role: 'All-rounder' },
      { name: 'Steve Smith', role: 'Batter' },
      { name: 'Glenn Maxwell', role: 'All-rounder' },
      { name: 'Marcus Stoinis', role: 'All-rounder' },
      { name: 'Tim David', role: 'Batter' },
      { name: 'Josh Inglis', role: 'WK · Batter' },
      { name: 'Pat Cummins', role: 'C · Bowler · Pace' },
      { name: 'Mitchell Starc', role: 'Bowler · Pace' },
      { name: 'Adam Zampa', role: 'Bowler · Spin' },
      { name: 'Josh Hazlewood', role: 'Bowler · Pace' }
    ]
  }
];

export function KbFullScorecard({ view }) {
  const inningsList = view.inningsList || [];

  if (inningsList.length === 0) {
    return (
      <section className="kb-card" aria-label="Full Scorecard">
        <div className="kb-empty">Waiting for the first delivery to build the scorecard...</div>
      </section>
    );
  }

  return (
    <section className="kb-section" aria-label="Full Scorecard">
      {[...inningsList].reverse().map((inn) => {
        const batters = inn.batters || [];
        const bowlers = inn.bowlers || [];
        const extras = inn.extras || { total: 0, wides: 0, noballs: 0 };

        return (
          <div key={inn.innings} className="kb-card">
            <div className="kb-card__header">
              <span className="kb-card__eyebrow">
                {inn.battingTeam} · Innings {inn.innings}
              </span>
              <strong className="kb-tabular" style={{ fontSize: '0.84rem' }}>
                {inn.runs}/{inn.wickets} ({inn.overs} ov)
              </strong>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table className="kb-table">
                <thead>
                  <tr>
                    <th>Batter</th>
                    <th>Status</th>
                    <th className="kb-table__num">R</th>
                    <th className="kb-table__num">B</th>
                    <th className="kb-table__num">4s</th>
                    <th className="kb-table__num">6s</th>
                    <th className="kb-table__num">SR</th>
                  </tr>
                </thead>
                <tbody>
                  {batters.map((b) => (
                    <tr key={b.name}>
                      <td className={b.out ? 'kb-table__player--soft' : 'kb-table__player'}>
                        {b.name}{b.out ? '' : ' *'}
                      </td>
                      <td className="kb-muted">{b.out ? (b.wicketType || 'out') : 'not out'}</td>
                      <td className="kb-table__num"><strong>{b.runs}</strong></td>
                      <td className="kb-table__num">{b.balls}</td>
                      <td className="kb-table__num">{b.fours}</td>
                      <td className="kb-table__num">{b.sixes}</td>
                      <td className="kb-table__num">{calcStrikeRate(b.runs, b.balls)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td><strong>Extras</strong></td>
                    <td colSpan={6} className="kb-muted">
                      {extras.total} (wd {extras.wides}, nb {extras.noballs})
                    </td>
                  </tr>
                  <tr>
                    <td><strong>Total</strong></td>
                    <td colSpan={6} className="kb-tabular">
                      <strong>{inn.runs}/{inn.wickets}</strong> ({inn.overs} ov, RR {inn.runRate || '0.00'})
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div style={{ overflowX: 'auto', borderTop: '1px solid var(--kb-border)' }}>
              <table className="kb-table">
                <thead>
                  <tr>
                    <th>Bowler</th>
                    <th className="kb-table__num">O</th>
                    <th className="kb-table__num">M</th>
                    <th className="kb-table__num">R</th>
                    <th className="kb-table__num">W</th>
                    <th className="kb-table__num">ECO</th>
                  </tr>
                </thead>
                <tbody>
                  {bowlers.map((bw) => (
                    <tr key={bw.name}>
                      <td className="kb-table__player">{bw.name}</td>
                      <td className="kb-table__num">{formatOvers(bw.legalBalls)}</td>
                      <td className="kb-table__num">{bw.maidens || 0}</td>
                      <td className="kb-table__num">{bw.runs}</td>
                      <td className="kb-table__num"><strong>{bw.wickets}</strong></td>
                      <td className="kb-table__num">{calcEconomy(bw.runs, bw.legalBalls)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}

      <div className="kb-card">
        <div className="kb-card__header">
          <span className="kb-card__eyebrow">Playing XI Squads</span>
          <span className="kb-muted">India vs Australia</span>
        </div>
        <div className="kb-stats-grid">
          {SQUADS.map((sq) => (
            <div key={sq.team} className="kb-stats-grid__pane">
              <table className="kb-table">
                <thead>
                  <tr>
                    <th>{sq.team}</th>
                    <th className="kb-table__num">Role</th>
                  </tr>
                </thead>
                <tbody>
                  {sq.players.map((pl) => (
                    <tr key={pl.name}>
                      <td className="kb-table__player--soft">{pl.name}</td>
                      <td className="kb-table__num kb-muted">{pl.role}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
