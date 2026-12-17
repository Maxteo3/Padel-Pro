/**
 * Shared mood of the crowd. The match driver feeds it (points, rallies, ball position) and the
 * stands read it every frame to animate the spectators. Outside a match it idles.
 */
export const crowdState = {
  /** Seconds, advanced by the stands. */
  time: 0,
  /** 0 calm … 1 roaring. Decays by itself. */
  hype: 0,
  /** Time of the last cheer, and which end of the court celebrated it (+1 north, -1 south, 0 both). */
  cheerAt: -99,
  cheerSide: 0,
  /** Big celebration (match point, title). */
  partyUntil: -99,
  /** Start time of a Mexican wave. */
  waveAt: -99,
  /** Quiet during the serve. */
  hush: 0,
  ball: { x: 0, y: 1, z: 0 },
  lastWave: -99,
  rallyShots: 0,
};

export function crowdCheer(strength: number, side = 0) {
  crowdState.hype = Math.min(1, Math.max(crowdState.hype, strength));
  crowdState.cheerAt = crowdState.time;
  crowdState.cheerSide = side;
}

export function crowdParty(seconds = 6) {
  crowdState.hype = 1;
  crowdState.partyUntil = crowdState.time + seconds;
  crowdState.cheerAt = crowdState.time;
  crowdState.cheerSide = 0;
}

export function crowdWave() {
  if (crowdState.time - crowdState.lastWave < 25) return;
  crowdState.waveAt = crowdState.time;
  crowdState.lastWave = crowdState.time;
}

/** Called once per frame by the stands. */
export function crowdTick(dt: number) {
  crowdState.time += dt;
  crowdState.hype = Math.max(0, crowdState.hype - dt * 0.16);
}
