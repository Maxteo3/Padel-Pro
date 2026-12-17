import { type Vec3, ZERO, cross, length, normalize, scale } from './vec3';
import type { BallPhysicsParams } from './ballParams';

/** Cross-sectional area of the ball: π r². */
export const crossSection = (radius: number): number => Math.PI * radius * radius;

/**
 * Quadratic drag acceleration: a = -½ ρ Cd A |v| v / m.
 * Always opposes the velocity.
 */
export function dragAcceleration(v: Vec3, p: BallPhysicsParams): Vec3 {
  const speed = length(v);
  if (speed < 1e-9 || p.dragCoefficient === 0) return ZERO;
  const k = (0.5 * p.airDensity * p.dragCoefficient * crossSection(p.radius)) / p.mass;
  return scale(v, -k * speed);
}

/**
 * Spin parameter S = R·|ω| / |v|, the dimensionless ratio of surface speed
 * due to spin to the ball's translational speed.
 */
export function spinParameter(omega: Vec3, v: Vec3, radius: number): number {
  const speed = length(v);
  if (speed < 1e-6) return 0;
  return (radius * length(omega)) / speed;
}

/** Lift coefficient from the spin parameter, linear and clamped. */
export function liftCoefficient(S: number, p: BallPhysicsParams): number {
  return Math.min(p.magnusLiftSlope * S, p.magnusLiftMax);
}

/**
 * Magnus acceleration. The force is perpendicular to the velocity, in the
 * direction of ω × v, with magnitude ½ ρ A C_L |v|².
 *
 * Sign check: topspin (ω pointing along +x while the ball moves along +z)
 * gives ω × v pointing along -y, so the ball dips.
 */
export function magnusAcceleration(v: Vec3, omega: Vec3, p: BallPhysicsParams): Vec3 {
  const speed = length(v);
  const spin = length(omega);
  if (speed < 1e-6 || spin < 1e-9) return ZERO;
  const direction = normalize(cross(omega, v));
  const S = spinParameter(omega, v, p.radius);
  const CL = liftCoefficient(S, p);
  const k = (0.5 * p.airDensity * crossSection(p.radius) * CL * speed * speed) / p.mass;
  return scale(direction, k);
}
