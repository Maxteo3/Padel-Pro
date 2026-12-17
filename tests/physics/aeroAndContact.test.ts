import { describe, expect, it } from 'vitest';
import { dragAcceleration, magnusAcceleration, spinParameter, liftCoefficient, crossSection } from '../../src/game/physics/aero';
import { resolveSphereContact, type BallBody } from '../../src/game/physics/contact';
import { DEFAULT_BALL_PARAMS, combineMaterial } from '../../src/game/physics/ballParams';
import { dot, length, type Vec3 } from '../../src/game/physics/vec3';

const P = DEFAULT_BALL_PARAMS;
const up: Vec3 = { x: 0, y: 1, z: 0 };

function body(over: Partial<BallBody>): BallBody {
  return {
    pos: { x: 0, y: P.radius, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    omega: { x: 0, y: 0, z: 0 },
    ...over,
  };
}

describe('aerodynamics', () => {
  it('drag opposes the velocity and matches ½ρCdA v²/m', () => {
    const v = { x: 0, y: 0, z: 20 };
    const a = dragAcceleration(v, P);
    expect(a.x).toBeCloseTo(0, 12);
    expect(a.z).toBeLessThan(0);
    const expected = (0.5 * P.airDensity * P.dragCoefficient * crossSection(P.radius) * 400) / P.mass;
    expect(-a.z).toBeCloseTo(expected, 9);
  });

  it('drag is zero at rest', () => {
    expect(length(dragAcceleration({ x: 0, y: 0, z: 0 }, P))).toBe(0);
  });

  it('spin parameter is R|ω|/|v|', () => {
    expect(spinParameter({ x: 200, y: 0, z: 0 }, { x: 0, y: 0, z: 10 }, P.radius)).toBeCloseTo((P.radius * 200) / 10, 12);
  });

  it('lift coefficient is linear in S and clamped', () => {
    expect(liftCoefficient(0.1, P)).toBeCloseTo(P.magnusLiftSlope * 0.1, 12);
    expect(liftCoefficient(1000, P)).toBe(P.magnusLiftMax);
  });

  it('Magnus acceleration is perpendicular to the velocity', () => {
    const v = { x: 3, y: 0.5, z: 12 };
    const a = magnusAcceleration(v, { x: 150, y: 80, z: -40 }, P);
    expect(Math.abs(dot(a, v)) / (length(a) * length(v))).toBeLessThan(1e-9);
  });

  it('Magnus acceleration is zero without spin', () => {
    expect(length(magnusAcceleration({ x: 0, y: 0, z: 15 }, { x: 0, y: 0, z: 0 }, P))).toBe(0);
  });

  it('topspin produces a downward Magnus force when the ball moves along +z', () => {
    const a = magnusAcceleration({ x: 0, y: 0, z: 15 }, { x: 200, y: 0, z: 0 }, P);
    expect(a.y).toBeLessThan(0);
    expect(Math.abs(a.x)).toBeLessThan(1e-9);
  });
});

describe('sphere contact impulse', () => {
  it('a vertical impact rebounds with e × approach speed, and no tangential change', () => {
    const b = body({ vel: { x: 0, y: -5, z: 0 } });
    const mat = { restitution: 0.6, friction: 0.5 };
    const res = resolveSphereContact(b, up, 0, mat, P);
    expect(res).not.toBeNull();
    expect(b.vel.y).toBeCloseTo(3, 9);
    expect(res!.approachSpeed).toBeCloseTo(5, 9);
    expect(res!.reboundSpeed).toBeCloseTo(3, 9);
    expect(res!.sliding).toBe(false);
    expect(b.vel.x).toBeCloseTo(0, 12);
    expect(b.omega.x).toBeCloseTo(0, 12);
  });

  it('applies zero restitution below the resting speed threshold', () => {
    const b = body({ vel: { x: 0, y: -0.1, z: 0 } });
    resolveSphereContact(b, up, 0, { restitution: 0.9, friction: 0.5 }, P);
    expect(b.vel.y).toBeCloseTo(0, 12);
  });

  it('returns null and changes nothing when the ball is already separating', () => {
    const b = body({ vel: { x: 0, y: 2, z: 0 } });
    const res = resolveSphereContact(b, up, 0.001, { restitution: 0.6, friction: 0.5 }, P);
    expect(res).toBeNull();
    expect(b.vel.y).toBe(2);
  });

  it('pushes the centre out by the penetration depth', () => {
    const b = body({ pos: { x: 0, y: P.radius - 0.002, z: 0 }, vel: { x: 0, y: 0, z: 0 } });
    resolveSphereContact(b, up, 0.002, { restitution: 0.6, friction: 0.5 }, P);
    expect(b.pos.y).toBeCloseTo(P.radius, 12);
  });

  it('sticks when friction is large enough, bringing the contact point to rest', () => {
    // Pure rolling is reached in one impact when μ is high and slip is small.
    const b = body({ vel: { x: 0.02, y: -1, z: 0 } });
    const res = resolveSphereContact(b, up, 0, { restitution: 0, friction: 2 }, P);
    expect(res!.sliding).toBe(false);
    // Contact-point velocity after the impulse: v + ω × r with r = -R·ŷ.
    const r = { x: 0, y: -P.radius, z: 0 };
    const vc = {
      x: b.vel.x + (b.omega.y * r.z - b.omega.z * r.y),
      y: 0,
      z: b.vel.z + (b.omega.z * r.x - b.omega.x * r.z),
    };
    expect(Math.abs(vc.x)).toBeLessThan(1e-9);
  });

  it('slides and clamps friction to μ·j_n when slip is large', () => {
    const b = body({ vel: { x: 10, y: -1, z: 0 } });
    const mat = { restitution: 0, friction: 0.3 };
    const res = resolveSphereContact(b, up, 0, mat, P);
    expect(res!.sliding).toBe(true);
    // Impulse along the normal is m·(1+0)·1 = m. Friction impulse is at most μ·m, so Δv_x ≤ μ.
    expect(Math.abs(b.vel.x - 10)).toBeLessThanOrEqual(0.3 + 1e-9);
  });

  it('combines materials: average restitution, geometric-mean friction', () => {
    const c = combineMaterial(P, { restitution: 0.9, friction: 0.2 });
    expect(c.restitution).toBeCloseTo((P.restitution + 0.9) / 2, 12);
    expect(c.friction).toBeCloseTo(Math.sqrt(P.friction * 0.2), 12);
  });
});
