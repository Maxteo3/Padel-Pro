import { describe, expect, it } from 'vitest';
import { MatchEngine, NO_HUMAN } from '../../src/game/match/MatchEngine';
import { shotFlight, type Stroke } from '../../src/game/match/shotFlight';
import { predictExact } from '../../src/game/match/ballPrediction';
import { DEFAULT_SETTINGS as cfg } from '../../src/game/physics/ballParams';
import { length } from '../../src/game/physics/vec3';
import { MatchStats } from '../../src/game/match/matchStats';

const shots: [Stroke, number, number, number][] = [
  ['serve', 0.76, 8, 5.3],
  ['forehand', 0.86, 6.6, 7.3],
  ['backhand', 0.86, 6.6, 7.3],
  ['forehandVolley', 1.2, 3.6, 7],
  ['backhandVolley', 1.15, 3.6, 7],
  ['chiquita', 0.76, 6, 2.8],
  ['lob', 0.76, 6, 8.3],
  ['smash', 1.89, 3.8, 6.5],
  ['bandeja', 1.72, 4.5, 6.8],
  ['vibora', 1.74, 4.5, 6.8],
  ['slice', 0.8, 5.6, 6.6],
];
describe('graded pace at contact', () => {
  it.each(shots)('%s gains speed on cleaner hits and clears the net', (type, h, z, depth) => {
    const from = { x: -1.9, y: h, z: -z };
    const target = { x: 1.55, y: cfg.ball.radius, z: depth };
    const speeds = (['early', 'good', 'perfect'] as const).map((timing) => {
      const { vel, omega } = shotFlight(from, target, cfg, { type, incoming: 11, rally: 4, force: 1, timing });
      let error = Infinity;
      predictExact(from, vel, omega, 3, cfg, true, (x, z) => {
        error = Math.hypot(x - target.x, z - depth);
      });
      expect(error).toBeLessThan(0.16);
      return Math.round(3.6 * length(vel));
    });
    expect(speeds[1]).toBeGreaterThan(speeds[0]);
    expect(speeds[2]).toBeGreaterThan(speeds[1]);
  });
  it('uses the actual outgoing velocity for the HUD on the same human return', () => {
    const result = (['early', 'good', 'perfect'] as const).map((grade) => {
      const e = new MatchEngine({ seed: 1, human: true });
      for (let i = 0; i < 500 && e.contacts < 3; i++) {
        const r = e.ringInfo();
        const fire = r && !r.waitingForBounce && (r.shot === 'serve' ? r.perfect : r.grade === grade);
        e.step(fire ? { ...NO_HUMAN, shot: 'hit' } : NO_HUMAN);
      }
      expect(e.contacts).toBe(3);
      const last = e.lastStroke!;
      expect(last.byUser).toBe(true);
      expect(last.timing).toBe(grade);
      expect(last.speed).toEqual(Math.round(length(e.ball.sim!.body.vel) * 3.6));
      expect(e.stats.personalContacts).toBe(2);
      expect(e.stats.perfect).toBe(grade === 'perfect' ? 2 : 1);
      return last.speed;
    });
    expect(result[2] - result[1]).toBeGreaterThan(10);
    expect(result[1] - result[0]).toBeGreaterThan(10);
  });
  it('caps the transfer of incoming speed and acceleration on a long rally', () => {
    function speed(incoming: number, rally: number) {
      return length(
        shotFlight({ x: 0, y: 1.9, z: -4 }, { x: 1, y: 0.033, z: 6 }, cfg, {
          type: 'smash',
          incoming,
          rally,
          force: 1,
          timing: 'perfect',
        }).vel,
      );
    }
    expect(speed(20, 8)).toBeGreaterThan(speed(7, 1));
    expect(speed(50, 100)).toBeCloseTo(speed(27, 9), 5);
  });
  it('keeps a new serve independent of the previous exchange', () => {
    const serve = (rally: number) =>
      shotFlight({ x: -2, y: 0.8, z: -8 }, { x: 2, y: 0.033, z: 5.5 }, cfg, {
        type: 'serve',
        timing: 'perfect',
        rally,
        force: 1,
        incoming: 13,
      }).vel;
    expect(serve(20)).toEqual(serve(0));
  });
  it('resets the rally on a serve and retains only ten recent shots', () => {
    const stats = new MatchStats();
    for (let i = 0; i < 14; i++)
      stats.add(
        { time: i, speed: 40 + i, label: 'Drive', timing: 'perfect', team: i % 2 ? 'A' : 'B', byUser: i % 2 === 1 },
        i === 0 || i === 11,
      );
    expect(stats.count).toBe(3);
    expect(stats.longest).toBe(11);
    expect(stats.recent).toHaveLength(10);
    expect(stats.average).toBe(47);
    expect(stats.personalBest).toBe(53);
  });
});
