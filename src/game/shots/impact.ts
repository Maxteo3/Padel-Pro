import { type Vec3, add, cross, dot, length, normalize, scale, sub, vec3 } from '../physics/vec3';
import type { TimingClass } from './timing';
import { TIMING_EFFECT } from './timing';

/**
 * Racket–ball impact. The racket is treated as a moving surface with infinite mass.
 * The face normal and the head velocity come from the real rig geometry, so the
 * result depends on the actual racket pose, not on a scripted trajectory.
 *
 * Normal: v_out·n = v_racket·n + e·(v_racket·n − v_ball·n), so the racket's speed
 * adds to the rebound. The result is scaled by power, timing and sweet spot, then
 * perturbed by a direction error from the timing class.
 *
 * Tangential: the ball's tangential velocity moves toward the racket's tangential
 * velocity, plus brushing along the face's up direction. The change in tangential
 * velocity sets the spin, Δω = −(n × Δv_t) / (k·R), where k is the inertia factor.
 */

export interface ImpactInput {
  ballPos: Vec3;
  ballVel: Vec3;
  ballOmega: Vec3;
  ballRadius: number;
  inertiaFactor: number;
  /** Racket head centre at contact. */
  headPos: Vec3;
  /** Unit face normal of the racket, any orientation. The sign is fixed toward the ball. */
  faceNormal: Vec3;
  /** Racket head velocity at contact, m/s. */
  headVel: Vec3;
  /** Coefficient of restitution of the racket face. */
  racketRestitution: number;
  /** Shot power multiplier and brushing from the shot profile. */
  shotPower: number;
  shotBrush: number;
  timing: TimingClass;
  /** Sweet-spot factor in [0, 1]. */
  sweet: number;
  /** Uniform random source in [0, 1). Injected so impacts are reproducible in tests. */
  rng: () => number;
}

export interface ImpactResult {
  vel: Vec3;
  omega: Vec3;
  /** Contact normal actually used, after the direction error. */
  normal: Vec3;
  outgoingSpeed: number;
  spinRpm: number;
}

/** Approximately Gaussian sample with unit variance, from the sum of 12 uniforms. */
export function gaussian(rng: () => number): number {
  let s = 0;
  for (let i = 0; i < 12; i++) s += rng();
  return s - 6;
}

/** Returns null when the ball is not approaching the face, so nothing is hit. */
export function resolveRacketImpact(i: ImpactInput): ImpactResult | null {
  // Which face the ball is on. Away from the head centre, the ball's side decides. At the centre
  // the position gives no sign, so the approach direction decides instead.
  const n = orientFace(i.ballPos, i.ballVel, i.headPos, i.headVel, i.faceNormal);
  const u = dot(sub(i.ballVel, i.headVel), n); // relative normal velocity, negative when approaching
  if (u >= 0) return null;

  const eff = TIMING_EFFECT[i.timing];
  const sweetScale = 0.55 + 0.45 * i.sweet;
  const vRacketN = dot(i.headVel, n);
  const outN = (vRacketN + i.racketRestitution * -u) * i.shotPower * eff.power * sweetScale;

  // Direction error: perturb the normal in the plane perpendicular to it.
  const { t1, t2 } = tangentBasis(n);
  const err1 = gaussian(i.rng) * eff.angularError;
  const err2 = gaussian(i.rng) * eff.angularError;
  const nUsed = normalize(add(n, add(scale(t1, err1), scale(t2, err2))));

  // Tangential: racket tangential velocity plus brushing along the face's up direction.
  const up = normalize(sub(vec3(0, 1, 0), scale(n, dot(vec3(0, 1, 0), n))));
  const vRacketT = sub(i.headVel, scale(n, vRacketN));
  const vBallT = sub(i.ballVel, scale(n, dot(i.ballVel, n)));
  const brushVel = scale(up, i.shotBrush);
  const transfer = 0.6;
  const vOutT = add(vBallT, scale(sub(add(vRacketT, brushVel), vBallT), transfer));
  const dVt = sub(vOutT, vBallT);

  const vel = add(scale(nUsed, outN), vOutT);
  // Spin from the change in tangential velocity: Δω = −(n × Δv_t) / (k·R), with r = −R·n.
  const dOmega = scale(cross(nUsed, dVt), -1 / (i.inertiaFactor * i.ballRadius));
  const omega = add(i.ballOmega, dOmega);

  return {
    vel,
    omega,
    normal: nUsed,
    outgoingSpeed: length(vel),
    spinRpm: (length(omega) * 60) / (2 * Math.PI),
  };
}

/** Two unit vectors that together with n form an orthonormal basis. */
export function tangentBasis(n: Vec3): { t1: Vec3; t2: Vec3 } {
  const helper = Math.abs(n.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0);
  const t1 = normalize(cross(helper, n));
  const t2 = cross(n, t1);
  return { t1, t2 };
}

/**
 * Face normal and speed that make the impact produce the desired outgoing velocity. The impact
 * adds a tangential part (the ball's tangential velocity moved toward the racket's, plus brushing),
 * so the normal is aimed at desired − tangential part, and that part is recomputed twice.
 */
export function correctForDesired(
  desired: Vec3,
  ballVel: Vec3,
  headVel: Vec3,
  normal: Vec3,
  brush: number,
): { normal: Vec3; speed: number } {
  let n = normalize(normal);
  const up = vec3(0, 1, 0);
  for (let it = 0; it < 2; it++) {
    const vRacketN = dot(headVel, n);
    const vBallT = sub(ballVel, scale(n, dot(ballVel, n)));
    const vRacketT = sub(headVel, scale(n, vRacketN));
    const upT = normalize(sub(up, scale(n, dot(up, n))));
    const brushVel = scale(upT, brush);
    const transfer = 0.6;
    const vOutT = add(vBallT, scale(sub(add(vRacketT, brushVel), vBallT), transfer));
    const target = sub(desired, vOutT);
    n = normalize(target);
    if (length(target) < 1e-9) return { normal: n, speed: 0 };
  }
  const vOutT0 = (() => {
    const vRacketN = dot(headVel, n);
    const vBallT = sub(ballVel, scale(n, dot(ballVel, n)));
    const vRacketT = sub(headVel, scale(n, vRacketN));
    const upT = normalize(sub(up, scale(n, dot(up, n))));
    return add(vBallT, scale(sub(add(vRacketT, scale(upT, brush)), vBallT), 0.6));
  })();
  return { normal: n, speed: length(sub(desired, vOutT0)) };
}

/**
 * Face normal oriented toward the ball. Away from the head centre, the side the ball is on decides.
 * At the centre the position gives no sign, so the approach direction decides instead. The engine
 * uses the same rule when it computes the power of a shot, so both agree.
 */
export function orientFace(ballPos: Vec3, ballVel: Vec3, headPos: Vec3, headVel: Vec3, faceNormal: Vec3): Vec3 {
  let n = normalize(faceNormal);
  const toBall = sub(ballPos, headPos);
  if (length(toBall) > 0.03) {
    if (dot(toBall, n) < 0) n = scale(n, -1);
  } else if (dot(sub(ballVel, headVel), n) > 0) {
    n = scale(n, -1);
  }
  return n;
}
