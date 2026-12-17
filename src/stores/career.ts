import { create } from 'zustand';
import { ROSTER, RANKING, isLineup, type Lineup } from '../game/players/roster';
import type { MatchEngine } from '../game/match/MatchEngine';
import type { MenuDifficulty } from './matchStore';

export type Pair = [string, string];
type Score = [number, number];
export type Tie = { a: Pair; b: Pair; score?: Score };
export interface Cup {
  difficulty: MenuDifficulty;
  rounds: Tie[][];
  status: 'live' | 'won' | 'lost';
}
export const rounds = ['Cuartos', 'Semifinal', 'Final'];
export const lastRound = (cup: Cup) => cup.rounds[cup.rounds.length - 1];
export const nextLineup = (cup: Cup): Lineup => {
  const { a, b } = lastRound(cup)[0];
  return [...a, ...b];
};
export function drawCup(lineup: Lineup, difficulty: MenuDifficulty, rand = Math.random): Cup {
  const rest = RANKING.map((p) => p.id).filter((id) => !lineup.slice(0, 2).includes(id));
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const ids = [...lineup.slice(0, 2), ...rest.slice(0, 14)];
  const team = (n: number): Pair => [ids[n], ids[n + 1]];
  return { difficulty, status: 'live', rounds: [[0, 4, 8, 12].map((i) => ({ a: team(i), b: team(i + 2) }))] };
}
export const pairRating = (p: Pair) => (ROSTER[p[0]].rating + ROSTER[p[1]].rating) / 2;
function simulate(t: Tie, rand: () => number): Score {
  const prob = 1 / (1 + Math.exp((pairRating(t.b) - pairRating(t.a)) / 9));
  const result: Score = [0, 0];
  while (Math.max(...result) < 3) result[rand() < prob ? 0 : 1]++;
  return result;
}
export function advance(cup: Cup, score: Score, rand = Math.random): Cup {
  if (cup.status !== 'live' || Math.max(...score) !== 3 || score[0] === score[1]) return cup;
  const played = lastRound(cup).map((t, i) => ({ ...t, score: i === 0 ? score : simulate(t, rand) }));
  const history = [...cup.rounds.slice(0, -1), played];
  if (score[0] < 3) return { ...cup, rounds: history, status: 'lost' };
  if (played.length === 1) return { ...cup, rounds: history, status: 'won' };
  const winners = played.map((t) => (t.score[0] === 3 ? t.a : t.b));
  const next: Tie[] = [];
  for (let i = 0; i < winners.length; i += 2) next.push({ a: winners[i], b: winners[i + 1] });
  return { ...cup, rounds: [...history, next] };
}

export interface Progress {
  matches: number;
  wins: number;
  titles: number;
  xp: number;
  perfects: number;
  best: number;
  cup: Cup | null;
  history: { label: string; score: string; win: boolean; xp: number }[];
}
const blank: Progress = { matches: 0, wins: 0, titles: 0, xp: 0, perfects: 0, best: 0, cup: null, history: [] };
const key = 'padel-tour-career-1';
export function decodeProgress(raw: string | null): Progress {
  try {
    const p: Progress = JSON.parse(raw ?? 'null');
    if (
      !p ||
      ![p.matches, p.wins, p.titles, p.xp, p.perfects, p.best].every((v) => Number.isSafeInteger(v) && v >= 0) ||
      !Array.isArray(p.history) ||
      !p.history.every((r) => typeof r.label === 'string' && typeof r.score === 'string' && Number.isInteger(r.xp))
    )
      return blank;
    const c = p.cup;
    if (
      c !== null &&
      (!['live', 'lost', 'won'].includes(c.status) ||
        !['locker', 'herausfordernd', 'gnadenlos'].includes(c.difficulty) ||
        ![1, 2, 3].includes(c.rounds.length) ||
        !c.rounds.every(
          (row, i) =>
            row.length === 4 / 2 ** i &&
            row.every(
              (t) =>
                Array.isArray(t.a) &&
                Array.isArray(t.b) &&
                t.a.length === 2 &&
                t.b.length === 2 &&
                isLineup([...t.a, ...t.b]) &&
                (t.score === undefined ||
                  (Array.isArray(t.score) &&
                    t.score.length === 2 &&
                    t.score.every((n) => Number.isInteger(n) && n >= 0 && n <= 3))),
            ),
        ))
    )
      return blank;
    return p;
  } catch {
    return blank;
  }
}
/** A career progress read from untrusted text, or null when it is not valid. */
export function parseProgress(raw: string | null): Progress | null {
  const p = decodeProgress(raw);
  return p === blank && raw !== JSON.stringify(blank) ? null : p;
}

const EXPORT_FORMAT = 'padel-pro-tour-carrera';
/** Text of a career backup file. The format and version let a later build read or reject it. */
export function exportCareer(progress: Progress): string {
  return JSON.stringify({ format: EXPORT_FORMAT, version: 1, progress }, null, 2);
}
/**
 * Reads a career backup file. Returns the progress, or an error in Spanish for the interface. The progress
 * goes through the same checks as the local save, so a damaged or edited file cannot load bad data.
 */
export function importCareer(text: string): { progress: Progress } | { error: string } {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return { error: 'El archivo no es una copia de la carrera.' };
  }
  const f = file as { format?: unknown; version?: unknown; progress?: unknown };
  if (!f || f.format !== EXPORT_FORMAT) return { error: 'El archivo no es una copia de la carrera.' };
  if (f.version !== 1) return { error: 'La copia es de una versión que este juego no reconoce.' };
  const progress = parseProgress(JSON.stringify(f.progress ?? null));
  if (!progress) return { error: 'La copia está dañada o incompleta. No se cambió tu carrera.' };
  return { progress };
}

function read() {
  try {
    return { progress: decodeProgress(localStorage.getItem(key)), saved: true };
  } catch {
    return { progress: blank, saved: false };
  }
}
function commit(progress: Progress) {
  let saved = true;
  try {
    localStorage.setItem(key, JSON.stringify(progress));
  } catch {
    saved = false;
  }
  return { progress, saved };
}
const counted = new WeakSet<MatchEngine>();
export const useCareer = create<{
  progress: Progress;
  saved: boolean;
  setCup: (cup: Cup | null) => void;
  replace: (progress: Progress) => void;
  finish: (e: MatchEngine, inCup: boolean) => void;
}>((set, get) => ({
  ...read(),
  setCup: (cup) => set(commit({ ...get().progress, cup })),
  replace: (progress) => set(commit(progress)),
  finish(e, inCup) {
    const s = e.match.score;
    if (!s.winner || counted.has(e)) return;
    const p = get().progress;
    let cup = p.cup,
      label = 'Amistoso';
    const win = s.winner === 'A';
    if (inCup) {
      if (!cup || cup.status !== 'live' || nextLineup(cup).some((id, i) => id !== e.players[i].athlete.id)) return;
      label = rounds[cup.rounds.length - 1];
      const g = s.sets[0].games;
      cup = advance(cup, [g.A, g.B]);
    }
    counted.add(e);
    const title = inCup && cup?.status === 'won' ? 1 : 0;
    const xp = 50 + Number(win) * 50 + 150 * title;
    const score = s.sets.map((r) => r.games.A + '–' + r.games.B).join(' / ');
    set(
      commit({
        cup,
        xp: p.xp + xp,
        matches: p.matches + 1,
        wins: p.wins + Number(win),
        titles: p.titles + title,
        perfects: p.perfects + e.stats.perfect,
        best: Math.max(p.best, e.stats.personalBest),
        history: [{ label, score, win, xp }, ...p.history].slice(0, 5),
      }),
    );
  },
}));
