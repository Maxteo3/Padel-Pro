import { describe, expect, it } from 'vitest';
import { MatchEngine, NO_HUMAN, MENU_DIFFICULTY } from '../../src/game/match/MatchEngine';
import { planReception } from '../../src/game/ai/reception';
import { DEFAULT_SETTINGS } from '../../src/game/physics/ballParams';
import { matchLaunch, predictFlight } from '../../src/game/match/shotSolver';
import { vec3 } from '../../src/game/physics/vec3';

describe('reception and rally continuity', () => {
  it('only considers the receiving half, waits for the serve bounce and stops before the second bounce', () => {
    const pair = new MatchEngine().players.filter((p) => p.team === 'B');
    const sample = (t: number, z: number, y = 0.72, bounced = false) =>
      ({ t, pos: vec3(2, y, z), vel: vec3(0, 0, 5), bounced });
    const choose = (path: ReturnType<typeof sample>[]) => planReception(pair, path, true, false, 0.5, 0.0335);
    const path = [sample(0.4, -4), sample(1, 3)];
    expect(choose(path)).toBeNull();
    path.push(sample(1.2, 4, 0.06, true), sample(1.45, 5.6, 0.85));
    expect(choose(path)?.id).toBe('B0');
    expect(choose(path)?.strike.t).toBe(1.45);
    path.pop();
    path.push(sample(2, 7, 0.07, true), sample(2.2, 8));
    expect(choose(path)).toBeNull();
  });

  it('aims drives across the net at game speed in both directions', () => {
    for (const side of [-1, 1]) {
      const start = vec3(2, 0.76, side * 5.7);
      const goal = vec3(-3, 0.0335, -side * 6.2);
      const velocity = matchLaunch(start, goal, DEFAULT_SETTINGS, 17);
      const result = predictFlight(start, velocity, DEFAULT_SETTINGS);
      expect(result.netClearance).toBeGreaterThan(0.2);
      expect(Math.abs(velocity.z)).toBeGreaterThan(11);
      expect(result.landing?.z).toBeCloseTo(goal.z, 0);
    }
  });

  for (const level of Object.values(MENU_DIFFICULTY)) {
    it(`returns serves into the other court and sustains rallies at ${level}`, () => {
      let legal = 0, returns = 0, inPlay = 0, rallies = 0;
      for (let seed = 1; seed <= 20; seed++) {
        let lastTeam = '', hits = 0, bounced = false, confirmed = false;
        const engine = new MatchEngine({
          seed, firstServer: seed % 2 ? 'A' : 'B', difficulty: { A: level, B: level },
          trace: ({ event, detail }) => {
            if (event === 'serveBounce' && detail === 'continue') {
              bounced = true;
              legal++;
            }
            if (event === 'contact') {
              if (detail.split(' ')[1] === 'serve') {
                hits = 0;
                bounced = false;
                lastTeam = '';
              } else {
                expect(bounced).toBe(true);
                expect(detail[0]).not.toBe(lastTeam);
              }
              lastTeam = detail[0];
              hits++;
              if (hits === 2) returns++;
              if (hits === 4) rallies++;
            }
            // Count a return only if it bounced legally or the opposite team volleyed it.
            if (!confirmed && (hits === 3 || (hits === 2 && event === 'bounce' && detail === 'continue'))) {
              inPlay++;
              confirmed = true;
            }
          },
        });
        for (let step = 0; step < 900 && !engine.match.pointIndex && hits < 4; step++) engine.step();
      }
      expect(legal).toBeGreaterThanOrEqual(18);
      expect(returns / legal).toBeGreaterThanOrEqual(0.9);
      expect(inPlay / legal).toBeGreaterThanOrEqual(0.8);
      expect(rallies).toBeGreaterThanOrEqual(9);
    });
  }

  it('uses the same timing cue as the player and leaves partner balls to the partner', () => {
    let me = 0, partner = 0, opponents = 0, cues = 0;
    const engine = new MatchEngine({
      human: true, seed: 4,
      trace: ({ event, detail }) => {
        if (event !== 'contact' || detail.includes(' serve ')) return;
        if (detail.startsWith('A0')) me++;
        else if (detail.startsWith('A1')) partner++;
        else opponents++;
      },
    });
    for (let step = 0; step < 12000 && engine.match.pointIndex < 10; step++) {
      const ring = engine.ringInfo();
      if (ring && ring.inSeconds <= 1 / 120) {
        if (ring.shot !== 'serve') cues++;
        engine.step({ ...NO_HUMAN, shot: 'hit' });
      } else {
        if (engine.partnerReceiving()) expect(ring).toBeNull();
        engine.step();
      }
    }
    expect(me).toBeGreaterThan(0);
    expect(partner).toBeGreaterThan(0);
    expect(opponents).toBeGreaterThan(0);
    expect(me / cues).toBeGreaterThan(0.7);
  });
});
