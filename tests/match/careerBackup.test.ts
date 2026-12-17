import { describe, expect, it } from 'vitest';
import { exportCareer, importCareer, parseProgress, type Progress } from '../../src/stores/career';

const sample: Progress = {
  matches: 7,
  wins: 4,
  titles: 1,
  xp: 650,
  perfects: 22,
  best: 151,
  cup: null,
  history: [{ label: 'Final', score: '3–1', win: true, xp: 250 }],
};

describe('career backup', () => {
  it('round-trips a career through a backup file', () => {
    const back = importCareer(exportCareer(sample));
    expect(back).toEqual({ progress: sample });
  });

  it('rejects text that is not a career backup', () => {
    expect('error' in importCareer('no es json')).toBe(true);
    expect('error' in importCareer(JSON.stringify({ hola: 1 }))).toBe(true);
    expect('error' in importCareer(JSON.stringify(sample))).toBe(true);
  });

  it('rejects an unknown version and damaged data', () => {
    expect('error' in importCareer(JSON.stringify({ format: 'padel-pro-tour-carrera', version: 2, progress: sample }))).toBe(true);
    const damaged = { ...sample, xp: -5 };
    expect('error' in importCareer(JSON.stringify({ format: 'padel-pro-tour-carrera', version: 1, progress: damaged }))).toBe(true);
    const badHistory = { ...sample, history: [{ label: 3 }] };
    expect('error' in importCareer(JSON.stringify({ format: 'padel-pro-tour-carrera', version: 1, progress: badHistory }))).toBe(true);
  });

  it('accepts a new empty career and refuses garbage as a parsed save', () => {
    const empty: Progress = { matches: 0, wins: 0, titles: 0, xp: 0, perfects: 0, best: 0, cup: null, history: [] };
    expect(parseProgress(JSON.stringify(empty))).toEqual(empty);
    expect(parseProgress('{"matches":"x"}')).toBeNull();
  });
});
