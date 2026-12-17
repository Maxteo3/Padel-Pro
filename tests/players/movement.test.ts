import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MOVE_PARAMS,
  LANDING_TIME,
  NET_CLEARANCE,
  NO_INPUT,
  PLAYER_RADIUS,
  RECOVERY_TIME,
  createMoveState,
  horizontalSpeed,
  playerBounds,
  stepMovement,
  wrapAngle,
  type MoveInput,
  type MoveState,
} from '../../src/game/players/movement';
import { HALF_LENGTH, HALF_WIDTH } from '../../src/game/court/dimensions';

const DT = 1 / 120;
const P = DEFAULT_MOVE_PARAMS;
const south = playerBounds('south');

function hold(input: Partial<MoveInput>, seconds: number, start: MoveState, b = south): MoveState {
  let s = start;
  const i: MoveInput = { dirX: 0, dirZ: 0, sprint: false, jump: false, ...input };
  const n = Math.round(seconds / DT);
  for (let k = 0; k < n; k++) s = stepMovement(s, { ...i, jump: false }, DT, P, b);
  return s;
}

describe('acceleration and braking', () => {
  it('accelerates at the configured rate from rest', () => {
    const s0 = createMoveState(0, -5, 0);
    const s = hold({ dirZ: 1 }, 0.3, s0);
    // After 0.3 s at 8 m/s², speed should be about 2.4 m/s, below the run cap.
    expect(horizontalSpeed(s)).toBeCloseTo(P.accel * 0.3, 1);
  });

  it('never exceeds the run speed without sprint', () => {
    let s = createMoveState(0, -9.5, 0);
    let max = 0;
    for (let k = 0; k < 150; k++) {
      s = stepMovement(s, { dirX: 0, dirZ: 1, sprint: false, jump: false }, DT, P, south);
      max = Math.max(max, horizontalSpeed(s));
    }
    expect(max).toBeLessThanOrEqual(P.runSpeed + 1e-6);
    expect(horizontalSpeed(s)).toBeGreaterThan(P.runSpeed - 0.05);
  });

  it('reaches sprint speed only while sprint is held', () => {
    // Short window from the back line, so the net does not interrupt the measurement.
    const sprinting = hold({ dirZ: 1, sprint: true }, 1.2, createMoveState(0, -9.5, 0));
    expect(horizontalSpeed(sprinting)).toBeGreaterThan(P.runSpeed + 0.5);
    expect(horizontalSpeed(sprinting)).toBeLessThanOrEqual(P.sprintSpeed + 1e-6);

    const running = hold({ dirZ: 1, sprint: false }, 1.2, createMoveState(0, -9.5, 0));
    expect(horizontalSpeed(running)).toBeLessThanOrEqual(P.runSpeed + 1e-6);
  });

  it('stops quickly when input is released', () => {
    const moving = hold({ dirZ: 1 }, 1, createMoveState(0, -9.5, 0));
    const v0 = horizontalSpeed(moving);
    const stopped = hold({}, v0 / P.decel + 0.05, moving);
    expect(horizontalSpeed(stopped)).toBeLessThan(0.01);
  });

  it('scales speed with analog stick magnitude', () => {
    const half = hold({ dirZ: 0.5 }, 1.2, createMoveState(0, -9.5, 0));
    const full = hold({ dirZ: 1 }, 1.2, createMoveState(0, -9.5, 0));
    expect(horizontalSpeed(half)).toBeLessThan(horizontalSpeed(full) * 0.6);
    expect(horizontalSpeed(half)).toBeGreaterThan(0.5);
  });

  it('gives the same top speed on the diagonal as on an axis', () => {
    const axis = hold({ dirZ: 1 }, 1.2, createMoveState(0, -9.5, 0));
    const diag = hold({ dirX: Math.SQRT1_2, dirZ: Math.SQRT1_2 }, 1.2, createMoveState(0, -9.5, 0));
    expect(horizontalSpeed(diag)).toBeCloseTo(horizontalSpeed(axis), 2);
  });
});

describe('heading', () => {
  it('turns toward the direction of travel at no more than the turn rate', () => {
    // Start facing +z, then ask for +x while already moving.
    let s = hold({ dirZ: 1 }, 0.6, createMoveState(0, -9.5, 0));
    const h0 = s.heading;
    s = stepMovement(s, { dirX: 1, dirZ: 0, sprint: false, jump: false }, DT, P, south);
    const change = Math.abs(wrapAngle(s.heading - h0));
    expect(change).toBeLessThanOrEqual(P.turnRate * DT + 1e-9);
    expect(change).toBeGreaterThan(0);
  });

  it('reaches the target heading after enough time', () => {
    let s = hold({ dirZ: 1 }, 1, createMoveState(0, -8, 0));
    s = hold({ dirX: 1, dirZ: 0 }, 2, s);
    expect(Math.abs(wrapAngle(s.heading - Math.PI / 2))).toBeLessThan(0.1);
  });

  it('wraps angles into (−π, π]', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI, 9);
    expect(wrapAngle(-3 * Math.PI)).toBeCloseTo(Math.PI, 9);
    expect(wrapAngle(0.5)).toBeCloseTo(0.5, 12);
  });
});

describe('court bounds', () => {
  it('keeps the player inside the lateral lines, body radius included', () => {
    let s = hold({ dirX: 1 }, 10, createMoveState(0, -5, 0));
    expect(s.x).toBeCloseTo(HALF_WIDTH - PLAYER_RADIUS, 6);
    s = hold({ dirX: -1 }, 10, s);
    expect(s.x).toBeCloseTo(-(HALF_WIDTH - PLAYER_RADIUS), 6);
  });

  it('reaches the back wall but never goes through it', () => {
    const s = hold({ dirZ: -1 }, 10, createMoveState(0, -4, 0));
    expect(s.z).toBeCloseTo(-(HALF_LENGTH - PLAYER_RADIUS), 6);
  });

  it('never reaches or crosses the net', () => {
    const s = hold({ dirZ: 1 }, 10, createMoveState(0, -4, 0));
    expect(s.z).toBeLessThanOrEqual(-NET_CLEARANCE + 1e-9);
    expect(s.z).toBeCloseTo(-NET_CLEARANCE, 6);
  });

  it('slides along a wall instead of sticking to it', () => {
    // Pushing diagonally into the side wall should keep forward motion.
    const s = hold({ dirX: 1, dirZ: 1 }, 2, createMoveState(HALF_WIDTH - PLAYER_RADIUS - 0.05, -8, 0));
    expect(s.x).toBeCloseTo(HALF_WIDTH - PLAYER_RADIUS, 6);
    expect(s.z).toBeGreaterThan(-8);
  });

  it('builds mirrored bounds for the north side', () => {
    const north = playerBounds('north');
    expect(north.minZ).toBeCloseTo(NET_CLEARANCE, 9);
    expect(north.maxZ).toBeCloseTo(HALF_LENGTH - PLAYER_RADIUS, 9);
  });
});

describe('jump and landing', () => {
  it('leaves the ground when jump is pressed, and lands again', () => {
    let s = createMoveState(0, -5, 0);
    s = stepMovement(s, { dirX: 0, dirZ: 0, sprint: false, jump: true }, DT, P, south);
    expect(s.grounded).toBe(false);
    expect(s.y).toBeGreaterThan(0);

    let peak = 0;
    let touchedDown = false;
    for (let k = 0; k < 600 && !touchedDown; k++) {
      s = stepMovement(s, NO_JUMP, DT, P, south);
      peak = Math.max(peak, s.y);
      if (s.touchedDownThisStep) touchedDown = true;
    }
    expect(touchedDown).toBe(true);
    expect(s.grounded).toBe(true);
    expect(s.y).toBe(0);
    // Analytic apex for vy0 = 3 m/s is v²/(2g) ≈ 0.46 m. Allow discretization error.
    expect(peak).toBeCloseTo((P.jumpSpeed * P.jumpSpeed) / (2 * P.gravity), 1);
  });

  it('ignores jump while already airborne', () => {
    let s = createMoveState(0, -5, 0);
    s = stepMovement(s, { dirX: 0, dirZ: 0, sprint: false, jump: true }, DT, P, south);
    const vyBefore = s.vy;
    s = stepMovement(s, { dirX: 0, dirZ: 0, sprint: false, jump: true }, DT, P, south);
    expect(s.vy).toBeLessThan(vyBefore);
  });

  it('runs landing and then recovery timers after touchdown', () => {
    let s = createMoveState(0, -5, 0);
    s = stepMovement(s, { dirX: 0, dirZ: 0, sprint: false, jump: true }, DT, P, south);
    for (let k = 0; k < 600 && !s.touchedDownThisStep; k++) s = stepMovement(s, NO_JUMP, DT, P, south);
    expect(s.landTimer).toBeCloseTo(LANDING_TIME, 2);

    // The recovery timer starts exactly when the landing timer ends.
    while (s.landTimer > 0) s = stepMovement(s, NO_JUMP, DT, P, south);
    expect(s.landTimer).toBe(0);
    expect(s.recoveryTimer).toBeCloseTo(RECOVERY_TIME, 9);
  });
});

describe('stillness timer', () => {
  it('counts up only while the player is not moving and gets no input', () => {
    let s = hold({}, 1, createMoveState(0, -5, 0));
    expect(s.stillTime).toBeCloseTo(1, 1);
    s = hold({ dirZ: 1 }, 0.1, s);
    expect(s.stillTime).toBe(0);
  });
});

const NO_JUMP: MoveInput = NO_INPUT;
