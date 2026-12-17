import { afterEach, describe, expect, it } from 'vitest';
import { intoNet, missKind, missTarget, rallyMissChance, serveFaultChance } from '../../src/game/ai/errors';
import { AI_PROFILES, createRng, type AiProfile } from '../../src/game/ai/brain';
import { MatchEngine } from '../../src/game/match/MatchEngine';
import { MATCHUPS } from '../../src/game/players/roster';
import { SHORT_FORMAT } from '../../src/game/rules/scoring';
import { vec3 } from '../../src/game/physics/vec3';

describe('error model: pure rules', () => {
  it('riskier strokes and situations miss more often, and the chance is capped', () => {
    const plain = rallyMissChance(0.03, { type: 'forehand', attack: false, underPressure: false });
    expect(rallyMissChance(0.03, { type: 'power', attack: false, underPressure: false })).toBeGreaterThan(plain);
    expect(rallyMissChance(0.03, { type: 'forehand', attack: true, underPressure: false })).toBeGreaterThan(plain);
    expect(rallyMissChance(0.03, { type: 'forehand', attack: false, underPressure: true })).toBeGreaterThan(plain);
    expect(rallyMissChance(0.03, { type: 'bandeja', attack: false, underPressure: false })).toBeLessThan(plain);
    expect(rallyMissChance(0.2, { type: 'power', attack: true, underPressure: true })).toBeLessThanOrEqual(0.45);
  });

  it('the second serve is safer than the first', () => {
    for (const p of Object.values(AI_PROFILES)) {
      expect(serveFaultChance(p.serveFault, 2)).toBeLessThan(serveFaultChance(p.serveFault, 1));
    }
  });

  it('a better level makes fewer errors and fewer double faults', () => {
    const order = ['beginner', 'amateur', 'intermediate', 'advanced', 'professional', 'elite'] as const;
    for (let i = 1; i < order.length; i++) {
      const a = AI_PROFILES[order[i - 1]];
      const b = AI_PROFILES[order[i]];
      expect(b.rallyError).toBeLessThan(a.rallyError);
      expect(b.serveFault[0] * b.serveFault[1]).toBeLessThan(a.serveFault[0] * a.serveFault[1]);
    }
  });

  it('the nominal double-fault rate is 3–5 % for amateur and 1–2 % for elite', () => {
    const df = (p: AiProfile) => p.serveFault[0] * p.serveFault[1];
    expect(df(AI_PROFILES.amateur)).toBeGreaterThanOrEqual(0.03);
    expect(df(AI_PROFILES.amateur)).toBeLessThanOrEqual(0.05);
    expect(df(AI_PROFILES.elite)).toBeGreaterThanOrEqual(0.01);
    expect(df(AI_PROFILES.elite)).toBeLessThanOrEqual(0.02);
  });

  it('soft shots die in the net and lobs fly long', () => {
    const rng = createRng(3);
    const count = (type: Parameters<typeof missKind>[1]) => {
      const c = { net: 0, long: 0, wide: 0 };
      for (let i = 0; i < 2000; i++) c[missKind(rng, type)]++;
      return c;
    };
    const drop = count('dejada');
    expect(drop.net).toBeGreaterThan(drop.long + drop.wide);
    const lob = count('lob');
    expect(lob.long).toBeGreaterThan(lob.net + lob.wide);
  });

  it('a missed target is outside the playing area it was meant for', () => {
    const rng = createRng(5);
    const t = vec3(2, 0.03, 6);
    for (let i = 0; i < 200; i++) {
      expect(Math.abs(missTarget(t, 'long', 1, rng, false).z)).toBeGreaterThan(10);
      expect(Math.abs(missTarget(t, 'wide', 1, rng, false).x)).toBeGreaterThan(5);
      expect(Math.abs(missTarget(vec3(2.4, 0.03, 3.6), 'long', 1, rng, true).z)).toBeGreaterThan(6.95);
      const wide = missTarget(vec3(2.4, 0.03, 3.6), 'wide', 1, rng, true);
      // Wrong box (crossed the centre line) or past the sideline.
      expect(wide.x < 0 || Math.abs(wide.x) > 5).toBe(true);
    }
    expect(missTarget(t, 'net', 1, rng, false)).toEqual(t);
  });

  it('a net miss crosses the net plane well below the tape', () => {
    const from = vec3(1, 1.1, -6);
    const v = intoNet(from, vec3(0.5, 3, 18));
    const t = 6 / 18;
    const yAtNet = from.y + v.y * t - 0.5 * 9.81 * t * t;
    expect(yAtNet).toBeCloseTo(0.42, 2);
    expect(yAtNet).toBeLessThan(0.88);
  });
});

/** Runs a short match with the given profile overrides applied to every level, and returns its points. */
function playWith(over: Partial<AiProfile>, seed = 12007) {
  const saved = Object.fromEntries(Object.entries(AI_PROFILES).map(([k, v]) => [k, { ...v }]));
  try {
    for (const p of Object.values(AI_PROFILES)) Object.assign(p, over);
    const e = new MatchEngine({
      lineup: MATCHUPS[0].lineup,
      seed,
      firstServer: 'A',
      format: { ...SHORT_FORMAT, goldenPoint: true },
      difficulty: { A: 'advanced', B: 'advanced' },
    });
    while (!e.match.score.winner && e.steps < 250000) e.step();
    return e.book.points;
  } finally {
    for (const [k, v] of Object.entries(saved)) Object.assign(AI_PROFILES[k as keyof typeof AI_PROFILES], v);
  }
}

describe('error model: in a real match', () => {
  afterEach(() => undefined);

  it('a serve that always faults gives double faults on every point', () => {
    // Each athlete divides the rate by the square root of its control, so force it well above 1.
    const points = playWith({ serveFault: [5, 5], rallyError: 0 });
    expect(points.length).toBeGreaterThan(10);
    expect(points.every((p) => p.reason === 'double_fault')).toBe(true);
  });

  it('with no serve faults there is never a second serve', () => {
    const points = playWith({ serveFault: [0, 0], rallyError: 0 });
    expect(points.every((p) => p.attempts === 1)).toBe(true);
    expect(points.some((p) => p.reason === 'double_fault')).toBe(false);
  });

  it('a return that always misses ends the point at the return, by a real rule', () => {
    const points = playWith({ serveFault: [0, 0], rallyError: 5 });
    // Every rally stroke is an error, so the point ends at the return with the server winning it,
    // unless the server's team volleys a ball that was going long or wide (that is legal).
    const atReturn = points.filter((p) => p.shots.length === 2);
    expect(atReturn.length / points.length).toBeGreaterThan(0.8);
    for (const p of atReturn) {
      expect(p.winner).toBe(p.server);
      expect(['own_side_bounce', 'net', 'wall_before_bounce', 'out']).toContain(p.reason);
    }
  });
}, 120_000);
