import { describe, expect, it } from 'vitest';
import {
  HIP_NOMINAL,
  LEG_LOWER,
  LEG_UPPER,
  advancePhase,
  gaitFoot,
  hipHeightForStride,
  legForward,
  solveLeg,
  wrapPhase,
} from '../../src/game/players/gait';
import {
  ANIM_LABEL,
  POSE_TARGETS,
  SPEED_THRESHOLDS,
  blendPose,
  computeRigAngles,
  selectAnimState,
  type AnimState,
} from '../../src/game/players/animation';
import { createMoveState, type MoveState } from '../../src/game/players/movement';

describe('two-bone leg IK', () => {
  it('reproduces the requested ankle position through forward kinematics', () => {
    const cases = [
      { z: 0, y: 0 },
      { z: 0.2, y: 0 },
      { z: -0.25, y: 0 },
      { z: 0.1, y: 0.12 },
      { z: -0.05, y: 0.3 },
    ];
    for (const target of cases) {
      const hipY = 0.8;
      const angles = solveLeg(target, hipY);
      const fk = legForward(angles);
      expect(fk.ankle.z).toBeCloseTo(target.z, 6);
      expect(fk.ankle.y + hipY).toBeCloseTo(target.y, 6);
    }
  });

  it('keeps the knee bend non-negative and below a full fold', () => {
    const a = solveLeg({ z: 0.1, y: 0 }, 0.85);
    expect(a.knee).toBeGreaterThanOrEqual(0);
    expect(a.knee).toBeLessThan(Math.PI);
  });

  it('straightens the leg when the ankle is at full reach', () => {
    // Knee flexion grows with the square root of the gap to full extension, so a
    // 1e-6 m gap gives roughly 0.003 rad. That sensitivity is real, not numerical noise.
    const a = solveLeg({ z: 0, y: 0 }, LEG_UPPER + LEG_LOWER - 1e-6);
    expect(a.knee).toBeLessThan(0.01);
    expect(Math.abs(a.thigh)).toBeLessThan(0.05);
  });

  it('clamps unreachable targets to a finite pose', () => {
    const a = solveLeg({ z: 5, y: 0 }, 0.9);
    expect(Number.isFinite(a.thigh)).toBe(true);
    expect(Number.isFinite(a.knee)).toBe(true);
  });
});

describe('gait cycle', () => {
  it('places the stance foot at the front at phase 0 and at the back at phase π', () => {
    expect(gaitFoot(0, 0.6, 0.08).z).toBeCloseTo(0.3, 9);
    expect(gaitFoot(Math.PI - 1e-9, 0.6, 0.08).z).toBeCloseTo(-0.3, 6);
  });

  it('keeps the foot on the ground during stance and lifts it during swing', () => {
    expect(gaitFoot(Math.PI * 0.5, 0.6, 0.08).y).toBe(0);
    expect(gaitFoot(Math.PI * 1.5, 0.6, 0.08).y).toBeGreaterThan(0.07);
    expect(gaitFoot(Math.PI * 1.5, 0.6, 0.08).y).toBeLessThanOrEqual(0.08 + 1e-9);
  });

  it('keeps the stance foot planted when phase advances with distance', () => {
    // Body moves at a steady speed. The stance foot's world z must not change.
    const stride = 0.8;
    const speed = 3.5;
    const dt = 1 / 120;
    let phase = 0.3;
    let prevWorldZ: number | null = null;
    let prevInStance = false;
    let maxSlide = 0;
    let stanceSamples = 0;
    let bodyZ = 0;
    for (let k = 0; k < 600; k++) {
      const ds = speed * dt;
      bodyZ += ds;
      phase = advancePhase(phase, ds, stride);
      const foot = gaitFoot(phase, stride, 0.1);
      const p = wrapPhase(phase);
      const inStance = p < Math.PI - 0.05 && p > 0.05 && foot.y === 0;
      const worldZ = bodyZ + foot.z;
      // Compare only consecutive samples that are both in stance, so a swing-to-stance
      // transition is not counted as sliding.
      if (prevWorldZ !== null && inStance && prevInStance) {
        maxSlide = Math.max(maxSlide, Math.abs(worldZ - prevWorldZ));
        stanceSamples++;
      }
      prevWorldZ = worldZ;
      prevInStance = inStance;
    }
    expect(stanceSamples).toBeGreaterThan(50);
    expect(maxSlide).toBeLessThan(1e-9);
  });

  it('holds the phase when standing still', () => {
    // A stride below 5 cm means the body is effectively static: no gait advance.
    expect(advancePhase(1.2, 0.5, 0.01)).toBe(1.2);
  });

  it('lowers the hips as the stride widens, so the feet stay in reach', () => {
    // With no stride the hips sit at the nominal height exactly.
    expect(hipHeightForStride(0, 0)).toBeCloseTo(HIP_NOMINAL, 9);
    expect(hipHeightForStride(1.0, 0)).toBeLessThan(hipHeightForStride(0.3, 0));
    expect(hipHeightForStride(1.0, 0.1)).toBeLessThan(hipHeightForStride(1.0, 0));
  });
});

describe('animation state selection', () => {
  const grounded = (over: Partial<MoveState> = {}): MoveState => ({
    ...createMoveState(0, -5, 0),
    ...over,
  });

  it('is airborne when not grounded', () => {
    expect(selectAnimState('ready', grounded({ grounded: false }), false)).toBe('jump');
  });

  it('lands, then recovers, before anything else', () => {
    expect(selectAnimState('jump', grounded({ landTimer: 0.1 }), false)).toBe('landing');
    expect(selectAnimState('landing', grounded({ recoveryTimer: 0.3 }), false)).toBe('recovery');
  });

  it('stands in ready stance when still, and goes idle after a pause', () => {
    expect(selectAnimState('ready', grounded({ stillTime: 0.2 }), false)).toBe('ready');
    expect(selectAnimState('ready', grounded({ stillTime: 2 }), false)).toBe('idle');
  });

  it('walks, runs and sprints by speed', () => {
    expect(selectAnimState('ready', grounded({ vz: 1 }), false)).toBe('walking');
    expect(selectAnimState('walking', grounded({ vz: 3 }), false)).toBe('running');
    expect(selectAnimState('running', grounded({ vz: 5 }), true)).toBe('sprinting');
  });

  it('does not sprint without the sprint input, even at high speed', () => {
    expect(selectAnimState('running', grounded({ vz: 5 }), false)).toBe('running');
  });

  it('uses hysteresis: a running player stays running just below the entry speed', () => {
    const justBelowEntry = (SPEED_THRESHOLDS.runEnter + SPEED_THRESHOLDS.runLeave) / 2;
    expect(selectAnimState('running', grounded({ vz: justBelowEntry }), false)).toBe('running');
    expect(selectAnimState('walking', grounded({ vz: justBelowEntry }), false)).toBe('walking');
  });

  it('uses hysteresis for sprint too', () => {
    const between = (SPEED_THRESHOLDS.sprintEnter + SPEED_THRESHOLDS.sprintLeave) / 2;
    expect(selectAnimState('sprinting', grounded({ vz: between }), false)).toBe('sprinting');
    expect(selectAnimState('running', grounded({ vz: between }), false)).toBe('running');
  });

  it('has a readable Spanish label for every state', () => {
    const states: AnimState[] = ['idle', 'ready', 'walking', 'running', 'sprinting', 'jump', 'landing', 'recovery'];
    for (const st of states) expect(ANIM_LABEL[st].length).toBeGreaterThan(0);
  });
});

describe('pose blending and joint angles', () => {
  it('moves toward the target without overshooting', () => {
    let pose = POSE_TARGETS.ready;
    const target = POSE_TARGETS.sprinting;
    let prev = pose.stride;
    for (let k = 0; k < 120; k++) {
      pose = blendPose(pose, target, 1 / 60);
      expect(pose.stride).toBeGreaterThanOrEqual(prev - 1e-12);
      expect(pose.stride).toBeLessThanOrEqual(target.stride + 1e-9);
      prev = pose.stride;
    }
    expect(pose.stride).toBeCloseTo(target.stride, 2);
  });

  it('produces finite angles for every state and phase', () => {
    const states: AnimState[] = ['idle', 'ready', 'walking', 'running', 'sprinting', 'jump', 'landing', 'recovery'];
    for (const st of states) {
      for (let phase = 0; phase < 2 * Math.PI; phase += 0.4) {
        const a = computeRigAngles(POSE_TARGETS[st], phase, 1.3);
        for (const v of [a.bodyY, a.lean, a.armFree, a.armRacket, a.elbowRacket, a.legL.thigh, a.legL.knee, a.legR.thigh, a.legR.knee]) {
          expect(Number.isFinite(v)).toBe(true);
        }
        expect(a.bodyY).toBeGreaterThan(0.4);
      }
    }
  });

  it('puts the two legs half a cycle apart', () => {
    const a = computeRigAngles(POSE_TARGETS.running, 0.5, 0);
    const b = computeRigAngles(POSE_TARGETS.running, 0.5 + Math.PI, 0);
    expect(a.legL.thigh).toBeCloseTo(b.legR.thigh, 9);
    expect(a.legR.thigh).toBeCloseTo(b.legL.thigh, 9);
  });
});
