import { describe, expect, it } from 'vitest';
import { MatchEngine, NO_HUMAN } from '../../src/game/match/MatchEngine';
import { judgeCircle } from '../../src/game/match/userShots';
import { assignPlayer, DEFAULT_LINEUP, ROSTER } from '../../src/game/players/roster';
import type { BallEvent } from '../../src/game/physics/ballSimulation';

describe('Court guides and assisted returns', () => {
  it('grades feet position, ball distance and timing with one set of thresholds', () => {
    expect(judgeCircle(0.04, 0.12, 1, false, true, 0.9).grade).toBe('perfect');
    expect(judgeCircle(0.04, 0.57, 1, false, true, 0.9).grade).toBe('good');
    expect(judgeCircle(0.04, 1.2, 1, false, true, 0.9).grade).toBe('early');
    expect(judgeCircle(0.04, 0.12, 1, false, true, 3).perfect).toBe(false);
    expect(judgeCircle(0.04, 0.12, 1, false, false, 0.8).ready).toBe(false);
    expect(judgeCircle(0.2, 0.07, 1).grade).toBe('good');
    expect(judgeCircle(0.35, 0.07, 1).grade).toBe('early');
    expect(judgeCircle(0.12, 0, 1.22).perfect).toBe(true);
    expect(judgeCircle(0.12, 0, 0.89).perfect).toBe(false);
    expect(judgeCircle(0.1, 0.06, 1).radius).toBeLessThan(judgeCircle(0.53, 0.06, 1).radius);
  });
  it('predicts the actual first bounce in both axes, including the time', () => {
    let target: MatchEngine['landing'] = null;
    const drops: BallEvent[] = [];
    const e = new MatchEngine({
      seed: 1,
      human: true,
      onImpact: (ev) => {
        if (ev.surface === 'turf') drops.push(ev);
      },
    });
    for (let step = 0; step < 300 && drops.length < 2; step++) {
      e.step(e.ringInfo()?.perfect ? { ...NO_HUMAN, shot: 'hit' } : NO_HUMAN);
      if (e.landing && !target) target = e.landing;
    }
    expect(target).not.toBeNull();
    expect(drops.length).toBe(2);
    expect(drops[1].point.x).toBeCloseTo(target!.x, 5);
    expect(drops[1].point.z).toBeCloseTo(target!.z, 5);
    expect(e.time).toBeCloseTo(target!.at, 5);
    expect(target!.z).toBeGreaterThan(0);
  });
  for (const [zone, at] of [
    ['early', 0.38],
    ['good', 0.17],
    ['perfect', 0],
  ] as const) {
    it('makes exactly one ' + zone + ' shot from a single press', () => {
      const e = new MatchEngine({ seed: 22, human: true });
      let pressed = false;
      for (let i = 0; i < 550 && e.contacts < 3; i++) {
        const r = e.ringInfo();
        const serve = r?.shot === 'serve' && r.perfect;
        const send =
          r &&
          r.shot !== 'serve' &&
          !r.waitingForBounce &&
          !pressed &&
          (zone === 'perfect' ? r.perfect : r.inSeconds <= at);
        if (send) {
          expect(r.grade).toBe(zone);
          pressed = true;
        }
        e.step(send || serve ? { ...NO_HUMAN, shot: 'hit' } : NO_HUMAN);
      }
      expect(pressed).toBe(true);
      expect(e.contacts).toBe(3);
      expect(e.lastStroke?.timing).toBe(zone);
      expect(e.lastStroke?.byUser).toBe(true);
      expect(e.landing!.z).toBeGreaterThan(0);
    });
  }
  it('stores a return before the service bounce, waits, then strikes once', () => {
    const history: string[] = [];
    const e = new MatchEngine({ seed: 1, human: true, firstServer: 'B', trace: (t) => history.push(t.event) });
    let queued = false;
    for (let i = 0; i < 420 && e.contacts < 2; i++) {
      const r = e.ringInfo();
      if (!queued && r?.waitingForBounce) {
        queued = true;
        e.step({ ...NO_HUMAN, shot: 'lob' });
        expect(e.humanAction()).toBeNull();
        expect(e.shotQueued).toBe(true);
      } else e.step();
    }
    expect(queued).toBe(true);
    expect(e.contacts).toBe(2);
    expect(history.indexOf('serveBounce')).toBeGreaterThan(0);
    expect(history.lastIndexOf('contact')).toBeGreaterThan(history.indexOf('serveBounce'));
    expect(e.lastStroke?.label).toBe('Globo');
  });
  it('keeps a perfect serve in the correct diagonal with all 24 players', () => {
    expect(Object.keys(ROSTER)).toHaveLength(24);
    for (const id of Object.keys(ROSTER)) {
      const e = new MatchEngine({ seed: 9, human: true, lineup: assignPlayer(DEFAULT_LINEUP, 0, id) });
      for (let i = 0; i < 195 && !e.contacts; i++)
        e.step(e.ringInfo()?.perfect ? { ...NO_HUMAN, shot: 'hit' } : NO_HUMAN);
      expect(e.lastStroke?.timing).toBe('perfect');
      expect(e.landing!.x).toBeGreaterThan(0);
      expect(e.landing!.z).toBeGreaterThan(0);
      expect(e.landing!.z).toBeLessThan(6.95);
    }
  });
});
