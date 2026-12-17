import {
  gaitFoot,
  hipHeightForStride,
  solveLeg,
  type LegAngles,
} from './gait';
import { IDLE_AFTER, type MoveState } from './movement';

/**
 * Animation states for a locomotion player. Shots (forehand, volley, smash, and
 * so on) come in Stage 4 and are not part of this set.
 */
export type AnimState = 'idle' | 'ready' | 'walking' | 'running' | 'sprinting' | 'jump' | 'landing' | 'recovery';

export const ANIM_LABEL: Record<AnimState, string> = {
  idle: 'quieto',
  ready: 'posición lista',
  walking: 'caminando',
  running: 'corriendo',
  sprinting: 'sprint',
  jump: 'salto',
  landing: 'aterrizaje',
  recovery: 'recuperación',
};

/** Continuous pose parameters that the state machine targets. Blended, never snapped. */
export interface PoseParams {
  /** Hip lowering, m. */
  crouch: number;
  /** Torso forward lean, rad. */
  lean: number;
  /** Arm swing amplitude for the non-racket arm, rad. */
  armSwing: number;
  /** Racket arm forward angle, rad. */
  racketRaise: number;
  /** Stride length of the gait, m. Zero or small means a static stance. */
  stride: number;
  /** Foot lift in swing, m. */
  lift: number;
  /** Feet raised toward the body, for jumps, m. */
  tuck: number;
}

export const POSE_TARGETS: Record<AnimState, PoseParams> = {
  idle: { crouch: 0, lean: 0.02, armSwing: 0.05, racketRaise: 0.25, stride: 0.3, lift: 0, tuck: 0 },
  ready: { crouch: 0.14, lean: 0.2, armSwing: 0.1, racketRaise: 1.15, stride: 0.3, lift: 0, tuck: 0 },
  walking: { crouch: 0.03, lean: 0.06, armSwing: 0.4, racketRaise: 0.9, stride: 0.55, lift: 0.06, tuck: 0 },
  running: { crouch: 0.08, lean: 0.14, armSwing: 0.65, racketRaise: 0.95, stride: 0.85, lift: 0.1, tuck: 0 },
  sprinting: { crouch: 0.1, lean: 0.22, armSwing: 0.85, racketRaise: 0.9, stride: 1.0, lift: 0.13, tuck: 0 },
  jump: { crouch: 0.24, lean: 0.12, armSwing: 0.3, racketRaise: 1.3, stride: 0.2, lift: 0, tuck: 0.22 },
  landing: { crouch: 0.3, lean: 0.28, armSwing: 0.1, racketRaise: 1.0, stride: 0.3, lift: 0, tuck: 0 },
  recovery: { crouch: 0.16, lean: 0.2, armSwing: 0.1, racketRaise: 1.1, stride: 0.3, lift: 0, tuck: 0 },
};

/** Speed thresholds in m/s. Each state is entered above one value and left below a lower one, so the state does not flicker at the boundary. */
export const SPEED_THRESHOLDS = {
  walkMin: 0.25,
  runEnter: 2.4,
  runLeave: 2.0,
  sprintEnter: 4.2,
  sprintLeave: 3.8,
} as const;

const MOVING_THRESHOLD = 0.25;

/**
 * Chooses the animation state from the movement state and the previous state.
 * Priority: airborne, then landing, then recovery, then locomotion, then stationary.
 */
export function selectAnimState(prev: AnimState, s: MoveState, sprintHeld: boolean): AnimState {
  if (!s.grounded) return 'jump';
  if (s.landTimer > 0) return 'landing';
  if (s.recoveryTimer > 0) return 'recovery';

  const speed = Math.hypot(s.vx, s.vz);
  if (speed > MOVING_THRESHOLD) {
    const wasSprint = prev === 'sprinting';
    const wasRun = prev === 'running' || wasSprint;
    if ((sprintHeld && speed > SPEED_THRESHOLDS.sprintEnter) || (wasSprint && speed > SPEED_THRESHOLDS.sprintLeave)) {
      return 'sprinting';
    }
    if (speed > SPEED_THRESHOLDS.runEnter || (wasRun && speed > SPEED_THRESHOLDS.runLeave)) {
      return 'running';
    }
    return 'walking';
  }

  return s.stillTime >= IDLE_AFTER ? 'idle' : 'ready';
}

/**
 * Exponential smoothing toward the target pose. `rate` is 1/s; about 9 means the
 * transition settles in roughly a quarter of a second.
 */
export function blendPose(current: PoseParams, target: PoseParams, dt: number, rate = 9): PoseParams {
  const k = 1 - Math.exp(-rate * dt);
  return {
    crouch: current.crouch + (target.crouch - current.crouch) * k,
    lean: current.lean + (target.lean - current.lean) * k,
    armSwing: current.armSwing + (target.armSwing - current.armSwing) * k,
    racketRaise: current.racketRaise + (target.racketRaise - current.racketRaise) * k,
    stride: current.stride + (target.stride - current.stride) * k,
    lift: current.lift + (target.lift - current.lift) * k,
    tuck: current.tuck + (target.tuck - current.tuck) * k,
  };
}

/** Joint angles for one character, ready to apply to the rig. */
export interface RigAngles {
  /** Hip height above the ground, m. */
  bodyY: number;
  lean: number;
  /** Non-racket arm, forward angle, rad. */
  armFree: number;
  /** Racket arm, forward angle, rad. */
  armRacket: number;
  elbowRacket: number;
  /** Wrist angle of the racket, rad. Zero at rest. Set during shots to aim the face. */
  wrist: number;
  legL: LegAngles;
  legR: LegAngles;
  /** Breathing scale for the chest, around 1. */
  breath: number;
}

/**
 * Converts pose parameters and gait phase into joint angles.
 * Left and right legs are half a cycle apart. The non-racket arm swings opposite the
 * left leg, and the racket arm stays raised with a small follow-through.
 */
export function computeRigAngles(pose: PoseParams, phase: number, time: number): RigAngles {
  const bodyY = hipHeightForStride(pose.stride, pose.crouch);
  const footL = gaitFoot(phase, pose.stride, pose.lift, pose.tuck);
  const footR = gaitFoot(phase + Math.PI, pose.stride, pose.lift, pose.tuck);

  return {
    bodyY,
    lean: pose.lean,
    armFree: pose.armSwing * Math.sin(phase + Math.PI),
    armRacket: pose.racketRaise + pose.armSwing * 0.25 * Math.sin(phase),
    elbowRacket: 0.3 + 0.6 * Math.min(1, pose.racketRaise),
    wrist: 0,
    legL: solveLeg(footL, bodyY),
    legR: solveLeg(footR, bodyY),
    breath: 1 + 0.012 * Math.sin(time * 2 * Math.PI * 0.3),
  };
}
