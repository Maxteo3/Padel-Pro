import { describe, it, expect } from 'vitest';
import { MatchEngine } from '../../src/game/match/MatchEngine';
import { BallSimulation } from '../../src/game/physics/ballSimulation';
import { DEFAULT_SETTINGS } from '../../src/game/physics/ballParams';
import { vec3 } from '../../src/game/physics/vec3';
import { shotFlight } from '../../src/game/match/shotFlight';
import { coverLane, openLane } from '../../src/game/ai/tactics';
import { otherTeam } from '../../src/game/rules/scoring';
import { teamSideSign } from '../../src/game/rules/pointRules';

describe('full return path, with no opponent contact', () => {
  for (const hitter of ['A', 'B'] as const) {
    for (const depth of [5, 6]) {
      it('credits ' + hitter + ' after glass at depth ' + depth, () => {
        const turf: number[] = [];
        const impacts: string[] = [];
        const e = new MatchEngine({
          human: true,
          onImpact: (ev) => {
            impacts.push(ev.surface);
            if (ev.surface === 'turf') turf.push(ev.point.z);
          },
        });
        const side = teamSideSign(hitter);
        e.match.phase = 'rally';
        Object.assign(e.match.rally!, { serving: false, hits: 3, lastHitter: hitter });
        const position = vec3(1, 1.8, side * 2);
        const { vel: velocity, omega: spin } = shotFlight(position, vec3(1, 0.0335, -side * depth), DEFAULT_SETTINGS, {
          type: 'power',
          force: 1,
          timing: 'perfect',
          incoming: 10,
          rally: 4,
        });
        e.ball.sim = new BallSimulation({ position, velocity, spin }, () => DEFAULT_SETTINGS);
        for (let i = 0; i < 300 && !e.match.pointIndex; i++) e.step();
        expect(turf[0] * side).toBeCloseTo(-depth, 1);
        expect(impacts[1]).toBe('glass');
        if (depth === 5) {
          expect(turf).toHaveLength(2);
          expect(turf[1] * side).toBeGreaterThan(0);
          expect(impacts).toContain('mesh');
        }
        expect(e.match.log).toHaveLength(1);
        expect(e.match.log[0]).toMatchObject({ winner: hitter, reason: depth === 5 ? 'double_bounce' : 'out' });
        expect(e.match.score.points[hitter]).toBe(1);
        expect(e.match.score.points[otherTeam(hitter)]).toBe(0);
        expect(
          e
            .drainUi()
            .filter((ev) => ev.kind === 'point')
            .map((ev) => ev.winner),
        ).toEqual([hitter]);
      });
    }
  }
});

describe('reading the opponents and supporting a teammate', () => {
  const pos = (x: number, z: number) => ({ x, z, vx: 0, vz: 0 });
  it('aims into the uncovered lane and mirrors the choice', () => {
    for (const side of [1, -1]) {
      const rivals = [pos(0.8 * side, 3), pos(3 * side, 6)];
      expect(openLane(pos(0, -4), 7, rivals, false) * side).toBeLessThan(-3);
    }
  });
  it('attacks the middle if both players hug their walls', () => {
    expect(openLane(pos(0, -4), 7, [pos(-3.9, 3), pos(3.8, 5)], false)).toBe(0);
  });
  it('leaves a free lane and narrows the gap for a wide partner', () => {
    const back = coverLane(-2, pos(-4.5, -9), -1);
    const front = coverLane(-2, pos(-2, -2), -1);
    expect(back.x).toBeGreaterThan(0);
    expect(back.x).toBeLessThan(front.x);
    expect(back.z).toBeLessThan(front.z);
  });
});
