import { describe, expect, it } from 'vitest';
import { BallSimulation } from '../../src/game/physics/ballSimulation';
import { predictExact } from '../../src/game/match/ballPrediction';
import { DEFAULT_SETTINGS } from '../../src/game/physics/ballParams';

describe('exact ball prediction', () => {
  it('matches the same simulation run forward, including spin and a bounce', () => {
    const init = { position: { x: 0, y: 1.2, z: -6 }, velocity: { x: 1.5, y: 4, z: 9 }, spin: { x: 60, y: 0, z: 10 } };
    // The ball rises, falls and bounces near t = 1.04 s, so the horizon has to reach past the bounce.
    const pred = predictExact(init.position, init.velocity, init.spin, 1.2, DEFAULT_SETTINGS);
    const sim = new BallSimulation({ ...init, position: { ...init.position }, velocity: { ...init.velocity }, spin: { ...init.spin } }, () => DEFAULT_SETTINGS);
    for (let i = 0; i < 72; i++) sim.advanceFrame(1 / 60);
    const end = pred[pred.length - 1];
    expect(end.t).toBeCloseTo(1.2, 2);
    const d = Math.hypot(end.pos.x - sim.body.pos.x, end.pos.y - sim.body.pos.y, end.pos.z - sim.body.pos.z);
    expect(d).toBeLessThan(0.02);
    expect(pred.some((s) => s.bounced)).toBe(true);
  });

  it('reports a bounce when the predicted ball hits the floor, and never goes below the floor', () => {
    const pred = predictExact({ x: 0, y: 1.0, z: 0 }, { x: 0, y: -2, z: 6 }, { x: 0, y: 0, z: 0 }, 1.0, DEFAULT_SETTINGS);
    expect(pred.some((s) => s.bounced)).toBe(true);
    expect(Math.min(...pred.map((s) => s.pos.y))).toBeGreaterThan(0.02);
  });
});
