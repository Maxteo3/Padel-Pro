import { describe, expect, it } from 'vitest';
import { MatchEngine, NO_HUMAN } from '../../src/game/match/MatchEngine';
import { attackWindow, type Grade } from '../../src/game/match/userShots';
import { length } from '../../src/game/physics/vec3';
import { STANDARD, buttonLabel } from '../../src/game/input/controls';
import { predictExact } from '../../src/game/match/ballPrediction';
import { DEFAULT_SETTINGS } from '../../src/game/physics/ballParams';
function measured(
  seed: number,
  shot: 'power' | 'hit',
  grade: Grade = 'perfect',
  level: 'amateur' | 'advanced' = 'advanced',
) {
  const e = new MatchEngine({ human: true, seed, difficulty: { A: 'advanced', B: level } });
  let window = null;
  for (let i = 0; i < 600 && e.contacts < 3; i++) {
    const r = e.ringInfo();
    const serve = r?.shot === 'serve';
    const press = r && !r.waitingForBounce && (serve ? r.perfect : r.grade === grade);
    if (press && !serve) window = r.attack;
    e.step(press ? { ...NO_HUMAN, shot: serve ? 'hit' : shot } : NO_HUMAN);
  }
  expect(e.contacts).toBe(3);
  const body = e.ball.sim!.body;
  const result = e.lastStroke!;
  expect(result.byUser).toBe(true);
  expect(result.speed).toBe(Math.round(3.6 * length(body.vel)));
  expect(result.timing).toBe(grade);
  const bounce = predictExact(body.pos, body.vel, body.omega, 3, DEFAULT_SETTINGS, true).find((p) => p.bounced);
  expect(bounce?.pos.z).toBeGreaterThan(0);
  expect(bounce?.pos.z).toBeLessThan(10);
  return { ...result, window };
}
describe('Potente', () => {
  it('identifies elevated and ascending contacts and reserves RT/R2', () => {
    expect(attackWindow(1.65, -3)).toBe('high');
    expect(attackWindow(0.94, 1.6)).toBe('rising');
    expect(attackWindow(0.94, -1.6)).toBeNull();
    expect(attackWindow(0.21, 3)).toBeNull();
    expect(attackWindow(3, 1)).toBeNull();
    expect(buttonLabel(STANDARD.power, false)).toBe('RT');
    expect(buttonLabel(STANDARD.power, true)).toBe('R2');
  });
  it('rewards a clean overhead with a faster real strike', () => {
    // Seed 22 returns a lob to A0 under the new open-court targeting.
    const normal = measured(22, 'hit'),
      strong = measured(22, 'power');
    expect(strong.window).toBe('high');
    expect(strong.label).toBe('Remate potente');
    expect(strong.speed - normal.speed).toBeGreaterThan(12);
    const good = measured(22, 'power', 'good');
    expect(strong.speed).toBeGreaterThan(good.speed);
    expect(good.speed).toBeGreaterThan(measured(22, 'power', 'early').speed);
  });
  it('drives a rising ball before it reaches shoulder height', () => {
    const p = measured(77, 'power', 'perfect', 'amateur');
    expect(p.window).toBe('rising');
    expect(p.label).toBe('Golpe potente');
    expect(p.speed).toBeGreaterThan(measured(77, 'hit', 'perfect', 'amateur').speed);
  });
  it('uses a regular shot when the ball is low and falling', () => {
    const normal = measured(1, 'hit');
    expect(normal.window).toBeNull();
    expect(measured(1, 'power')).toEqual(normal);
  });
  it('never activates on a serve or before the required bounce', () => {
    const e = new MatchEngine({ seed: 1, human: true });
    for (let i = 0; i < 90; i++) {
      e.step({ ...NO_HUMAN, shot: 'power' });
      expect(e.ringInfo()?.attack ?? null).toBeNull();
    }
    expect(e.contacts).toBe(0);
    const receiver = new MatchEngine({ seed: 1, human: true, firstServer: 'B' });
    for (let i = 0; i < 450 && receiver.contacts < 2; i++) {
      const r = receiver.ringInfo();
      if (r?.waitingForBounce) expect(r.attack).toBeNull();
      receiver.step();
    }
  });
});
