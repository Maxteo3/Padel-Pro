import { clamp, vec3, type Vec3 } from '../physics/vec3';
import type { Stroke } from '../match/shotFlight';

/**
 * Error model. Without it a planned shot always lands where it was aimed and always clears the net,
 * so every point ended with someone not reaching the ball. Here a shot can fail by risk, as in real
 * padel: into the net, long (onto the back glass before the bounce) or wide (onto the side wall).
 *
 * The decision is made once, when the shot is planned, so a replay of the same seed is identical.
 * The physics and the rules do the rest: a long ball really hits the glass, a net ball really hits
 * the net, and the point is awarded by the ordinary rules.
 */
export type Miss = 'net' | 'long' | 'wide';

/** How risky a stroke is, relative to a plain groundstroke. */
const TYPE_RISK: Record<Stroke, number> = {
  serve: 1,
  forehand: 1,
  backhand: 1.1,
  forehandVolley: 0.85,
  backhandVolley: 0.95,
  lob: 0.9,
  bandeja: 0.7,
  vibora: 1.45,
  smash: 1.55,
  power: 2.1,
  slice: 0.8,
  chiquita: 1.3,
  dejada: 1.6,
};

export interface RallyRisk {
  type: Stroke;
  /** Going for the winner: faster and closer to the lines. */
  attack: boolean;
  /** Stretched, late or behind the ball. */
  underPressure: boolean;
  /** Return of a second serve, played more aggressively. */
  vsSecondServe?: boolean;
}

/** Probability that this rally stroke is an unforced error, from the level's base rate. */
export function rallyMissChance(base: number, r: RallyRisk): number {
  let m = TYPE_RISK[r.type] ?? 1;
  if (r.attack) m *= 1.45;
  if (r.underPressure) m *= 1.6;
  if (r.vsSecondServe) m *= 1.25;
  // The cap limits how far the risk factors can push a normal rate. A base rate set on purpose
  // above it (a test, or a deliberately erratic profile) is kept.
  return clamp(base * m, 0, Math.max(0.45, base));
}

/** Probability that a serve attempt is a fault. The second serve is played safer. */
export function serveFaultChance(faults: readonly [number, number], attempt: number): number {
  return clamp(attempt >= 2 ? faults[1] : faults[0], 0, 1);
}

/** Which way the error goes. Soft shots die in the net, lobs fly long, hard shots go both ways. */
export function missKind(rng: () => number, type: Stroke): Miss {
  const r = rng();
  if (type === 'lob' || type === 'bandeja') return r < 0.6 ? 'long' : r < 0.85 ? 'wide' : 'net';
  if (type === 'dejada' || type === 'chiquita') return r < 0.7 ? 'net' : r < 0.9 ? 'wide' : 'long';
  if (type === 'serve') return r < 0.45 ? 'long' : r < 0.75 ? 'net' : 'wide';
  return r < 0.45 ? 'net' : r < 0.8 ? 'long' : 'wide';
}

const HALF_W = 5;
const HALF_L = 10;
const SERVICE_LINE = 6.95;

/**
 * Landing point for a missed shot. `sign` is the side of the opponents (+1 or -1 on z).
 * A long rally ball lands beyond the baseline, so it meets the back glass first. A wide one meets
 * the side wall first. A long serve lands past the service line; a wide serve crosses the centre
 * line or meets the side wall. A net miss keeps the target: the flight is lowered at contact.
 */
export function missTarget(target: Vec3, miss: Miss, sign: number, rng: () => number, serve: boolean): Vec3 {
  if (miss === 'net') return target;
  if (serve) {
    if (miss === 'long') return vec3(target.x, target.y, sign * (SERVICE_LINE + 0.35 + 0.9 * rng()));
    // Wide: half the time over the centre line (wrong box), half against the side wall.
    if (rng() < 0.5) return vec3(-Math.sign(target.x || 1) * (0.3 + 0.5 * rng()), target.y, target.z);
    return vec3(Math.sign(target.x || 1) * (HALF_W + 0.3 + 0.5 * rng()), target.y, target.z);
  }
  if (miss === 'long') return vec3(target.x, target.y, sign * (HALF_L + 0.35 + 0.8 * rng()));
  const side = Math.sign(target.x || (rng() < 0.5 ? -1 : 1));
  return vec3(side * (HALF_W + 0.3 + 0.6 * rng()), target.y, target.z);
}

/**
 * Lowers a planned flight so it meets the net. Keeps the horizontal velocity and solves the vertical
 * one, without drag, for the ball to cross the net plane at `crossY` metres. Drag and topspin only
 * bring it lower, and the margin to the tape (0.88 m) covers a backspin lift.
 */
export function intoNet(from: Vec3, vel: Vec3, crossY = 0.42, gravity = 9.81): Vec3 {
  if (Math.abs(vel.z) < 1e-6 || from.z * vel.z >= 0) return vel;
  const t = Math.abs(from.z / vel.z);
  const vy = (crossY - from.y + 0.5 * gravity * t * t) / t;
  return vec3(vel.x, vy, vel.z);
}
