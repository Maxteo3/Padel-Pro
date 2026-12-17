import { create } from 'zustand';
import type { MatchEngine } from '../game/match/MatchEngine';
import { ROSTER, type Lineup } from '../game/players/roster';
import type { MenuDifficulty } from './matchStore';
import {
  ACHIEVEMENTS,
  CONDITIONS,
  GEAR,
  SPONSORS,
  TIERS,
  seasonOf,
  type Effects,
  type Scene,
  type Stop,
} from '../story/data';
import {
  STARS,
  STORY_ATHLETES,
  circuitAthlete,
  fullName,
  makeProfile,
  register,
  seeded,
  storyProfile,
  type Style,
} from '../story/characters';
import * as S from '../story/scenes';

/**
 * Career story mode. A created player goes from the club to the Élite Masters over three seasons,
 * with a partner (chemistry), a nemesis, sponsors, fatigue and injuries, training between
 * tournaments, a ranking and story scenes before and after matches. Saved in this browser.
 */

export type Archetype = 'pegador' | 'muralla' | 'velocista' | 'tactico';
export const ARCHETYPES: Record<Archetype, { name: string; text: string; attrs: Attrs }> = {
  pegador: { name: 'Pegador', text: 'Remates que salen por tres. Potencia ante todo.', attrs: { power: 74, speed: 62, control: 60, stamina: 60 } },
  muralla: { name: 'Muralla', text: 'Defiende todo desde el fondo. Control y paciencia.', attrs: { power: 58, speed: 64, control: 74, stamina: 68 } },
  velocista: { name: 'Velocista', text: 'Llega a todas. Piernas incansables.', attrs: { power: 60, speed: 75, control: 61, stamina: 66 } },
  tactico: { name: 'Táctico', text: 'Lee el juego y coloca la pelota donde duele.', attrs: { power: 62, speed: 62, control: 72, stamina: 62 } },
};

export interface Attrs {
  power: number;
  speed: number;
  control: number;
  stamina: number;
}

export interface Hero {
  first: string;
  last: string;
  nickname: string;
  nationality: string;
  style: Style;
  beard: boolean;
  heightM: number;
  hand: 'right' | 'left';
  skin: string;
  hair: string;
  shirt: string;
  trim: string;
  shorts: string;
  number: string;
  archetype: Archetype;
  position: 'drive' | 'reves';
}

type Pair = [string, string];
interface Tie {
  a: Pair;
  b: Pair;
  /** Games of each pair, once played. */
  score?: [number, number];
  /** Text of the score, for the bracket. */
  text?: string;
  winner?: 'a' | 'b';
}
export type Approach = 'red' | 'reves' | 'piernas' | 'charla';
export const APPROACH_NAME: Record<Approach, string> = {
  red: 'Apretar en la red',
  reves: 'Cargar el juego al revés rival',
  piernas: 'Cuidar piernas',
  charla: 'Charla con tu pareja',
};
export interface StoryCup {
  season: number;
  stop: number;
  rounds: Tie[][];
  labels: string[];
  status: 'live' | 'won' | 'lost';
  approach: Approach | null;
  /** Stats of this tournament for the sponsor goals. */
  perfects: number;
  best: number;
  wins: number;
  blamed: boolean;
  /** The Masters was out of reach: this is the consolation open. */
  consolation?: boolean;
}

export interface Message {
  from: string;
  subject: string;
  body: string;
  read: boolean;
  tag: string;
}
export interface Post {
  author: string;
  handle: string;
  text: string;
  likes: number;
}
export interface Result {
  tag: string;
  label: string;
  rival: string;
  score: string;
  win: boolean;
}

export interface StoryData {
  version: 1;
  seed: number;
  hero: Hero;
  attrs: Attrs;
  xp: number;
  skillPoints: number;
  season: number;
  stop: number;
  days: number;
  morale: number;
  fatigue: number;
  injury: number;
  money: number;
  earned: number;
  fame: number;
  followers: number;
  heat: number;
  partner: 'rafa' | 'teo';
  chem: { rafa: number; teo: number };
  h2h: [number, number];
  sponsor: { id: string; satisfaction: number } | null;
  offers: string[];
  agent: boolean;
  gear: string[];
  equip: { paddle: string; shoes: string };
  inbox: Message[];
  feed: Post[];
  flags: Record<string, string | number | boolean>;
  trophies: { name: string; tag: string }[];
  achievements: string[];
  cup: StoryCup | null;
  scenes: Scene[];
  results: Result[];
  stats: { matches: number; wins: number; titles: number; perfects: number; best: number };
  points: { season: number; prev: number };
  report: { title: string; lines: string[]; win: boolean } | null;
  ended: boolean;
}

export const HERO_ID = 'st_hero';
const KEY = 'padel-pro-trayectoria-1';
const clamp = (n: number, a = 0, b = 100) => Math.max(a, Math.min(b, n));
const ATTR_CAP = 97;

// ---- profiles ---------------------------------------------------------------------------

export function heroProfile(d: Pick<StoryData, 'hero' | 'attrs'>, delta = { power: 0, speed: 0, control: 0 }) {
  const h = d.hero;
  return makeProfile({
    id: HERO_ID,
    name: fullName(h.first || 'Jugador', h.last || 'Pro'),
    nationality: h.nationality,
    heightM: h.heightM,
    hand: h.hand,
    style: h.style,
    beard: h.beard,
    number: h.number,
    shirt: h.shirt,
    trim: h.trim,
    shorts: h.shorts,
    skin: h.skin,
    hair: h.hair,
    power: d.attrs.power + delta.power,
    speed: d.attrs.speed + delta.speed,
    control: d.attrs.control + delta.control,
  });
}

function gearBonus(d: StoryData) {
  const out = { power: 0, speed: 0, control: 0, stamina: 0 };
  for (const g of GEAR) {
    const on = g.slot === 'care' ? d.gear.includes(g.id) : d.equip.paddle === g.id || d.equip.shoes === g.id;
    if (!on) continue;
    out.power += g.power ?? 0;
    out.speed += g.speed ?? 0;
    out.control += g.control ?? 0;
    out.stamina += g.stamina ?? 0;
  }
  return out;
}

/** Stats the hero takes onto the court today: gear, fatigue, injury, morale and the plan. */
export function effectiveDelta(d: StoryData, approach: Approach | null) {
  const g = gearBonus(d);
  const stamina = d.attrs.stamina + g.stamina;
  const tired = (Math.max(0, d.fatigue - 40) / 5) * (1.3 - stamina / 100);
  return {
    power: Math.round(g.power + (approach === 'red' ? 3 : approach === 'piernas' ? -2 : 0) - tired * 0.6 - d.injury * 3),
    speed: Math.round(g.speed - tired - d.injury * 6),
    control: Math.round(g.control + (d.morale - 50) / 10 + (approach === 'reves' ? 3 : 0) - tired * 0.4),
  };
}

function partnerProfile(d: StoryData, approach: Approach | null = null) {
  const chem = d.chem[d.partner] + (approach === 'charla' ? 8 : 0);
  return storyProfile(d.partner, d.season, {
    power: approach === 'red' ? 2 : 0,
    speed: Math.round((chem - 50) / 12),
    control: Math.round((chem - 50) / 7),
  });
}

/** Rebuilds every athlete a saved career refers to, so lineups stay valid. */
function ensureAthlete(id: string, season: number) {
  if (ROSTER[id] && !id.startsWith('st_')) return;
  if (id.startsWith('gen-')) {
    const [, level, seed] = id.split('-');
    register(circuitAthlete(id, Number(level), Number(seed)));
  } else if (id === 'st_kai') register(storyProfile('kai', season));
  else if (id === 'st_mateo') register(storyProfile('mateo', season));
  else if (id === 'st_rafa') register(storyProfile('rafa', season));
  else if (id === 'st_teo') register(storyProfile('teo', season));
}

function registerAll(d: StoryData) {
  register(heroProfile(d));
  for (const k of ['rafa', 'teo', 'kai', 'mateo'] as const) ensureAthlete('st_' + k, d.season);
  register(partnerProfile(d));
  for (const row of d.cup?.rounds ?? []) for (const t of row) [...t.a, ...t.b].forEach((id) => ensureAthlete(id, d.season));
}

// ---- ranking -----------------------------------------------------------------------------

export interface RankRow {
  name: string;
  points: number;
  hero?: boolean;
  nemesis?: boolean;
}

export function ranking(d: StoryData): RankRow[] {
  const r = seeded(d.seed + d.season * 977);
  const rows: RankRow[] = STARS.map((id) => {
    const p = ROSTER[id];
    return { name: p.name, points: Math.round((p.rating - 60) ** 2 * 9 * (0.85 + r() * 0.3)) };
  });
  const kai = [900, 3600, 7400, 8200][Math.min(d.season, 4) - 1];
  rows.push({ name: 'Kai Brenner', points: kai, nemesis: true });
  rows.push({ name: 'Mateo Sandoval', points: Math.round(kai * 0.86), nemesis: true });
  const names = seeded(d.seed);
  for (let i = 0; i < 64; i++) {
    const p = circuitAthlete('rank', 60, Math.floor(names() * 1e9));
    rows.push({ name: p.name.replace(' ', ' '), points: Math.round(2600 * Math.exp(-i / 16) * (0.9 + r() * 0.2)) });
  }
  rows.push({ name: fullName(d.hero.first, d.hero.last).replace(' ', ' '), points: heroPoints(d), hero: true });
  return rows.sort((a, b) => b.points - a.points);
}

export const heroPoints = (d: StoryData) => d.points.season + Math.round(d.points.prev * 0.5);
export const heroRank = (d: StoryData) => ranking(d).findIndex((r) => r.hero) + 1;

// ---- tournaments -----------------------------------------------------------------------

export function currentStop(d: StoryData): Stop {
  const stop = seasonOf(d.season).stops[d.stop];
  if (d.cup?.consolation)
    return { ...stop, name: 'Open de Consolación', tier: 3, nemesis: false, qualify: undefined, blurb: 'Mientras otros juegan el Masters, tú juegas por orgullo.' };
  return stop;
}

function drawField(d: StoryData, stop: Stop, consolation = false): StoryCup {
  const tier = TIERS[stop.tier];
  const r = seeded(d.seed * 31 + d.season * 101 + d.stop * 7 + 3);
  const us: Pair = [HERO_ID, 'st_' + d.partner];
  const nemesis: Pair = ['st_kai', 'st_mateo'];
  const gen = (n: number): string => {
    const level = Math.round(tier.level[0] + r() * (tier.level[1] - tier.level[0]));
    const id = `gen-${level}-${Math.floor(r() * 1e9) + n}`;
    ensureAthlete(id, d.season);
    return id;
  };
  const stars = stop.tier >= 3 ? [...STARS].sort(() => r() - 0.5) : [];
  const pick = (n: number): string => (stop.tier >= 3 && stars.length ? stars.pop()! : gen(n));
  const pair = (n: number): Pair => [pick(n * 2), pick(n * 2 + 1)];
  const withNemesis = stop.nemesis && !consolation;
  if (stop.kind === 'exhibition') {
    return {
      season: d.season,
      stop: d.stop,
      rounds: [[{ a: us, b: withNemesis ? nemesis : pair(0) }]],
      labels: ['Exhibición'],
      status: 'live',
      approach: null,
      perfects: 0,
      best: 0,
      wins: 0,
      blamed: false,
    };
  }
  const pairs: Pair[] = [us, pair(1), pair(2), pair(3), pair(4), pair(5), pair(6), withNemesis ? nemesis : pair(7)];
  const ties: Tie[] = [0, 2, 4, 6].map((i) => ({ a: pairs[i], b: pairs[i + 1] }));
  // Seed the nemesis in the other half of the draw: you can only meet them in the final.
  if (withNemesis) [ties[3].a, ties[3].b] = [ties[3].b, ties[3].a];
  return {
    season: d.season,
    stop: d.stop,
    rounds: [ties],
    labels: ['Cuartos', 'Semifinal', 'Final'],
    status: 'live',
    approach: null,
    perfects: 0,
    best: 0,
    wins: 0,
    blamed: false,
    consolation,
  };
}

const pairRating = (p: Pair) => ((ROSTER[p[0]]?.rating ?? 70) + (ROSTER[p[1]]?.rating ?? 70)) / 2;
const isNemesis = (p: Pair) => p.includes('st_kai');
export const pairName = (p: Pair) =>
  p.map((id) => (ROSTER[id]?.name ?? id).split(' ').slice(1).join(' ').replace(' ', ' ')).join(' / ');

function simulate(t: Tie, r: () => number): Tie {
  const boost = isNemesis(t.a) ? 6 : isNemesis(t.b) ? -6 : 0;
  const prob = 1 / (1 + Math.exp((pairRating(t.b) - pairRating(t.a) - boost) / 7));
  const s: [number, number] = [0, 0];
  while (Math.max(...s) < 3) s[r() < prob ? 0 : 1]++;
  return { ...t, score: s, text: s.join('–'), winner: s[0] > s[1] ? 'a' : 'b' };
}

/** The tie the hero plays next, if the cup is live. */
export function nextTie(cup: StoryCup | null): Tie | null {
  if (!cup || cup.status !== 'live') return null;
  return cup.rounds[cup.rounds.length - 1][0];
}

export interface MatchSetup {
  lineup: Lineup;
  difficulty: MenuDifficulty;
  format: 'corto' | 'set';
  label: string;
  nemesis: boolean;
}

/** Everything the match needs. Registers today's profiles of the hero and the partner. */
export function matchSetup(d: StoryData): MatchSetup | null {
  const cup = d.cup;
  const tie = nextTie(cup);
  if (!cup || !tie) return null;
  const stop = currentStop(d);
  const tier = TIERS[stop.tier];
  register(heroProfile(d, effectiveDelta(d, cup.approach)));
  register(partnerProfile(d, cup.approach));
  for (const id of tie.b) ensureAthlete(id, d.season);
  const nemesis = isNemesis(tie.b);
  const levels: MenuDifficulty[] = ['locker', 'herausfordernd', 'gnadenlos'];
  const base = levels.indexOf(tier.difficulty);
  const final = cup.rounds.length === cup.labels.length && cup.labels.length > 1;
  return {
    lineup: [...tie.a, ...tie.b] as Lineup,
    difficulty: levels[Math.min(2, base + (nemesis ? 1 : 0))],
    format: stop.longFinal && final ? 'set' : 'corto',
    label: cup.labels[cup.rounds.length - 1],
    nemesis,
  };
}

// ---- state helpers ----------------------------------------------------------------------

function ctx(d: StoryData): S.Ctx {
  return {
    first: d.hero.first,
    partner: STORY_ATHLETES[d.partner].name.split(' ')[0],
    partnerKey: d.partner,
    season: d.season,
    chem: d.chem[d.partner],
    fame: d.fame,
    fatigue: d.fatigue,
    morale: d.morale,
    rank: heroRank(d),
    money: d.money,
    heat: d.heat,
    flags: d.flags,
    sponsor: d.sponsor?.id ?? null,
  };
}

function apply(d: StoryData, fx: Effects | undefined): StoryData {
  if (!fx) return d;
  const n = { ...d, attrs: { ...d.attrs }, chem: { ...d.chem }, flags: { ...d.flags, ...(fx.flags ?? {}) } };
  if (fx.morale) n.morale = clamp(n.morale + fx.morale);
  if (fx.fatigue) n.fatigue = clamp(n.fatigue + fx.fatigue);
  if (fx.chem) n.chem[n.partner] = clamp(n.chem[n.partner] + fx.chem);
  if (fx.fame) n.fame = clamp(n.fame + fx.fame);
  if (fx.followers) n.followers = Math.max(0, n.followers + fx.followers);
  if (fx.money) n.money = Math.max(0, n.money + fx.money);
  if (fx.heat) n.heat = clamp(n.heat + fx.heat);
  if (fx.injury) n.injury = clamp(n.injury + fx.injury, 0, 3);
  for (const k of ['power', 'speed', 'control', 'stamina'] as const)
    if (fx[k]) n.attrs[k] = clamp(n.attrs[k] + fx[k]!, 40, ATTR_CAP);
  if (fx.satisfaction && n.sponsor) n.sponsor = { ...n.sponsor, satisfaction: clamp(n.sponsor.satisfaction + fx.satisfaction) };
  return n;
}

function mail(d: StoryData, from: string, subject: string, body: string): StoryData {
  return { ...d, inbox: [{ from, subject, body, read: false, tag: `T${d.season}` }, ...d.inbox].slice(0, 40) };
}

function post(d: StoryData, author: string, handle: string, text: string, likes: number): StoryData {
  return { ...d, feed: [{ author, handle, text, likes }, ...d.feed].slice(0, 30) };
}

function achieve(d: StoryData, ...ids: string[]): StoryData {
  const fresh = ids.filter((id) => ACHIEVEMENTS[id] && !d.achievements.includes(id));
  if (!fresh.length) return d;
  let n = { ...d, achievements: [...d.achievements, ...fresh] };
  for (const id of fresh) n = mail(n, 'Logro', '🏅 ' + ACHIEVEMENTS[id].name, ACHIEVEMENTS[id].text);
  return n;
}

function checkMilestones(d: StoryData): StoryData {
  const ids: string[] = [];
  const rank = heroRank(d);
  if (rank <= 50) ids.push('top50');
  if (rank <= 10) ids.push('top10');
  if (d.chem[d.partner] >= 100) ids.push('quimica');
  if (d.followers >= 50000) ids.push('viral');
  if (d.earned >= 100000) ids.push('millonario');
  if (d.sponsor) ids.push('patrocinio');
  return achieve(d, ...ids);
}

/** Moves to the stop the career points at: draws the field and queues its scenes. */
function arrive(d: StoryData): StoryData {
  let stop = seasonOf(d.season).stops[d.stop];
  let consolation = false;
  const scenes: Scene[] = [];
  const c = ctx(d);
  if (stop.qualify) {
    const ok = c.rank <= stop.qualify.rank || d.fame >= stop.qualify.fame;
    if (ok) scenes.push(...S.mastersQualified(c));
    else {
      consolation = true;
      scenes.push(...S.mastersMissed(c));
      stop = { ...stop, tier: 3, nemesis: false };
    }
  }
  if (d.season === 1 && d.stop === 3) scenes.push(S.challengerIntro());
  if (d.season === 2 && d.stop === 2) scenes.push(S.revengeIntro());
  const cup = drawField(d, stop, consolation);
  scenes.push(
    S.stopIntro(
      consolation ? 'Open de Consolación' : stop.name,
      TIERS[stop.tier].name,
      consolation ? 'Mientras otros juegan el Masters, tú juegas por orgullo.' : stop.blurb,
      CONDITIONS[stop.condition].text,
    ),
  );
  return { ...d, cup, scenes: [...d.scenes, ...scenes] };
}

function newStory(hero: Hero, attrs: Attrs): StoryData {
  const seed = Math.floor(Math.random() * 1e9);
  let d: StoryData = {
    version: 1,
    seed,
    hero,
    attrs,
    xp: 0,
    skillPoints: 0,
    season: 1,
    stop: 0,
    days: 0,
    morale: 60,
    fatigue: 10,
    injury: 0,
    money: 300,
    earned: 0,
    fame: 2,
    followers: 120,
    heat: 0,
    partner: 'rafa',
    chem: { rafa: 50, teo: 45 },
    h2h: [0, 0],
    sponsor: null,
    offers: ['club'],
    agent: false,
    gear: ['pala-club', 'zapas-basic'],
    equip: { paddle: 'pala-club', shoes: 'zapas-basic' },
    inbox: [],
    feed: [],
    flags: {},
    trophies: [],
    achievements: [],
    cup: null,
    scenes: [],
    results: [],
    stats: { matches: 0, wins: 0, titles: 0, perfects: 0, best: 0 },
    points: { season: 0, prev: 0 },
    report: null,
    ended: false,
  };
  registerAll(d);
  d = { ...d, scenes: S.prologue(ctx(d)) };
  d = mail(d, 'Marta Ibáñez', 'Bienvenida', 'Mañana a las 8 en la pista 3. Trae agua, ganas y la pala de siempre. — M.');
  d = mail(d, 'Club Náutico Brisa', 'Propuesta de patrocinio', 'Nos gustaría apoyarte esta temporada. Mira la pestaña Patrocinio.');
  d = post(d, 'Club Las Acacias', '@lasacacias', `¡Una de las nuestras salta al circuito! Suerte, ${hero.first} 💙`, 54);
  return arrive(d);
}

// ---- persistence ------------------------------------------------------------------------

function load(): StoryData | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!raw || raw.version !== 1 || !raw.hero || !raw.attrs) return null;
    registerAll(raw);
    return raw as StoryData;
  } catch {
    return null;
  }
}

function save(d: StoryData | null) {
  try {
    if (d) localStorage.setItem(KEY, JSON.stringify(d));
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
  return d;
}

const counted = new WeakSet<MatchEngine>();

interface StoryStore {
  data: StoryData | null;
  create: (hero: Hero, attrs: Attrs) => void;
  reset: () => void;
  /** Applies the choice of the first scene in the queue and removes it. */
  choose: (index: number | null) => void;
  week: (action: string) => string;
  train: (attr: keyof Attrs) => void;
  travel: () => void;
  prepare: () => void;
  signSponsor: (id: string) => void;
  buy: (id: string) => void;
  equip: (id: string) => void;
  readAll: () => void;
  dismissReport: () => void;
  finishMatch: (e: MatchEngine) => void;
}

export const useStory = create<StoryStore>((set, get) => {
  const commit = (d: StoryData | null) => set({ data: save(d) });
  const data = () => get().data!;
  return {
    data: load(),
    create(hero, attrs) {
      commit(newStory(hero, attrs));
    },
    reset() {
      commit(null);
    },
    choose(index) {
      let d = data();
      const scene = d.scenes[0];
      if (!scene) return;
      const choice = index === null ? undefined : scene.choices?.[index];
      d = apply({ ...d, scenes: d.scenes.slice(1) }, choice?.fx);
      if (choice?.fx?.satisfaction && choice.fx.satisfaction <= -10 && d.cup) d = { ...d, cup: { ...d.cup, blamed: true } };
      const act = choice?.action ?? '';
      if (act.startsWith('approach:') && d.cup) d = { ...d, cup: { ...d.cup, approach: act.slice(9) as Approach } };
      if (act === 'keepPartner') d = mail(d, 'Rafa Quiroga', '🤝', '¡Temporada 2, allá vamos! El lunes entreno doble.');
      if (act === 'switchPartner') {
        d = { ...d, partner: 'teo', chem: { ...d.chem, teo: 50 } };
        registerAll(d);
        d = mail(d, 'Teo Almirón', 'Hola, compañero', 'Encantado. Yo devuelvo todas; tú gana los puntos. ¿Trato?');
        d = post(d, 'Pádel Diario', '@padeldiario', `Bombazo: ${d.hero.first} ${d.hero.last} deja a Rafa Quiroga y jugará con Teo Almirón.`, 2300);
      }
      if (act === 'signAgent') d = { ...d, agent: true };
      commit(checkMilestones(d));
    },
    week(action) {
      let d = data();
      if (d.days <= 0) return 'No te quedan días libres antes del torneo.';
      let note = '';
      const r = Math.random();
      const grow = (attr: keyof Attrs, extra = 0) => {
        const v = d.attrs[attr];
        const chance = clamp((ATTR_CAP - v) / 30, 0.2, 1);
        if (Math.random() < chance) {
          d = apply(d, { [attr]: 1 + extra });
          return true;
        }
        return false;
      };
      switch (action) {
        case 'fisico': {
          const a = grow('speed');
          const b = grow('stamina');
          d = apply(d, { fatigue: 16, morale: -1 });
          note = a || b ? `Sudaste de lo lindo: ${a ? '+1 velocidad ' : ''}${b ? '+1 resistencia' : ''}.` : 'Sesión dura, pero hoy no notas la mejora.';
          break;
        }
        case 'tecnico': {
          const attr = d.attrs.power <= d.attrs.control ? 'power' : 'control';
          const focus = d.flags.foco ? 1 : 0;
          const ok = grow(attr, focus);
          d = apply(d, { fatigue: 12, flags: { foco: false } });
          note = ok ? `Marta te corrige el gesto: +${1 + focus} ${attr === 'power' ? 'potencia' : 'control'}.` : 'Repeticiones y más repeticiones. Mañana saldrá.';
          break;
        }
        case 'pareja':
          d = apply(d, { chem: d.flags.pacto ? 12 : 8, fatigue: 10 });
          note = 'Os entendéis mejor: la química sube.';
          break;
        case 'descanso':
          d = apply(d, { fatigue: -30, morale: 5, injury: -3 });
          note = 'Piernas nuevas. Fatiga −30.';
          break;
        case 'patrocinio': {
          if (!d.sponsor) return 'Necesitas un patrocinador.';
          const s = SPONSORS.find((x) => x.id === d.sponsor!.id)!;
          d = apply(d, { money: Math.round(s.fee * 0.5), satisfaction: 8, followers: 500, fatigue: 5 });
          note = `Sesión de fotos con ${s.name}: +${Math.round(s.fee * 0.5)} €.`;
          break;
        }
        case 'redes':
          if (r < 0.25) {
            d = apply(d, { morale: -6, heat: 5, satisfaction: -6, fame: 2 });
            d = post(d, 'Usuario anónimo', '@troll_padel', `Mucho postureo y poca bandeja, ${d.hero.first}…`, 320);
            note = 'Polémica en redes. Te ha afectado un poco.';
          } else {
            const gain = Math.round(1500 * (1 + d.fame / 30));
            d = apply(d, { fame: 4, followers: gain });
            d = post(d, fullName(d.hero.first, d.hero.last), '@' + d.hero.first.toLowerCase(), 'Entreno de hoy ✅ Gracias por el apoyo 💪', Math.round(gain / 3));
            note = `+${gain.toLocaleString('es')} seguidores.`;
          }
          break;
        case 'campus': {
          const cost = 1500 * d.season;
          if (d.money < cost) return `El campus cuesta ${cost.toLocaleString('es')} €.`;
          d = apply(d, { money: -cost, fatigue: 22, power: 1, control: 1, speed: 1 });
          note = 'Una semana brutal: +1 potencia, +1 control, +1 velocidad.';
          break;
        }
        default:
          return '';
      }
      d = { ...d, days: d.days - 1 };
      commit(checkMilestones(d));
      return note;
    },
    train(attr) {
      const d = data();
      if (d.skillPoints <= 0 || d.attrs[attr] >= ATTR_CAP) return;
      const n = apply({ ...d, skillPoints: d.skillPoints - 1 }, { [attr]: 1 });
      register(heroProfile(n));
      commit(n);
    },
    /** Leaves for the next tournament: unused days rest the legs, and something may happen. */
    travel() {
      let d = data();
      if (d.cup) return;
      d = apply(d, { fatigue: -6 * d.days - 8 });
      d = { ...d, days: 0 };
      if (d.injury > 0) d = { ...d, injury: d.injury - 1 };
      const c = ctx(d);
      const pool = S.EVENTS.filter((e) => e.when(c));
      if (pool.length && Math.random() < 0.55) d = { ...d, scenes: [...d.scenes, pool[Math.floor(Math.random() * pool.length)].scene(c)] };
      commit(arrive(d));
    },
    /** Pre-match scene: the coach or the partner explains the plan, and you pick one. */
    prepare() {
      const d = data();
      const tie = nextTie(d.cup);
      if (!tie || !d.cup) return;
      const stop = currentStop(d);
      const label = d.cup.labels[d.cup.rounds.length - 1];
      const nemesis = isNemesis(tie.b);
      const c = ctx(d);
      const lines = [
        `${label} contra ${pairName(tie.b)} (media ${Math.round(pairRating(tie.b))}).`,
        nemesis
          ? 'Brenner busca la víbora sobre tu revés y Sandoval te va a bombardear a globos. Hoy necesito la cabeza fría.'
          : CONDITIONS[stop.condition].text,
      ];
      if (d.fatigue > 60) lines.push(`Te veo cansado (fatiga ${Math.round(d.fatigue)}). Las piernas van a pesar.`);
      const choices = [
        { label: APPROACH_NAME.red, hint: '+3 potencia, más fatiga', action: 'approach:red' },
        { label: APPROACH_NAME.reves, hint: '+3 control', action: 'approach:reves' },
        { label: APPROACH_NAME.piernas, hint: '−2 potencia, menos fatiga', action: 'approach:piernas' },
      ];
      if (c.chem < 55) choices.push({ label: APPROACH_NAME.charla, hint: `+química hoy con ${c.partner}`, action: 'approach:charla' });
      const speaker = d.fatigue > 70 || c.chem < 45 ? ('partner' as const) : ('coach' as const);
      commit({
        ...d,
        scenes: [
          {
            id: 'pre-' + label,
            speaker,
            with: nemesis ? 'nemesis' : undefined,
            title: `Antes del partido · ${label}`,
            lines: speaker === 'partner' ? [`${c.first}, ¿cómo lo ves?`, ...lines] : lines,
            choices,
          },
          ...d.scenes,
        ],
      });
    },
    signSponsor(id) {
      const d = data();
      const s = SPONSORS.find((x) => x.id === id);
      if (!s) return;
      let n: StoryData = { ...d, sponsor: { id, satisfaction: 60 }, offers: d.offers.filter((o) => o !== id) };
      n = mail(n, s.name, 'Contrato firmado', `${s.personality} Lo que esperamos: ${s.demand}`);
      n = post(n, s.name, '@' + s.id, `Damos la bienvenida a ${d.hero.first} ${d.hero.last} a la familia 🖤`, 900);
      commit(achieve(n, 'patrocinio'));
    },
    buy(id) {
      const d = data();
      const g = GEAR.find((x) => x.id === id);
      if (!g || d.gear.includes(id)) return;
      const price = g.brand && d.sponsor?.id === g.brand ? Math.round(g.price / 2) : g.price;
      if (d.money < price) return;
      let n: StoryData = { ...d, money: d.money - price, gear: [...d.gear, id] };
      if (g.slot === 'paddle') n.equip = { ...n.equip, paddle: id };
      if (g.slot === 'shoes') n.equip = { ...n.equip, shoes: id };
      commit(n);
    },
    equip(id) {
      const d = data();
      const g = GEAR.find((x) => x.id === id);
      if (!g || !d.gear.includes(id) || g.slot === 'care') return;
      commit({ ...d, equip: { ...d.equip, [g.slot === 'paddle' ? 'paddle' : 'shoes']: id } });
    },
    readAll() {
      const d = data();
      commit({ ...d, inbox: d.inbox.map((m) => ({ ...m, read: true })) });
    },
    dismissReport() {
      commit({ ...data(), report: null });
    },
    finishMatch(e) {
      const st = get().data;
      if (!st || counted.has(e) || !e.match.score.winner) return;
      const cup = st.cup;
      const tie = nextTie(cup);
      if (!cup || !tie || e.players[0].athlete.id !== HERO_ID) return;
      counted.add(e);
      let d: StoryData = { ...st };
      const win = e.match.score.winner === 'A';
      const sets = e.match.score.sets;
      const games = sets[sets.length - 1]?.games ?? e.match.score.games;
      const text = sets.map((s) => s.games.A + '–' + s.games.B).join(' / ');
      const margin = Math.abs(games.A - games.B);
      let deficit = 0;
      for (const p of e.match.log) {
        const last = p.score.split(' ').pop()!.split('-').map(Number);
        deficit = Math.max(deficit, (last[1] ?? 0) - (last[0] ?? 0));
      }
      const comeback = win && deficit >= 2;
      const nemesis = isNemesis(tie.b);
      const stop = currentStop(d);
      const label = cup.labels[cup.rounds.length - 1];
      const long = sets.length > 1 || games.A + games.B > 6;

      // Body and mind.
      d = apply(d, {
        fatigue: 11 + (cup.approach === 'red' ? 4 : cup.approach === 'piernas' ? -5 : 0) + (long ? 5 : 0),
        morale: (win ? 6 : -6) + (nemesis ? (win ? 6 : -3) : 0),
        chem: win ? 3 : d.morale < 40 ? -6 : -3,
        fame: win ? 1 + stop.tier + (nemesis ? 6 : 0) : 0,
        followers: (win ? 300 : 80) * (stop.tier + 1) * (nemesis ? 3 : 1),
        heat: nemesis ? (win ? 10 : 4) : 0,
      });
      const xp = 25 + (win ? 20 : 0) + e.stats.perfect * 2 + (nemesis ? 20 : 0);
      const levelUps = Math.floor((d.xp + xp) / 100);
      d = {
        ...d,
        xp: (d.xp + xp) % 100,
        skillPoints: d.skillPoints + levelUps,
        h2h: nemesis ? [d.h2h[0] + Number(win), d.h2h[1] + Number(!win)] : d.h2h,
        stats: {
          matches: d.stats.matches + 1,
          wins: d.stats.wins + Number(win),
          titles: d.stats.titles,
          perfects: d.stats.perfects + e.stats.perfect,
          best: Math.max(d.stats.best, e.stats.personalBest),
        },
        results: [
          { tag: `T${d.season}`, label: `${stop.name} · ${label}`, rival: pairName(tie.b), score: text, win },
          ...d.results,
        ].slice(0, 12),
      };
      const ach = ['debut'];
      if (win) ach.push('primera');
      if (comeback) ach.push('remontada');
      if (win && Math.min(games.A, games.B) === 0) ach.push('rosco');
      if (win && nemesis) ach.push('nemesis');
      if (e.stats.personalBest >= 120) ach.push('canon');
      if (e.stats.perfect >= 8) ach.push('perfecto');
      d = achieve(d, ...ach);

      // Advance the draw.
      const r = seeded(d.seed + d.stats.matches * 13);
      const played = cup.rounds[cup.rounds.length - 1].map((t, i) =>
        i === 0 ? { ...t, score: [games.A, games.B] as [number, number], text, winner: (win ? 'a' : 'b') as 'a' | 'b' } : simulate(t, r),
      );
      const rounds = [...cup.rounds.slice(0, -1), played];
      let status: StoryCup['status'] = 'live';
      if (!win) status = 'lost';
      else if (played.length === 1) status = 'won';
      else {
        const winners = played.map((t) => (t.winner === 'a' ? t.a : t.b));
        const next: Tie[] = [];
        for (let i = 0; i < winners.length; i += 2) next.push({ a: winners[i], b: winners[i + 1] });
        rounds.push(next);
      }
      const nextCup: StoryCup = {
        ...cup,
        rounds,
        status,
        approach: null,
        perfects: cup.perfects + e.stats.perfect,
        best: Math.max(cup.best, e.stats.personalBest),
        wins: cup.wins + Number(win),
      };
      d = { ...d, cup: nextCup };

      const report = {
        title: (win ? 'Victoria' : 'Derrota') + ` · ${label}`,
        win,
        lines: [
          `${text} contra ${pairName(tie.b)}${comeback ? ' · ¡remontada!' : ''}`,
          `+${xp} XP${levelUps ? ` · ¡+${levelUps} punto de mejora!` : ''} · ${e.stats.perfect} golpes perfectos · máx. ${e.stats.personalBest} km/h`,
          `Fatiga ${Math.round(d.fatigue)} · Moral ${Math.round(d.morale)} · Química ${Math.round(d.chem[d.partner])}`,
        ],
      };
      const kind = win ? (comeback ? 'comeback' : margin >= 2 ? 'big' : 'close') : margin <= 1 ? 'lost-close' : 'lost-big';
      const c = ctx(d);
      const scenes: Scene[] = [S.pressScene(kind, c, nemesis)];
      if (nemesis)
        d = post(
          d,
          'Kai Brenner',
          '@kaibrenner',
          win ? 'Día malo. Pasa. La próxima no será tan fácil.' : `Gracias por el entreno, ${d.hero.first} 😉`,
          win ? 4100 : 9800,
        );
      d = post(
        d,
        'Pádel Diario',
        '@padeldiario',
        `${stop.name}: ${win ? 'victoria' : 'derrota'} de ${d.hero.first} ${d.hero.last} y ${c.partner} en ${label.toLowerCase()} (${text}).`,
        Math.round(80 * (stop.tier + 1) * (win ? 2 : 1)),
      );
      d = { ...d, report, scenes: [...d.scenes, ...scenes] };
      if (status !== 'live') d = finishTournament(d);
      commit(checkMilestones(d));
    },
  };
});

/** Prizes, points, sponsor review and the story beats that follow a tournament. */
function finishTournament(d: StoryData): StoryData {
  const cup = d.cup!;
  const stop = currentStop(d);
  const tier = TIERS[stop.tier];
  const exhibition = cup.labels.length === 1;
  // 0 champion, 1 final, 2 semifinal, 3 quarterfinal.
  const place = cup.status === 'won' ? 0 : exhibition ? 3 : cup.labels.length - cup.rounds.length + 1;
  const points = exhibition ? (cup.status === 'won' ? Math.round(tier.points[3] / 2) : 0) : tier.points[place];
  let prize = exhibition ? (cup.status === 'won' ? tier.prize[2] : tier.prize[3]) : tier.prize[place];
  const agentCut = d.agent ? Math.round(prize * 0.1) : 0;
  prize -= agentCut;
  let n: StoryData = {
    ...d,
    money: d.money + prize,
    earned: d.earned + prize,
    points: { ...d.points, season: d.points.season + points },
  };
  const placeName = exhibition ? (cup.status === 'won' ? 'Ganaste la exhibición' : 'Perdiste la exhibición') : ['Campeones', 'Finalistas', 'Semifinal', 'Cuartos de final'][place];
  n = mail(
    n,
    'Circuito',
    `${stop.name}: ${placeName}`,
    `Premio: ${prize.toLocaleString('es')} €${agentCut ? ` (Pepe se lleva ${agentCut.toLocaleString('es')} €)` : ''}. Puntos de ranking: +${points}.`,
  );
  if (cup.status === 'won' && !exhibition) {
    n = {
      ...n,
      trophies: [...n.trophies, { name: stop.name, tag: `T${n.season}` }],
      stats: { ...n.stats, titles: n.stats.titles + 1 },
    };
    n = apply(n, { fame: 4 + stop.tier * 2, morale: 10, chem: 6 });
    n = achieve(n, 'titulo');
    if (stop.name === 'ÉLITE MASTERS') n = achieve(n, 'masters');
  }
  // Sponsor review.
  if (n.sponsor) {
    const s = SPONSORS.find((x) => x.id === n.sponsor!.id)!;
    const met =
      s.id === 'club'
        ? cup.wins >= 1 && !cup.blamed
        : s.id === 'volt'
          ? cup.perfects >= 6 || cup.best >= 115
          : place <= 2 && n.fame >= 50;
    const pay = s.fee + (met ? s.bonus : 0);
    n = apply({ ...n, money: n.money + pay }, { satisfaction: met ? 10 : -15 });
    n = mail(n, s.name, met ? '¡Objetivo cumplido!' : 'Objetivo no cumplido', met ? `Bonus de ${s.bonus.toLocaleString('es')} € además de tu fijo de ${s.fee.toLocaleString('es')} €.` : `Recibes tu fijo de ${s.fee.toLocaleString('es')} €. Recuerda: ${s.demand}`);
    if (n.sponsor!.satisfaction <= 0) {
      n = mail({ ...n, sponsor: null }, s.name, 'Fin del contrato', 'Lamentamos comunicarte que no renovamos. Suerte en el futuro.');
      n = apply(n, { morale: -8 });
    }
  }
  // New offers.
  const offers = SPONSORS.filter(
    (s) =>
      s.id !== n.sponsor?.id &&
      !n.offers.includes(s.id) &&
      n.season >= s.requires.season &&
      n.fame >= s.requires.fame - (n.agent ? 10 : 0),
  ).map((s) => s.id);
  if (offers.length) {
    n = { ...n, offers: [...n.offers, ...offers] };
    for (const id of offers) n = mail(n, SPONSORS.find((s) => s.id === id)!.name, 'Nueva oferta', 'Queremos patrocinarte. Revisa la pestaña Patrocinio.');
  }

  const c = ctx(n);
  const scenes: Scene[] = [];
  const wasMasters = stop.name === 'ÉLITE MASTERS' || cup.consolation;
  if (n.season === 1 && n.stop === 0) scenes.push(...S.nemesisIntro(c));
  if (n.chem[n.partner] < 36 && !n.flags['crisis' + n.season]) {
    scenes.push(S.partnerCrisis(c));
    n = { ...n, flags: { ...n.flags, ['crisis' + n.season]: true } };
  } else if (n.season >= 2 && n.chem[n.partner] >= 72 && !n.flags.pacto && !n.flags.bondAsked) {
    scenes.push(S.partnerBond(c));
    n = { ...n, flags: { ...n.flags, bondAsked: true } };
  }
  n = { ...n, cup: null, stop: n.stop + 1, days: 3 };
  const season = seasonOf(n.season);
  if (n.stop >= season.stops.length) {
    // Season over.
    const rank = heroRank(n);
    scenes.push({
      id: 'season-' + n.season,
      speaker: 'narrator',
      title: `Fin de la ${season.title}`,
      lines: [
        `Ranking final: puesto ${rank}. Títulos: ${n.trophies.filter((t) => t.tag === 'T' + n.season).length}.`,
        `Objetivo: ${season.goal}`,
      ],
    });
    if (n.season === 1) scenes.push(...S.seasonOneEnd(c));
    if (n.season === 2) scenes.push(...S.seasonTwoEnd(c));
    if (n.season === 3 && !n.ended) {
      scenes.push(...S.ending(c, !!wasMasters && cup.status === 'won' && !cup.consolation));
      n = { ...n, ended: true };
    }
    n = {
      ...n,
      season: n.season + 1,
      stop: 0,
      points: { season: 0, prev: n.points.season },
      flags: { ...n.flags, bondAsked: false },
    };
    registerAll(n);
    const c2 = ctx(n);
    if (n.season === 2) scenes.push(...S.seasonTwoStart(c2));
    if (n.season === 3) scenes.push(...S.seasonThreeStart(c2));
  }
  return { ...n, scenes: [...n.scenes, ...scenes] };
}
