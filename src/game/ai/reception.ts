import type { AiProfile, Sample } from './brain';
import { onForehandSide } from './brain';
import { attackWindow } from '../match/userShots';
import { racketPose } from '../match/assistedRacket';
import { add, clamp, scale, type Vec3 } from '../physics/vec3';
import {
  DEFAULT_MOVE_PARAMS,
  type Bounds,
  type MoveState,
  type MoveParams,
  type MoveInput,
  NO_INPUT,
} from '../players/movement';
import { teamSideSign } from '../rules/pointRules';
import type { Team } from '../rules/scoring';
import { SHOT_PROFILES, type ShotType } from '../shots/shotProfiles';

export interface Receiver {
  id: string;
  team: Team;
  dominantHand: 'right' | 'left';
  isHuman: boolean;
  move: MoveState;
  bounds: Bounds;
  profile: AiProfile;
  motion?: MoveParams;
}

export interface Spot {
  x: number;
  z: number;
}

export interface Reception {
  id: string;
  strike: Sample;
  shot: ShotType;
  stand: Spot;
  cost: number;
}

export const facingNet = (team: Team) => (team === 'A' ? 0 : Math.PI);

// Use the same point in front of the strings for positioning and swept contact.
export function contactOffset(p: Receiver, shot: ShotType, radius: number): Vec3 {
  const prof = SHOT_PROFILES[shot];
  const pose = racketPose(
    { x: 0, z: 0, heading: facingNet(p.team), dominantHand: p.dominantHand },
    prof.contact,
    prof.facePitch,
  );
  return add(pose.head, scale(pose.normal, radius + 0.1));
}

export function standAt(p: Receiver, ball: Vec3, offset: Vec3): Spot {
  return {
    x: clamp(ball.x - offset.x, p.bounds.minX, p.bounds.maxX),
    z: clamp(ball.z - offset.z, p.bounds.minZ, p.bounds.maxZ),
  };
}

// Minimum travel time with acceleration and braking. Include the cost of reversing direction.
function travelTime(m: MoveState, dx: number, dz: number, motion = DEFAULT_MOVE_PARAMS): number {
  const { accel, decel, sprintSpeed } = motion;
  const d = Math.hypot(dx, dz);
  const v = (dx * m.vx + dz * m.vz) / Math.max(0.01, d);
  const peak = Math.min(sprintSpeed, Math.sqrt((2 * d) / (1 / accel + 1 / decel)));
  const cruise = Math.max(0, d - 0.5 * peak * peak * (1 / accel + 1 / decel));
  // A player rushing the net needs time to brake sideways before changing lanes.
  // Also account for momentum that would carry them past a nearby target.
  const sideways = Math.sqrt(Math.max(0, m.vx ** 2 + m.vz ** 2 - v * v));
  const overshoot = Math.max(0, v - Math.sqrt(2 * decel * d));
  const brake = (0.8 * sideways + 2 * overshoot + 0.45 * Math.max(0, -v)) / decel;
  return peak / accel + peak / decel + cruise / sprintSpeed - v / accel + brake;
}

/** Compare both players' playable contacts, including the rising ball just after the bounce. */
export function planReception(
  players: Receiver[],
  path: Sample[],
  serving: boolean,
  atNet: boolean,
  roll: number,
  radius: number,
  elapsed = 0,
): Reception | null {
  let best: Reception | null = null;
  for (const p of players) {
    const sign = teamSideSign(p.team);
    const offsets = new Map<ShotType, Vec3>();
    let bounces = 0;
    for (const s of path) {
      const remaining = s.t - elapsed;
      if (s.bounced) {
        if (s.pos.z * sign <= 0 || ++bounces === 2) break;
      }
      if (remaining <= 0.00001 || s.pos.z * sign < 0.2 || (serving && !bounces)) continue;
      if (s.pos.y < (p.isHuman ? 0.44 : 0.39) || s.pos.y > (p.isHuman ? 2.13 : 2.06)) continue;
      const fh = onForehandSide(p.dominantHand, facingNet(p.team), p.move.x, p.move.z, s.pos);
      const near = Math.abs(s.pos.z) < 4.4;
      // The player can also take a high lob in the back court or after a bounce.
      const attack = p.isHuman && attackWindow(s.pos.y, s.vel.y);
      const high = s.pos.y > 1.48 && (p.isHuman || near || (!bounces && s.pos.y > 1.75));
      const lob = !p.isHuman && !near && ((atNet && roll < 0.48) || (serving && roll < 0.12));
      const block =
        !p.isHuman &&
        !bounces &&
        s.pos.y > 0.74 &&
        (s.pos.y > 1.1 || remaining < p.profile.reactionTime + SHOT_PROFILES[fh ? 'forehand' : 'backhand'].contactTime);
      // A high ball out wide is easier to cut across than to finish straight down.
      // A stretched, low forehand after a bounce can be blocked with a short slice.
      const wide = Math.abs(s.pos.x) > 2.9 && Math.abs(s.pos.x - p.move.x) > 0.65;
      // A second, independent draw from the same roll, so the stroke mix does not move with the lob choice.
      const mix = (roll * 7.31) % 1;
      // Slice: a low ball after the bounce, out wide or on the backhand side, is often cut rather than driven.
      const cut = !serving && bounces > 0 && s.pos.y < 0.8 && (wide || !fh) && mix < 0.55;
      // Víbora: the usual attacking overhead on a high ball to the forehand side; bandeja when defending.
      const vibora = !p.isHuman && fh && s.pos.y < 2.0 && (wide || mix < 0.3 + 0.4 * p.profile.aggression);
      const shot: ShotType = high
        ? wide && s.pos.y < 1.94
          ? 'vibora'
          : roll < p.profile.aggression
            ? 'smash'
            : vibora
              ? 'vibora'
              : 'bandeja'
        : block || (p.isHuman && s.pos.y > 1.09) || (!bounces && near && s.pos.y > 0.91)
          ? fh
            ? 'forehandVolley'
            : 'backhandVolley'
          : lob
            ? 'lob'
            : cut
              ? 'slice'
              : fh
                ? 'forehand'
                : 'backhand';
      const prep = SHOT_PROFILES[shot].contactTime;
      const delay = p.isHuman ? 0 : Math.max(0, p.profile.reactionTime - elapsed);
      // Both teammates have watched this flight since contact. On a handoff
      // they can shorten the preparation, but still have to reach the ball.
      const minimum = elapsed > 0 ? delay + (p.isHuman ? 0.05 : 0.095) : prep + (p.isHuman ? 0.16 : delay);
      if (remaining + 1e-6 < minimum) continue;
      let offset = offsets.get(shot);
      if (!offset) {
        offset = contactOffset(p, shot, radius);
        offsets.set(shot, offset);
      }
      // The animated arm can adjust vertically. Keep the exact collider path for CPU strokes.
      if (attack && high) offset = { ...offset, z: sign * 0.37 };
      const stand = standAt(p, s.pos, offset);
      const error = Math.hypot(
        stand.x + offset.x - s.pos.x,
        attack ? 0.18 * (offset.y - s.pos.y) : offset.y - s.pos.y,
        stand.z + offset.z - s.pos.z,
      );
      if (error > (p.isHuman ? 0.28 : 0.3)) continue;
      const dx = stand.x - p.move.x;
      const dz = stand.z - p.move.z;
      const travel = travelTime(p.move, dx, dz, p.motion);
      const slack = remaining - delay - travel;
      if (slack < -0.24) continue;
      // Prefer the second chance off the glass to a volley that requires
      // braking or reversing faster than the movement model permits.
      const rush = Math.max(0, -slack - 0.04) * 6;
      // Prefer a clean early contact. Wait for a rebound if the volley would require a desperate reach.
      const cost =
        remaining +
        3.8 * error +
        rush +
        0.16 * Math.hypot(dx, dz) +
        4 * Math.max(0, 0.06 - slack) +
        (s.wall === 'glass' && !serving && !p.isHuman && slack > 0.12 && bounces && Math.abs(s.pos.z) > 5.8
          ? -0.11
          : s.vel.z * sign < 0
            ? 0.35
            : 0) -
        (p.isHuman ? 0.09 : 0) -
        (attack ? 0.14 : 0);
      if (!best || cost < best.cost)
        best = { id: p.id, strike: elapsed ? { ...s, t: remaining } : s, shot, stand, cost };
    }
  }
  return best;
}

/** Brake over the remaining distance, keeping full sprint available on short urgent runs. */
export function approach(m: MoveState, target: Spot, urgent: boolean, motion = DEFAULT_MOVE_PARAMS): MoveInput {
  const dx = target.x - m.x;
  const dz = target.z - m.z;
  const d = Math.hypot(dx, dz);
  if (d < (urgent ? 0.012 : 0.08)) return NO_INPUT;
  const { decel, sprintSpeed, runSpeed } = motion;
  const top = urgent ? sprintSpeed : runSpeed;
  const speed = Math.min(top, Math.sqrt(1.8 * decel * d), d * (urgent ? 18 : 6));
  const factor = speed / (top * d);
  return { dirX: dx * factor, dirZ: dz * factor, sprint: urgent, jump: false };
}

// Footwork and the racket pose are independent of the intended ball flight.
// A short block uses the same reachable contact as the volley or drive.
export function touchReturn(r: Reception, depths: number[], rally: number, roll: number, pressure: boolean) {
  if (pressure || rally < 2 || r.shot === 'lob' || r.strike.pos.y > 1.45 || r.strike.pos.y < 0.5 || r.strike.wall)
    return null;
  const bothBack = Math.min(...depths) > 4.95;
  const close = Math.abs(r.strike.pos.z) < 5.4;
  if (bothBack && close && roll < 0.57) return 'dejada';
  if ((bothBack && roll < 0.41) || (Math.min(...depths) < 3.9 && !close && roll < 0.22)) return 'chiquita';
  return null;
}
