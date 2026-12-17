import { type Vec3, vec3 } from '../physics/vec3';
import type { PhysicsSettings } from '../physics/ballParams';

/**
 * Shot solver. Given where a ball is struck and where it should land, it searches for a launch
 * velocity that lands near the target and clears the net. Drag and gravity match the simulation,
 * so the launch the solver picks is the one the ball will actually fly.
 */

const NET_TOP = 0.92;
const NET_CLEARANCE_TARGET = 0.25;

export interface SolveOptions {
  /** Elevation range in degrees. */
  minElev: number;
  maxElev: number;
  /** Speed range in m/s. */
  minSpeed: number;
  maxSpeed: number;
  /** Largest landing error still accepted early, m. */
  goodError: number;
}

/** Default for a flat, driven shot. */
export const DRIVE_SOLVE: SolveOptions = { minElev: 3, maxElev: 40, minSpeed: 8, maxSpeed: 22, goodError: 0.6 };
/** High, arcing shots for lobs and bandejas. */
export const LOB_SOLVE: SolveOptions = { minElev: 40, maxElev: 78, minSpeed: 6, maxSpeed: 16, goodError: 0.8 };
/** Fast, steep shots for smashes. */
export const SMASH_SOLVE: SolveOptions = { minElev: 0, maxElev: 14, minSpeed: 14, maxSpeed: 24, goodError: 0.5 };

/**
 * Predicts where a ball launched with `vel` from `from` lands, using the simulation's drag and
 * gravity (no spin). Also returns the clearance over the net when the ball crosses z = 0.
 */
export function predictFlight(from: Vec3, vel: Vec3, settings: PhysicsSettings): { landing: Vec3 | null; netClearance: number } {
  const p = settings.ball;
  const k = (0.5 * p.airDensity * p.dragCoefficient * Math.PI * p.radius * p.radius) / p.mass;
  const dt = 1 / 240;
  let pos = { ...from };
  let v = { ...vel };
  let netClearance = Infinity;
  // The net is crossed when z changes sign, in either direction.
  const crossed = (prev: Vec3, next: Vec3) => (prev.z < 0 && next.z >= 0) || (prev.z > 0 && next.z <= 0);
  for (let i = 0; i < 4000; i++) {
    const speed = Math.hypot(v.x, v.y, v.z);
    const ax = -k * speed * v.x;
    const ay = -p.gravity - k * speed * v.y;
    const az = -k * speed * v.z;
    const next = { x: pos.x + v.x * dt, y: pos.y + v.y * dt, z: pos.z + v.z * dt };
    v = { x: v.x + ax * dt, y: v.y + ay * dt, z: v.z + az * dt };
    if (crossed(pos, next)) {
      const t = -pos.z / (next.z - pos.z || 1e-9);
      const yAt = pos.y + (next.y - pos.y) * t;
      const xAt = pos.x + (next.x - pos.x) * t;
      const netTop = NET_TOP - (0.04 * Math.abs(xAt)) / 5;
      netClearance = Math.min(netClearance, yAt - netTop - p.radius);
    }
    if (next.y <= p.radius) {
      const t = (pos.y - p.radius) / (pos.y - next.y || 1e-9);
      return {
        landing: { x: pos.x + (next.x - pos.x) * t, y: p.radius, z: pos.z + (next.z - pos.z) * t },
        netClearance,
      };
    }
    pos = next;
  }
  return { landing: null, netClearance };
}

/**
 * Launch velocity that lands near `target` and clears the net. Searches yaw toward the target,
 * elevation and speed within `opts`, taking the first solution that is accurate enough, in order
 * of increasing speed. If none clears the net, the highest-clearing candidate is returned.
 */
export function solveShot(from: Vec3, target: Vec3, settings: PhysicsSettings, opts: SolveOptions = DRIVE_SOLVE): Vec3 {
  const yaw = Math.atan2(target.x - from.x, target.z - from.z);
  let bestV: Vec3 | null = null;
  let bestErr = Infinity;
  let clearV: Vec3 | null = null;
  let clearValue = -Infinity;
  for (let speed = opts.minSpeed; speed <= opts.maxSpeed + 1e-9; speed += 0.5) {
    for (let elev = opts.minElev; elev <= opts.maxElev + 1e-9; elev += 1) {
      const e = (elev * Math.PI) / 180;
      const v = vec3(Math.sin(yaw) * Math.cos(e) * speed, Math.sin(e) * speed, Math.cos(yaw) * Math.cos(e) * speed);
      const f = predictFlight(from, v, settings);
      if (f.netClearance === Infinity) continue;
      if (f.netClearance > clearValue) {
        clearValue = f.netClearance;
        clearV = v;
      }
      if (f.netClearance < NET_CLEARANCE_TARGET || !f.landing) continue;
      const err = Math.hypot(f.landing.x - target.x, f.landing.z - target.z);
      if (err < bestErr) {
        bestErr = err;
        bestV = v;
      }
    }
    if (bestV && bestErr < opts.goodError) return bestV;
  }
  return bestV ?? clearV ?? vec3(0, 0, 0);
}

/**
 * Match shots favour a low, quick arc. Start at the speed limit and increase flight
 * time until there is safe clearance. Iterating the initial velocity compensates drag
 * in a few passes instead of scanning hundreds of speed/elevation combinations.
 */
export function matchLaunch(from: Vec3, to: Vec3, settings: PhysicsSettings, speed: number, lob = false, clearance = .45): Vec3 {
  const b = settings.ball;
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const distance = Math.hypot(dx, dz);
  const k = 0.5 * b.airDensity * b.dragCoefficient * Math.PI * b.radius ** 2 / b.mass;
  const fraction = Math.abs(from.z / (dz || 1e-9));
  const minArc = Math.sqrt(2 * Math.max(0, NET_TOP + b.radius + clearance - from.y * (1 - fraction))
    / (b.gravity * Math.max(0.05, fraction * (1 - fraction))));
  let time = Math.max(lob ? 1.95 : 0.48, minArc, distance * (1 + 0.5 * k * distance) / speed);
  let launch = vec3();
  let lowest = Infinity;
  for (let pass = 0; pass < 8; pass++, time += 0.055) {
    let vx = distance / time;
    let vy = (to.y - from.y) / time + 0.5 * b.gravity * time;
    const dt = time / 60;
    for (let i = 0; i < 4; i++) {
      let u = vx, w = vy, x = 0, y = from.y;
      for (let j = 0; j < 60; j++) {
        const drag = k * Math.sqrt(u * u + w * w);
        x += u * dt * (1 - 0.5 * drag * dt);
        y += w * dt - 0.5 * (b.gravity + drag * w) * dt * dt;
        u -= drag * u * dt;
        w -= (b.gravity + drag * w) * dt;
      }
      vx += (distance - x) / time;
      vy += (to.y - y) / time;
    }
    const magnitude = Math.hypot(vx, vy);
    if (magnitude >= lowest) break;
    lowest = magnitude;
    launch = vec3(dx * vx / (distance || 1), vy, dz * vx / (distance || 1));
    if (magnitude <= speed) break;
  }
  // A deep target can require more than the level's top speed. Let the ball land shorter.
  const factor = Math.min(1, speed / lowest);
  return vec3(launch.x * factor, launch.y * factor, launch.z * factor);
}
