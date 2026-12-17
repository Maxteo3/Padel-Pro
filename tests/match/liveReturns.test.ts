import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import { AI_PROFILES } from '../../src/game/ai/brain';
import { MatchEngine, NO_HUMAN, ENGINE_DT } from '../../src/game/match/MatchEngine';
import { CONTACT_LEAD } from '../../src/game/match/userShots';
import { DEFAULT_MOVE_PARAMS } from '../../src/game/players/movement';
import { perfectTarget } from '../../src/game/ai/tactics';
import { vec3 } from '../../src/game/physics/vec3';

const hit = { ...NO_HUMAN, shot: 'hit' as const };

// These tests are about the human's return, so the AI serve must land. Serve faults are tested in errors.test.ts.
const savedFaults = new Map(Object.entries(AI_PROFILES).map(([k, v]) => [k, v.serveFault]));
beforeAll(() => {
  for (const p of Object.values(AI_PROFILES)) p.serveFault = [0, 0];
});
afterAll(() => {
  for (const [k, v] of savedFaults) AI_PROFILES[k as keyof typeof AI_PROFILES].serveFault = v;
});

function receiving(seed: number) {
  const e = new MatchEngine({ seed, firstServer: 'B', human: true });
  for (let i = 0; i < 100 && e.contacts === 0; i++) e.step();
  expect(e.contacts).toBe(1);
  expect(e.ringInfo()?.waitingForBounce).toBe(true);
  return e;
}

function waitForBall(seed: number, ticks: number) {
  const e = receiving(seed);
  const due = Math.round((e.ringInfo()!.inSeconds + CONTACT_LEAD) / ENGINE_DT);
  for (let i = 0; i < due + ticks; i++) e.step();
  expect(e.match.rally?.serving).toBe(false);
  return e;
}
describe('live reach after the forecast tick', () => {
  it('replays 30 returns pressed 100 ms late, once per ball', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const e = waitForBall(seed, 6);
      const p = e.players[0].move,
        b = e.ball.sim!.body.pos;
      expect(Math.hypot(b.x - p.x, b.z - p.z)).toBeLessThan(1.28);
      expect(e.ringInfo()?.pickup).toBe(true);
      e.step(hit);
      expect(e.contacts).toBe(2);
      expect(e.lastStroke?.byUser).toBe(true);
      expect(e.lastStroke?.timing).not.toBe('perfect');
      expect(e.landing?.z).toBeGreaterThan(0);
      for (let i = 0; i < 9; i++) e.step(hit);
      expect(e.contacts).toBe(2);
      expect(e.stats.personalContacts).toBe(1);
    }
  });
  it('allows a stretch on the opposite side of the stance marker', () => {
    const e = waitForBall(1, 0);
    const b = e.ball.sim!.body.pos;
    Object.assign(e.players[0].move, { x: b.x - 1.06, z: b.z, vx: 0, vz: 0 });
    expect(e.ringInfo()!.gap).toBeGreaterThan(0.86);
    e.step(hit);
    expect(e.contacts).toBe(2);
    expect(e.lastStroke?.timing).toBe('mishit');
  });
  it('allows a late lob and does not silently turn it into a drive', () => {
    const e = waitForBall(3, 5);
    e.step({ ...hit, shot: 'lob' });
    expect(e.lastStroke).toMatchObject({ byUser: true, label: 'Globo' });
    expect(e.landing!.z).toBeGreaterThan(5.5);
  });
  it('does not hit from a distance or after the second bounce', () => {
    const e = waitForBall(1, 6);
    Object.assign(e.players[0].move, { x: 4.1, z: -2, vx: 0, vz: 0 });
    for (let i = 0; i < 10; i++) e.step(hit);
    expect(e.contacts).toBe(1);
    const idle = waitForBall(1, 6);
    for (let i = 0; i < 300 && !idle.match.pointIndex; i++) idle.step();
    expect(idle.match.pointIndex).toBe(1);
    expect(idle.match.log[0].reason).toBe('double_bounce');
    idle.step(hit);
    expect(idle.contacts).toBe(1);
    expect(idle.shotQueued).toBe(false);
  });
});
describe('perfect automatic placement', () => {
  for (const side of [-1, 1]) {
    for (const manual of [false, true]) {
      it('plays on the correct side against a crowded half, side=' + side + ' manual=' + manual, () => {
        const e = receiving(1);
        for (let i = 0; i < 120 && !e.ringInfo()?.perfect; i++) e.step();
        expect(e.ringInfo()?.perfect).toBe(true);
        e.step({ ...hit, aim: manual ? { x: 2.8 * side, z: 6 } : null });
        // Movement after pressing the button matters. Sample at contact.
        for (let i = 2; i < 4; i++) Object.assign(e.players[i].move, { x: (i - 1) * side, z: 6, vx: 0, vz: 0 });
        for (let i = 0; i < 24 && e.contacts === 1; i++) e.step();
        expect(e.lastStroke).toMatchObject({ byUser: true, timing: 'perfect' });
        const landing = e.landing!;
        expect(landing.z).toBeGreaterThan(0);
        expect(landing.z).toBeLessThan(10);
        expect(Math.abs(landing.x)).toBeLessThan(5);
        if (manual) {
          expect(landing.x).toBeCloseTo(2.8 * side, 1);
          expect(landing.z).toBeCloseTo(6, 1);
        } else expect(landing.x * side).toBeLessThan(-3.9);
      });
    }
  }
  it('attacks the space between wide defenders on either court and leaves serves in their box', () => {
    for (const side of [-1, 1]) {
      const rivals = [-4, 4].map((x) => ({ x, z: side * 6, vx: 0, vz: 0 }));
      const from = vec3(0, 0.91, -side * 6),
        base = vec3(3, 0.033, side * 6);
      expect(perfectTarget(from, base, rivals, 'backhand').x).toBeCloseTo(0, 2);
      expect(perfectTarget(from, base, rivals, 'serve')).toEqual(base);
      expect(Math.abs(perfectTarget(from, base, rivals, 'lob').z)).toBeGreaterThan(8);
      expect(Math.abs(perfectTarget(from, base, rivals, 'chiquita').z)).toBeLessThan(4);
    }
  });
  it('takes account of the direction of the defenders’ run', () => {
    for (const side of [1, -1]) {
      const rivals = [-1.7, 1.7].map((x) => ({ x, z: 5, vx: side * 5, vz: 0 }));
      const target = perfectTarget(vec3(0, 0.9, -6), vec3(0, 0.033, 7), rivals, 'forehand');
      expect(target.x * side).toBeLessThan(-3);
    }
  });
  it('changes running speed for all four athletes, preserving attributes and jump height', () => {
    const e = receiving(1);
    for (const { motion, athlete: p } of e.players) {
      const pace = 1 + (p.speed - 84) * 0.0075 + (p.rating - 84) * 0.002;
      expect(motion.runSpeed).toBeCloseTo(DEFAULT_MOVE_PARAMS.runSpeed * pace * 0.95);
      expect(motion.sprintSpeed).toBeCloseTo(DEFAULT_MOVE_PARAMS.sprintSpeed * pace * 0.95);
      expect(motion.jumpSpeed).toBe(DEFAULT_MOVE_PARAMS.jumpSpeed);
    }
  });
});
