import { type Vec3, add, cross, dot, length, scale, sub } from './vec3';
import type { BallPhysicsParams, SurfaceMaterial } from './ballParams';

/** Mutable rigid-body state of the ball. */
export interface BallBody {
  pos: Vec3;
  vel: Vec3;
  /** Angular velocity in rad/s, world frame. */
  omega: Vec3;
}

/** What happened in one contact resolution. Used for events and debugging. */
export interface ContactResult {
  /** Contact point on the surface. */
  point: Vec3;
  /** Unit normal pointing from the surface into free space, toward the ball. */
  normal: Vec3;
  /** Normal approach speed before impact, positive m/s. */
  approachSpeed: number;
  /** Normal separation speed after impact, positive m/s. */
  reboundSpeed: number;
  /** True when the contact is slipping (kinetic friction), false when it grips. */
  sliding: boolean;
  /** Tangential slip speed at the contact point before friction, m/s. */
  slipSpeed: number;
}

/**
 * Resolves one sphere-vs-static-surface contact.
 *
 * Position: the ball is pushed out along `normal` by `depth`.
 *
 * Normal impulse: v_n' = -e·v_n, where e is the material restitution unless the
 * approach speed is below `restingSpeed`.
 *
 * Friction: the contact point velocity is v_c = v + ω × r with r = -R·n. The
 * tangential part is opposed by an impulse that stops the slip in one step if
 * the friction cone allows it. Otherwise the friction is clamped to μ·j_n
 * (sliding). The effective mass for a hollow sphere on a surface is
 * k_t = (1 + 1/β)/m, with β = inertiaFactor.
 *
 * Returns null when the ball is already separating, so no impulse is applied.
 */
export function resolveSphereContact(
  body: BallBody,
  normal: Vec3,
  depth: number,
  material: SurfaceMaterial,
  p: BallPhysicsParams,
): ContactResult | null {
  const n = normal;
  // Position correction, always applied so penetration does not accumulate.
  body.pos = add(body.pos, scale(n, depth));

  const R = p.radius;
  const m = p.mass;
  const I = p.inertiaFactor * m * R * R;
  const point = sub(body.pos, scale(n, R));

  const vnBefore = dot(body.vel, n);
  if (vnBefore >= 0) return null;

  const approachSpeed = -vnBefore;
  const e = approachSpeed < p.restingSpeed ? 0 : material.restitution;
  const vnAfter = -e * vnBefore;
  // Impulse magnitude along the normal, positive. Used as the friction cone base.
  const jn = m * (vnAfter - vnBefore);
  body.vel = add(body.vel, scale(n, vnAfter - vnBefore));

  // Contact point relative to the centre. For a sphere this is always along -n.
  const r = scale(n, -R);
  const vc = add(body.vel, cross(body.omega, r));
  const vt = sub(vc, scale(n, dot(vc, n)));
  const slipSpeed = length(vt);

  let sliding = false;
  if (slipSpeed > 1e-12 && jn > 0) {
    const kt = (1 + 1 / p.inertiaFactor) / m;
    let P = slipSpeed / kt;
    const maxP = material.friction * jn;
    if (P > maxP) {
      P = maxP;
      sliding = true;
    }
    const Pvec = scale(vt, -P / slipSpeed);
    body.vel = add(body.vel, scale(Pvec, 1 / m));
    body.omega = add(body.omega, scale(cross(r, Pvec), 1 / I));
  }

  return {
    point,
    normal: n,
    approachSpeed,
    reboundSpeed: vnAfter,
    sliding,
    slipSpeed,
  };
}
