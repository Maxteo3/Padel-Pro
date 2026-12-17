/**
 * Shot profiles. Each profile describes one stroke: how long it takes, when the ideal
 * contact happens, how the racket arm moves, which way the face points at contact, how
 * much power it carries, and how much brushing it adds.
 *
 * Arm and elbow angles use the rig convention in gait.ts: 0 is the arm hanging down,
 * positive is forward, and π is straight up.
 */
export type ShotType =
  | 'serve'
  | 'slice'
  | 'forehand'
  | 'backhand'
  | 'forehandVolley'
  | 'backhandVolley'
  | 'lob'
  | 'bandeja'
  | 'vibora'
  | 'smash';

export interface StrokeKey {
  /** Shoulder forward angle, rad. */
  arm: number;
  /** Elbow flexion, rad. */
  elbow: number;
}

export interface ShotProfile {
  label: string;
  /** Total action length from press to recovery, s. */
  duration: number;
  /** Ideal contact time after the press, s. */
  contactTime: number;
  /** Half-width of the window in which a contact is accepted, s. */
  window: number;
  /**
   * Target face pitch at contact, rad. 0 is a face pointing forward, positive tilts the
   * face up (lifts the ball), negative tilts it down (drives it down).
   */
  facePitch: number;
  /** Power multiplier on the outgoing normal speed. */
  power: number;
  /**
   * Brushing speed, m/s, along the face's up direction. Positive brushes upward, which
   * adds topspin. Negative brushes downward, which adds slice.
   */
  brush: number;
  prep: StrokeKey;
  contact: StrokeKey;
  follow: StrokeKey;
}

export const SHOT_PROFILES: Record<ShotType, ShotProfile> = {
  slice: {
    label: 'Slice',
    duration: 0.8,
    contactTime: 0.42,
    window: 0.18,
    facePitch: -0.05,
    power: 0.75,
    brush: -3.0,
    prep: { arm: -0.6, elbow: 0.8 },
    contact: { arm: 0.4, elbow: 0.6 },
    follow: { arm: 1.0, elbow: 0.5 },
  },
  serve: {
    label: 'Saque',
    duration: 0.9,
    // The head crosses the toss's path near 0.38 s; contact at 0.42 s keeps the ball near racket height.
    contactTime: 0.42,
    window: 0.2,
    facePitch: 0.3,
    power: 0.9,
    brush: 0.5,
    prep: { arm: -1.2, elbow: 0.6 },
    contact: { arm: 0.5, elbow: 0.3 },
    follow: { arm: 1.4, elbow: 0.3 },
  },
  forehand: {
    label: 'Drive',
    duration: 0.9,
    // Tuned from measured contacts. The ball reaches the head about 0.6 s after the press
    // (it crosses z = −3 at about 4.4 m/s). At arm 0.2 and elbow 0.5 the head centre sits
    // about 0.62 m high and 6.15 m along the court, which matches the ball at that moment.
    contactTime: 0.62,
    window: 0.2,
    facePitch: 0.05,
    power: 1.0,
    brush: 2.5,
    prep: { arm: -0.7, elbow: 1.0 },
    contact: { arm: 0.2, elbow: 0.5 },
    follow: { arm: 1.2, elbow: 0.5 },
  },
  backhand: {
    label: 'Revés',
    duration: 0.85,
    contactTime: 0.42,
    window: 0.18,
    facePitch: 0.05,
    power: 0.9,
    brush: 2.0,
    prep: { arm: 0.9, elbow: 1.6 },
    contact: { arm: 0.3, elbow: 1.0 },
    follow: { arm: -0.2, elbow: 1.2 },
  },
  forehandVolley: {
    label: 'Volea de drive',
    duration: 0.5,
    contactTime: 0.22,
    window: 0.1,
    facePitch: 0.1,
    power: 0.7,
    brush: 0.5,
    prep: { arm: 0.2, elbow: 0.9 },
    contact: { arm: 0.9, elbow: 0.6 },
    follow: { arm: 0.9, elbow: 0.6 },
  },
  backhandVolley: {
    label: 'Volea de revés',
    duration: 0.5,
    contactTime: 0.22,
    window: 0.1,
    facePitch: 0.1,
    power: 0.65,
    brush: 0.5,
    prep: { arm: 0.6, elbow: 1.2 },
    contact: { arm: 0.7, elbow: 0.8 },
    follow: { arm: 0.7, elbow: 0.8 },
  },
  lob: {
    label: 'Globo',
    duration: 0.95,
    contactTime: 0.5,
    window: 0.2,
    facePitch: 1.0,
    power: 0.55,
    brush: 1.0,
    prep: { arm: -0.8, elbow: 0.8 },
    contact: { arm: -0.2, elbow: 0.6 },
    follow: { arm: 1.0, elbow: 0.6 },
  },
  bandeja: {
    label: 'Bandeja',
    duration: 0.9,
    contactTime: 0.46,
    window: 0.18,
    facePitch: 0.25,
    power: 0.6,
    brush: -0.5,
    prep: { arm: 0.8, elbow: 1.8 },
    contact: { arm: 2.4, elbow: 0.4 },
    follow: { arm: 2.9, elbow: 0.6 },
  },
  vibora: {
    label: 'Víbora',
    duration: 0.9,
    contactTime: 0.46,
    window: 0.18,
    facePitch: -0.2,
    power: 0.5,
    brush: -3.0,
    prep: { arm: 0.8, elbow: 1.8 },
    contact: { arm: 2.2, elbow: 0.7 },
    follow: { arm: 2.6, elbow: 0.9 },
  },
  smash: {
    label: 'Remate',
    duration: 0.9,
    contactTime: 0.42,
    window: 0.16,
    facePitch: -0.5,
    power: 1.5,
    brush: 0.5,
    prep: { arm: 0.8, elbow: 1.8 },
    contact: { arm: 2.9, elbow: 0.3 },
    follow: { arm: 1.8, elbow: 0.8 },
  },
};

export const SHOT_TYPES = Object.keys(SHOT_PROFILES) as ShotType[];
