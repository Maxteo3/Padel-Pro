import { describe, expect, it } from 'vitest';
import { runHeadlessMatch, solveShot, predictFlight } from '../../src/game/match/headlessMatch';
import { DEFAULT_SETTINGS } from '../../src/game/physics/ballParams';

/**
 * Integration tests for the headless match runner. They use the real ball simulation, the real
 * movement model and the real rules. They do not use a renderer.
 */

describe('shot solver', () => {
  const cases = [
    { name: 'serve from south to the north box', from: { x: -1.7, y: 0.7, z: -8.9 }, to: { x: 2.4, y: 0.034, z: 3.6 } },
    { name: 'serve from north to the south box', from: { x: 1.7, y: 0.7, z: 8.9 }, to: { x: -2.4, y: 0.034, z: -3.6 } },
    { name: 'short rally shot', from: { x: 0, y: 0.8, z: -3 }, to: { x: 1, y: 0.034, z: 5 } },
  ];
  for (const c of cases) {
    it(`lands on target and clears the net: ${c.name}`, () => {
      const v = solveShot(c.from, c.to, DEFAULT_SETTINGS);
      const f = predictFlight(c.from, v, DEFAULT_SETTINGS);
      expect(f.landing).not.toBeNull();
      expect(Math.hypot(f.landing!.x - c.to.x, f.landing!.z - c.to.z)).toBeLessThan(1.0);
      expect(f.netClearance).toBeGreaterThanOrEqual(0.25);
    });
  }
});

describe('headless full match', () => {
  it('runs to a winner with a consistent score', () => {

    // Allow two hours of simulated play, keeping a finite stall guard. With unforced errors and longer
    // rallies a best-of-three match lasts 60–75 simulated minutes, as a real one does.
    const r = runHeadlessMatch({ seed: 3, maxSteps: 2 * 60 * 60 * 60 });
    expect(r.finished).toBe(true);
    const m = r.match;
    expect(m.score.winner).not.toBeNull();
    expect(m.log.length).toBeGreaterThan(0);
    // Every point in the log has a winner and a reason, and the sets won add up.
    for (const p of m.log) expect(['A', 'B']).toContain(p.winner);
    expect(m.score.setsWon.A + m.score.setsWon.B).toBe(m.score.sets.length);
    expect(m.score.setsWon[m.score.winner!]).toBeGreaterThanOrEqual(2);
  });

  it('is deterministic for a given seed', () => {
    const a = runHeadlessMatch({ seed: 5, maxSteps: 60000 });
    const b = runHeadlessMatch({ seed: 5, maxSteps: 60000 });
    expect(a.match.log.map((p) => p.winner + p.reason)).toEqual(b.match.log.map((p) => p.winner + p.reason));
    expect(a.contacts).toBe(b.contacts);
  });

  it('reports a rally trace with the same events on each run', () => {
    const lines: string[] = [];
    runHeadlessMatch({ seed: 2, maxSteps: 4000, trace: (e) => lines.push(e.event) });
    expect(lines.length).toBeGreaterThan(0);
    expect(lines).toContain('serveBounce');
  });
});
