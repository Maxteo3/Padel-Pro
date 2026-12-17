import { HALF_LENGTH, HALF_WIDTH } from '../court/dimensions';

/**
 * Movement model for a human-controlled player. Pure: state in, state out, no
 * rendering or DOM. Units: meters, seconds, radians.
 *
 * Coordinate convention matches the court: +x to the right, +z toward the far side.
 * Heading is the yaw of the body's forward direction (+z at heading 0), so the body
 * faces atan2(vx, vz) while moving.
 */

export interface MoveParams {
  /** Top speed at full analog input, no sprint. */
  runSpeed: number;
  /** Top speed while sprint is held. */
  sprintSpeed: number;
  /** Acceleration when speeding up, m/s². */
  accel: number;
  /** Deceleration when slowing down or stopping, m/s². Higher than accel, so stopping is crisp. */
  decel: number;
  /** Maximum change of heading, rad/s. */
  turnRate: number;
  /** Vertical launch speed of a jump, m/s. Gives roughly 0.5 m of height. */
  jumpSpeed: number;
  gravity: number;
}

export const DEFAULT_MOVE_PARAMS: MoveParams = {
  runSpeed: 5.0,
  sprintSpeed: 7.0,
  accel: 12,
  decel: 14,
  turnRate: 12,
  jumpSpeed: 3.0,
  gravity: 9.81,
};

/** Half the body width. Keeps the character's body, not its centre, inside the lines. */
export const PLAYER_RADIUS = 0.35;
/** Clearance from the net. A player may not reach or cross the net line. */
export const NET_CLEARANCE = 0.5;
/** Time after touchdown spent in the landing state, s. */
export const LANDING_TIME = 0.2;
/** Time spent recovering after landing, before returning to ready, s. */
export const RECOVERY_TIME = 0.45;
/** Time without input before a stationary player relaxes from ready stance to idle, s. */
export const IDLE_AFTER = 1.5;

export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type Side = 'south' | 'north';

/** Playable area for one side's player: its own half, up to the net clearance. */
export function playerBounds(side: Side): Bounds {
  const xMax = HALF_WIDTH - PLAYER_RADIUS;
  const zFar = HALF_LENGTH - PLAYER_RADIUS;
  if (side === 'south') {
    return { minX: -xMax, maxX: xMax, minZ: -zFar, maxZ: -NET_CLEARANCE };
  }
  return { minX: -xMax, maxX: xMax, minZ: NET_CLEARANCE, maxZ: zFar };
}

export interface MoveState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  grounded: boolean;
  /** Seconds with no movement and no input. */
  stillTime: number;
  /** Seconds left in the landing state. */
  landTimer: number;
  /** Seconds left in the recovery state. */
  recoveryTimer: number;
  /** Horizontal distance covered during the last step, m. Drives the gait cycle. */
  distanceThisStep: number;
  /** True during the step where the player touched down. */
  touchedDownThisStep: boolean;
}

export interface MoveInput {
  /** Ground input, length at most 1. */
  dirX: number;
  dirZ: number;
  sprint: boolean;
  /** True on the frame the jump started. */
  jump: boolean;
}

export const NO_INPUT: MoveInput = { dirX: 0, dirZ: 0, sprint: false, jump: false };

export function createMoveState(x: number, z: number, heading: number): MoveState {
  return {
    x,
    y: 0,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    heading,
    grounded: true,
    stillTime: 0,
    landTimer: 0,
    recoveryTimer: 0,
    distanceThisStep: 0,
    touchedDownThisStep: false,
  };
}

/** Wraps an angle to (−π, π]. */
export function wrapAngle(a: number): number {
  let r = (a + Math.PI) % (2 * Math.PI);
  if (r <= 0) r += 2 * Math.PI;
  return r - Math.PI;
}

/** Advances the movement state by one time step. Returns a new state object. */
export function stepMovement(
  s: MoveState,
  input: MoveInput,
  dt: number,
  p: MoveParams,
  b: Bounds,
): MoveState {
  const mag = Math.min(1, Math.hypot(input.dirX, input.dirZ));
  const dirLen = Math.hypot(input.dirX, input.dirZ) || 1;
  const topSpeed = input.sprint ? p.sprintSpeed : p.runSpeed;

  // Target velocity: analog magnitude scales the top speed, so a half-pushed stick walks.
  const tx = (input.dirX / dirLen) * topSpeed * mag;
  const tz = (input.dirZ / dirLen) * topSpeed * mag;

  // Horizontal velocity moves toward the target at a limited rate.
  let vx = s.vx;
  let vz = s.vz;
  const dvx = tx - vx;
  const dvz = tz - vz;
  const dv = Math.hypot(dvx, dvz);
  const rate = Math.hypot(tx, tz) >= Math.hypot(vx, vz) ? p.accel : p.decel;
  const maxDv = rate * dt;
  if (dv > 1e-9) {
    const k = Math.min(1, maxDv / dv);
    vx += dvx * k;
    vz += dvz * k;
  }

  // Heading turns toward the direction of travel, limited by turnRate.
  let heading = s.heading;
  const speed = Math.hypot(vx, vz);
  if (speed > 0.3) {
    const desired = Math.atan2(vx, vz);
    const delta = wrapAngle(desired - heading);
    const step = Math.max(-p.turnRate * dt, Math.min(p.turnRate * dt, delta));
    heading = wrapAngle(heading + step);
  }

  // Integrate horizontal position, then clamp to bounds. Velocity into a wall is removed,
  // so the player slides along the boundary rather than sticking to it.
  const x0 = s.x;
  const z0 = s.z;
  let x = x0 + vx * dt;
  let z = z0 + vz * dt;
  if (x < b.minX) {
    x = b.minX;
    if (vx < 0) vx = 0;
  } else if (x > b.maxX) {
    x = b.maxX;
    if (vx > 0) vx = 0;
  }
  if (z < b.minZ) {
    z = b.minZ;
    if (vz < 0) vz = 0;
  } else if (z > b.maxZ) {
    z = b.maxZ;
    if (vz > 0) vz = 0;
  }
  const distanceThisStep = Math.hypot(x - x0, z - z0);

  // Vertical motion: jump and gravity.
  let grounded = s.grounded;
  let y = s.y;
  let vy = s.vy;
  if (grounded && input.jump) {
    vy = p.jumpSpeed;
    grounded = false;
  }
  let touchedDownThisStep = false;
  if (!grounded) {
    vy -= p.gravity * dt;
    y += vy * dt;
    if (y <= 0) {
      y = 0;
      vy = 0;
      grounded = true;
      touchedDownThisStep = true;
    }
  }

  // Timers for animation states.
  const moving = speed > 0.05 || mag > 0.05;
  const stillTime = moving ? 0 : s.stillTime + dt;
  let landTimer = Math.max(0, s.landTimer - dt);
  let recoveryTimer = Math.max(0, s.recoveryTimer - dt);
  if (touchedDownThisStep) landTimer = LANDING_TIME;
  if (s.landTimer > 0 && landTimer === 0) recoveryTimer = RECOVERY_TIME;

  return {
    x,
    y,
    z,
    vx,
    vy,
    vz,
    heading,
    grounded,
    stillTime,
    landTimer,
    recoveryTimer,
    distanceThisStep,
    touchedDownThisStep,
  };
}

/** Horizontal speed of the state, m/s. */
export function horizontalSpeed(s: MoveState): number {
  return Math.hypot(s.vx, s.vz);
}
