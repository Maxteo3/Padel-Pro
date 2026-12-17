import { describe, it, expect } from 'vitest';
import { MatchEngine, NO_HUMAN } from '../../src/game/match/MatchEngine';
import { createScore, currentServer, DEFAULT_FORMAT, winPoint } from '../../src/game/rules/scoring';
import { MATCHUPS, DEFAULT_LINEUP, ROSTER, RANKING, assignPlayer, isLineup } from '../../src/game/players/roster';
import { STANDARD, buttonLabel, rebind } from '../../src/game/input/controls';
import { playerWindow, userLaunch } from '../../src/game/match/userShots';
import { DEFAULT_SETTINGS } from '../../src/game/physics/ballParams';
import { length, vec3 } from '../../src/game/physics/vec3';

const game = (id: string, slot = 0) =>
  new MatchEngine({ seed: 23, human: true, lineup: assignPlayer(DEFAULT_LINEUP, slot, id) });
describe('Tour lineups and ratings', () => {
  it('leaves a unique four-player lineup when swapping positions', () => {
    const switched = assignPlayer(DEFAULT_LINEUP, 2, 'martin');
    expect(switched).toEqual(['iker', 'tomas', 'martin', 'sofia']);
    expect(isLineup(['martin', 'martin', 'tomas', 'iker'])).toBe(false);
    expect(isLineup(['martin', 'constructor', 'tomas', 'iker'])).toBe(false);
    expect(RANKING).toHaveLength(24);
    expect(new Set(RANKING.map((p) => p.id))).toEqual(new Set(Object.keys(ROSTER)));
    expect(RANKING.every((p, i) => i === 0 || p.rating <= RANKING[i - 1].rating)).toBe(true);
  });
  for (const athlete of Object.values(ROSTER)) {
    it('serves and produces both floor and racket sounds for ' + athlete.id, () => {
      const sounds: string[] = [];
      const eng = new MatchEngine({
        seed: 1,
        human: true,
        lineup: assignPlayer(DEFAULT_LINEUP, 0, athlete.id),
        onImpact: (e) => sounds.push(e.surface),
      });
      expect(eng.players[0].dominantHand).toBe(athlete.dominantHand);
      expect(athlete.rating).toBe(Math.round((athlete.control + athlete.power + athlete.speed) / 3));
      for (let i = 0; i < 200 && !sounds.includes('racket'); i++) {
        const cue = eng.ringInfo();
        eng.step(cue?.shot === 'serve' && cue.perfect ? { ...NO_HUMAN, shot: 'hit' } : NO_HUMAN);
      }
      expect(eng.contacts).toBe(1);
      expect(sounds.slice(0, 2)).toEqual(['turf', 'racket']);
    });
  }
  it('runs farther with a faster player for identical human input', () => {
    function distance(id: string) {
      const eng = game(id),
        player = eng.players[0],
        start = player.move.x;
      for (let i = 0; i < 19; i++) eng.step({ ...NO_HUMAN, moveX: -1 });
      return Math.abs(player.move.x - start);
    }
    expect(distance('leo')).toBeGreaterThan(distance('iker') * 1.09);
  });
  it('applies power to long drives and control to the best contact window', () => {
    const speed = (id: string) =>
      length(
        userLaunch(vec3(-3, 1.4, -8.3), { x: 3, z: 8.2 }, 'hit', DEFAULT_SETTINGS, true, game(id).players[0].force),
      );
    expect(speed('nico')).toBeGreaterThan(speed('sofia') * 1.05);
    const good = (id: string) =>
      playerWindow(vec3(0.86, 1, -4), vec3(0, 1, -4), { x: 0, z: -4.4 }, 0.01, true, game(id).players[0].precision)
        .perfect;
    expect(good('dario')).toBe(true);
    expect(good('iker')).toBe(false);
  });
  it('applies skills to the partner and opponents on the same difficulty', () => {
    for (const slot of [1, 2, 3]) {
      const high = game('dario', slot).players[slot],
        low = game('tomas', slot).players[slot];
      expect(high.profile.reactionTime).toBeLessThan(low.profile.reactionTime);
      expect(high.profile.maxDriveSpeed).toBeGreaterThan(low.profile.maxDriveSpeed);
      expect(high.motion.accel).toBeGreaterThan(low.motion.accel);
    }
  });
});
describe('Gamepad mapping', () => {
  it('swaps occupied keys, supports triggers and keeps the pause button', () => {
    const swap = rebind(STANDARD, 'jump', STANDARD.hit);
    expect(swap.hit).toBe(STANDARD.jump);
    expect(swap.jump).toBe(STANDARD.hit);
    const map = rebind(swap, 'hit', 7);
    expect(buttonLabel(map.hit, true)).toBe('R2');
    expect(buttonLabel(map.hit, false)).toBe('RT');
    expect(rebind(map, 'lob', 9)).toBe(map);
    expect(new Set(Object.values(map)).size).toBe(Object.keys(STANDARD).length);
  });
});

it('uses four distinct players in each preset, including four left-handers', () => {
  expect(MATCHUPS).toHaveLength(6);
  for (const p of MATCHUPS) expect(isLineup(p.lineup)).toBe(true);
  expect(MATCHUPS[3].lineup.every((id) => ROSTER[id].dominantHand === 'left')).toBe(true);
});
it('rotates the server in pairs of points during a tiebreak and counts the deciding game', () => {
  let score = createScore(DEFAULT_FORMAT);
  for (let g = 0; g < 12; g++) for (let i = 0; i < 4; i++) score = winPoint(score, g % 2 === 0 ? 'A' : 'B');
  const order = [];
  for (let p = 0; p < 7; p++) {
    const server = currentServer(score);
    order.push(server.team + server.playerIndex);
    score = winPoint(score, 'A');
  }
  expect(order).toEqual(['A0', 'B0', 'B0', 'A1', 'A1', 'B1', 'B1']);
  expect(currentServer(score).team).toBe('B');
});
