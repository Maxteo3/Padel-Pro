import { PointBook } from './pointBook';
import { HALF_WIDTH, COURT } from '../court/dimensions';
import {
  CONTACT_LEAD,
  attackWindow,
  type AttackWindow,
  judgeCircle,
  gradeError,
  type Grade,
  SHOT_NAMES,
  userTarget,
  type HumanShotKey,
} from './userShots';
import { BallSimulation, type BallEvent } from '../physics/ballSimulation';
import { DEFAULT_SETTINGS, type PhysicsSettings } from '../physics/ballParams';
import { type Vec3, add, clamp, dot, length, lerp, normalize, scale, sub, vec3 } from '../physics/vec3';
import {
  DEFAULT_MOVE_PARAMS,
  NO_INPUT,
  wrapAngle,
  createMoveState,
  playerBounds,
  stepMovement,
  type MoveInput,
  type MoveState,
  type Bounds,
} from '../players/movement';
import { ROSTER, DEFAULT_LINEUP, isLineup, performance, type Lineup, type PlayerProfile } from '../players/roster';
import { ShotController, closestApproach, type ContactCandidate } from '../shots/contactDetection';
import { resolveRacketImpact } from '../shots/impact';
import { SHOT_PROFILES, type ShotType } from '../shots/shotProfiles';
import { racketHeadVelocity, racketPose, type PlayerPose } from './assistedRacket';
import {
  AI_PROFILES,
  onForehandSide,
  createRng,
  gaussianSample,
  serveTarget,
  type AiProfile,
  type Sample,
  type Difficulty,
} from '../ai/brain';
import { DEFAULT_FORMAT, currentServer, otherTeam, type MatchFormat, type Team } from '../rules/scoring';
import { serverRightSign, teamSideSign, type RallyEvent } from '../rules/pointRules';
import { applyMatchEvent, newMatch, startPoint, type MatchState } from './matchFlow';
import { strokeKey, TIMING_EFFECT, type TimingClass } from '../shots/timing';
import { MatchStats, type StrokeResult } from './matchStats';
import { shotFlight, type Stroke } from './shotFlight';
import { solveShot, predictFlight } from './shotSolver';
import { coverLane, openLane, perfectTarget } from '../ai/tactics';
import { separatePair } from '../players/separation';
import {
  touchReturn,
  approach,
  contactOffset,
  facingNet,
  planReception,
  type Reception,
  type Spot,
} from '../ai/reception';
import { correctForDesired, orientFace } from '../shots/impact';
import { intoNet, missKind, missTarget, rallyMissChance, serveFaultChance, type Miss } from '../ai/errors';
import { predictExact } from './ballPrediction';

/**
 * Match engine. One padel match with four players, stepped in fixed 1/60 s steps. The same engine
 * runs headless (tests, AI-only matches) and in the browser (one human on the south side).
 *
 * Human control: movement comes in as a direction. A shot is started by a key press, and its
 * timing is the press time against the moment the ball arrives. The aim is a point on the court.
 * Perfect automatic shots read the defenders at contact. Manual aim remains explicit.
 */

export const ENGINE_DT = 1 / 60;
const MOVE_SUB = 2;
const REACH = 0.32;
// Legal reach around the body, independent of the ideal foot marker.
const ARM_REACH = 1.4;
const GRACE = 0.16;
function reachable(p: PlayerRt, b: Vec3) {
  const y = b.y - p.move.y;
  return (
    b.z * teamSideSign(p.team) > 0.04 &&
    y >= 0.16 &&
    y <= 2.38 &&
    Math.hypot(p.move.x - b.x, p.move.z - b.z) <= ARM_REACH
  );
}
const RACKET_RESTITUTION = 0.85;
/** Chance that a human mishit becomes an error (net, long or wide). */
const HUMAN_MISHIT_MISS = 0.3;
const SERVE_PAUSE = 0.78;
const SERVE_HUMAN_WAIT = 5.0;
// A single exact flight per return, long enough to include the rebound of a lob.
const PRED_HORIZON = 3.8;
const DOUBLE_BOUNCE_REST_TIME = 2.0;
// Release into the service box. The actual floor bounce must precede the stroke.
const TOSS_VY = -4.45;

/** Difficulty names used in the menu, mapped to AI profiles. */
export const MENU_DIFFICULTY: Record<'locker' | 'herausfordernd' | 'gnadenlos', Difficulty> = {
  locker: 'amateur',
  herausfordernd: 'advanced',
  gnadenlos: 'elite',
};

export type { HumanShotKey } from './userShots';

/** What the human asks for in one step. Everything is optional. */
export interface HumanInput {
  /** Ground movement, length at most 1. +z is toward the far side (the net for the south player). */
  moveX: number;
  moveZ: number;
  sprint: boolean;
  jump?: boolean;
  /** One-shot requests. Each is true only on the step the key went down. */
  shot: HumanShotKey | null;
  /** Aim point on the court, or null for automatic aim. */
  aim: { x: number; z: number } | null;
  /** Partner command, one-shot. */
  partner: 'net' | 'back' | null;
}

export const NO_HUMAN: HumanInput = { moveX: 0, moveZ: 0, sprint: false, shot: null, aim: null, partner: null };

export interface EngineOptions {
  lineup?: Lineup;
  onImpact?: (event: BallEvent) => void;
  format?: MatchFormat;
  firstServer?: Team;
  seed?: number;
  /** AI difficulty per team. The human's team uses the value for their partner. */
  difficulty?: Record<Team, Difficulty>;
  /** True when the south-side player A0 is controlled by a person. */
  human?: boolean;
  /**
   * Players controlled by people, by id (A0, A1, B0, B1). Overrides `human`. Up to four local
   * players: teammates share a side, rivals play from both ends of the court.
   */
  humans?: string[];
  /** Names shown in point texts when people play on both teams. */
  teamNames?: Record<Team, string>;
  settings?: PhysicsSettings;
  trace?: (entry: { time: number; event: string; detail: string }) => void;
}

export interface EnginePlayer {
  id: string;
  team: Team;
  index: 0 | 1;
  dominantHand: 'right' | 'left';
  isHuman: boolean;
  move: MoveState;
  shotType: ShotType | null;
  /** Seconds since the press of the current shot. */
  shotTime: number;
  partnerCmd: 'net' | 'back' | null;
}

/**
 * Timing ring. It starts when the opponent strikes the ball (or when the human serve is ready) and
 * closes until the ideal press. At progress 1 the outer ring is at its largest, and at progress 0 it
 * meets the inner ring: press then. The ring is on the ground, where the ball will be struck.
 */
export interface RingInfo {
  /** 1 at the start, 0 at the ideal press. */
  progress: number;
  /** Ground point where the ball will be struck. */
  x: number;
  z: number;
  /** Shot the ring is timing. */
  shot: ShotType;
  /** Seconds until the ideal press. */
  inSeconds: number;
  ready: boolean;
  perfect: boolean;
  waitingForBounce: boolean;
  pickup?: boolean;
  attack: AttackWindow;
  grade: Grade;
  radius: number;
  gap: number;
}

/** Serve ring duration from the moment the serve is ready, s. */
const SERVE_RING_TIME = 1.4;

export interface UiEvent {
  kind: 'point' | 'let' | 'fault' | 'shot' | 'serve';
  text: string;
  winner?: Team;
  timing?: TimingClass;
  /** Player that made the shot, for shot events. */
  id?: string;
}

interface Plan {
  manual?: boolean;
  /** Error decided when the shot was planned (AI), or at contact on a human mishit. */
  risk?: Miss;
  normal: Vec3;
  speed: number;
  target: Vec3;
  type: Stroke;
  force: number;
  precision: number;
}
interface PlayerRt extends EnginePlayer {
  athlete: PlayerProfile;
  force: number;
  precision: number;
  motion: typeof DEFAULT_MOVE_PARAMS;
  bounds: Bounds;
  profile: AiProfile;
  home: { x: number; z: number };
  shot: ShotController;
  scheduled: (Plan & { at: number; shot: ShotType }) | null;
  plan: Plan | null;
  pending: PendingContact | null;
  cpuChoice?: HumanShotKey;
  /** Shot chosen by this person for the current ball. */
  choice: HumanShotKey;
  /** Timing grade of this person's last press. */
  grade: Grade;
  /** Manual movement keeps the off-ball assist away until this time. */
  manualUntil: number;
}

function isHumanInput(x: unknown): x is HumanInput {
  return !!x && typeof x === 'object' && 'moveX' in x && 'moveZ' in x;
}

interface PendingContact {
  dist: number;
  cand: ContactCandidate;
  ballPos: Vec3;
  ballVel: Vec3;
  ballOmega: Vec3;
  head: Vec3;
  headVel: Vec3;
  normal: Vec3;
  speed: number;
  /** The outgoing velocity the shot is meant to have. */
  desired: Vec3;
  brush: number;
  shot: ShotType;
}

export class MatchEngine {
  readonly ball: { sim: BallSimulation | null };
  players: PlayerRt[];
  match: MatchState;
  time = 0;
  steps = 0;
  contacts = 0;
  readonly stats = new MatchStats();
  readonly book = new PointBook();
  lastContactAt = -Infinity;
  lastPointAt = -Infinity;
  commandAt = -Infinity;
  // Exact first turf contact of the current flight, as long as it is not intercepted.
  landing: { x: number; z: number; at: number } | null = null;
  lastStroke: StrokeResult | null = null;
  private wallReturn = false;
  /** The person receiving the ball has already pressed for it. */
  get powerQueued() {
    return this.shotQueued && this.queuedHuman()?.choice === 'power';
  }
  get shotQueued() {
    return !!this.queuedHuman();
  }
  /** Id of the person whose shot is queued, if any. */
  get queuedId(): string | null {
    return this.queuedHuman()?.id ?? null;
  }
  private queuedHuman(): PlayerRt | undefined {
    const r = this.reception;
    if (!r || this.match.phase !== 'rally') return undefined;
    const p = this.players.find((q) => q.id === r.id);
    return p && p.isHuman && p.plan ? p : undefined;
  }
  /** Id of the player covering the current ball, if any. */
  get receiverId(): string | null {
    return this.reception?.id ?? null;
  }
  private assistUntil = -Infinity;
  readonly human: boolean;
  readonly humanIds: string[];
  readonly teamNames: Record<Team, string> | null;
  private inputs: Record<string, HumanInput> = {};
  private rng: () => number;
  private settings: PhysicsSettings;
  private onImpact?: EngineOptions['onImpact'];
  private trace?: EngineOptions['trace'];
  private nextServeAt = 0;
  private flight: {
    path: Sample[];
    pair: PlayerRt[];
    atNet: boolean;
    roll: number;
    serve: boolean;
    changed: number;
    tap?: { id: string; shot: HumanShotKey; aim: HumanInput['aim']; until: number };
  } | null = null;
  private reception:
    | (Reception & { team: Team; hitAt: number; pressAt: number; moveAt: number; quick: boolean })
    | null = null;
  /** Ring state for the human, set by the opponent's strike or by a ready human serve. */
  private ringState: { start: number; end: number; x: number; z: number; shot: ShotType } | null = null;
  private slowSince: number | null = null;
  private bufferedShot: { id: string; type: ShotType; err: number; start: number } | null = null;
  private serveServerId: string | null = null;
  private tossTime = 0;
  private serveBounced = false;
  private selectionAt = -Infinity;
  private uiQueue: UiEvent[] = [];

  constructor(opts: EngineOptions = {}) {
    const format = opts.format ?? DEFAULT_FORMAT;
    const firstServer = opts.firstServer ?? 'A';
    const difficulty = opts.difficulty ?? { A: 'advanced', B: 'advanced' };
    const valid = ['A0', 'A1', 'B0', 'B1'];
    this.humanIds = [...new Set(opts.humans ?? (opts.human ? ['A0'] : []))].filter((id) => valid.includes(id));
    this.human = this.humanIds.length > 0;
    this.teamNames = opts.teamNames ?? null;
    this.settings = opts.settings ?? DEFAULT_SETTINGS;
    this.trace = opts.trace;
    this.onImpact = opts.onImpact;
    this.rng = createRng(opts.seed ?? 1);
    this.ball = { sim: null };
    this.match = newMatch(format, firstServer);
    this.players = makePlayers(difficulty, this.humanIds, opts.lineup);
    this.setServeFormation();
  }

  /** People play on both teams (split screen). */
  get versus(): boolean {
    const teams = new Set(this.players.filter((p) => p.isHuman).map((p) => p.team));
    return teams.size > 1;
  }

  private inputOf(p: PlayerRt): HumanInput {
    return (p.isHuman && this.inputs[p.id]) || NO_HUMAN;
  }

  /**
   * Advances the match by one fixed step. Pass one input for a single person (the first human),
   * or a map of inputs by player id when several people play.
   */
  step(input: HumanInput | Partial<Record<string, HumanInput>> = NO_HUMAN): void {
    if (this.match.score.winner) return;
    this.steps++;
    const now = this.time;
    const humans = this.players.filter((p) => p.isHuman);
    const raw: Partial<Record<string, HumanInput>> = isHumanInput(input)
      ? humans.length
        ? { [humans[0].id]: input }
        : {}
      : input;
    this.inputs = {};
    for (const h of humans) this.inputs[h.id] = this.keepTap(h, raw[h.id] ?? NO_HUMAN);

    // An AI server tosses when the serve is ready. A human server tosses on the press (see humanServe).
    if (this.match.phase === 'serve' && !this.ball.sim && now >= this.nextServeAt && !this.humanIsServer())
      this.launchToss();
    if (
      this.match.phase === 'serve' &&
      !this.ball.sim &&
      this.humanIsServer() &&
      (!this.ringState || this.ringState.shot !== 'serve')
    ) {
      this.setServeRing();
    }

    this.updateReceiver();
    this.applyHumanRequests();
    for (const p of this.players) {
      const input = this.inputOf(p);
      const r = this.reception?.id === p.id ? this.reception : null;
      const tracking = r && now >= r.moveAt && now < r.hitAt + 0.08;
      const manual = p.isHuman && Math.hypot(input.moveX, input.moveZ) > 0.05;
      if (manual) p.manualUntil = now + 1.35;
      const tossing = this.match.phase === 'serve' && this.serveServerId === p.id;
      let mi: MoveInput = NO_INPUT;
      let bounds = p.bounds;
      if (tossing && p.isHuman && !this.ball.sim && now >= this.nextServeAt) {
        // Let the server choose the launch position inside the current service lane.
        // Keep the feet and dropped ball clear of the centre, service line and glass.
        const behind = COURT.SERVICE_LINE_FROM_NET + 0.72;
        bounds = {
          ...p.bounds,
          ...(p.team === 'A' ? { maxZ: -behind } : { minZ: behind }),
          minX: p.home.x < 0 ? -HALF_WIDTH + 0.62 : 0.56,
          maxX: p.home.x < 0 ? -0.56 : HALF_WIDTH - 0.62,
        };
        if (manual) mi = { dirX: input.moveX * 0.61, dirZ: input.moveZ * 0.61, sprint: false, jump: false };
      } else if (!tossing) {
        if (tracking && p.isHuman && now <= this.assistUntil) mi = approach(p.move, r.stand, true, p.motion);
        else if (manual) mi = { dirX: input.moveX, dirZ: input.moveZ, sprint: input.sprint, jump: false };
        else if (tracking) mi = approach(p.move, r.stand, true, p.motion);
        else if (!p.isHuman && !r) mi = approach(p.move, this.positionFor(p), false, p.motion);
        else if (
          p.isHuman &&
          !r &&
          this.reception &&
          now > p.manualUntil &&
          now - this.lastContactAt > 0.24 &&
          this.match.phase === 'rally'
        ) {
          // After the follow-through, recover towards the uncovered lane.
          // A manual run or jump temporarily cancels this off-ball assist.
          mi = approach(p.move, this.positionFor(p), false, p.motion);
        }
        if (p.isHuman && input.jump && p.move.grounded && p.move.landTimer <= 0 && this.match.phase === 'rally') {
          mi = { ...mi, jump: true };
          p.manualUntil = now + 0.9;
        }
      }
      // Side-step and backpedal while facing the court, even through the backswing.
      for (let k = 0; k < MOVE_SUB; k++) {
        const dt = ENGINE_DT / MOVE_SUB;
        const heading = p.move.heading;
        p.move = stepMovement(p.move, k && mi.jump ? { ...mi, jump: false } : mi, dt, p.motion, bounds);
        const turn = DEFAULT_MOVE_PARAMS.turnRate * dt;
        p.move.heading = heading + clamp(wrapAngle(facingNet(p.team) - heading), -turn, turn);
      }
      if (p.isHuman) {
        if (tossing && !this.ball.sim && this.ringState) {
          const head = this.serveHeadOf(p);
          this.ringState.x = head.x;
          this.ringState.z = head.z;
        }
        continue;
      }
      if (r && !p.shot.active && now >= r.pressAt - ENGINE_DT / 2 && now < r.hitAt) {
        this.prepareReturn(p, r);
      }
      if (p.scheduled && now >= p.scheduled.at) this.pressScheduled(p);
    }

    const priority = this.match.phase === 'serve' ? (this.serveServerId ?? undefined) : this.reception?.id;
    // The net separates opposing pairs, even at the edge of their bounds.
    separatePair(this.players[0], this.players[1], priority);
    separatePair(this.players[2], this.players[3], priority);
    const sim = this.ball.sim;
    this.time = now + ENGINE_DT;
    if (sim) {
      sim.advanceFrame(ENGINE_DT);
      if (this.steps % 4 === 0) this.book.frame(this);
      // Resolve the floor and walls before testing the racket. A fault can replace the live ball.
      for (const ev of sim.drainEvents()) {
        if (sim !== this.ball.sim) break;
        if (ev.kind === 'impact') this.onImpact?.(ev);
        this.handleBallEvent(ev);
      }
      if (sim === this.ball.sim) {
        this.checkContacts();
      }
      this.checkSlowBall();
    }

    this.checkServeTimeout();
    // Shot clocks advance after the contacts of this step.
    for (const p of this.players) {
      if (!p.shot.active) continue;
      const ended = p.shot.advance(ENGINE_DT);
      if (ended) {
        p.plan = null;
        p.shotType = null;
        if (ended.outcome === 'miss' && p.isHuman) this.uiQueue.push({ kind: 'shot', text: 'Fuera de alcance' });
      }
    }
  }

  /** Events for the UI since the last call. */
  drainUi(): UiEvent[] {
    const out = this.uiQueue;
    this.uiQueue = [];
    return out;
  }

  /** Current player covering the ball. Can change during the flight. */
  partnerReceiving(): boolean {
    const r = this.reception;
    const owner = r && this.players.find((p) => p.id === r.id);
    return (
      !!owner &&
      !owner.isHuman &&
      !this.players.some((h) => h.isHuman && this.liveCue(h)) &&
      this.players.some((p) => p.isHuman && p.team === owner.team)
    );
  }

  /**
   * The timing ring for a person, or null when there is nothing to time. Without an id, the ring
   * of whichever person has one now (only one player receives or serves at a time).
   */
  ringInfo(id?: string): RingInfo | null {
    for (const h of this.players) {
      if (!h.isHuman || (id && h.id !== id)) continue;
      const ring = this.ringFor(h);
      if (ring) return ring;
    }
    return null;
  }

  /** Id of the person the current ring belongs to, or null. */
  ringOwner(): string | null {
    for (const h of this.players) if (h.isHuman && this.ringFor(h)) return h.id;
    return null;
  }

  private ringFor(human: PlayerRt): RingInfo | null {
    const r = this.ringState;
    const live = this.liveCue(human);
    if (live) return live;
    if (!r || human.shot.active || this.time < r.start) return null;
    const service = r.shot === 'serve';
    if (service && this.serveIdFor() !== human.id) return null;
    const rec = service ? null : this.reception;
    if (!service && (!rec || rec.id !== human.id || !this.ball.sim || this.time > rec.hitAt + 1e-6)) return null;
    const wait = !!rec && !!this.match.rally?.serving;
    const cycle = service ? Math.floor((this.time - r.start) / 1.92) * 1.92 : 0;
    const remaining = r.end + cycle - this.time;
    if (service && remaining < -0.39) return null;
    const gap = rec ? Math.hypot(rec.stand.x - human.move.x, rec.stand.z - human.move.z) : 0;
    const ball = this.ball.sim?.body.pos;
    const distance = ball && rec ? Math.hypot(human.move.x - ball.x, human.move.z - ball.z) : 0;
    const zone = judgeCircle(remaining, gap, human.precision, service, !wait, distance);
    const progress = clamp(remaining / Math.max(0.001, r.end - r.start), 0, 1);
    return {
      progress,
      x: rec?.stand.x ?? human.move.x,
      z: rec?.stand.z ?? human.move.z,
      shot: r.shot,
      inSeconds: remaining,
      waitingForBounce: wait,
      attack: !wait && rec ? attackWindow(rec.strike.pos.y, rec.strike.vel.y) : null,
      gap,
      ...zone,
    };
  }

  strikeTarget(id: string): Vec3 | null {
    const p = this.players.find((q) => q.id === id);
    if (!p) return null;
    if (p.shot.shot === 'serve') return this.serveHeadOf(p);
    return this.reception?.id === id ? this.reception.strike.pos : null;
  }

  /** Anticipate a high ball from the tracked flight before winding up the shot. */
  overheadLead(id: string) {
    const r = this.reception;
    return r?.id === id && r.strike.pos.y >= 1.46 ? r.hitAt - this.time : Infinity;
  }

  /** Prepare the arm as the ball approaches. This pose alone can never hit it. */
  movementCue(id: string) {
    const r = this.reception;
    const p = this.players.find((q) => q.id === id);
    if (!p) return null;
    const choice = p.shot.shot === 'serve' ? 'hit' : p.isHuman ? p.choice : (p.cpuChoice ?? 'hit');
    if (p.shot.shot)
      return {
        type: p.shot.shot,
        time: p.shot.time,
        choice,
        preparing: false,
        selectionAge: this.time - this.selectionAt,
      };
    if (!r || r.id !== id || r.hitAt < this.time || !p.isHuman) return null;
    const profile = SHOT_PROFILES[r.shot];
    const time = profile.contactTime - (r.hitAt - this.time);
    // Keep the blade behind the ball until the player actually requests a shot.
    return time < 0
      ? null
      : {
          type: r.shot,
          time: Math.min(time, profile.contactTime - 0.082),
          choice: this.queuedId === p.id ? p.choice : ('hit' as const),
          preparing: true,
        };
  }

  /** Human team's server, if the human is the one serving now. */
  private humanIsServer(): boolean {
    return !!this.serverHuman();
  }

  private serverHuman(): PlayerRt | undefined {
    const id = this.serveIdFor();
    return this.players.find((p) => p.id === id && p.isHuman);
  }

  /** Ring for a human serve: from the moment the serve is ready to the ideal press. */
  private setServeRing(): void {
    const sv = this.players.find((p) => p.id === this.serveIdFor());
    if (!sv) return;
    const head = this.serveHeadOf(sv);
    this.ringState = {
      start: this.nextServeAt,
      end: this.nextServeAt + SERVE_RING_TIME,
      x: head.x,
      z: head.z,
      shot: 'serve',
    };
  }

  private serveIdFor(): string {
    const server = currentServer(this.match.score);
    return this.players.find((p) => p.team === server.team && p.index === server.playerIndex)?.id ?? '';
  }

  private serveHeadOf(sv: PlayerRt): Vec3 {
    return add(vec3(sv.move.x, 0, sv.move.z), contactOffset(sv, 'serve', this.settings.ball.radius));
  }

  waitingToServe(id: string) {
    return this.match.phase === 'serve' && !this.ball.sim && this.serveServerId === id;
  }

  /** Hold the ball at the free hand until the player releases the service drop. */
  serveBallPosition() {
    if (this.match.phase !== 'serve' || this.ball.sim || this.time < this.nextServeAt) return null;
    const server = this.players.find((p) => p.id === this.serveIdFor());
    if (!server) return null;
    return this.heldPosition(server);
  }

  private heldPosition(server: PlayerRt) {
    const sign = -teamSideSign(server.team);
    return vec3(
      server.move.x + sign * (server.dominantHand === 'right' ? 0.375 : -0.375),
      1.01,
      server.move.z + sign * 0.26,
    );
  }

  // Visual interpolation from the free hand to the simulated drop for both teams.
  serviceRelease() {
    const age = this.time - this.tossTime;
    if (!this.ball.sim || this.match.phase !== 'serve' || age >= 0.16) return null;
    const player = this.players.find((p) => p.id === this.serveServerId);
    return player ? { pos: this.heldPosition(player), weight: (1 - age / 0.16) ** 2 } : null;
  }

  private tossStart(sv: PlayerRt): Vec3 {
    const head = this.serveHeadOf(sv);
    return vec3(head.x, 1.04, head.z);
  }

  /** Snapshot of the players for rendering. */
  snapshot(): EnginePlayer[] {
    return this.players.map((p) => ({
      id: p.id,
      team: p.team,
      index: p.index,
      dominantHand: p.dominantHand,
      isHuman: p.isHuman,
      move: p.move,
      shotType: p.shot.shot,
      shotTime: p.shot.time,
      partnerCmd: p.partnerCmd,
    }));
  }

  /** Tells the rendering which shot the human is making, if any. */
  humanAction(): { type: ShotType; time: number } | null {
    const h = this.players.find((p) => p.isHuman);
    if (!h || !h.shot.shot) return null;
    return { type: h.shot.shot, time: h.shot.time };
  }

  // ---- human control ---------------------------------------------------------

  // A short tap just before a change of receiver belongs only to this flight.
  private keepTap(h: PlayerRt, input: HumanInput): HumanInput {
    const f = this.flight,
      b = this.ball.sim?.body.pos;
    if (!f || !h.isHuman || f.pair[0].team !== h.team || h.plan || !b) return input;
    if (input.shot) {
      if (Math.hypot(h.move.x - b.x, h.move.z - b.z) < 3.5)
        f.tap = { id: h.id, shot: input.shot, aim: input.aim, until: this.time + GRACE };
      else if (!f.tap || f.tap.id === h.id) f.tap = undefined;
      return input;
    }
    if (!f.tap || f.tap.id !== h.id || this.time > f.tap.until) return input;
    return { ...input, shot: f.tap.shot, aim: f.tap.aim };
  }

  // A reachable ball remains playable when the forecast is stale, the ball
  // passes the ideal stance, or a player cuts in front of the partner.
  private liveCue(p: PlayerRt): RingInfo | null {
    const f = this.flight,
      body = this.ball.sim?.body,
      rally = this.match.rally;
    if (
      !p.isHuman ||
      p.plan ||
      !f ||
      f.pair[0].team !== p.team ||
      !body ||
      !rally ||
      rally.serving ||
      rally.lastHitter === p.team ||
      this.match.phase !== 'rally' ||
      !reachable(p, body.pos)
    )
      return null;
    const r = this.reception,
      b = body.pos,
      h = b.y - p.move.y;
    const d = Math.hypot(b.x - p.move.x, b.z - p.move.z);
    if (r && r.id !== p.id) {
      const partner = f.pair.find((q) => q.id === r.id)!;
      if (
        partner.pending ||
        (reachable(partner, b) &&
          Math.hypot(b.x - partner.move.x, b.z - partner.move.z) < d &&
          r.hitAt >= this.time - 0.08)
      )
        return null;
    }
    if (r?.id === p.id && r.strike.t > 0) {
      const left = r.hitAt - this.time;
      // Preserve the existing ring while the planned contact remains reachable.
      const gap = Math.hypot(r.strike.pos.x - p.move.x, r.strike.pos.z - p.move.z);
      if (left >= -1e-6 && left <= 0.23 && gap <= ARM_REACH + Math.max(0, left) * p.motion.sprintSpeed * 0.7)
        return null;
    }
    const forehand = onForehandSide(p.dominantHand, facingNet(p.team), p.move.x, p.move.z, b);
    const shot =
      h > 1.5 ? 'smash' : h > 1 ? (forehand ? 'forehandVolley' : 'backhandVolley') : forehand ? 'forehand' : 'backhand';
    const clean = d <= 1.03 && (b.z - p.move.z) * teamSideSign(p.team) < 0.54;
    const ring = this.ringState;
    const progress = ring ? clamp((ring.end - this.time) / Math.max(0.001, ring.end - ring.start), 0, 1) : 0;
    return {
      shot,
      progress,
      inSeconds: -CONTACT_LEAD,
      x: p.move.x,
      z: p.move.z,
      gap: d,
      ready: clean,
      perfect: false,
      grade: clean ? 'good' : 'late',
      radius: clean ? 0.54 : 0.67,
      attack: attackWindow(b.y, body.vel.y),
      waitingForBounce: false,
      pickup: true,
    };
  }

  private applyHumanRequests(): void {
    for (const h of this.players) if (h.isHuman) this.applyRequestsOf(h, this.inputOf(h));
  }

  private applyRequestsOf(h: PlayerRt, input: HumanInput): void {
    if (input.partner) {
      if (this.setPartnerCommand(h, input.partner)) this.commandAt = this.time;
    }
    const buffered = this.bufferedShot;
    if (
      buffered &&
      buffered.id === h.id &&
      !this.match.rally?.serving &&
      this.time >= buffered.start - ENGINE_DT / 2
    ) {
      this.bufferedShot = null;
      this.startHumanSwing(h, buffered.type, buffered.err);
      return;
    }
    if (!input.shot || h.shot.active || this.bufferedShot) return;
    if (this.match.phase === 'serve') {
      if (input.shot === 'power' || this.serveIdFor() !== h.id || this.ball.sim || this.time < this.nextServeAt)
        return;
      const zone = this.ringFor(h);
      h.grade = zone?.grade ?? 'late';
      this.humanServe(h, input.aim, gradeError(h.grade));
      return;
    }
    const r = this.reception;
    const zone = this.ringFor(h);
    if (!r || r.id !== h.id || !this.ball.sim || !zone) return;
    // Keep a single early request until a legal contact. In particular a return
    // may be requested before the bounce but can never be played before it.
    const type = r.shot;
    const profile = SHOT_PROFILES[type];
    if (this.flight) this.flight.tap = undefined;
    h.grade = zone.grade;
    const err = gradeError(zone.grade);
    this.assistUntil = r.hitAt + 0.025;
    const manual = input.aim && input.aim.z * teamSideSign(h.team) < 0 ? input.aim : null;
    const target = manual ?? { x: 0, z: -teamSideSign(h.team) * 5.76 };
    // Outside an attack window the same button safely plays a regular return.
    const selection = input.shot === 'power' && !zone.attack ? 'hit' : input.shot;
    const typeOfBall: Stroke = selection === 'hit' ? type : selection;
    const landing = userTarget(r.strike.pos, target, selection, this.settings, !!manual, zone.grade);
    this.selectionAt = this.time;
    h.choice = selection;
    h.plan = this.planShot(r.strike.pos, landing, typeOfBall, h.force, zone.grade, zone.inSeconds);
    h.plan.manual = !!manual;
    this.ringState = null;
    // Buffer a slightly early press until the physical swing can begin.
    const start = r.hitAt - profile.contactTime;
    if (this.match.rally?.serving || start > this.time + ENGINE_DT / 2)
      this.bufferedShot = { id: h.id, type, err, start };
    else {
      this.startHumanSwing(h, type, err);
      // At the edge of reach use the position the button was pressed on,
      // before moving the ball another simulation step past the player.
      if (r.hitAt <= this.time + 1e-6) this.assistedContact(h);
    }
  }

  private startHumanSwing(h: PlayerRt, type: ShotType, err: number): void {
    const r = this.reception;
    if (!r || r.id !== h.id || !h.shot.press(type, err)) return;
    h.shot.time = Math.max(0, SHOT_PROFILES[type].contactTime - (r.hitAt - this.time));
    h.shotType = type;
    this.trace?.({ time: this.time, event: 'press', detail: `${h.id} ${type}` });
  }

  /** Human serve: toss the ball now, and strike it on the serve timing. */
  private humanServe(h: PlayerRt, aim: { x: number; z: number } | null, timingError: number): void {
    h.move.vx = h.move.vz = 0; // Plant both feet before releasing the ball.
    this.launchToss();
    if (!this.ball.sim) return;
    const head = this.serveHeadOf(h);
    const sign = teamSideSign(h.team);
    const box = serveTarget(h.move.x, sign);
    const manual = aim && aim.z * sign < 0 ? aim : null;
    const depth = h.grade === 'perfect' ? 5.48 : h.grade === 'good' ? 4.63 : 3.6;
    const point = vec3(
      manual ? Math.sign(box.x) * clamp(manual.x * Math.sign(box.x), 0.35, 4.49) : box.x,
      this.settings.ball.radius,
      -sign * (manual ? clamp(Math.abs(manual.z), 2.2, 6.45) : depth),
    );
    h.plan = this.planShot(head, point, 'serve', h.force, h.grade, timingError);
    h.shot.press('serve', timingError);
    h.shotType = 'serve';
    this.ringState = null;
    this.trace?.({ time: this.time, event: 'press', detail: `${h.id} serve human err=${timingError.toFixed(3)}` });
  }

  private planShot(from: Vec3, target: Vec3, type: Stroke, force: number, timing: TimingClass, error = 0): Plan {
    const precision = 1 - clamp(Math.abs(error) / 0.25, 0, 1);
    const outgoing = shotFlight(from, target, this.settings, {
      type,
      force,
      timing,
      precision,
      incoming: 0,
      rally: this.stats.count,
    });
    return { type, target, force, precision, normal: normalize(outgoing.vel), speed: length(outgoing.vel) };
  }

  // Evaluate again at *contact*, including balls slowed by a bounce or glass.
  private strike(plan: Plan, timing: TimingClass, reach = 0) {
    const body = this.ball.sim!.body;
    let target = plan.target;
    if (!plan.manual && plan.type !== 'serve') {
      const rivals = this.players.filter((p) => teamSideSign(p.team) * target.z > 0).map((p) => p.move);
      if (timing === 'perfect') target = perfectTarget(body.pos, target, rivals, plan.type);
      else if (plan.manual === false) {
        const lane = openLane(body.pos, target.z, rivals, plan.type === 'lob');
        target = { ...target, x: lane * (timing === 'good' ? 0.9 : 0.58) };
      }
    }
    // Errors. The AI decided when it planned the shot. A human mishit can also go wrong.
    let risk = plan.risk;
    if (!risk && plan.manual !== undefined && timing === 'mishit' && this.rng() < HUMAN_MISHIT_MISS) {
      risk = missKind(this.rng, plan.type);
    }
    if (risk && risk !== 'net') target = missTarget(target, risk, Math.sign(target.z) || 1, this.rng, plan.type === 'serve');
    const flight = shotFlight(body.pos, target, this.settings, {
      ...plan,
      timing,
      reach,
      incoming: length(body.vel),
      rally: this.stats.count,
    });
    if (risk === 'net') return { ...flight, vel: intoNet(body.pos, flight.vel, 0.42, this.settings.ball.gravity) };
    return flight;
  }

  /** Tells the computer partner of this person where to cover. A person's partner ignores it. */
  private setPartnerCommand(h: PlayerRt, cmd: 'net' | 'back'): boolean {
    const partner = this.players.find((p) => !p.isHuman && p.team === h.team && p.id !== h.id);
    if (partner) partner.partnerCmd = cmd;
    return !!partner;
  }

  private humanTeam(): Team {
    return this.players.find((p) => p.isHuman)?.team ?? 'A';
  }

  // ---- AI --------------------------------------------------------------------

  private planNextBall(hitter: PlayerRt): void {
    this.ringState = null;
    this.flight = null;
    this.reception = null;
    this.bufferedShot = null;
    const body = this.ball.sim?.body;
    const rally = this.match.rally;
    if (!body || !rally) return;
    const receivers = this.players.filter((p) => p.team !== hitter.team);
    const atNet = this.players.some((p) => p.team === hitter.team && Math.abs(p.move.z) < 4.4);
    this.landing = null;
    this.wallReturn = false;
    this.assistUntil = -Infinity;
    const path = predictExact(body.pos, body.vel, body.omega, PRED_HORIZON, this.settings, true, (x, z, t) => {
      this.landing = { x, z, at: this.time + t + ENGINE_DT };
    });
    const roll = this.rng();
    this.flight = { path, pair: receivers, atNet, roll, serve: rally.serving, changed: -Infinity };
    const r = planReception(receivers, path, rally.serving, atNet, roll, this.settings.ball.radius);
    if (r) this.scheduleReception(receivers, r);
  }

  // Compare both players at the same playable point, not at the landing
  // marker. A net player can cut off a drive long before it reaches the back.
  private updateReceiver() {
    const f = this.flight,
      ball = this.ball.sim?.body.pos,
      rally = this.match.rally;
    if (!f || !ball || !rally || this.match.phase !== 'rally' || rally.lastHitter === f.pair[0].team) return;
    const prev = this.reception;
    const elapsed = this.time - this.lastContactAt;
    const owner = f.pair.find((p) => p.id === prev?.id);
    if (owner?.pending) return; // already touching the strings in the swept contact window
    const left = prev ? prev.hitAt - this.time : -Infinity;
    const missed = left < -(owner?.isHuman ? (owner.plan ? GRACE : 0.02) : 0.085);
    const distance = (p: PlayerRt, target: Spot) => Math.hypot(p.move.x - target.x, p.move.z - target.z);
    const mate = f.pair.find((p) => p !== owner)!;
    const pressed = this.players.some((p) => p.isHuman && !!this.inputOf(p).shot);
    const request = !!this.inputOf(mate).shot && mate.isHuman;
    const onSide = ball.z * teamSideSign(mate.team) > 0 && !rally.serving;
    const close = onSide && distance(mate, ball) < 1.65;
    const changing = pressed || close || left < 0.22;
    if (!changing && this.steps % 3 !== 0) return;
    if (pressed) {
      for (const h of f.pair) {
        if (!h.isHuman || !this.inputOf(h).shot) continue;
        const live = this.liveCue(h);
        if (!live) continue;
        const body = this.ball.sim!.body;
        this.handoff({
          id: h.id,
          shot: live.shot,
          stand: { x: live.x, z: live.z },
          cost: 0,
          strike: { t: 0, pos: { ...ball }, vel: { ...body.vel }, bounced: false },
        });
        return;
      }
      // Do not change the receiver between displaying a playable cue and
      // consuming the corresponding press.
      if (owner?.isHuman && left >= -1e-6 && this.ringFor(owner)?.ready) return;
    }
    // Keep a late reach available before drawing a new ring for the wall return.
    if (missed && owner?.isHuman && this.liveCue(owner)) return;
    if (!missed && prev && owner) {
      const target = prev.strike.pos;
      const ahead = distance(owner, target) - distance(mate, target);
      const nearerNow = close && distance(mate, ball) + (request ? 0 : 0.22) < distance(owner, ball);
      const stranded = distance(owner, prev.stand) > Math.max(0, left) * owner.motion.sprintSpeed + 0.83;
      // Keep close calls stable and let a player finish an already requested hit.
      if (owner.isHuman && owner.plan && !stranded && !(nearerNow && left > 0.24)) return;
      // Look a few frames ahead of a crossing ball so the closer player has
      // enough time to volley instead of continuing to run towards cover.
      const soon = f.path[Math.round(elapsed / ENGINE_DT) + 12];
      const cutsAcross =
        soon &&
        !rally.serving &&
        soon.pos.z * teamSideSign(mate.team) > 0.25 &&
        soon.pos.y > 0.45 &&
        soon.pos.y < 2.1 &&
        distance(mate, soon.pos) < 1.26 &&
        distance(mate, soon.pos) + 0.45 < distance(owner, soon.pos);
      if (!stranded && !nearerNow && !cutsAcross && ahead < (request ? 0.02 : 0.34)) return;
      if (!stranded && !request && this.time - f.changed < 0.14) return;
      const next = planReception([mate], f.path, f.serve, f.atNet, f.roll, this.settings.ball.radius, elapsed);
      if (!next) return;
      const spot = next.strike.pos;
      const closer = distance(mate, spot) + (request ? 0 : 0.16) < distance(owner, spot);
      if (!stranded && (!closer || next.strike.t > left + 0.18)) return;
      if (
        !stranded &&
        !request &&
        next.strike.t < 0.21 &&
        distance(mate, next.stand) > next.strike.t * mate.motion.sprintSpeed + 0.18
      )
        return;
      this.handoff(next);
      return;
    }
    // No reachable ball at launch, or a missed volley. Keep the rebound live
    // until the point is resolved, retaining the original service/bounce rules.
    if (this.steps % 3 !== 0 && !pressed) return;
    if (owner && prev) this.clearReceiver(owner);
    const next = planReception(f.pair, f.path, f.serve, f.atNet, f.roll, this.settings.ball.radius, elapsed);
    if (next) this.handoff(next);
  }

  private clearReceiver(p: PlayerRt) {
    if (p.plan || p.scheduled || p.pending) {
      p.shot = new ShotController();
      p.shotType = null;
      p.scheduled = null;
      p.pending = null;
      p.plan = null;
      p.cpuChoice = undefined;
    }
    this.bufferedShot = null;
    this.assistUntil = -Infinity;
    this.ringState = null;
    this.reception = null;
  }

  private handoff(next: Reception) {
    const f = this.flight!;
    const old = f.pair.find((p) => p.id === this.reception?.id);
    if (old) this.clearReceiver(old);
    f.changed = this.time;
    this.trace?.({ time: this.time, event: 'cover', detail: (old?.id ?? 'free') + ' to ' + next.id });
    this.scheduleReception(f.pair, next, true);
  }

  private scheduleReception(receivers: PlayerRt[], r: Reception, quick = false) {
    const p = receivers.find((q) => q.id === r.id)!;
    const hitAt = this.time + r.strike.t;
    const pressAt = hitAt - (p.isHuman ? CONTACT_LEAD : SHOT_PROFILES[r.shot].contactTime);
    const delay = p.isHuman ? 0 : Math.max(0, p.profile.reactionTime - (this.time - this.lastContactAt));
    const err = p.isHuman ? 0 : gaussianSample(this.rng, p.profile.timingStd);
    // A quick volley may need a short backswing before the last follow-through ends.
    if (
      p.shot.active &&
      !p.plan &&
      (p.isHuman || (p.shot.profile && p.shot.profile.duration - p.shot.time > pressAt - this.time))
    ) {
      p.shot = new ShotController();
      p.shotType = null;
    }
    if (p.isHuman) {
      this.ringState = { start: this.time, end: pressAt, x: r.strike.pos.x, z: r.strike.pos.z, shot: r.shot };
    } else {
      r.stand.x += gaussianSample(this.rng, p.profile.positionError);
      r.stand.z += gaussianSample(this.rng, p.profile.positionError);
    }
    this.reception = {
      ...r,
      team: p.team,
      hitAt,
      pressAt: Math.max(this.time + delay, pressAt + err),
      moveAt: this.time + delay,
      quick,
    };
    this.trace?.({ time: this.time, event: 'receive', detail: `${r.id} ${r.shot} in=${r.strike.t.toFixed(2)}` });
  }

  private positionFor(p: PlayerRt): Spot {
    const sign = teamSideSign(p.team);
    const r = this.reception;
    if (p.partnerCmd) {
      const x = r?.team === p.team ? coverLane(p.home.x, r.stand, sign).x : p.home.x;
      return p.partnerCmd === 'net' ? { x: r?.team === p.team ? x : x * 0.5, z: sign * 2.2 } : { x, z: sign * 8 };
    }
    if (!r) return p.home;
    const partnerReceiving = r.team === p.team;
    if (partnerReceiving) {
      // Cover the free lane and step towards the centre when the receiver is pulled wide.
      return coverLane(p.home.x, r.stand, sign);
    }
    // Brake for a split step before the opponents strike so a change of direction is possible.
    if (r.hitAt - this.time < 0.24) return p.move;
    const high = r.strike.pos.y > 1.45 && Math.abs(r.stand.z) < 5;
    const advance = high
      ? -0.65
      : (1.1 + p.profile.aggression * 1.95 + Math.min(0.95, this.stats.count * 0.058)) *
        (Math.abs(r.stand.z) > 5 ? 1 : 0.54);
    return { x: p.home.x + r.stand.x * 0.14, z: sign * (6.0 - advance) };
  }

  private prepareReturn(p: PlayerRt, r: Reception): void {
    const opponents = this.players.filter((q) => q.team !== p.team);
    const { aggression, aimError, maxDriveSpeed } = p.profile;
    const sign = teamSideSign(otherTeam(p.team));
    const lob = r.shot === 'lob';

    const underPressure =
      Math.hypot(r.stand.x - p.move.x, r.stand.z - p.move.z) > 1.8 ||
      r.strike.pos.y < 0.53 ||
      r.strike.vel.z * sign > 0;
    const overhead = r.shot === 'smash' || r.shot === 'bandeja' || r.shot === 'vibora';
    const touch = touchReturn(
      r,
      opponents.map((q) => Math.abs(q.move.z)),
      this.stats.count,
      this.flight?.roll ?? 1,
      underPressure || overhead,
    );
    const drop = !!touch;
    const smash = r.shot === 'smash' && Math.abs(r.strike.pos.z) < 5.3;
    // The return of a second serve is the moment to press: the serve is slower and safer.
    const vsSecond = this.match.serveAttempt === 2 && this.stats.count <= 1;
    const attack =
      !underPressure &&
      !lob &&
      (smash || this.rng() < Math.min(0.95, aggression + this.stats.count * 0.045 + (vsSecond ? 0.3 : 0)));
    // Reset deep on a difficult rebound. Keep the short ball for a balanced stance.
    const lift = underPressure && !overhead && opponents.some((q) => Math.abs(q.move.z) < 4.5) && this.rng() < 0.25;
    const finish =
      smash && attack && r.strike.pos.y >= 1.65 && (this.stats.count >= 5 || this.rng() < aggression * 0.55);
    const type: Stroke = finish
      ? 'power'
      : lift
        ? 'lob'
        : touch
          ? touch
          : r.shot === 'smash' && (!smash || underPressure)
            ? 'bandeja'
            : r.shot;
    const depth = finish
      ? 5.6 + this.rng()
      : drop
        ? touch === 'dejada'
          ? 1.48
          : 2.82
        : lob || lift
          ? 8.18
          : underPressure
            ? 6.6
            : smash
              ? 4.15 + 1.8 * this.rng()
              : attack
                ? 4.7 + 3.1 * this.rng()
                : 6.8;
    const open = openLane(
      r.strike.pos,
      sign * depth,
      opponents.map((q) => q.move),
      lob || lift,
    );
    const cross = -Math.sign(r.strike.pos.x || 1) * 2.5;
    const x = underPressure
      ? cross * 0.82
      : attack || drop || lob
        ? this.rng() < 0.65 + 0.25 * aggression
          ? open
          : -cross
        : cross;
    // As the rally builds, take more of the court and press a loose reply.
    const momentum = clamp((this.stats.count - 3) / 10, 0, 1);
    const rhythm =
      1 + momentum * 0.14 + 0.07 * Math.sin(this.stats.count * 2.4 + p.index) - 0.065 * Number(underPressure);
    const spread = aimError * Math.min(9, Math.hypot(x - r.strike.pos.x, sign * depth - r.strike.pos.z));
    const target = vec3(
      clamp(x + gaussianSample(this.rng, spread), -4.25, 4.25),
      this.settings.ball.radius,
      sign *
        clamp(
          depth + gaussianSample(this.rng, spread),
          touch === 'dejada' ? 1.2 : drop ? 2 : 2.8,
          touch === 'dejada' ? 1.85 : drop ? 3.55 : 8.6,
        ),
    );
    const force = clamp(maxDriveSpeed / 19.4, 0.78, 1.08) * (attack ? 1.05 : 0.93) * rhythm;
    p.cpuChoice =
      type === 'dejada' ? 'chiquita' : type === 'power' || type === 'lob' || type === 'chiquita' ? type : 'hit';
    const miss = rallyMissChance(p.profile.rallyError, { type, attack, underPressure, vsSecondServe: vsSecond });
    const risk = this.rng() < miss ? missKind(this.rng, type) : undefined;
    p.scheduled = { at: this.time, shot: r.shot, ...this.planShot(r.strike.pos, target, type, force, 'good'), risk };
  }

  private pressScheduled(p: PlayerRt): void {
    if (!p.scheduled) return;
    const pressed = p.shot.press(p.scheduled.shot);
    if (pressed) {
      p.plan = p.scheduled;
      p.shotType = p.scheduled.shot;
      const r = this.reception;
      if (r?.quick && r.id === p.id && p.shot.profile) {
        p.shot.time = Math.max(0, p.shot.profile.contactTime - (r.hitAt - this.time));
      }
    }
    this.trace?.({ time: this.time, event: 'press', detail: `${p.id} ${p.scheduled.shot} ok=${pressed}` });
    p.scheduled = null;
  }

  // ---- serve -----------------------------------------------------------------

  private setServeFormation(): void {
    const server = currentServer(this.match.score);
    const side = (server.side === 'right' ? 1 : -1) * serverRightSign(server.team);
    this.serveServerId = this.serveIdFor();
    for (const p of this.players) {
      const sign = teamSideSign(p.team);
      const serving = this.serveServerId === p.id;
      const lane = p.team === server.team ? (serving ? side : -side) : p.index === 0 ? sign : -sign;
      p.home = { x: lane * 2, z: sign * 6 };
      p.move = createMoveState(serving ? side * 1.5 : p.home.x, serving ? sign * 9.4 : p.home.z, facingNet(p.team));
    }
  }

  private launchToss(): void {
    const sv = this.players.find((p) => p.id === this.serveServerId)!;
    const sign = teamSideSign(sv.team);
    const vel = vec3(0, TOSS_VY, 0);
    const head = this.serveHeadOf(sv);
    const pos = this.tossStart(sv);
    this.ball.sim = new BallSimulation({ position: pos, velocity: vel, spin: vec3(0, 0, 0) }, () => this.settings);
    this.serveBounced = false;
    this.book.begin(this);
    this.tossTime = this.time;
    this.slowSince = null;
    if (sv.isHuman) return;
    const err = gaussianSample(this.rng, sv.profile.timingStd);
    const targetLanding = serveTarget(sv.move.x, sign);
    const first = this.match.serveAttempt === 1;
    const box = vec3(
      targetLanding.x * (first ? 0.75 + 0.65 * this.rng() : 0.9),
      this.settings.ball.radius,
      targetLanding.z * (first ? 0.95 + 0.45 * this.rng() : 1),
    );
    const force = clamp(sv.profile.maxDriveSpeed / 20, 0.72, 1.05) * (first ? 1 : 0.86);
    const fault = this.rng() < serveFaultChance(sv.profile.serveFault, this.match.serveAttempt);
    sv.scheduled = {
      at: Math.max(this.time, this.time + err),
      shot: 'serve',
      ...this.planShot(head, box, 'serve', force, 'good', err),
      risk: fault ? missKind(this.rng, 'serve') : undefined,
    };
  }

  /** A human server who does not press within the wait gets an automatic late serve. */
  private checkServeTimeout(): void {
    if (
      this.match.phase === 'serve' &&
      !this.ball.sim &&
      this.humanIsServer() &&
      this.time >= this.nextServeAt + SERVE_HUMAN_WAIT
    ) {
      const h = this.serverHuman();
      if (h) {
        h.grade = 'late';
        this.humanServe(h, null, 0.3);
      }
      return;
    }
    if (this.match.phase === 'serve' && this.ball.sim && this.time - this.tossTime > 1.1) {
      this.applyEvent({ type: 'serveOut' });
    }
  }

  // ---- contacts --------------------------------------------------------------

  // Timing grades the shot. The live position decides whether contact
  // exists. A player can stretch for a ball without standing on the decal.
  private assistedContact(p: PlayerRt) {
    const sim = this.ball.sim,
      r = this.reception,
      shot = p.shot.shot,
      rally = this.match.rally;
    if (
      !sim ||
      !r ||
      r.id !== p.id ||
      !p.plan ||
      !shot ||
      !rally ||
      rally.serving ||
      rally.lastHitter === p.team ||
      !reachable(p, sim.body.pos) ||
      this.time > r.hitAt + GRACE
    )
      return;
    const left = r.hitAt - this.time;
    if (left > 1e-6) {
      if (left > 0.16) return;
      const gap = Math.hypot(p.move.x - r.strike.pos.x, p.move.z - r.strike.pos.z);
      if (gap <= ARM_REACH + left * p.motion.sprintSpeed * 0.7) return;
    }
    const stretch = Math.max(
      Math.hypot(p.move.x - r.stand.x, p.move.z - r.stand.z),
      Math.hypot(p.move.x - sim.body.pos.x, p.move.z - sim.body.pos.z) - 0.57,
    );
    const prof = SHOT_PROFILES[shot];
    const cand = p.shot.evaluate(prof.contactTime, 0, REACH);
    if (!cand) return;
    const requested = p.grade;
    cand.timing = stretch > 0.95 || left < -0.09 ? 'mishit' : requested;
    p.shot.time = prof.contactTime;
    const { vel: desired, omega } = this.strike(p.plan, cand.timing, stretch);
    p.shot.commit(cand);
    this.trace?.({
      time: this.time,
      event: 'contact',
      detail: p.id + ' ' + shot + ' timing=' + cand.timing + ' out=' + length(desired).toFixed(2),
    });
    sim.applyRacketHit(desired, omega, length(sim.body.vel), normalize(desired));
    this.afterContact(p, shot, cand.timing);
  }

  private checkContacts(): void {
    const sim = this.ball.sim;
    if (!sim) return;
    for (const p of this.players) {
      if (
        !p.shot.active ||
        !p.shot.shot ||
        !p.plan ||
        (p.shot.shot !== 'serve' &&
          (this.match.rally?.serving ||
            this.reception?.id !== p.id ||
            this.match.rally?.lastHitter === p.team ||
            sim.body.pos.z * teamSideSign(p.team) <= 0))
      ) {
        p.pending = null;
        continue;
      }
      if (p.shot.shot === 'serve' && (!this.serveBounced || sim.body.pos.y > 0.94)) continue;
      if (p.isHuman && p.shot.shot !== 'serve') {
        this.assistedContact(p);
        continue;
      }
      const prof = SHOT_PROFILES[p.shot.shot];
      const t1 = p.shot.time + ENGINE_DT;
      const t0 = Math.max(0, t1 - ENGINE_DT);
      const pose: PlayerPose = { x: p.move.x, z: p.move.z, heading: p.move.heading, dominantHand: p.dominantHand };
      const keyAt = (t: number) => strokeKey(prof, t);
      const startPose = { ...pose, x: p.move.x - p.move.vx * ENGINE_DT, z: p.move.z - p.move.vz * ENGINE_DT };
      const pose0 = racketPose(startPose, keyAt(t0), prof.facePitch);
      const pose1 = racketPose(pose, keyAt(t1), prof.facePitch);
      const head0 = pose0.head;
      const head1 = pose1.head;
      // A manual jump raises the swept racket as well as the rendered body.
      head0.y += Math.max(0, p.move.y - p.move.vy * ENGINE_DT);
      head1.y += p.move.y;
      // Track the same contact point that drives the visible arm. The reach
      // adjustment is limited and follows the planned ball, never a later one.
      const r = this.reception;
      if (r && p.shot.shot !== 'serve' && r.id === p.id) {
        const base = contactOffset(p, p.shot.shot, this.settings.ball.radius);
        const delta = sub(r.strike.pos, add(vec3(p.move.x, p.move.y, p.move.z), base));
        // Reach down with the knees on wall returns. Footwork and timing
        // still determine lateral contact, particularly on a fast passing shot.
        const adjust = Math.min(1, p.profile.aggression + 0.35);
        const adjustment = vec3(
          clamp(delta.x, -0.045, 0.045) * adjust,
          clamp(delta.y, -0.19, 0.13) * 0.9,
          clamp(delta.z, -0.04, 0.04) * adjust,
        );
        for (const head of [head0, head1]) {
          head.x += adjustment.x;
          head.y += adjustment.y;
          head.z += adjustment.z;
        }
      }
      // Closest approach is taken to a point in front of the face, where the ball is on the side it
      // comes from. At the centre of the head the side is undefined, and a ball that reaches the
      // centre first can no longer be struck. The impact itself still uses the real head centre.
      const front = this.settings.ball.radius + 0.1;
      const front0 = add(head0, scale(pose0.normal, front));
      const front1 = add(head1, scale(pose1.normal, front));
      const app = closestApproach(sim.previousPosition(), sim.body.pos, front0, front1);
      const tAt = t0 + app.s * ENGINE_DT;
      const cand = p.shot.evaluate(tAt, app.dist, REACH);

      if (cand) {
        if (!p.pending || app.dist < p.pending.dist) {
          p.pending = {
            dist: app.dist,
            cand,
            ballPos: lerp(sim.previousPosition(), sim.body.pos, app.s),
            ballVel: { ...sim.body.vel },
            ballOmega: { ...sim.body.omega },
            head: lerp(head0, head1, app.s),
            headVel: racketHeadVelocity(pose, keyAt, prof.facePitch, tAt),
            normal: normalize(p.plan.normal),
            speed: p.plan.speed,
            desired: scale(normalize(p.plan.normal), p.plan.speed),
            brush:
              p.isHuman && p.shot.shot !== 'serve'
                ? p.choice === 'lob'
                  ? 0.8
                  : p.choice === 'chiquita'
                    ? -0.45
                    : 1.6
                : prof.brush,
            shot: p.shot.shot,
          };
        }
      }

      const windowClosed = t1 >= prof.contactTime + prof.window;
      if (this.trace && Math.abs(t1 - prof.contactTime) < ENGINE_DT * 0.5) {
        this.trace({
          time: this.time,
          event: 'atContact',
          detail: `${p.id} t=${t1.toFixed(3)} ball=(${sim.body.pos.x.toFixed(2)},${sim.body.pos.y.toFixed(2)},${sim.body.pos.z.toFixed(2)}) head=(${head1.x.toFixed(2)},${head1.y.toFixed(2)},${head1.z.toFixed(2)}) dist=${app.dist.toFixed(3)}`,
        });
      }
      if (windowClosed && !p.pending && this.trace && t1 < prof.contactTime + prof.window + ENGINE_DT * 1.5) {
        this.trace({
          time: this.time,
          event: 'windowClosed',
          detail: `${p.id} ${p.shot.shot} dist=${app.dist.toFixed(3)} ball=(${sim.body.pos.x.toFixed(2)},${sim.body.pos.y.toFixed(2)},${sim.body.pos.z.toFixed(2)}) head=(${head1.x.toFixed(2)},${head1.y.toFixed(2)},${head1.z.toFixed(2)})`,
        });
      }
      const rising = p.pending !== null && cand !== null && app.dist > p.pending.dist + 1e-4;
      // On a fast wall return, waiting for the racket to separate can put
      // the live ball in the net even though the strings already caught it.
      const returningToNet =
        this.wallReturn && Math.abs(sim.body.pos.z) < 1.35 && sim.body.vel.z * teamSideSign(p.team) < 0;
      if (
        p.pending &&
        (returningToNet || rising || windowClosed || (!cand && p.pending.dist < REACH && t1 > prof.contactTime))
      ) {
        const pend = p.pending;
        p.pending = null;
        this.commitContact(p, pend);
        if (this.match.score.winner) return;
      }
    }
  }

  private commitContact(p: PlayerRt, pend: PendingContact): void {
    const sim = this.ball.sim;
    if (!sim) return;
    // Aim the face so the outgoing ball, including the racket's tangential transfer, is the desired one.
    // On the rising service bounce or a back-glass rebound, a short forward
    // punching motion must catch it from behind, within the same contact window.
    if (pend.shot === 'serve' || pend.ballVel.z * teamSideSign(p.team) < 0) {
      // The punch must outrun the ball. A back-glass rebound comes off at 8–12 m/s; capping the push at
      // 9 m/s let every faster rebound slip past a racket that was in the right place.
      const drive = clamp(dot(sub(pend.ballVel, pend.headVel), pend.normal) + 2, 0, 22);
      pend.headVel = add(pend.headVel, scale(pend.normal, drive));
    }
    if (!p.plan) return;
    if (p.isHuman) {
      pend.cand.sweet = 1;
      pend.cand.timing = p.grade;
    }
    const flight = this.strike(p.plan, pend.cand.timing, pend.dist);
    pend.desired = flight.vel;
    pend.normal = normalize(flight.vel);
    const aimed = correctForDesired(pend.desired, pend.ballVel, pend.headVel, pend.normal, pend.brush);
    if (aimed.speed < 1e-6) return;
    const corrected: PendingContact = { ...pend, normal: aimed.normal, speed: aimed.speed };
    const impact = resolveRacketImpact({
      ballPos: pend.ballPos,
      ballVel: pend.ballVel,
      ballOmega: pend.ballOmega,
      ballRadius: this.settings.ball.radius,
      inertiaFactor: this.settings.ball.inertiaFactor,
      headPos: pend.head,
      faceNormal: aimed.normal,
      headVel: pend.headVel,
      racketRestitution: RACKET_RESTITUTION,
      shotPower: aiPower(corrected),
      shotBrush: pend.brush,
      timing: pend.cand.timing,
      sweet: pend.cand.sweet,
      rng: this.rng,
    });
    if (!impact) {
      // A return off the glass can be travelling in the same direction
      // as the face when the swept test finds the ball. Finish the short
      // forward block only when the ball is still within arm's reach.
      // The abbreviated motion can only overtake a slowing rebound.
      // The block has to cope with a full-speed rebound off the back glass (10–13 m/s). With the old
      // limit (about 10 m/s) a ball coming back past a well-placed net player was always a winner.
      const blockSpeed = 8 + 0.35 * p.profile.maxDriveSpeed;
      if (
        pend.shot === 'serve' ||
        !reachable(p, sim.body.pos) ||
        pend.dist > 0.103 ||
        length(pend.ballVel) > blockSpeed
      )
        return;
      const grade = pend.cand.timing === 'perfect' ? 'good' : 'mishit';
      const block = this.strike(p.plan, grade, pend.dist);
      p.shot.commit(pend.cand);
      sim.applyRacketHit(block.vel, block.omega, length(sim.body.vel), normalize(block.vel));
      this.trace?.({
        time: this.time,
        event: 'contact',
        detail: p.id + ' ' + pend.shot + ' timing=' + grade + ' block',
      });
      this.afterContact(p, pend.shot, grade);
      return;
    }
    p.shot.commit(pend.cand);
    const incoming = length(sim.body.vel);
    this.trace?.({
      time: this.time,
      event: 'contact',
      detail: `${p.id} ${pend.shot} timing=${pend.cand.timing} sweet=${pend.cand.sweet.toFixed(2)} out=${impact.outgoingSpeed.toFixed(2)} v=(${impact.vel.x.toFixed(1)},${impact.vel.y.toFixed(1)},${impact.vel.z.toFixed(1)}) want=(${pend.desired.x.toFixed(1)},${pend.desired.y.toFixed(1)},${pend.desired.z.toFixed(1)}) head=(${pend.head.x.toFixed(2)},${pend.head.y.toFixed(2)},${pend.head.z.toFixed(2)}) hv=(${pend.headVel.x.toFixed(1)},${pend.headVel.y.toFixed(1)},${pend.headVel.z.toFixed(1)})`,
    });
    // A correctly timed human serve follows the selected lane without random aim drift.
    const drift =
      pend.shot === 'serve' ? 0.58 : pend.cand.timing === 'perfect' ? 0 : pend.cand.timing === 'mishit' ? 0.22 : 0.33;
    const vel = p.isHuman ? pend.desired : lerp(pend.desired, impact.vel, drift);
    sim.applyRacketHit(vel, flight.omega, incoming, impact.normal);
    this.afterContact(p, pend.shot, pend.cand.timing);
  }

  private afterContact(p: PlayerRt, shot: ShotType, timing: TimingClass) {
    this.contacts++;
    this.lastContactAt = this.time;
    const choice = p.plan?.type;
    p.plan = null;
    const label =
      shot === 'serve'
        ? 'Saque'
        : choice === 'power'
          ? shot === 'smash' || shot === 'vibora' || shot === 'bandeja'
            ? 'Remate potente'
            : 'Golpe potente'
          : choice === 'lob'
            ? SHOT_NAMES.lob
            : choice === 'dejada'
              ? 'Dejada'
              : choice === 'chiquita'
                ? 'Chiquita'
                : this.wallReturn
                  ? 'Salida de pared'
                  : p.isHuman && p.choice !== 'hit'
                    ? SHOT_NAMES[p.choice]
                    : SHOT_PROFILES[shot].label;
    const speed = Math.round(3.6 * length(this.ball.sim!.body.vel));
    this.lastStroke = { time: this.time, speed, label, team: p.team, byUser: p.isHuman, timing };
    this.book.contact(this, p.athlete.id, this.lastStroke);
    this.stats.add(this.lastStroke, shot === 'serve');
    if (p.isHuman)
      this.uiQueue.push({ kind: 'shot', text: shot === 'serve' ? 'Saque' : SHOT_NAMES[p.choice], timing, id: p.id });
    this.applyEvent({ type: 'hit', team: p.team });
    this.planNextBall(p);
  }

  // ---- ball events and points ------------------------------------------------

  private handleBallEvent(ev: BallEvent): void {
    const serving = this.match.rally?.serving ?? false;
    if (ev.kind === 'out') {
      this.applyEvent({ type: 'out', x: ev.point.x, z: ev.point.z });
      return;
    }
    if (ev.surface === 'turf') {
      if (this.match.phase === 'serve' && !this.serveBounced) {
        this.serveBounced = true;
        this.trace?.({ time: this.time, event: 'serviceDrop', detail: 'floor' });
        return;
      }
      this.applyEvent(
        serving
          ? { type: 'serveBounce', x: ev.point.x, z: ev.point.z }
          : { type: 'bounce', x: ev.point.x, z: ev.point.z },
      );
      return;
    }
    if (ev.surface === 'net') this.applyEvent(serving ? { type: 'serveNet' } : { type: 'net' });
    if (ev.surface === 'glass' || ev.surface === 'mesh') {
      this.wallReturn = true;
      this.applyEvent({ type: 'wall', z: ev.point.z, surface: ev.surface });
    }
  }

  private applyEvent(ev: RallyEvent): void {
    if (this.match.phase === 'matchOver') return;
    const before = this.match.pointIndex;
    const res = applyMatchEvent(this.match, ev);
    this.match = res.match;
    this.book.event(this, ev.type, res.decision.kind === 'continue');
    this.trace?.({ time: this.time, event: ev.type, detail: res.decision.kind });
    if (res.decision.kind === 'point' && res.match.pointIndex > before) {
      const d = res.decision;
      this.uiQueue.push({ kind: 'point', winner: d.winner, text: pointText(d.reason, d.winner, this.humanTeam(), this.versus ? this.teamNames : null) });
      this.book.finish(this);
      this.endPoint();
    } else if (res.decision.kind === 'serveFault' && res.match.phase === 'serve') {
      this.uiQueue.push({ kind: 'fault', text: 'Falta de saque' });
      this.resetBallForServe();
    } else if (res.decision.kind === 'let') {
      this.uiQueue.push({ kind: 'let', text: 'Let: se repite el saque' });
      this.resetBallForServe();
    }
  }

  private resetBallForServe(): void {
    this.ball.sim = null;
    this.landing = null;
    this.assistUntil = -Infinity;
    this.wallReturn = false;
    this.flight = null;
    this.reception = null;
    this.bufferedShot = null;
    this.ringState = null;
    this.setServeFormation();
    this.nextServeAt = this.time + 0.5;
    for (const p of this.players) {
      p.shot = new ShotController();
      p.scheduled = null;
      p.plan = null;
      p.pending = null;
      p.shotType = null;
    }
  }

  private endPoint(): void {
    this.lastPointAt = this.time;
    for (const p of this.players) p.manualUntil = -Infinity;
    this.ball.sim = null;
    this.landing = null;
    this.assistUntil = -Infinity;
    this.wallReturn = false;
    this.flight = null;
    this.reception = null;
    this.bufferedShot = null;
    this.ringState = null;
    this.serveServerId = null;
    this.nextServeAt = this.time + SERVE_PAUSE;
    this.slowSince = null;
    for (const p of this.players) {
      p.shot = new ShotController();
      p.scheduled = null;
      p.plan = null;
      p.pending = null;
      p.shotType = null;
      p.partnerCmd = null;
    }
    if (this.match.phase !== 'matchOver') {
      this.match = startPoint(this.match);
      this.setServeFormation();
    }
  }

  private checkSlowBall(): void {
    const sim = this.ball.sim;
    if (!sim || this.match.phase === 'serve') return;
    if (length(sim.body.vel) > 0.3 || sim.body.pos.y > 0.2) {
      this.slowSince = null;
      return;
    }
    if (this.slowSince === null) this.slowSince = this.time;
    if (this.time - this.slowSince > DOUBLE_BOUNCE_REST_TIME) {
      // A rolling ball can settle without emitting a second impact.
      this.applyEvent({ type: 'bounce', x: sim.body.pos.x, z: sim.body.pos.z });
    }
  }
}

// ---- helpers ----------------------------------------------------------------

function makePlayers(difficulty: Record<Team, Difficulty>, humans: string[], chosen?: Lineup): PlayerRt[] {
  const lineup = isLineup(chosen) ? chosen : DEFAULT_LINEUP;
  return lineup.map((id, i) => {
    const athlete = ROSTER[id];
    const team: Team = i < 2 ? 'A' : 'B';
    const index = (i % 2) as 0 | 1;
    const d = { team, index, id: team + index, x: [-2, 2, 2, -2][i], isHuman: humans.includes(team + index) };
    const sign = teamSideSign(d.team);
    const home = { x: d.x, z: sign * 6.0 };
    const heading = d.team === 'A' ? 0 : Math.PI;
    return {
      id: d.id,
      team: d.team,
      index: d.index,
      athlete,
      dominantHand: athlete.dominantHand,
      isHuman: d.isHuman,
      move: createMoveState(home.x, home.z, heading),
      shotType: null,
      shotTime: 0,
      partnerCmd: null,
      bounds: playerBounds(d.team === 'A' ? 'south' : 'north'),
      ...performance(athlete, AI_PROFILES[difficulty[d.team]]),
      home,
      shot: new ShotController(),
      scheduled: null,
      plan: null,
      pending: null,
      choice: 'hit' as HumanShotKey,
      grade: 'good' as Grade,
      manualUntil: -Infinity,
    };
  });
}

/** Shot power that gives the planned speed at this contact (timing and sweet effects are in the direction error). */
function aiPower(pend: PendingContact): number {
  const eff = TIMING_EFFECT[pend.cand.timing];
  const sweetScale = 0.55 + 0.45 * pend.cand.sweet;
  const base = powerFor(pend.ballPos, pend.ballVel, pend.head, pend.headVel, pend.normal, pend.speed);
  return base / (eff.power * sweetScale);
}

function powerFor(ballPos: Vec3, ballVel: Vec3, head: Vec3, headVel: Vec3, normal: Vec3, desired: number): number {
  const n = orientFace(ballPos, ballVel, head, headVel, normal);
  const u = dot(sub(ballVel, headVel), n);
  const vRacketN = dot(headVel, n);
  const base = vRacketN + RACKET_RESTITUTION * Math.max(0, -u);
  if (base < 1e-3) return 1;
  return desired / base;
}

function pointText(reason: string, winner: Team, humanTeam: Team, names: Record<Team, string> | null = null): string {
  const you = winner === humanTeam;
  const who = names ? 'Punto para ' + names[winner] : you ? 'Punto para ti' : 'Punto para el rival';
  const why: Record<string, string> = {
    double_fault: 'doble falta',
    double_bounce: 'segundo bote sin devolver',
    own_side_bounce: 'pelota a la red',
    wall_before_bounce: 'pared antes del bote',
    own_mesh: 'malla propia',
    net: 'red',
    out: 'pelota fuera',
  };
  return `${who} · ${why[reason] ?? reason}`;
}

export { predictFlight, solveShot };
