/**
 * Padel scoring engine. Pure and deterministic: every function takes a state and
 * returns a new state. No rendering, no physics, no randomness.
 *
 * Rules implemented:
 *   - Points 0, 15, 30, 40. From deuce, the side that leads by two points wins the game.
 *   - Optional golden point: at deuce, the next point wins the game.
 *   - A game is won at four points with a lead of two.
 *   - A set is won at six games with a lead of two. Six games all goes to a tie-break.
 *   - Classic tie-break: first to seven points, win by two.
 *   - Optional deciding match tie-break: a tie-break to ten points replaces the third set.
 *   - Serve: one game per turn, alternating between the teams. Within a team, the two players
 *     alternate their own serves. In a tie-break the server changes after the first point,
 *     then every two points.
 *   - Serve side: from the right when the total points in the game are even, from the left when odd.
 */

export type Team = 'A' | 'B';

export const otherTeam = (t: Team): Team => (t === 'A' ? 'B' : 'A');

export interface MatchFormat {
  /** Sets needed to win the match. 1 for a single set, 2 for best of three, 3 for best of five. */
  setsToWin: 1 | 2 | 3;
  /** Whether six games all goes to a tie-break. */
  tiebreakAtSixAll: boolean;
  /** Whether a deciding match tie-break to ten points replaces the last set. */
  decidingMatchTiebreak: boolean;
  /** Whether deuce is decided by a single point. */
  goldenPoint: boolean;
  /**
   * Games to win a set. 6 is the usual set, won with a two-game lead. 3 is the short format, where
   * the first to three games wins the set and there is no tie-break.
   */
  gamesPerSet?: 3 | 6;
}

export const DEFAULT_FORMAT: MatchFormat = {
  setsToWin: 2,
  tiebreakAtSixAll: true,
  decidingMatchTiebreak: false,
  goldenPoint: false,
  gamesPerSet: 6,
};

/** Short format of the menu: one set of three games. */
export const SHORT_FORMAT: MatchFormat = {
  setsToWin: 1,
  tiebreakAtSixAll: false,
  decidingMatchTiebreak: false,
  goldenPoint: false,
  gamesPerSet: 3,
};

export interface SetResult {
  games: Record<Team, number>;
  tiebreak?: Record<Team, number>;
  winner: Team;
}

export interface ScoreState {
  format: MatchFormat;
  /** Completed sets. */
  sets: SetResult[];
  setsWon: Record<Team, number>;
  /** Games won in the current set. */
  games: Record<Team, number>;
  /** Points in the current game, or in the current tie-break. */
  points: Record<Team, number>;
  inTiebreak: boolean;
  /** True when the current set is the deciding match tie-break. */
  matchTiebreak: boolean;
  /** Team that served the first game of the match. */
  firstServer: Team;
  /** Games completed in the whole match, tie-breaks counted as one game. */
  gamesPlayed: number;
  /** Team that served the game in progress when a tie-break started. */
  tiebreakServer: Team | null;
  winner: Team | null;
}

export interface Server {
  team: Team;
  /** 0 or 1, which of the team's two players serves. */
  playerIndex: 0 | 1;
  side: 'right' | 'left';
}

export function createScore(format: MatchFormat = DEFAULT_FORMAT, firstServer: Team = 'A'): ScoreState {
  return {
    format,
    sets: [],
    setsWon: { A: 0, B: 0 },
    games: { A: 0, B: 0 },
    points: { A: 0, B: 0 },
    inTiebreak: false,
    matchTiebreak: false,
    firstServer,
    gamesPlayed: 0,
    tiebreakServer: null,
    winner: null,
  };
}

/** Target number of points to win a tie-break in the current set. */
export function tiebreakTarget(s: ScoreState): number {
  return s.matchTiebreak ? 10 : 7;
}

/** The team and player serving at the current point. */
export function currentServer(s: ScoreState): Server {
  const side = (s.points.A + s.points.B) % 2 === 0 ? 'right' : 'left';
  if (s.inTiebreak) {
    const p = s.points.A + s.points.B;
    const s0 = s.tiebreakServer ?? serverTeamForGame(s.firstServer, s.gamesPlayed);
    // Pattern S0, other, other, S0, S0, other, other, ...: block index parity picks the team.
    const block = p === 0 ? 0 : Math.floor((p + 1) / 2);
    const team = block % 2 === 0 ? s0 : otherTeam(s0);
    const playerIndex = teamPlayerIndex(s.firstServer, team, s.gamesPlayed + block);
    return { team, playerIndex, side };
  }
  const team = serverTeamForGame(s.firstServer, s.gamesPlayed);
  return { team, playerIndex: teamPlayerIndex(s.firstServer, team, s.gamesPlayed), side };
}

/** Team serving game number g (0 based), with teams alternating. */
export function serverTeamForGame(firstServer: Team, g: number): Team {
  return g % 2 === 0 ? firstServer : otherTeam(firstServer);
}

/**
 * Which of the team's two players serves game g. The k-th game a team serves is served
 * by player k mod 2, so partners take turns.
 */
export function teamPlayerIndex(firstServer: Team, team: Team, g: number): 0 | 1 {
  const before = team === firstServer ? Math.ceil(g / 2) : Math.floor(g / 2);
  return (before % 2) as 0 | 1;
}

/** Score label for one team in the current game, in the usual padel words. */
export function pointLabel(s: ScoreState, team: Team): string {
  if (s.inTiebreak) return String(s.points[team]);
  const mine = s.points[team];
  const theirs = s.points[otherTeam(team)];
  if (mine >= 3 && theirs >= 3) {
    if (mine === theirs) return 'Deuce';
    return mine > theirs ? 'Ad' : '';
  }
  return ['0', '15', '30', '40'][Math.min(mine, 3)] ?? '40';
}

/** Awards one point to `team` and returns the new state. Does nothing once the match is over. */
export function winPoint(s: ScoreState, team: Team): ScoreState {
  if (s.winner) return s;
  const pts = { ...s.points, [team]: s.points[team] + 1 } as Record<Team, number>;
  const other = otherTeam(team);

  if (s.inTiebreak) {
    const target = tiebreakTarget(s);
    if (pts[team] >= target && pts[team] - pts[other] >= 2) {
      return winTiebreakGame(s, team, pts);
    }
    return { ...s, points: pts };
  }

  // Golden point: at deuce, the next point decides the game.
  const atDeuce = s.points.A >= 3 && s.points.B >= 3 && s.points.A === s.points.B;
  if (s.format.goldenPoint && atDeuce) {
    return winGame(s, team);
  }
  if (pts[team] >= 4 && pts[team] - pts[other] >= 2) {
    return winGame(s, team);
  }
  return { ...s, points: pts };
}

function winGame(s: ScoreState, team: Team): ScoreState {
  const games = { ...s.games, [team]: s.games[team] + 1 } as Record<Team, number>;
  const gamesPlayed = s.gamesPlayed + 1;
  const other = otherTeam(team);

  const perSet = s.format.gamesPerSet ?? 6;
  // Short format: first to three games. Usual set: six games with a lead of two.
  const setWon = perSet === 3 ? games[team] >= 3 : games[team] >= 6 && games[team] - games[other] >= 2;
  if (setWon) {
    return winSet(s, team, games, gamesPlayed);
  }
  // Six games all: classic tie-break, unless the format or the set does not use one.
  if (perSet === 6 && games.A === 6 && games.B === 6 && s.format.tiebreakAtSixAll) {
    return {
      ...s,
      games,
      points: { A: 0, B: 0 },
      gamesPlayed,
      inTiebreak: true,
      matchTiebreak: false,
      tiebreakServer: serverTeamForGame(s.firstServer, gamesPlayed),
    };
  }
  return { ...s, games, points: { A: 0, B: 0 }, gamesPlayed };
}

function winTiebreakGame(s: ScoreState, team: Team, pts: Record<Team, number>): ScoreState {
  const games = { ...s.games, [team]: s.games[team] + 1 } as Record<Team, number>;
  // The tie-break result is recorded with the set. The set ends at 7-6, or as a match tie-break.
  return winSet(s, team, games, s.gamesPlayed + 1, pts);
}

function winSet(
  s: ScoreState,
  team: Team,
  games: Record<Team, number>,
  gamesPlayed: number,
  tiebreakPoints?: Record<Team, number>,
): ScoreState {
  const setResult: SetResult = {
    games,
    winner: team,
    ...(tiebreakPoints ? { tiebreak: tiebreakPoints } : {}),
  };
  const setsWon = { ...s.setsWon, [team]: s.setsWon[team] + 1 } as Record<Team, number>;
  const sets = [...s.sets, setResult];
  const winner = setsWon[team] >= s.format.setsToWin ? team : null;
  const next: ScoreState = {
    ...s,
    sets,
    setsWon,
    games: { A: 0, B: 0 },
    points: { A: 0, B: 0 },
    inTiebreak: false,
    matchTiebreak: false,
    tiebreakServer: null,
    gamesPlayed,
    winner,
  };
  // Decide whether the next set is a deciding match tie-break (one set each, third set to play).
  const decider =
    winner === null &&
    s.format.decidingMatchTiebreak &&
    s.format.setsToWin === 2 &&
    setsWon.A === 1 &&
    setsWon.B === 1;
  if (decider) {
    return { ...next, inTiebreak: true, matchTiebreak: true, tiebreakServer: serverTeamForGame(s.firstServer, gamesPlayed) };
  }
  return next;
}

/** Compact text of the match score, for logs and tests: completed sets, then the current set. */
export function gamesSummary(s: ScoreState): string {
  const sets = s.sets.map((set) => `${set.games.A}-${set.games.B}`);
  const current = `${s.games.A}-${s.games.B}`;
  return [...sets, current].join(' ');
}
