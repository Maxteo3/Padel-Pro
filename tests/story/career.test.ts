import { describe, expect, it } from 'vitest';
import type { MatchEngine } from '../../src/game/match/MatchEngine';
import { ROSTER, isLineup } from '../../src/game/players/roster';
import { ARCHETYPES, HERO_ID, matchSetup, nextTie, useStory, type Hero } from '../../src/stores/story';

const hero: Hero = {
  first: 'Lucía',
  last: 'Romero Vidal',
  nickname: 'La Muralla',
  nationality: 'ESP',
  style: 'curls',
  beard: false,
  heightM: 1.74,
  hand: 'right',
  skin: '#d3987d',
  hair: '#3a2418',
  shirt: '#0fbf9f',
  trim: '#ffffff',
  shorts: '#16192a',
  number: '7',
  archetype: 'muralla',
  position: 'drive',
};

/** Just what `finishMatch` reads from an engine. */
function fakeEngine(win: boolean): MatchEngine {
  const games = win ? { A: 3, B: 1 } : { A: 1, B: 3 };
  return {
    match: { score: { winner: win ? 'A' : 'B', sets: [{ games }], games: { A: 0, B: 0 } }, log: [{ score: '0-1 1-1 2-1' }] },
    players: [{ athlete: { id: HERO_ID } }],
    stats: { perfect: 6, personalBest: 104 },
  } as unknown as MatchEngine;
}

/** Answers every queued scene with its first choice (or Continue). */
function clearScenes() {
  for (let i = 0; i < 50 && useStory.getState().data!.scenes.length; i++) useStory.getState().choose(useStory.getState().data!.scenes[0].choices ? 0 : null);
}

describe('career story', () => {
  it('plays three seasons from the club to the Masters and the ending', () => {
    useStory.getState().reset();
    useStory.getState().create(hero, ARCHETYPES.muralla.attrs);
    let d = useStory.getState().data!;
    expect(d.cup).not.toBeNull();
    expect(d.scenes.length).toBeGreaterThan(2);

    let matches = 0;
    for (let guard = 0; guard < 200 && !useStory.getState().data!.ended; guard++) {
      clearScenes();
      d = useStory.getState().data!;
      if (!d.cup) {
        useStory.getState().week('descanso');
        useStory.getState().week('pareja');
        useStory.getState().travel();
        continue;
      }
      useStory.getState().prepare();
      clearScenes();
      const setup = matchSetup(useStory.getState().data!)!;
      expect(setup).not.toBeNull();
      // The lineup must point at registered athletes the match can build.
      for (const id of setup.lineup) expect(ROSTER[id], id).toBeDefined();
      expect(isLineup(setup.lineup)).toBe(true);
      expect(setup.lineup[0]).toBe(HERO_ID);
      expect(nextTie(useStory.getState().data!.cup)).not.toBeNull();
      // Win most matches, lose some, as a player would.
      useStory.getState().finishMatch(fakeEngine(matches % 5 !== 3));
      matches++;
    }
    clearScenes();
    d = useStory.getState().data!;
    expect(d.ended).toBe(true);
    expect(d.season).toBe(4);
    expect(d.stats.matches).toBe(matches);
    expect(d.trophies.length).toBeGreaterThan(0);
    expect(d.achievements).toContain('debut');
    // Free seasons go on after the story.
    expect(d.cup ?? d.days).toBeTruthy();
  });

  it('spends skill points and buys gear', () => {
    useStory.getState().reset();
    useStory.getState().create(hero, ARCHETYPES.pegador.attrs);
    const s = useStory.getState();
    useStory.setState({ data: { ...s.data!, skillPoints: 2, money: 5000 } });
    useStory.getState().train('control');
    useStory.getState().buy('volt-spark');
    const d = useStory.getState().data!;
    expect(d.attrs.control).toBe(ARCHETYPES.pegador.attrs.control + 1);
    expect(d.skillPoints).toBe(1);
    expect(d.equip.paddle).toBe('volt-spark');
    expect(d.money).toBe(4100);
  });
});
