import type { ShotProfile, StrokeKey } from './shotProfiles';

/**
 * Timing and contact quality. The categories and their effects follow the master spec:
 * perfect, good, late, early, and mishit. Each one scales power and adds angular error.
 */
export type TimingClass = 'perfect' | 'good' | 'late' | 'early' | 'mishit';

/** Timing error thresholds, s. Within PERFECT is perfect, within GOOD is good. */
export const TIMING_THRESHOLDS = { perfect: 0.025, good: 0.06 } as const;

/** Contact at this distance or more from the racket centre counts as no sweet spot. */
export const SWEET_RADIUS = 0.15;
/** Below this sweet-spot factor the contact is a mishit regardless of timing. */
export const MISHIT_SWEET = 0.35;

export interface TimingEffect {
  /** Multiplier on outgoing normal speed. */
  power: number;
  /** Standard deviation of the direction error, rad. */
  angularError: number;
}

export const TIMING_EFFECT: Record<TimingClass, TimingEffect> = {
  perfect: { power: 1.0, angularError: 0.01 },
  good: { power: 0.95, angularError: 0.03 },
  late: { power: 0.85, angularError: 0.06 },
  early: { power: 0.85, angularError: 0.06 },
  mishit: { power: 0.6, angularError: 0.12 },
};

/**
 * Classifies a contact. `timingError` is contact time minus ideal contact time, in
 * seconds. Negative means early and positive means late.
 */
export function classifyTiming(timingError: number, sweet: number): TimingClass {
  if (sweet < MISHIT_SWEET) return 'mishit';
  const e = Math.abs(timingError);
  if (e <= TIMING_THRESHOLDS.perfect) return 'perfect';
  if (e <= TIMING_THRESHOLDS.good) return 'good';
  return timingError > 0 ? 'late' : 'early';
}

/**
 * Sweet-spot factor in [0, 1]. 1 is the centre of the face, and 0 is at or beyond
 * SWEET_RADIUS from the centre.
 */
export function sweetFactor(distanceFromCentre: number): number {
  return Math.max(0, 1 - distanceFromCentre / SWEET_RADIUS);
}

/** Smooth ease for keyframe interpolation. */
export function smoothstep(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

function lerpKey(a: StrokeKey, b: StrokeKey, t: number): StrokeKey {
  const k = smoothstep(t);
  return { arm: a.arm + (b.arm - a.arm) * k, elbow: a.elbow + (b.elbow - a.elbow) * k };
}

/**
 * Racket-arm keyframes over the shot's action time t (seconds since the press).
 * Prep → contact over [0, contactTime], then contact → follow over [contactTime, duration].
 * Outside the action the result is clamped to the first and last keys.
 */
export function strokeKey(profile: ShotProfile, t: number): StrokeKey {
  if (t <= 0) return profile.prep;
  if (t <= profile.contactTime) return lerpKey(profile.prep, profile.contact, t / profile.contactTime);
  const span = Math.max(1e-6, profile.duration - profile.contactTime);
  return lerpKey(profile.contact, profile.follow, (t - profile.contactTime) / span);
}
