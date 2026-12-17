import { describe, expect, it } from 'vitest';
import { MatchEngine, NO_HUMAN } from '../../src/game/match/MatchEngine';
import { planReception } from '../../src/game/ai/reception';
import { vec3 } from '../../src/game/physics/vec3';

const press = { ...NO_HUMAN, shot: 'hit' as const };
const place = (e: MatchEngine, i: number, x: number, z: number) =>
  Object.assign(e.players[i].move, { x, z, vx: 0, vz: 0 });
function incoming(human = true) {
  const e = new MatchEngine({ human, firstServer: 'B', seed: 1 });
  for (let i = 0; i < 120 && !e.contacts; i++) e.step();
  expect(e.contacts).toBe(1);
  expect(e.strikeTarget('A0')).toBeTruthy();
  return e;
}
function run(e: MatchEngine, n: number) {
  for (let i = 0; i < n; i++) {
    e.step();
    expect(e.players.filter((p) => p.plan && p.team === 'A').length).toBeLessThanOrEqual(1);
    expect(e.strikeTarget('A0') && e.strikeTarget('A1')).toBeFalsy();
  }
}
function switchToPartner(e: MatchEngine) {
  place(e, 0, 2.8, -7);
  place(e, 1, -2.4, -7);
  run(e, 12);
  expect(e.strikeTarget('A1')).toBeTruthy();
  expect(e.ringInfo()).toBeNull();
}
describe('live doubles coverage', () => {
  for (const human of [true, false]) {
    it('hands the ball to the nearer partner and keeps the other lane free, human=' + human, () => {
      const e = incoming(human);
      switchToPartner(e);
      expect(e.partnerReceiving()).toBe(human);
      const otherX = e.players[0].move.x;
      run(e, 30);
      expect(e.players[0].move.x).toBeGreaterThan(otherX - 1.25);
      expect(e.match.rally?.serving).toBe(true);
      expect(e.contacts).toBe(1);
      run(e, 41);
      expect(e.contacts).toBe(2);
      expect(e.lastStroke).toMatchObject({ team: 'A', byUser: false });
    });
  }
  it('does not keep a stale buffered human request when the player cannot reach the ball', () => {
    const e = incoming();
    e.step(press);
    expect(e.shotQueued).toBe(true);
    run(e, 38);
    switchToPartner(e);
    expect(e.shotQueued).toBe(false);
    expect(e.players[0].shot.active).toBe(false);
    run(e, 34);
    expect(e.contacts).toBe(2);
    expect(e.lastStroke?.byUser).toBe(false);
  });
  it('restores the ring when the human becomes nearer during the same flight', () => {
    const e = incoming();
    switchToPartner(e);
    run(e, 14);
    place(e, 0, -2.3, -7);
    place(e, 1, 2.8, -7);
    run(e, 5);
    expect(e.partnerReceiving()).toBe(false);
    expect(e.ringInfo()?.waitingForBounce).toBe(true);
    e.step(press);
    run(e, 18);
    expect(e.contacts).toBe(1);
    run(e, 30);
    expect(e.contacts).toBe(2);
    expect(e.lastStroke?.byUser).toBe(true);
  });
  it('permits a manual interception on the same frame as a press during the CPU backswing', () => {
    const e = incoming();
    switchToPartner(e);
    run(e, 50);
    expect(e.match.rally?.serving).toBe(false);
    expect(e.players[1].shot.active).toBe(true);
    const b = e.ball.sim!.body.pos;
    place(e, 0, b.x + 0.14, b.z - 0.58);
    e.step(press);
    expect(e.players[1].shot.active).toBe(false);
    expect(e.players[1].plan).toBeNull();
    run(e, 14);
    expect(e.contacts).toBe(2);
    expect(e.lastStroke).toMatchObject({ team: 'A', byUser: true });
  });
  it('prevents remote steals when the human is nowhere near a partner ball', () => {
    const e = incoming();
    switchToPartner(e);
    for (let i = 0; i < 72; i++) e.step(press);
    expect(e.contacts).toBe(2);
    expect(e.lastStroke?.byUser).toBe(false);
  });
  it('preserves bounce history when reviewing a return off glass', () => {
    const e = incoming();
    const h = e.players[0];
    place(e, 0, -2, -7.5);
    const sample = (t: number, z: number, y: number, bounced = false) => ({
      t,
      pos: vec3(-2.2, y, z),
      vel: vec3(0, 1, 10),
      bounced,
    });
    const path = [
      sample(0.6, -4, 0.06, true),
      sample(0.99, -9.9, 1),
      sample(1.28, -7, 0.74),
      sample(1.68, -4, 0.06, true),
      sample(1.9, -2, 0.74),
    ];
    const pick = (t: number) => planReception([h], path, true, false, 0.5, 0.0335, t);
    expect(pick(1.08)?.strike.t).toBeCloseTo(0.2);
    expect(pick(1.69)).toBeNull();
    expect(path[2].t).toBe(1.28);
  });
});
