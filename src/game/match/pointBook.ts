import type { MatchEngine } from './MatchEngine';
import type { StrokeResult } from './matchStats';
import type { PointRecord } from './matchFlow';
import { pointLabel, type Team } from '../rules/scoring';

export interface ReplayFrame {
  t: number;
  ball: [number, number, number];
  players: [number, number][];
}
export interface RecordedPoint extends PointRecord {
  scoreboard: string;
  server: Team;
  attempts: number;
  duration: number;
  shots: (StrokeResult & { player: string })[];
  frames: ReplayFrame[];
  walls: number;
  inPlay: boolean;
}

// The final service attempt is the rally. Keep outcome data even when visual
// recording is disabled for headless batches. Never simulate a point twice.
export class PointBook {
  readonly points: RecordedPoint[] = [];
  private frames: ReplayFrame[] = [];
  private shots: RecordedPoint['shots'] = [];
  private started = 0;
  private walls = 0;
  private inPlay = false;
  private server: Team = 'A';
  private attempts = 1;
  begin(e: MatchEngine) {
    this.started = e.time;
    this.server = e.match.rally!.serveTeam;
    this.attempts = e.match.serveAttempt;
    this.shots = [];
    this.frames = [];
    this.walls = 0;
    this.inPlay = false;
    this.frame(e);
  }
  frame(e: MatchEngine) {
    const b = e.ball.sim?.body.pos;
    if (!e.human || !b) return;
    const t = e.time - this.started;
    if (this.frames.length && this.frames[this.frames.length - 1].t === t) return;
    this.frames.push({ t, ball: [b.x, b.y, b.z], players: e.players.map((p) => [p.move.x, p.move.z]) });
  }
  contact(e: MatchEngine, player: string, stroke: StrokeResult) {
    this.shots.push({ ...stroke, player, time: e.time - this.started });
    if (this.shots.length >= 3) this.inPlay = true;
    this.frame(e);
  }
  event(e: MatchEngine, type: string, legal: boolean) {
    if (type === 'wall' && legal) this.walls++;
    if (this.shots.length === 2 && type === 'bounce' && legal) this.inPlay = true;
    if (['wall', 'serveBounce', 'bounce', 'net'].includes(type)) this.frame(e);
  }
  finish(e: MatchEngine) {
    this.frame(e);
    const score = e.match.score;
    const games = score.winner ? score.sets[score.sets.length - 1].games : score.games;
    const scoreboard =
      games.A +
      '–' +
      games.B +
      ' juegos' +
      (score.winner ? ' · Fin' : ' · ' + pointLabel(score, 'A') + '–' + pointLabel(score, 'B'));
    this.points.push({
      scoreboard,
      ...e.match.log[e.match.log.length - 1],
      shots: this.shots,
      frames: this.frames,
      duration: e.time - this.started,
      walls: this.walls,
      attempts: this.attempts,
      server: this.server,
      inPlay: this.inPlay,
    });
  }
}
