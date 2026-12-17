import { describe, expect, it } from 'vitest';
import {
  AI_PROFILES,
  ballisticVelocity,
  chooseShot,
  createRng,
  predictTrajectory,
  serveTarget,
  strikePoint,
} from '../../src/game/ai/brain';
import { inServiceBox } from '../../src/game/rules/pointRules';

describe('AI brain', () => {
  it('ballistic velocity reaches the target in the given time without drag', () => {
    const from = { x: -1, y: 1.2, z: -8 };
    const to = { x: 2, y: 0.034, z: 3 };
    const T = 1.2;
    const v = ballisticVelocity(from, to, T);
    const y = from.y + v.y * T - 0.5 * 9.81 * T * T;
    const x = from.x + v.x * T;
    const z = from.z + v.z * T;
    expect(x).toBeCloseTo(to.x, 9);
    expect(z).toBeCloseTo(to.z, 9);
    expect(y).toBeCloseTo(to.y, 9);
  });

  it('a predicted ball bounces on the floor and loses energy', () => {
    const samples = predictTrajectory({ pos: { x: 0, y: 2, z: 0 }, vel: { x: 0, y: 0, z: 0 } }, 2, 0.01);
    const bounce = samples.find((s) => s.bounced);
    expect(bounce).toBeDefined();
    const peak = Math.max(...samples.filter((s) => s.t > bounce!.t).map((s) => s.pos.y));
    expect(peak).toBeLessThan(2);
    expect(peak).toBeGreaterThan(0.5);
  });

  it('finds the strike point on the way down', () => {
    const samples = predictTrajectory({ pos: { x: 0, y: 2, z: 0 }, vel: { x: 0, y: 0, z: 0 } }, 2, 0.01);
    const s = strikePoint(samples, 1.0);
    expect(s).not.toBeNull();
    expect(Math.abs(s!.pos.y - 1.0)).toBeLessThan(0.12);
  });

  it('the serve target lies in the diagonal service box of the receiver', () => {
    const tA = serveTarget(-1.5, -1); // team A serves from its right
    expect(inServiceBox('A', 'right', tA.x, tA.z)).toBe(true);
    const tB = serveTarget(1.5, 1); // team B serves from its right
    expect(inServiceBox('B', 'right', tB.x, tB.z)).toBe(true);
  });

  it('chooses a serve for a serving situation, and a volley for a ball at chest height near the net', () => {
    const base = {
      playerX: -2,
      playerZ: -2,
      heading: 0,
      dominantHand: 'right' as const,
      ballPos: { x: -1.9, y: 1.3, z: -1.5 },
      opponentAtNet: false,
      aggression: 0.5,
      roll: 0.9,
    };
    expect(chooseShot({ ...base, height: 0.9, serving: true })).toBe('serve');
    expect(['forehandVolley', 'backhandVolley']).toContain(chooseShot({ ...base, height: 1.3, serving: false }));
  });

  it('the random source is deterministic for a seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 10; i++) expect(a()).toBe(b());
  });

  it('profiles get better from beginner to elite', () => {
    const order = ['beginner', 'amateur', 'intermediate', 'advanced', 'professional', 'elite'] as const;
    for (let i = 1; i < order.length; i++) {
      expect(AI_PROFILES[order[i]].reactionTime).toBeLessThan(AI_PROFILES[order[i - 1]].reactionTime);
      expect(AI_PROFILES[order[i]].timingStd).toBeLessThan(AI_PROFILES[order[i - 1]].timingStd);
    }
  });
});
