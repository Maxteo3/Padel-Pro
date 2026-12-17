import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { resolveRacketImpact, type ImpactInput } from '../../src/game/shots/impact';
import { closestApproach, ShotController } from '../../src/game/shots/contactDetection';
import { classifyTiming, sweetFactor, strokeKey, TIMING_THRESHOLDS } from '../../src/game/shots/timing';
import { SHOT_PROFILES, SHOT_TYPES } from '../../src/game/shots/shotProfiles';
import { DEFAULT_BALL_PARAMS } from '../../src/game/physics/ballParams';
import type { Vec3 } from '../../src/game/physics/vec3';

const R = DEFAULT_BALL_PARAMS.radius;
const K = DEFAULT_BALL_PARAMS.inertiaFactor;
const ZERO: Vec3 = { x: 0, y: 0, z: 0 };
/** RNG that gives zero direction error: each Gaussian sample sums to 0. */
const NO_NOISE = () => 0.5;

function base(over: Partial<ImpactInput> = {}): ImpactInput {
  return {
    ballPos: { x: 0, y: 1, z: 0.3 },
    ballVel: { x: 0, y: 0, z: -10 },
    ballOmega: ZERO,
    ballRadius: R,
    inertiaFactor: K,
    headPos: { x: 0, y: 1, z: 0 },
    faceNormal: { x: 0, y: 0, z: 1 },
    headVel: ZERO,
    racketRestitution: 0.85,
    shotPower: 1,
    shotBrush: 0,
    timing: 'perfect',
    sweet: 1,
    rng: NO_NOISE,
    ...over,
  };
}

describe('racket impact: direction and speed', () => {
  it('rebounds a still racket at e × incoming speed along the face normal', () => {
    const r = resolveRacketImpact(base())!;
    expect(r).not.toBeNull();
    expect(r.vel.z).toBeCloseTo(0.85 * 10, 6);
    expect(Math.abs(r.vel.x)).toBeLessThan(1e-9);
    expect(r.outgoingSpeed).toBeCloseTo(8.5, 6);
  });

  it('adds the racket speed on top of the rebound', () => {
    // Racket moving at 10 m/s toward the ball: the rebound is 10 + e × 20 = 27 m/s.
    const r = resolveRacketImpact(base({ ballVel: ZERO, headVel: { x: 0, y: 0, z: 10 } }))!;
    expect(r.vel.z).toBeCloseTo(10 + 0.85 * 10, 6);
  });

  it('returns no impact when the ball is moving away from the face', () => {
    expect(resolveRacketImpact(base({ ballVel: { x: 0, y: 0, z: 10 } }))).toBeNull();
  });

  it('flips the normal toward the ball when the face is given the wrong way round', () => {
    const r = resolveRacketImpact(base({ faceNormal: { x: 0, y: 0, z: -1 } }))!;
    expect(r.vel.z).toBeGreaterThan(0);
  });

  it('a lob face pointing up lifts the ball', () => {
    const pitch = SHOT_PROFILES.lob.facePitch;
    const n = { x: 0, y: Math.sin(pitch), z: Math.cos(pitch) };
    const r = resolveRacketImpact(base({ faceNormal: n, ballVel: { x: 0, y: 0, z: -6 } }))!;
    expect(r.vel.y).toBeGreaterThan(1);
  });

  it('a smash face pointing down drives the ball down', () => {
    const pitch = SHOT_PROFILES.smash.facePitch;
    const n = { x: 0, y: Math.sin(pitch), z: Math.cos(pitch) };
    const r = resolveRacketImpact(base({ faceNormal: n, ballVel: { x: 0, y: 0, z: -6 } }))!;
    expect(r.vel.y).toBeLessThan(-1);
  });

  it('power scales the outgoing speed', () => {
    const soft = resolveRacketImpact(base({ shotPower: 0.5 }))!;
    const hard = resolveRacketImpact(base({ shotPower: 1.5 }))!;
    expect(hard.outgoingSpeed).toBeCloseTo(soft.outgoingSpeed * 3, 6);
  });
});

describe('racket impact: spin, timing and sweet spot', () => {
  it('upward brushing on a ball leaving along +z gives topspin (ω.x > 0)', () => {
    const r = resolveRacketImpact(base({ shotBrush: 3 }))!;
    expect(r.omega.x).toBeGreaterThan(0);
    expect(r.spinRpm).toBeGreaterThan(0);
  });

  it('downward brushing gives backspin (ω.x < 0)', () => {
    const r = resolveRacketImpact(base({ shotBrush: -3 }))!;
    expect(r.omega.x).toBeLessThan(0);
  });

  it('no brushing and a still face leave no spin', () => {
    const r = resolveRacketImpact(base({ shotBrush: 0 }))!;
    expect(Math.hypot(r.omega.x, r.omega.y, r.omega.z)).toBeLessThan(1e-9);
  });

  it('late, early and mishit contacts all send the ball slower than a perfect one', () => {
    const perfect = resolveRacketImpact(base({ timing: 'perfect' }))!.outgoingSpeed;
    for (const t of ['good', 'late', 'early', 'mishit'] as const) {
      const r = resolveRacketImpact(base({ timing: t }))!;
      expect(r.outgoingSpeed).toBeLessThan(perfect);
    }
  });

  it('an off-centre contact (low sweet factor) sends the ball slower', () => {
    const centre = resolveRacketImpact(base({ sweet: 1 }))!.outgoingSpeed;
    const edge = resolveRacketImpact(base({ sweet: 0.2 }))!.outgoingSpeed;
    expect(edge).toBeLessThan(centre);
  });

  it('is deterministic for a fixed random source', () => {
    let seed = 7;
    const rng = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const a = resolveRacketImpact(base({ timing: 'late', rng }))!;
    seed = 7;
    const b = resolveRacketImpact(base({ timing: 'late', rng }))!;
    expect(a.vel).toEqual(b.vel);
  });

  it('direction error stays small for a perfect contact', () => {
    let seed = 11;
    const rng = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let k = 0; k < 200; k++) {
      const r = resolveRacketImpact(base({ rng }))!;
      const angle = Math.acos(Math.min(1, Math.max(-1, r.normal.z)));
      // Perfect error is 0.01 rad per axis. Allow 6 sigma.
      expect(angle).toBeLessThan(0.01 * 6 * Math.SQRT2);
    }
  });
});

describe('contact detection', () => {
  it('finds a ball that crosses the racket between two samples', () => {
    const app = closestApproach(
      { x: 0, y: 1, z: -0.5 },
      { x: 0, y: 1, z: 0.5 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: 1, z: 0 },
    );
    expect(app.dist).toBeLessThan(1e-9);
    expect(app.s).toBeCloseTo(0.5, 6);
  });

  it('reports a large distance for a ball passing well to the side', () => {
    const app = closestApproach(
      { x: 0.5, y: 1, z: -0.5 },
      { x: 0.5, y: 1, z: 0.5 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: 1, z: 0 },
    );
    expect(app.dist).toBeCloseTo(0.5, 6);
  });

  it('accounts for the racket moving toward the ball', () => {
    // Ball still at z = 0.3. The head moves from z = −0.2 to z = +0.2 and passes it.
    const app = closestApproach(
      { x: 0, y: 1, z: 0.3 },
      { x: 0, y: 1, z: 0.3 },
      { x: 0, y: 1, z: -0.2 },
      { x: 0, y: 1, z: 0.2 },
    );
    expect(app.dist).toBeLessThan(0.1 + 1e-9);
    expect(app.s).toBeGreaterThan(0.2);
  });
});

describe('shot controller', () => {
  it('starts one shot at a time', () => {
    const c = new ShotController();
    expect(c.press('forehand')).toBe(true);
    expect(c.press('lob')).toBe(false);
    expect(c.shot).toBe('forehand');
  });

  it('finishes as a miss when nothing is hit', () => {
    const c = new ShotController();
    c.press('forehand');
    let record = null;
    for (let t = 0; t < 2 && record === null; t += 1 / 60) record = c.advance(1 / 60);
    expect(record).toMatchObject({ shot: 'forehand', outcome: 'miss' });
    expect(c.active).toBe(false);
  });

  it('accepts a contact only inside the timing window and within reach', () => {
    const c = new ShotController();
    c.press('forehand');
    const p = SHOT_PROFILES.forehand;
    expect(c.evaluate(p.contactTime + p.window + 0.01, 0.05, 0.22)).toBeNull();
    expect(c.evaluate(p.contactTime, 0.3, 0.22)).toBeNull();
    const cand = c.evaluate(p.contactTime, 0.05, 0.22);
    expect(cand).not.toBeNull();
    expect(cand!.timing).toBe('perfect');
  });

  it('allows only one contact per swing', () => {
    const c = new ShotController();
    c.press('forehand');
    const p = SHOT_PROFILES.forehand;
    const cand = c.evaluate(p.contactTime, 0.05, 0.22)!;
    c.commit(cand);
    expect(c.evaluate(p.contactTime, 0.05, 0.22)).toBeNull();
    let record = null;
    for (let t = 0; t < 2 && record === null; t += 1 / 60) record = c.advance(1 / 60);
    expect(record).toMatchObject({ outcome: 'hit', timing: 'perfect' });
  });
});

describe('timing and sweet spot', () => {
  it('classifies timing by the thresholds', () => {
    expect(classifyTiming(0, 1)).toBe('perfect');
    expect(classifyTiming(TIMING_THRESHOLDS.perfect * 0.9, 1)).toBe('perfect');
    expect(classifyTiming(TIMING_THRESHOLDS.good * 0.9, 1)).toBe('good');
    expect(classifyTiming(0.1, 1)).toBe('late');
    expect(classifyTiming(-0.1, 1)).toBe('early');
  });

  it('marks a contact with a low sweet factor as a mishit whatever the timing', () => {
    expect(classifyTiming(0, 0.1)).toBe('mishit');
  });

  it('sweet factor is 1 at the centre and 0 at the rim', () => {
    expect(sweetFactor(0)).toBe(1);
    expect(sweetFactor(0.15)).toBe(0);
    expect(sweetFactor(0.075)).toBeCloseTo(0.5, 9);
  });

  it('stroke keys hit the prep, contact and follow poses at their times', () => {
    for (const type of SHOT_TYPES) {
      const p = SHOT_PROFILES[type];
      expect(strokeKey(p, 0)).toEqual(p.prep);
      expect(strokeKey(p, p.contactTime).arm).toBeCloseTo(p.contact.arm, 9);
      expect(strokeKey(p, p.duration).arm).toBeCloseTo(p.follow.arm, 9);
    }
  });
});

describe('shot profiles', () => {
  it('every profile has a sensible timeline and parameters', () => {
    for (const type of SHOT_TYPES) {
      const p = SHOT_PROFILES[type];
      expect(p.contactTime).toBeGreaterThan(0);
      expect(p.contactTime).toBeLessThan(p.duration);
      expect(p.window).toBeLessThan(p.contactTime);
      expect(p.power).toBeGreaterThan(0);
      expect(Math.abs(p.facePitch)).toBeLessThan(1.6);
    }
  });

  it('volleys are quicker than groundstrokes', () => {
    expect(SHOT_PROFILES.forehandVolley.duration).toBeLessThan(SHOT_PROFILES.forehand.duration);
  });

  it('smash has the most power and the most downward face', () => {
    const max = Math.max(...SHOT_TYPES.map((t) => SHOT_PROFILES[t].power));
    expect(SHOT_PROFILES.smash.power).toBe(max);
    expect(SHOT_PROFILES.smash.facePitch).toBeLessThan(0);
  });
});

describe('wrist convention', () => {
  it('the wrist setting puts the face normal at the shot facePitch', () => {
    // Mirror the rig: shoulder rotation.x = −arm, elbow rotation.x = −elbow, wrist rotation.x = wrist.
    // The face normal is +z in racket space. Its pitch should match the shot profile.
    for (const type of SHOT_TYPES) {
      const p = SHOT_PROFILES[type];
      const key = p.contact;
      const wrist = key.arm + key.elbow - p.facePitch;
      const normal = new THREE.Vector3(0, 0, 1);
      normal.applyAxisAngle(new THREE.Vector3(1, 0, 0), -key.arm + 0);
      normal.applyAxisAngle(new THREE.Vector3(1, 0, 0), -key.elbow);
      normal.applyAxisAngle(new THREE.Vector3(1, 0, 0), wrist);
      const pitch = Math.atan2(normal.y, normal.z);
      expect(pitch).toBeCloseTo(p.facePitch, 6);
    }
  });
});
