import { describe, it, expect } from 'vitest';
import { Vector3 } from 'three';
import { buildRig } from '../../src/game/players/rig';
import { ROSTER } from '../../src/game/players/roster';
import { POSE_TARGETS } from '../../src/game/players/animation';
import { animateAthlete, type CourtMotion } from '../../src/game/players/courtMotion';
import { SHOT_TYPES, SHOT_PROFILES } from '../../src/game/shots/shotProfiles';
import { MatchEngine, NO_HUMAN } from '../../src/game/match/MatchEngine';

const ready: CourtMotion = {
  time: 0.1,
  phase: 0,
  look: 0,
  side: -1,
  pose: POSE_TARGETS.ready,
  lateral: 0,
  forward: 0,
  cue: null,
};
describe('match animation', () => {
  for (const p of Object.values(ROSTER)) {
    it(p.name + ' has finite, connected joints before the first point and during each shot', () => {
      const rig = buildRig(p);
      try {
        const side = p.dominantHand === 'right' ? -1 : 1;
        function valid(frame: CourtMotion) {
          animateAthlete(rig, frame);
          rig.root.updateMatrixWorld(true);
          let finite = true;
          rig.root.traverse((obj) => {
            finite &&= obj.matrixWorld.elements.every(Number.isFinite);
          });
          expect(finite).toBe(true);
          const world = (node: typeof rig.body) => node.getWorldPosition(new Vector3());
          expect(world(rig.racket).distanceTo(world(rig.elbowRacket))).toBeCloseTo(0.28 * rig.root.scale.x);
          expect(world(rig.ankleL).distanceTo(world(rig.kneeL))).toBeCloseTo(0.46 * rig.root.scale.x);
        }
        valid({ ...ready, side, splitAge: Infinity, pointAge: Infinity, serving: true });
        for (const type of SHOT_TYPES) {
          const profile = SHOT_PROFILES[type];
          for (const time of [0.04, profile.contactTime, profile.duration - 0.08]) {
            valid({
              ...ready,
              side,
              time,
              target: { x: 0.4 * side, y: 0.79, z: 0.45 },
              cue: { type, time, choice: 'hit', preparing: false },
            });
          }
        }
        for (const lateral of [-6, -1, 0, 1, 6])
          for (let i = 0; i < 20; i++) {
            valid({ ...ready, side, time: i / 10, phase: (i * Math.PI) / 10, lateral, forward: lateral / 3 });
          }
      } finally {
        rig.dispose();
      }
    });
  }
  it('moves the head, feet and arms without a shot, and responds differently to a point', () => {
    const r = buildRig(ROSTER.martin);
    function sample(m: CourtMotion) {
      animateAthlete(r, m);
      return [r.head, r.ankleR, r.handFree, r.racket].map((j) => j.getWorldPosition(new Vector3()));
    }
    const a = sample(ready),
      b = sample({ ...ready, time: 0.75, look: 0.7, splitAge: 0.1 });
    for (let i = 0; i < 4; i++) expect(a[i].distanceTo(b[i])).toBeGreaterThan(0.02);
    const win = sample({ ...ready, pointAge: 0.32, won: true });
    const lost = sample({ ...ready, pointAge: 0.32, won: false });
    expect(win[2].y - lost[2].y).toBeGreaterThan(0.55);
    r.dispose();
  });
  it('allows a real jump during a rally, keeps the serve grounded, and lands again', () => {
    const game = new MatchEngine({ human: true, seed: 1 });
    const player = game.players.find((p) => p.isHuman)!;
    game.step({ ...NO_HUMAN, jump: true });
    expect(player.move.grounded).toBe(true);
    while (game.time < 1.4) game.step();
    game.step({ ...NO_HUMAN, shot: 'hit' });
    for (let i = 0; i < 50 && game.contacts === 0; i++) game.step();
    expect(game.match.phase).toBe('rally');
    game.step({ ...NO_HUMAN, jump: true });
    for (let i = 0; i < 16; i++) game.step();
    expect(player.move.y).toBeGreaterThan(0.4);
    for (let i = 0; i < 23; i++) game.step();
    expect(player.move.grounded).toBe(true);
    expect(player.move.landTimer).toBeGreaterThan(0);
    expect(player.move.y).toBe(0);
  });
});

it('lets the server move the service ring inside the lane and plant for the drop', () => {
  for (const dir of [-1, 1]) {
    const game = new MatchEngine({ human: true, seed: 1 });
    const player = game.players.find((p) => p.isHuman)!;
    game.step();
    const start = game.ringInfo()!;
    for (let i = 0; i < 82; i++) game.step({ ...NO_HUMAN, moveX: dir, moveZ: 1 });
    const end = game.ringInfo()!;
    expect(player.move.x).toBeLessThan(-0.49);
    expect(player.move.z).toBeLessThan(-7.5);
    expect((end.x - start.x) * dir).toBeGreaterThan(0.8);
    expect(end.z - start.z).toBeGreaterThan(1.5);
    expect(end.inSeconds).toBeLessThan(0.1);
    const x = player.move.x,
      z = player.move.z;
    game.step({ ...NO_HUMAN, shot: 'hit' });
    for (let i = 0; i < 40 && !game.contacts; i++) game.step({ ...NO_HUMAN, moveX: dir });
    expect(player.move.x).toBeCloseTo(x);
    expect(player.move.z).toBeCloseTo(z);
    expect(game.contacts).toBe(1);
  }
});

it('keeps the original 24 racket faces on the ball during the new overhead and rising drive', () => {
  for (const p of Object.values(ROSTER)) {
    const rig = buildRig(p),
      side = p.dominantHand === 'right' ? -1 : 1;
    try {
      for (const type of ['smash', 'forehand'] as const) {
        const overhead = type === 'smash';
        const target = new Vector3(side * 0.2, overhead ? 1.71 : 0.79, overhead ? 0.37 : 0.45);
        for (const frame of [-12, -6, 0, 7, 14]) {
          const t = frame / 60;
          const cue = {
            type,
            time: SHOT_PROFILES[type].contactTime + t,
            choice: 'power' as const,
            preparing: false,
            selectionAge: t + 0.21,
          };
          animateAthlete(rig, { ...ready, side, time: 1 + t, target, cue });
          rig.root.updateMatrixWorld(true);
          const head = rig.racketFace.getWorldPosition(new Vector3());
          expect(head.toArray().every(Number.isFinite)).toBe(true);
          if (frame === 0) expect(head.distanceTo(target)).toBeLessThan(0.105);
        }
      }
    } finally {
      rig.dispose();
    }
  }
});
