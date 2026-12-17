import { clamp, length, sub, vec3, type Vec3 } from '../physics/vec3';
import type { PhysicsSettings } from '../physics/ballParams';
import { shotFlight, type Stroke } from './shotFlight';

export const SHOT_NAMES = { hit: 'Golpe normal', chiquita: 'Chiquita', lob: 'Globo', power: 'Golpe potente' };
// Test the predicted strike, rather than the height on the far side of the net.
// A rising ball can be driven earlier, before it reaches shoulder height.
export type AttackWindow = 'high' | 'rising' | null;
export function attackWindow(y: number, vy: number): AttackWindow {
  if (y > 2.18) return null;
  if (y >= 1.2) return 'high';
  return y >= 0.7 && vy > 0.38 ? 'rising' : null;
}
export type HumanShotKey = keyof typeof SHOT_NAMES;

// Choose a landing point before solving launch velocity. Keep manual aim
// and use different depths to punish rushed returns in automatic mode.
export function userTarget(
  from: Vec3,
  aim: { x: number; z: number },
  choice: HumanShotKey,
  settings: PhysicsSettings,
  manual: boolean,
  grade: Grade,
) {
  const level = grade === 'perfect' ? 2 : grade === 'good' ? 1 : 0;
  const depth = Math.abs(aim.z);
  const z =
    choice === 'power'
      ? manual
        ? clamp(depth, 2.6, 8.65)
        : from.y > 1.47
          ? [4.7, 5.95, 6.65][level]
          : [5.35, 7, 8.1][level]
      : choice === 'chiquita'
        ? manual
          ? clamp(depth, 1.65, 3.9)
          : [1.95, 2.55, 3.04][level]
        : choice === 'lob'
          ? manual
            ? clamp(depth, 5.6, 8.75)
            : [5.75, 7.3, 8.53][level]
          : clamp(depth * (manual ? 1 : [0.76, 1, 1.24][level]), 2.6, 8.65);
  return vec3(clamp(aim.x, -4.35, 4.35), settings.ball.radius, -Math.sign(from.z) * z);
}

export function userLaunch(
  from: Vec3,
  aim: { x: number; z: number },
  choice: HumanShotKey,
  settings: PhysicsSettings,
  manual: boolean,
  force = 1,
  timing: Grade = 'good',
) {
  const type: Stroke = choice === 'hit' ? 'forehand' : choice;
  return shotFlight(from, userTarget(from, aim, choice, settings, manual, timing), settings, {
    type,
    force,
    timing,
    incoming: 0,
    rally: 0,
  }).vel;
}

// The cue converges seven simulation steps before physical contact. This allows
// for controller polling, a slow display and a small human reaction delay.
export const CONTACT_LEAD = 7 / 60;

export type Grade = 'perfect' | 'good' | 'early' | 'late';
export function judgeCircle(seconds: number, gap: number, control: number, serve = false, legal = true, distance = 0) {
  const tolerance = clamp(1 + (control - 1) * 0.56, 0.9, 1.15);
  const lock = serve ? 0.15 : 0.115 * tolerance;
  const close = serve ? 0.37 : 0.285 * tolerance;
  const error = Math.abs(seconds);
  const perfect = legal && distance <= 1.48 && error <= lock + 0.00001 && gap <= 0.405 * tolerance;
  const ready = legal && error <= close && gap <= 0.86 * tolerance;
  const grade: Grade = perfect ? 'perfect' : ready ? 'good' : seconds < 0 ? 'late' : 'early';
  // Distance between the two rims and the grading thresholds share this clock.
  const radius = 0.49 + Math.min(serve ? 0.51 : 1.03, Math.max(0, (error - lock) * 1.04, (distance - 1.48) * 0.105));
  return { grade, perfect, ready, radius };
}
export function gradeError(g: Grade) {
  return g === 'perfect' ? 0 : g === 'good' ? -0.041 : g === 'late' ? 0.086 : -0.086;
}

// Grade the press from the live ball, in metres, against the strike point of
// the racket at the player's actual position. A later collision is still required.
export function playerWindow(
  ball: Vec3,
  face: Vec3,
  player: { x: number; z: number },
  seconds: number,
  allowed: boolean,
  precision = 1,
) {
  const distance = length(sub(ball, face));
  const body = Math.hypot(ball.x - player.x, ball.z - player.z);
  const near = allowed && seconds <= 0.17 && body <= 2.05 && distance <= 1.55;
  const perfect = near && seconds <= 0.115 && body <= 1.48 && distance <= 0.81 * precision;
  const error = perfect ? (0.024 * distance) / (0.81 * precision) : near ? 0.048 : -0.14;
  return { near, perfect, distance, error };
}
