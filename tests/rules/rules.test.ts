import { describe, expect, it } from 'vitest';
import {
  createScore,
  currentServer,
  pointLabel,
  winPoint,
  type MatchFormat,
  type ScoreState,
  type Team,
  DEFAULT_FORMAT,
} from '../../src/game/rules/scoring';
import {
  applyRallyEvent,
  inServiceBox,
  sideOwner,
  startRally,
  type RallyEvent,
  type RallyState,
} from '../../src/game/rules/pointRules';
import { applyMatchEvent, awardPoint, newMatch, startPoint, type MatchState } from '../../src/game/match/matchFlow';

const winMany = (s: ScoreState, team: Team, n: number): ScoreState => {
  let cur = s;
  for (let i = 0; i < n; i++) cur = winPoint(cur, team);
  return cur;
};

const winGames = (s: ScoreState, team: Team, n: number): ScoreState => {
  let cur = s;
  for (let i = 0; i < n; i++) cur = winMany(cur, team, 4);
  return cur;
};

describe('scoring: games', () => {
  it('counts 0, 15, 30, 40 and then wins the game', () => {
    let s = createScore();
    expect(pointLabel(s, 'A')).toBe('0');
    s = winPoint(s, 'A');
    expect(pointLabel(s, 'A')).toBe('15');
    s = winPoint(s, 'A');
    expect(pointLabel(s, 'A')).toBe('30');
    s = winPoint(s, 'A');
    expect(pointLabel(s, 'A')).toBe('40');
    s = winPoint(s, 'A');
    expect(s.games.A).toBe(1);
    expect(s.points).toEqual({ A: 0, B: 0 });
  });

  it('goes to deuce at 40-40 and needs a two-point lead', () => {
    let s = winMany(createScore(), 'A', 3);
    s = winMany(s, 'B', 3);
    expect(pointLabel(s, 'A')).toBe('Deuce');
    s = winPoint(s, 'A');
    expect(pointLabel(s, 'A')).toBe('Ad');
    s = winPoint(s, 'B');
    expect(pointLabel(s, 'A')).toBe('Deuce');
    expect(s.games.A + s.games.B).toBe(0);
    s = winPoint(s, 'B');
    s = winPoint(s, 'B');
    expect(s.games.B).toBe(1);
  });

  it('golden point: at deuce the next point wins the game', () => {
    const fmt: MatchFormat = { ...DEFAULT_FORMAT, goldenPoint: true };
    let s = winMany(createScore(fmt), 'A', 3);
    s = winMany(s, 'B', 3);
    s = winPoint(s, 'B');
    expect(s.games.B).toBe(1);
    expect(s.points).toEqual({ A: 0, B: 0 });
  });
});

describe('scoring: sets and tie-breaks', () => {
  it('wins a set at six games with a two-game lead', () => {
    const s = winGames(createScore(), 'A', 6);
    expect(s.sets).toHaveLength(1);
    expect(s.setsWon.A).toBe(1);
    expect(s.games).toEqual({ A: 0, B: 0 });
  });

  it('does not end the set at 6-5', () => {
    let s = winGames(createScore(), 'A', 5);
    s = winGames(s, 'B', 5);
    s = winGames(s, 'A', 1);
    expect(s.sets).toHaveLength(0);
    s = winGames(s, 'A', 1);
    expect(s.sets).toHaveLength(1);
  });

  it('plays a tie-break at six games all, won by first to seven with a two-point lead', () => {
    let s = winGames(createScore(), 'A', 5);
    s = winGames(s, 'B', 5);
    s = winGames(s, 'A', 1);
    s = winGames(s, 'B', 1);
    expect(s.inTiebreak).toBe(true);
    s = winMany(s, 'A', 6);
    expect(s.inTiebreak).toBe(true);
    s = winMany(s, 'B', 6);
    expect(s.inTiebreak).toBe(true);
    s = winMany(s, 'A', 2);
    expect(s.sets).toHaveLength(1);
    expect(s.sets[0].tiebreak).toEqual({ A: 8, B: 6 });
    expect(s.sets[0].winner).toBe('A');
  });

  it('changes the tie-break server after one point, then every two points', () => {
    let s = winGames(createScore(), 'A', 5);
    s = winGames(s, 'B', 5);
    s = winGames(s, 'A', 1);
    s = winGames(s, 'B', 1);
    const seq: Team[] = [];
    for (let p = 0; p < 5; p++) {
      seq.push(currentServer(s).team);
      s = winPoint(s, p % 2 === 0 ? 'A' : 'B');
    }
    // Pattern: S0, other, other, S0, S0.
    const s0 = seq[0];
    const other = s0 === 'A' ? 'B' : 'A';
    expect(seq).toEqual([s0, other, other, s0, s0]);
  });

  it('decides the third set with a match tie-break to ten when the sets are level', () => {
    const fmt: MatchFormat = { ...DEFAULT_FORMAT, decidingMatchTiebreak: true };
    let s = createScore(fmt);
    s = winGames(s, 'A', 6);
    s = winGames(s, 'B', 6);
    expect(s.setsWon).toEqual({ A: 1, B: 1 });
    expect(s.matchTiebreak).toBe(true);
    s = winMany(s, 'A', 10);
    expect(s.winner).toBe('A');
  });

  it('ends the match after the required sets and ignores later points', () => {
    let s = winGames(createScore(), 'A', 6);
    s = winGames(s, 'A', 6);
    expect(s.winner).toBe('A');
    const after = winPoint(s, 'B');
    expect(after).toBe(s);
  });
});

describe('scoring: serve rotation and side', () => {
  it('alternates the serving team every game', () => {
    let s = createScore(DEFAULT_FORMAT, 'A');
    const teams: Team[] = [];
    for (let g = 0; g < 4; g++) {
      teams.push(currentServer(s).team);
      s = winGames(s, 'A', 1);
    }
    expect(teams).toEqual(['A', 'B', 'A', 'B']);
  });

  it('gives each partner their own serves in turn', () => {
    let s = createScore(DEFAULT_FORMAT, 'A');
    const serverA: number[] = [];
    for (let g = 0; g < 8; g++) {
      const sv = currentServer(s);
      if (sv.team === 'A') serverA.push(sv.playerIndex);
      s = winGames(s, 'A', 1);
    }
    expect(serverA).toEqual([0, 1, 0, 1]);
  });

  it('serves from the right at even points and from the left at odd points', () => {
    let s = createScore();
    expect(currentServer(s).side).toBe('right');
    s = winPoint(s, 'A');
    expect(currentServer(s).side).toBe('left');
    s = winPoint(s, 'B');
    expect(currentServer(s).side).toBe('right');
  });
});

describe('service boxes', () => {
  it('a serve from team A lands on the north half, on the diagonal, between net and service line', () => {
    // Team A serving from its right side (x < 0 for a player facing +z) goes to x > 0.
    expect(inServiceBox('A', 'right', 2, 3)).toBe(true);
    expect(inServiceBox('A', 'right', -2, 3)).toBe(false); // same side as the server
    expect(inServiceBox('A', 'right', 2, 8)).toBe(false); // beyond the service line
    expect(inServiceBox('A', 'right', 2, -3)).toBe(false); // server's own half
    expect(inServiceBox('A', 'right', 6, 3)).toBe(false); // outside the court width
  });

  it('mirrors for team B, which serves toward the south half', () => {
    expect(inServiceBox('B', 'right', -2, -3)).toBe(true);
    expect(inServiceBox('B', 'right', 2, -3)).toBe(false);
  });

  it('assigns a bounce to the half where it lands', () => {
    expect(sideOwner(-3)).toBe('A');
    expect(sideOwner(3)).toBe('B');
  });
});

describe('point rules', () => {
  const serveA = (): RallyState => startRally('A', 'right');

  it('a valid serve in the box is judged as a receiver bounce', () => {
    const { state, decision } = applyRallyEvent(serveA(), { type: 'serveBounce', x: 2, z: 3 });
    expect(decision.kind).toBe('continue');
    expect(state.serving).toBe(false);
    expect(state.bounces.B).toBe(1);
  });

  it('a serve outside the box is a fault', () => {
    const { decision } = applyRallyEvent(serveA(), { type: 'serveBounce', x: -2, z: 3 });
    expect(decision).toEqual({ kind: 'serveFault', reason: 'box' });
  });

  it('a serve that touches the net and still lands in the box is a let', () => {
    let r = serveA();
    r = applyRallyEvent(r, { type: 'serveNet' }).state;
    const { decision } = applyRallyEvent(r, { type: 'serveBounce', x: 2, z: 3 });
    expect(decision.kind).toBe('let');
  });

  it('a second bounce on the same side, without a return, loses the point for that side', () => {
    let r = serveA();
    r = applyRallyEvent(r, { type: 'serveBounce', x: 2, z: 3 }).state;
    const { decision } = applyRallyEvent(r, { type: 'bounce', x: 2, z: 3 });
    expect(decision).toEqual({ kind: 'point', winner: 'A', reason: 'double_bounce' });
  });

  it('a bounce on the hitter\'s own side after a hit loses the point for the hitter', () => {
    let r = serveA();
    r = applyRallyEvent(r, { type: 'serveBounce', x: 2, z: 3 }).state;
    r = applyRallyEvent(r, { type: 'hit', team: 'B' }).state;
    // B hits and the ball lands back on B's own side.
    const { decision } = applyRallyEvent(r, { type: 'bounce', x: 2, z: 3 });
    expect(decision).toEqual({ kind: 'point', winner: 'A', reason: 'own_side_bounce' });
  });

  it('a hit resets the bounce count, so a fresh bounce on the other side is allowed', () => {
    let r = serveA();
    r = applyRallyEvent(r, { type: 'serveBounce', x: 2, z: 3 }).state;
    r = applyRallyEvent(r, { type: 'hit', team: 'B' }).state;
    const { state, decision } = applyRallyEvent(r, { type: 'bounce', x: 2, z: -3 });
    expect(decision.kind).toBe('continue');
    expect(state.bounces.A).toBe(1);
  });

  it('FEP 14e permits a net cord that lands in the opposite court', () => {
    let r = serveA();
    r = applyRallyEvent(r, { type: 'serveBounce', x: 2, z: 3 }).state;
    r = applyRallyEvent(r, { type: 'hit', team: 'B' }).state;
    const { decision } = applyRallyEvent(r, { type: 'net' });
    expect(decision.kind).toBe('continue');
    const touched = applyRallyEvent(r, { type: 'net' }).state;
    expect(applyRallyEvent(touched, {type: 'bounce', x: 1, z: -1}).decision.kind).toBe('continue');
    expect(applyRallyEvent(touched, {type: 'bounce', x: 1, z: 1}).decision).toMatchObject({kind: 'point', winner: 'A'});
  });

  it('an unreturned serve that goes out is a point for the serving team', () => {
    let r = serveA();
    r = applyRallyEvent(r, { type: 'hit', team: 'A' }).state;
    r = applyRallyEvent(r, { type: 'serveBounce', x: 2, z: 3 }).state;
    const { decision } = applyRallyEvent(r, { type: 'out', x: 2, z: 12 } as RallyEvent);
    expect(decision).toEqual({ kind: 'point', winner: 'A', reason: 'out' });
  });

  it('a ball put out after a return is a point for the other team', () => {
    let r = serveA();
    r = applyRallyEvent(r, { type: 'hit', team: 'A' }).state;
    r = applyRallyEvent(r, { type: 'serveBounce', x: 2, z: 3 }).state;
    r = applyRallyEvent(r, { type: 'hit', team: 'B' }).state;
    const { decision } = applyRallyEvent(r, { type: 'out', x: 0, z: 12 });
    expect(decision).toEqual({ kind: 'point', winner: 'A', reason: 'out' });
  });
});

describe('match flow', () => {
  const start = (): MatchState => newMatch(DEFAULT_FORMAT, 'A');

  it('a first serve fault gives a second serve, and a second fault loses the point', () => {
    let m = start();
    const fault = { type: 'serveBounce', x: -2, z: 3 } as const;
    let r = applyMatchEvent(m, fault);
    expect(r.decision.kind).toBe('serveFault');
    expect(r.match.serveAttempt).toBe(2);
    expect(r.match.score.winner).toBeNull();

    r = applyMatchEvent(r.match, fault);
    expect(r.decision).toEqual({ kind: 'point', winner: 'B', reason: 'double_fault' });
    // The receiving team wins the point, so the score moves to 0-15.
    expect(r.match.score.points).toEqual({ A: 0, B: 1 });
    expect(r.match.score.gamesPlayed).toBe(0);
    expect(r.match.log[0]).toMatchObject({ winner: 'B', reason: 'double_fault' });
  });

  it('a let keeps the same serve attempt', () => {
    let m = start();
    m = applyMatchEvent(m, { type: 'serveNet' }).match;
    const r = applyMatchEvent(m, { type: 'serveBounce', x: 2, z: 3 });
    expect(r.decision.kind).toBe('let');
    expect(r.match.serveAttempt).toBe(1);
    expect(r.match.letsThisPoint).toBe(1);
  });

  it('awarding a point updates the score, logs it, and rotates the serve', () => {
    let m = start();
    m = awardPoint(m, 'A', 'net');
    expect(m.score.points.A).toBe(1);
    expect(m.log).toHaveLength(1);
    expect(m.phase).toBe('serve');
    expect(m.rally?.serveTeam).toBe('A');
    m = awardPoint(m, 'B', 'out');
    expect(m.rally?.serveTeam).toBe('A');
  });

  it('plays a full game through the flow and then serves from the other team', () => {
    let m = start();
    for (let i = 0; i < 4; i++) m = awardPoint(m, 'A', 'out');
    expect(m.score.games.A).toBe(1);
    expect(m.rally?.serveTeam).toBe('B');
    m = startPoint(m);
    expect(m.phase).toBe('serve');
  });
});

describe('unreturned balls crossing back over the net', () => {
  for (const team of ['A','B'] as const) {
    it('scores for ' + team + ' when the second bounce is back on the attacking side', () => {
      let m = newMatch();
      const z = team === 'A' ? 6 : -6;
      const events: RallyEvent[] = [
        {type:'hit', team:'A'}, {type:'serveBounce',x:2,z:4}, {type:'hit',team:'B'},
        ...(team==='A' ? [{type:'hit',team:'A'} as const] : []),
        {type:'bounce',x:1,z}, {type:'wall',surface:'glass',z}, {type:'bounce',x:1,z:-z},
      ];
      for (const event of events) m = applyMatchEvent(m,event).match;
      expect(m.log).toHaveLength(1);
      expect(m.log[0]).toMatchObject({winner:team, reason:'double_bounce'});
      expect(m.pointIndex).toBe(1);
    });
  }
  it('also counts a valid service bounce before crossing back', () => {
    const served = applyRallyEvent(startRally('A','right'), {type:'serveBounce',x:2,z:3}).state;
    expect(applyRallyEvent(served,{type:'bounce',x:2,z:-1}).decision)
      .toEqual({kind:'point',winner:'A',reason:'double_bounce'});
  });
});
