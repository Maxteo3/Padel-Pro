import { MatchEngine, type EngineOptions } from './MatchEngine';
import type { MatchState } from './matchFlow';
import type { PhysicsSettings } from '../physics/ballParams';
import type { Difficulty } from '../ai/brain';
import type { MatchFormat, Team } from '../rules/scoring';

export { predictFlight, solveShot } from './shotSolver';

/**
 * Runs a complete AI-only match without a renderer. Used by tests and by batch checks. The
 * match is the same MatchEngine the browser uses, with no human player.
 */

export interface HeadlessOptions {
  format?: MatchFormat;
  firstServer?: Team;
  seed?: number;
  difficulty?: Record<Team, Difficulty>;
  /** Safety bound on simulated steps of 1/60 s. */
  maxSteps?: number;
  settings?: PhysicsSettings;
  trace?: EngineOptions['trace'];
}

export interface HeadlessResult {
  match: MatchState;
  steps: number;
  simSeconds: number;
  contacts: number;
  finished: boolean;
}

export function runHeadlessMatch(opts: HeadlessOptions = {}): HeadlessResult {
  const engine = new MatchEngine({
    format: opts.format,
    firstServer: opts.firstServer,
    seed: opts.seed,
    difficulty: opts.difficulty,
    human: false,
    settings: opts.settings,
    trace: opts.trace,
  });
  const maxSteps = opts.maxSteps ?? 2_000_000;
  while (engine.steps < maxSteps && !engine.match.score.winner) engine.step();
  return {
    match: engine.match,
    steps: engine.steps,
    simSeconds: engine.time,
    contacts: engine.contacts,
    finished: engine.match.score.winner !== null,
  };
}
