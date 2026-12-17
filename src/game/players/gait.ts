/**
 * Gait and leg kinematics in the sagittal plane (z forward, y up), relative to the hip.
 *
 * Foot planting: the gait phase advances with the distance travelled, not with time.
 * During stance the foot moves backward in the body frame at exactly the body's speed,
 * so the foot stays still on the ground instead of sliding.
 *
 * Angle convention: a segment's forward angle A is measured from straight down, positive
 * toward +z. A segment's direction is (sin A, −cos A) in (z, y). Joint angles are solved
 * in this convention and converted to three.js rotations in the rig.
 */

/** Upper leg (hip to knee), m. */
export const LEG_UPPER = 0.46;
/** Lower leg (knee to ankle), m. */
export const LEG_LOWER = 0.46;
/** Hip height with straight legs standing on the ground, m. */
export const HIP_NOMINAL = 0.9;
/** Maximum reach from hip to ankle, slightly under the full leg length, m. */
export const LEG_REACH = 0.9;

export interface Point2 {
  z: number;
  y: number;
}

export interface LegAngles {
  /** Forward angle of the thigh from straight down, rad. Positive is forward. */
  thigh: number;
  /** Knee flexion, rad. Zero is straight. Positive bends the shin backward. */
  knee: number;
}

export function wrapPhase(p: number): number {
  const twoPi = 2 * Math.PI;
  const r = p % twoPi;
  return r < 0 ? r + twoPi : r;
}

/**
 * Target ankle position for one leg in the gait cycle.
 * Stance (phase 0 to π): the ankle moves from front to back on the ground.
 * Swing (phase π to 2π): the ankle moves from back to front, lifting along a half-sine.
 *
 * `tuck` is added to the height, so jump poses can lift the feet.
 */
export function gaitFoot(phase: number, stride: number, lift: number, tuck = 0): Point2 {
  const p = wrapPhase(phase);
  const half = stride / 2;
  if (p < Math.PI) {
    const t = p / Math.PI;
    return { z: half - stride * t, y: tuck };
  }
  const t = (p - Math.PI) / Math.PI;
  return { z: -half + stride * t, y: tuck + lift * Math.sin(Math.PI * t) };
}

/**
 * Advances the gait phase by the distance covered. One half cycle (π) corresponds to a
 * body displacement of one stride, which is what keeps stance feet planted.
 * With no stride (standing still), the phase is held.
 */
export function advancePhase(phase: number, distance: number, stride: number): number {
  if (stride < 0.05) return phase;
  return phase + (Math.PI * distance) / stride;
}

/**
 * Two-bone analytic IK. Given the ankle target relative to the hip, returns the thigh
 * forward angle and knee flexion that place the ankle there.
 *
 * The target is clamped to the reachable annulus, so an unreachable target yields the
 * closest reachable pose rather than NaN.
 */
export function solveLeg(target: Point2, hipY: number, upper = LEG_UPPER, lower = LEG_LOWER): LegAngles {
  const dz = target.z;
  const dy = target.y - hipY;
  const minD = Math.abs(upper - lower) + 1e-6;
  const maxD = upper + lower - 1e-6;
  const d = Math.min(maxD, Math.max(minD, Math.hypot(dz, dy)));

  // Direction from the hip to the ankle, measured from straight down.
  const gamma = Math.atan2(dz, -dy);
  // Angle at the hip between the thigh and that direction (law of cosines).
  const cosBeta = clamp((upper * upper + d * d - lower * lower) / (2 * upper * d), -1, 1);
  const beta = Math.acos(cosBeta);
  // The knee points forward, so the thigh lies on the forward side of the hip-ankle line.
  const thigh = gamma + beta;

  // Interior knee angle θ, from the law of cosines. Knee flexion is π − θ.
  const cosTheta = clamp((upper * upper + lower * lower - d * d) / (2 * upper * lower), -1, 1);
  const knee = Math.PI - Math.acos(cosTheta);
  return { thigh, knee };
}

/**
 * Forward kinematics for one leg, the inverse of solveLeg. Used by tests and the debug
 * overlay to confirm that the solved pose puts the ankle where the gait asked.
 */
export function legForward(a: LegAngles, upper = LEG_UPPER, lower = LEG_LOWER): { knee: Point2; ankle: Point2 } {
  const knee = { z: upper * Math.sin(a.thigh), y: -upper * Math.cos(a.thigh) };
  const shin = a.thigh - a.knee;
  return {
    knee,
    ankle: { z: knee.z + lower * Math.sin(shin), y: knee.y - lower * Math.cos(shin) },
  };
}

/**
 * Hip height for a given stride. Wider strides need the hips lower so both ankles
 * stay within reach, and this makes the body dip naturally when running.
 */
export function hipHeightForStride(stride: number, crouch: number): number {
  const half = stride / 2;
  const reachable = Math.sqrt(Math.max(0, LEG_REACH * LEG_REACH - half * half));
  return Math.min(HIP_NOMINAL, reachable) - crouch;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
