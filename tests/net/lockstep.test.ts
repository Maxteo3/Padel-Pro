import { describe, expect, it } from 'vitest';
import { MatchEngine, type HumanInput } from '../../src/game/match/MatchEngine';
import { SHORT_FORMAT } from '../../src/game/rules/scoring';
import { Lockstep, matchHash, pack, unpack, type TickMsg } from '../../src/net/lockstep';

const options = () => ({
  format: { ...SHORT_FORMAT, setsToWin: 1 as const, goldenPoint: true },
  humans: ['A0', 'B0'],
  firstServer: 'A' as const,
  difficulty: { A: 'advanced' as const, B: 'advanced' as const },
  seed: 1234,
});

/** A person that moves around and swings now and then. */
function person(seed: number) {
  let s = seed;
  const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  return (): HumanInput => ({
    moveX: r() * 2 - 1,
    moveZ: r() * 2 - 1,
    sprint: r() < 0.3,
    jump: r() < 0.01,
    shot: r() < 0.06 ? (['hit', 'power', 'lob', 'chiquita'] as const)[Math.floor(r() * 4)] : null,
    aim: r() < 0.2 ? { x: r() * 8 - 4, z: r() * 9 } : null,
    partner: null,
  });
}

describe('online lockstep', () => {
  it('packs inputs without losing what the engine reads', () => {
    const i: HumanInput = { moveX: 0.12345, moveZ: -1, sprint: true, jump: true, shot: 'lob', aim: { x: 1.234, z: 7.5 }, partner: 'net' };
    expect(unpack(pack(i))).toEqual({ moveX: 0.123, moveZ: -1, sprint: true, jump: true, shot: 'lob', aim: { x: 1.23, z: 7.5 }, partner: 'net' });
    expect(unpack(pack(unpack(pack(i))))).toEqual(unpack(pack(i)));
  });

  it('keeps two computers on the same match with a laggy network', () => {
    const hostEngine = new MatchEngine(options());
    const guestEngine = new MatchEngine(options());
    // Messages arrive after a random number of host frames, but in order (a reliable channel).
    let now = 0;
    const toGuest: { at: number; m: TickMsg }[] = [];
    const toHost: { at: number; m: TickMsg }[] = [];
    let lastToGuest = 0,
      lastToHost = 0;
    const lag = () => 1 + Math.floor(Math.random() * 5);
    const host = new Lockstep({
      host: true,
      delay: 9,
      seats: ['A0', 'B0'],
      mine: ['A0'],
      send: (m) => toGuest.push({ at: (lastToGuest = Math.max(lastToGuest, now + lag())), m: structuredClone(m) }),
    });
    const guest = new Lockstep({
      host: false,
      delay: 9,
      seats: ['A0', 'B0'],
      mine: ['B0'],
      send: (m) => toHost.push({ at: (lastToHost = Math.max(lastToHost, now + lag())), m: structuredClone(m) }),
    });
    const a = person(7),
      b = person(99);
    const hostHashes: number[] = [];
    const guestHashes: number[] = [];
    for (now = 0; now < 9000 && !hostEngine.match.score.winner; now++) {
      while (toHost.length && toHost[0].at <= now) host.receive(toHost.shift()!.m);
      while (toGuest.length && toGuest[0].at <= now) guest.receive(toGuest.shift()!.m);
      if (host.needsInput()) host.submit({ A0: a() });
      if (host.ready()) {
        hostEngine.step(host.next());
        hostHashes[host.tick] = matchHash(hostEngine);
        host.fingerprint(host.tick, hostHashes[host.tick]);
      }
      if (guest.needsInput()) guest.submit({ B0: b() });
      if (guest.ready()) {
        guestEngine.step(guest.next());
        guestHashes[guest.tick] = matchHash(guestEngine);
        guest.fingerprint(guest.tick, guestHashes[guest.tick]);
      }
    }
    expect(host.tick > 6000 || !!hostEngine.match.score.winner).toBe(true);
    expect(host.tick).toBeGreaterThan(3000);
    const n = Math.min(host.tick, guest.tick);
    expect(guest.tick).toBeGreaterThan(n - 20);
    for (let k = 1; k <= n; k++) if (hostHashes[k] !== guestHashes[k]) throw new Error('desync at tick ' + k);
    expect(guest.desync).toBe(false);
    expect(guestEngine.match.pointIndex).toBeGreaterThan(0);
    expect(JSON.stringify(guestEngine.match.score)).toBe(JSON.stringify(hostEngine.match.score));
  });
});
