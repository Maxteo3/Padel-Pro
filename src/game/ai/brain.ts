import { type Vec3, add, dot, length, normalize, scale, sub, vec3 } from '../physics/vec3';
import { HALF_WIDTH } from '../court/dimensions';
import { type ShotType } from '../shots/shotProfiles';
import { wallCandidates } from '../physics/courtContacts';
import { resolveSphereContact } from '../physics/contact';
import { DEFAULT_BALL_PARAMS, DEFAULT_SETTINGS, combineMaterial } from '../physics/ballParams';

/**
 * AI decision logic for players that are not human-controlled. Pure: no rendering, no
 * DOM, and all randomness comes from an injected source, so every decision can be replayed.
 */

export type Difficulty = 'beginner' | 'amateur' | 'intermediate' | 'advanced' | 'professional' | 'elite';

export interface AiProfile {
  /** Time after the ball is struck before the AI starts to react, s. */
  reactionTime: number;
  /** Standard deviation of swing timing error, s. */
  timingStd: number;
  /** Standard deviation of the position error at the intercept, m. */
  positionError: number;
  /** Standard deviation of the aim error, as a fraction of the target distance. */
  aimError: number;
  /** 0 to 1. How often the AI goes for smashes and volleys instead of safe shots. */
  aggression: number;
  /** Top speed of the AI's drives and serves, m/s. Lower levels get slower balls, so there is time to play them. */
  maxDriveSpeed: number;
  /** Fault probability of the first and the second serve. Their product is the double-fault rate. */
  serveFault: readonly [number, number];
  /** Unforced-error probability of a plain rally stroke. Riskier strokes multiply it (see ai/errors.ts). */
  rallyError: number;
}

export const AI_PROFILES: Record<Difficulty, AiProfile> = {
  beginner: {
    reactionTime: 0.24,
    timingStd: 0.033,
    positionError: 0.105,
    aimError: 0.14,
    aggression: 0.05,
    maxDriveSpeed: 11,
    serveFault: [0.34, 0.16],
    rallyError: 0.04,
  },
  amateur: {
    reactionTime: 0.19,
    timingStd: 0.024,
    positionError: 0.073,
    aimError: 0.105,
    aggression: 0.2,
    maxDriveSpeed: 13,
    serveFault: [0.3, 0.135],
    rallyError: 0.032,
  },
  intermediate: {
    reactionTime: 0.155,
    timingStd: 0.018,
    positionError: 0.055,
    aimError: 0.08,
    aggression: 0.4,
    maxDriveSpeed: 15,
    serveFault: [0.27, 0.115],
    rallyError: 0.026,
  },
  advanced: {
    reactionTime: 0.125,
    timingStd: 0.012,
    positionError: 0.039,
    aimError: 0.06,
    aggression: 0.6,
    maxDriveSpeed: 17,
    serveFault: [0.24, 0.1],
    rallyError: 0.021,
  },
  professional: {
    reactionTime: 0.095,
    timingStd: 0.008,
    positionError: 0.028,
    aimError: 0.045,
    aggression: 0.75,
    maxDriveSpeed: 19,
    serveFault: [0.21, 0.088],
    rallyError: 0.016,
  },
  elite: {
    reactionTime: 0.07,
    timingStd: 0.005,
    positionError: 0.018,
    aimError: 0.03,
    aggression: 0.9,
    maxDriveSpeed: 22,
    serveFault: [0.19, 0.08],
    rallyError: 0.012,
  },
};

export const GRAVITY = 9.81;
/** Restitution of the floor, used by the trajectory predictor. */
const FLOOR_RESTITUTION = 0.73;

export interface BallState {
  pos: Vec3;
  vel: Vec3;
}

/** One sample of a predicted trajectory. */
export interface Sample {
  t: number;
  pos: Vec3;
  vel: Vec3;
  /** True where the ball bounced on the floor since the previous sample. */
  bounced: boolean;
  wall?: 'glass' | 'mesh';
}

/**
 * Approximation for drills. Live matches use predictExact to
 * anticipate a ball over one or two seconds, which is the range the AI plans in.
 */
/** Coulomb friction used by the bounce model. Calibrated against the simulation's contact. */
export const FLOOR_FRICTION = 0.5;

export function predictTrajectory(b: BallState, maxT: number, dt = 0.01, friction = FLOOR_FRICTION): Sample[] {
  const R = DEFAULT_BALL_PARAMS.radius;
  // Quadratic drag with the simulation's constants, so predicted and simulated flights agree.
  const k =
    (0.5 * DEFAULT_BALL_PARAMS.airDensity * DEFAULT_BALL_PARAMS.dragCoefficient * Math.PI * R * R) /
    DEFAULT_BALL_PARAMS.mass;
  const out: Sample[] = [{ t: 0, pos: { ...b.pos }, vel: { ...b.vel }, bounced: false }];
  let p = { ...b.pos };
  let v = { ...b.vel };
  let wall: Sample['wall'];
  for (let t = dt; t <= maxT + 1e-9; t += dt) {
    const speed = Math.hypot(v.x, v.y, v.z);
    v = vec3(v.x - k * speed * v.x * dt, v.y - (GRAVITY + k * speed * v.y) * dt, v.z - k * speed * v.z * dt);
    p = add(p, scale(v, dt));
    let bounced = false;
    if (p.y < R) {
      p = vec3(p.x, R, p.z);
      if (v.y < 0) {
        const vn = -v.y;
        // Friction at the contact removes horizontal speed: up to friction·(1+e)·vn, and never
        // more than the horizontal speed there is. Without it the predicted ball runs on too far.
        const vt = Math.hypot(v.x, v.z);
        const jt = Math.min(vt, friction * (1 + FLOOR_RESTITUTION) * vn);
        if (vt > 1e-9) {
          const f = (vt - jt) / vt;
          v = vec3(v.x * f, v.y, v.z * f);
        }
        v = vec3(v.x, vn * FLOOR_RESTITUTION, v.z);
      }
      bounced = true;
    }
    const body = { pos: p, vel: v, omega: vec3(0, 0, 0) };
    for (const c of wallCandidates(p, R)) {
      if (c.surface !== 'glass' && c.surface !== 'mesh') continue;
      if (
        resolveSphereContact(
          body,
          c.normal,
          c.depth,
          combineMaterial(DEFAULT_BALL_PARAMS, DEFAULT_SETTINGS.surfaces[c.surface]),
          DEFAULT_BALL_PARAMS,
        )
      )
        wall = c.surface;
    }
    p = body.pos;
    v = body.vel;
    out.push({ t, pos: { ...p }, vel: { ...v }, bounced, wall });
  }
  return out;
}

/**
 * Launch velocity that carries the ball from `from` to `to` in `flightTime` seconds under
 * gravity. The aim is a ballistic solve, not a trajectory replay.
 */
export function ballisticVelocity(from: Vec3, to: Vec3, flightTime: number): Vec3 {
  const T = Math.max(0.05, flightTime);
  return vec3((to.x - from.x) / T, (to.y - from.y) / T + 0.5 * GRAVITY * T, (to.z - from.z) / T);
}

/**
 * First time the predicted ball is at or above `height` while falling toward the far side of
 * the net, that is, the moment the AI would strike it. Returns null if it never reaches that.
 */
export function strikePoint(samples: Sample[], height: number, minT = 0): Sample | null {
  // First downward crossing of the strike height.
  for (let i = 1; i < samples.length; i++) {
    const s = samples[i];
    const prev = samples[i - 1];
    if (s.t >= minT && prev.pos.y >= height && s.pos.y < height) return s;
  }
  // A ball that stays low (after a bounce) is struck in the first sample inside the strike band.
  for (const s of samples) {
    if (s.t >= minT && Math.abs(s.pos.y - height) < 0.12) return s;
  }
  return null;
}

/**
 * Target for a shot from `hitterPos` to the opponents' half. The default is cross-court,
 * aimed at a depth set by aggression: deeper when defending, shorter when attacking.
 */
export function chooseTarget(hitterX: number, opponentSign: -1 | 1, aggression: number): Vec3 {
  const x = clamp(-hitterX * 0.6, -HALF_WIDTH + 0.6, HALF_WIDTH - 0.6);
  const depth = 7.2 - 2.4 * aggression; // from the net outward, metres
  return vec3(x, 0, opponentSign * depth);
}

/** Target for the serve: the diagonal service box on the receiver's side. */
export function serveTarget(serverX: number, serverTeamSign: -1 | 1): Vec3 {
  // Serving team faces the net. The receiver's half is the opposite sign.
  const receiverSign = -serverTeamSign as -1 | 1;
  const x = serverX >= 0 ? -2.4 : 2.4; // diagonal: the opposite half of the court
  return vec3(x, 0, receiverSign * 3.6);
}

export interface ShotContext {
  /** Height of the ball at the strike, m. */
  height: number;
  /** Player position and facing. */
  playerX: number;
  playerZ: number;
  heading: number;
  dominantHand: 'right' | 'left';
  /** Ball position at the strike. */
  ballPos: Vec3;
  /** Whether an opponent is standing near the net. Used to choose a lob. */
  opponentAtNet: boolean;
  aggression: number;
  serving: boolean;
  /** Random value in [0, 1). Used for the aggression choice, so decisions vary with the seed. */
  roll: number;
}

/**
 * Chooses a shot from the situation. Rules of thumb: smash or bandeja for a high ball near the
 * net, volley for a ball at chest height near the net, lob when an opponent is at the net and the
 * AI is deep, and otherwise a groundstroke on the forehand or backhand side.
 */
export function chooseShot(c: ShotContext): ShotType {
  if (c.serving) return 'serve';
  const nearNet = Math.abs(c.ballPos.z) < 4.2;
  const forehand = onForehandSide(c.dominantHand, c.heading, c.playerX, c.playerZ, c.ballPos);

  if (c.height > 1.9 && nearNet) {
    return c.roll < c.aggression ? 'smash' : 'bandeja';
  }
  if (c.height > 1.15 && nearNet) {
    return forehand ? 'forehandVolley' : 'backhandVolley';
  }
  if (c.height > 1.0 && c.opponentAtNet && !nearNet) return 'lob';
  return forehand ? 'forehand' : 'backhand';
}

/** Whether a racket with this dominant hand at this heading has the ball on its forehand side. */
export function onForehandSide(
  dominantHand: 'right' | 'left',
  heading: number,
  playerX: number,
  playerZ: number,
  ball: Vec3,
): boolean {
  const right = vec3(-Math.cos(heading), 0, Math.sin(heading));
  const relX = dot(sub(ball, vec3(playerX, 0, playerZ)), right);
  return relX * (dominantHand === 'right' ? 1 : -1) >= 0;
}

/** Deterministic random source, mulberry32. Same seed, same sequence. */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Approximately Gaussian sample with the given standard deviation, from the sum of 12 uniforms. */
export function gaussianSample(rng: () => number, std: number): number {
  let s = 0;
  for (let i = 0; i < 12; i++) s += rng();
  return (s - 6) * std;
}

/** Unit vector and length, used by callers that aim at a target. */
export function aimDirection(from: Vec3, to: Vec3): { dir: Vec3; dist: number } {
  const d = sub(to, from);
  return { dir: normalize(d), dist: length(d) };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
