import type { MatchPhase } from './matchFlow';

// Keep simulation time, predictive footwork and rebounds in one clock domain.
export const RALLY_RATE = 0.85;
export function clockRate(phase: MatchPhase): number {
  return phase === 'rally' ? RALLY_RATE : 1;
}

// The serve has a fixed cue. Rally cues depend on live racket and ball positions.
export const CUE_LEAD = 0.14;
export const CUE_LATE = 0.15;
export const EARLY_BUFFER = 0.32;
export function cueReady(remaining: number) {
  return remaining <= CUE_LEAD && remaining >= -CUE_LATE;
}
export function humanTiming(error: number) {
  return Math.sign(error) * Math.max(0, Math.abs(error) - 0.1);
}
