import { type Vec3, add, dot, length, scale, sub } from '../physics/vec3';
import { type ShotProfile, type ShotType, SHOT_PROFILES } from './shotProfiles';
import { classifyTiming, sweetFactor, strokeKey, type TimingClass } from './timing';
import type { StrokeKey } from './shotProfiles';

/**
 * Swept contact detection. The ball and the racket head both move between two samples,
 * so the closest approach is computed on their relative motion. Testing only the end
 * positions would miss a ball that crosses the racket between frames.
 */
export interface Approach {
  /** Fraction of the interval, in [0, 1], at which the distance is smallest. */
  s: number;
  /** Smallest distance between the ball centre and the head centre, m. */
  dist: number;
}

export function closestApproach(ballPrev: Vec3, ballCur: Vec3, headPrev: Vec3, headCur: Vec3): Approach {
  const d0 = sub(ballPrev, headPrev);
  const dv = sub(sub(ballCur, ballPrev), sub(headCur, headPrev));
  const vv = dot(dv, dv);
  const s = vv < 1e-12 ? 0 : Math.min(1, Math.max(0, -dot(d0, dv) / vv));
  return { s, dist: length(add(d0, scale(dv, s))) };
}

/** Contact candidate found for the current frame, not yet committed. */
export interface ContactCandidate {
  timing: TimingClass;
  timingError: number;
  sweet: number;
  /** Action time of the contact, s since the press. */
  time: number;
}

export interface ShotRecord {
  shot: ShotType;
  label: string;
  outcome: 'hit' | 'miss';
  timing?: TimingClass;
  timingError?: number;
  sweet?: number;
}

/**
 * One shot action from press to recovery. The controller owns the action clock and
 * the single-contact rule: a swing can hit at most once.
 */
export class ShotController {
  shot: ShotType | null = null;
  /** Action time since the press, s. */
  time = 0;
  private hit: ContactCandidate | null = null;

  get active(): boolean {
    return this.shot !== null;
  }

  get profile(): ShotProfile | null {
    return this.shot ? SHOT_PROFILES[this.shot] : null;
  }

  /**
   * Timing error set from outside, in seconds, for shots whose timing is judged against a ring
   * (serves). When null, the timing is the contact time minus the ideal contact time.
   */
  private timingOverride: number | null = null;

  /** Starts a shot. Returns false if one is already running. `timingError` judges the timing from outside. */
  press(shot: ShotType, timingError: number | null = null): boolean {
    if (this.shot !== null) return false;
    this.shot = shot;
    this.time = 0;
    this.hit = null;
    this.timingOverride = timingError;
    return true;
  }

  /** Racket arm and elbow for the current action time. */
  pose(): StrokeKey {
    const p = this.profile;
    return p ? strokeKey(p, this.time) : { arm: 0, elbow: 0 };
  }

  /**
   * Evaluates a contact at action time `t` with the ball `dist` metres from the racket
   * head centre. Returns a candidate if the shot is still open, the time lies in the
   * window, and the ball is within reach. Does not change state; call commit().
   */
  evaluate(t: number, dist: number, reach: number): ContactCandidate | null {
    const p = this.profile;
    if (!p || this.hit) return null;
    // The window is always judged on the contact time, so a ball that is simply out of reach is a miss.
    const geometric = t - p.contactTime;
    if (Math.abs(geometric) > p.window) return null;
    if (dist > reach) return null;
    const err = this.timingOverride ?? geometric;
    const sweet = sweetFactor(dist);
    return { timing: classifyTiming(err, sweet), timingError: err, sweet, time: t };
  }

  /** Records the contact after the impact has been applied. */
  commit(candidate: ContactCandidate): void {
    this.hit = candidate;
  }

  /**
   * Advances the action clock. Returns a record when the action ends, otherwise null.
   */
  advance(dt: number): ShotRecord | null {
    const p = this.profile;
    if (!p || this.shot === null) return null;
    this.time += dt;
    if (this.time < p.duration) return null;
    const record: ShotRecord = this.hit
      ? {
          shot: this.shot,
          label: p.label,
          outcome: 'hit',
          timing: this.hit.timing,
          timingError: this.hit.timingError,
          sweet: this.hit.sweet,
        }
      : { shot: this.shot, label: p.label, outcome: 'miss' };
    this.shot = null;
    this.time = 0;
    this.hit = null;
    return record;
  }
}
