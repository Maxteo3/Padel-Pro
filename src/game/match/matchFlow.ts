import {
  DEFAULT_FORMAT,
  createScore,
  currentServer,
  gamesSummary,
  otherTeam,
  winPoint,
  type MatchFormat,
  type ScoreState,
  type Team,
} from '../rules/scoring';
import {
  applyRallyEvent,
  startRally,
  type PointReason,
  type RallyDecision,
  type RallyEvent,
  type RallyState,
} from '../rules/pointRules';

/**
 * Match flow. Pure state machine that connects scoring (scoring.ts) with the point rules
 * (pointRules.ts). The physics and the players send events in, and the match state comes out.
 */

export type MatchPhase = 'serve' | 'rally' | 'matchOver';

export interface PointRecord {
  index: number;
  winner: Team;
  reason: PointReason;
  /** Score text after the point, for logs. */
  score: string;
}

export interface MatchState {
  score: ScoreState;
  phase: MatchPhase;
  rally: RallyState | null;
  /** 1 for the first serve, 2 for the second. */
  serveAttempt: 1 | 2;
  /** Points played so far, including the one in progress when not over. */
  pointIndex: number;
  /** Lets so far in the point in progress. */
  letsThisPoint: number;
  log: PointRecord[];
}

export function newMatch(format: MatchFormat = DEFAULT_FORMAT, firstServer: Team = 'A'): MatchState {
  const m: MatchState = {
    score: createScore(format, firstServer),
    phase: 'serve',
    rally: null,
    serveAttempt: 1,
    pointIndex: 0,
    letsThisPoint: 0,
    log: [],
  };
  return startPoint(m);
}

/** Begins the next point with the server given by the score. */
export function startPoint(m: MatchState): MatchState {
  if (m.score.winner) return { ...m, phase: 'matchOver', rally: null };
  const server = currentServer(m.score);
  return {
    ...m,
    phase: 'serve',
    rally: startRally(server.team, server.side),
    serveAttempt: 1,
    letsThisPoint: 0,
  };
}

export function serverNow(m: MatchState): { team: Team; playerIndex: 0 | 1; side: 'right' | 'left' } {
  return currentServer(m.score);
}

/**
 * Applies one event to the rally. The result is the new match state and the decision that was
 * taken, so callers can react (for example, reset the ball after a point).
 */
export function applyMatchEvent(m: MatchState, ev: RallyEvent): { match: MatchState; decision: RallyDecision } {
  if (m.phase === 'matchOver' || !m.rally) return { match: m, decision: { kind: 'continue' } };

  // Once the serve is in play, a hit moves the rally on. Its effect is in applyRallyEvent.
  const { state, decision } = applyRallyEvent(m.rally, ev);
  const next: MatchState = { ...m, rally: state, phase: 'rally' };

  switch (decision.kind) {
    case 'continue':
      return { match: next, decision };

    case 'let':
      // The serve replays with the same attempt number.
      return {
        match: { ...startPoint({ ...next, phase: 'serve' }), serveAttempt: m.serveAttempt, letsThisPoint: m.letsThisPoint + 1 },
        decision,
      };

    case 'serveFault': {
      if (m.serveAttempt === 1) {
        const server = currentServer(m.score);
        return {
          match: { ...next, phase: 'serve', rally: startRally(server.team, server.side), serveAttempt: 2 },
          decision,
        };
      }
      // Second fault: double fault, the receiving team wins the point.
      const receiver = otherTeam(currentServer(m.score).team);
      return { match: awardPoint(next, receiver, 'double_fault'), decision: { kind: 'point', winner: receiver, reason: 'double_fault' } };
    }

    case 'point':
      return { match: awardPoint(next, decision.winner, decision.reason), decision };
  }
}

/** Gives the point to `winner` and prepares the next point, or ends the match. */
export function awardPoint(m: MatchState, winner: Team, reason: PointReason): MatchState {
  const score = winPoint(m.score, winner);
  const pointIndex = m.pointIndex + 1;
  const record: PointRecord = { index: pointIndex, winner, reason, score: gamesSummary(score) };
  const after: MatchState = { ...m, score, pointIndex, log: [...m.log, record], rally: null };
  return startPoint(after);
}

/** Team that wins if the match is over, otherwise null. */
export function matchWinner(m: MatchState): Team | null {
  return m.score.winner;
}
