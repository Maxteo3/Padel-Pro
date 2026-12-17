import { describe, expect, it } from 'vitest';
import { MatchEngine, NO_HUMAN } from '../../src/game/match/MatchEngine';
import { clockRate, cueReady, humanTiming, CUE_LEAD, CUE_LATE } from '../../src/game/match/playAssist';
import { classifyTiming } from '../../src/game/shots/timing';
import { DEFAULT_MATCH_OPTIONS } from '../../src/stores/matchStore';

describe('real-time rally pace and player assistance', () => {
  it('keeps the rally at 85 percent without a preference or contact slowdown', () => {
    expect(DEFAULT_MATCH_OPTIONS).not.toHaveProperty('pace');
    expect(clockRate('rally')).toBe(0.85);
    expect(clockRate('serve')).toBe(1);
    expect(clockRate('matchOver')).toBe(1);
  });

  it('the whole golden cue corresponds to at least good timing on a central hit', () => {
    expect(cueReady(CUE_LEAD + 0.001)).toBe(false);
    expect(cueReady(-CUE_LATE - 0.001)).toBe(false);
    for (const offset of [-CUE_LEAD, -0.07, 0, 0.08, CUE_LATE]) {
      expect(cueReady(-offset)).toBe(true);
      expect(['good', 'perfect']).toContain(classifyTiming(humanTiming(offset), 1));
    }
    expect(classifyTiming(humanTiming(-0.24), 1)).toBe('early');
  });

  it('keeps the ball visible before the toss and accepts a late press inside the cue', () => {
    const game = new MatchEngine({ human: true, firstServer: 'A', seed: 4 });
    game.step();
    expect(game.serveBallPosition()).not.toBeNull();
    for (let i = 0; i < 100 && (game.ringInfo()?.inSeconds ?? -1) > -0.11; i++) game.step();
    expect(cueReady(game.ringInfo()!.inSeconds)).toBe(true);
    game.step({ ...NO_HUMAN, shot: 'hit' });
    expect(game.ringInfo()).toBeNull();
    expect(game.serveBallPosition()).toBeNull();
    for (let i = 0; i < 50 && game.contacts === 0; i++) game.step();
    expect(game.contacts).toBe(1);
    expect(game.match.phase).toBe('rally');
  });

  // The new centre is two ticks before collision. A delay of one tick is still playable.
  for (const at of [0.3, 0.13, -0.015]) {
    it('returns incoming balls when pressing at ' + at + ' s before the centre of the cue', () => {
      let hit = 0,
        attempts = 0;
      const game = new MatchEngine({
        human: true,
        seed: 4,
        trace: ({ event, detail }) => {
          if (event === 'contact' && detail.startsWith('A0 ') && !detail.includes(' serve ')) hit++;
        },
      });
      for (let step = 0; step < 14000 && game.match.pointIndex < 10; step++) {
        const r = game.ringInfo();
        if (!r || r.waitingForBounce || r.inSeconds > (r.shot === 'serve' ? 0 : at)) {
          game.step();
          continue;
        }
        if (r.shot !== 'serve') attempts++;
        game.step({ ...NO_HUMAN, shot: 'hit' });
        expect(game.ringInfo()).toBeNull();
      }
      expect(attempts).toBeGreaterThan(0);
      expect(hit / attempts).toBeGreaterThan(0.7);
    });
  }
});
