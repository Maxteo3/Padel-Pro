import { ROSTER, RANKING, type PlayerProfile } from '../game/players/roster';
import { portraits } from '../components/UI/portraits';

/**
 * Characters of the career story and the procedural athletes of the lower circuits. They are full
 * player profiles, so the match engine and the 3D rig use them like any athlete of the roster.
 */

export type Style = PlayerProfile['style'];

export interface ProfileSpec {
  id: string;
  name: string;
  nationality: string;
  heightM: number;
  hand: 'right' | 'left';
  style: Style;
  beard: boolean;
  number: string;
  shirt: string;
  trim: string;
  shorts: string;
  skin: string;
  hair: string;
  power: number;
  speed: number;
  control: number;
}

const FEMALE: Style[] = ['visor', 'bun', 'braid'];
const clampStat = (n: number) => Math.max(40, Math.min(99, Math.round(n)));

export function makeProfile(s: ProfileSpec): PlayerProfile {
  const power = clampStat(s.power),
    speed = clampStat(s.speed),
    control = clampStat(s.control);
  return {
    id: s.id,
    name: s.name,
    nationality: s.nationality,
    heightM: s.heightM,
    dominantHand: s.hand,
    category: FEMALE.includes(s.style) ? 'female' : 'male',
    style: s.style,
    beard: s.beard && !FEMALE.includes(s.style),
    number: s.number,
    shirt: s.shirt,
    trim: s.trim,
    shorts: s.shorts,
    skin: s.skin,
    hair: s.hair,
    shoes: FEMALE.includes(s.style) ? s.shirt : s.shorts,
    power,
    speed,
    control,
    rating: Math.round((power + speed + control) / 3),
  };
}

/** Name with a two-word surname kept together: the shirt and labels use the second word. */
export function fullName(first: string, last: string) {
  return first.trim().replace(/\s+/g, ' ') + ' ' + last.trim().replace(/\s+/g, ' ');
}

/** Puts a profile in the roster and gives it a portrait. Replaces an older copy with the same id. */
export function register(p: PlayerProfile) {
  ROSTER[p.id] = p;
  portraits[p.id] = avatar(p);
}

/** Portrait drawn from the profile: kit, skin, hair style and beard. */
export function avatar(p: Pick<PlayerProfile, 'shirt' | 'trim' | 'skin' | 'hair' | 'style' | 'beard' | 'number'>) {
  const hair = (() => {
    switch (p.style) {
      case 'band':
        return `<path d="M33 52 Q34 22 60 21 Q86 22 87 52 Q80 40 60 38 Q40 40 33 52Z" fill="${p.hair}"/><rect x="33" y="40" width="54" height="8" rx="3" fill="${p.trim}"/>`;
      case 'visor':
        return `<path d="M34 56 Q33 24 60 23 Q87 24 86 56 Q82 40 60 39 Q38 40 34 56Z" fill="${p.hair}"/><path d="M30 44 Q60 32 90 44 L96 50 Q60 42 24 50Z" fill="${p.shirt}" stroke="${p.trim}" stroke-width="2"/><path d="M84 52 Q96 66 90 84 Q86 70 80 60Z" fill="${p.hair}"/>`;
      case 'bun':
        return `<circle cx="60" cy="17" r="11" fill="${p.hair}"/><path d="M34 54 Q33 24 60 23 Q87 24 86 54 Q80 38 60 37 Q40 38 34 54Z" fill="${p.hair}"/>`;
      case 'braid':
        return `<path d="M34 56 Q33 24 60 23 Q87 24 86 56 Q80 38 60 37 Q40 38 34 56Z" fill="${p.hair}"/><path d="M82 50 Q94 70 86 96" stroke="${p.hair}" stroke-width="9" fill="none" stroke-linecap="round"/>`;
      case 'cap':
        return `<path d="M33 50 Q34 22 60 22 Q86 22 87 50Z" fill="${p.shirt}"/><path d="M33 48 Q60 42 98 50 Q66 52 33 52Z" fill="${p.trim}"/>`;
      case 'crop':
        return `<path d="M35 46 Q36 24 60 24 Q84 24 85 46 Q78 36 60 35 Q42 36 35 46Z" fill="${p.hair}"/>`;
      case 'curls':
        return [36, 46, 56, 66, 76, 84, 40, 80]
          .map((x, i) => `<circle cx="${x}" cy="${i > 5 ? 40 : 30 + (i % 2) * 4}" r="9" fill="${p.hair}"/>`)
          .join('');
      default:
        return `<path d="M33 50 Q30 22 62 21 Q90 22 87 46 Q70 30 40 46Z" fill="${p.hair}"/>`;
    }
  })();
  const beard = p.beard
    ? `<path d="M40 64 Q42 90 60 92 Q78 90 80 64 Q74 80 60 80 Q46 80 40 64Z" fill="${p.hair}" opacity=".85"/>`
    : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d3d6e"/><stop offset="1" stop-color="#0a1428"/></linearGradient></defs><rect width="120" height="120" fill="url(#g)"/><path d="M14 120 Q18 92 44 88 L76 88 Q102 92 106 120Z" fill="${p.shirt}"/><path d="M48 88 L60 100 L72 88" fill="none" stroke="${p.trim}" stroke-width="4"/><text x="88" y="114" font-family="Arial" font-weight="900" font-style="italic" font-size="14" fill="${p.trim}">${p.number}</text><rect x="51" y="70" width="18" height="20" rx="6" fill="${p.skin}"/><ellipse cx="60" cy="56" rx="25" ry="29" fill="${p.skin}"/><circle cx="50" cy="56" r="2.6" fill="#16121a"/><circle cx="70" cy="56" r="2.6" fill="#16121a"/><path d="M53 70 Q60 74 67 70" stroke="#5b2f2a" stroke-width="2" fill="none" stroke-linecap="round"/>${beard}${hair}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

/** People of the story, by role. Their profiles grow with the seasons (see `storyProfile`). */
export const CAST = {
  coach: { name: 'Marta Ibáñez', role: 'Tu entrenadora', skin: '#d3987d', hair: '#8a8a8a', shirt: '#0f5e57', trim: '#9ff3e4', style: 'bun' as Style, beard: false, number: 'C' },
  press: { name: 'Clara Fuentes', role: 'Periodista · Pádel Diario', skin: '#e3ab87', hair: '#462536', shirt: '#5b2d7a', trim: '#f0c7ff', style: 'braid' as Style, beard: false, number: 'P' },
  agent: { name: 'Pepe Lagos', role: 'Representante', skin: '#bb7a60', hair: '#160f21', shirt: '#1d1d24', trim: '#e2c24a', style: 'sweep' as Style, beard: true, number: '%' },
  family: { name: 'Mamá', role: 'Mensaje', skin: '#d3987d', hair: '#a3714f', shirt: '#cf754b', trim: '#ffe3c7', style: 'bun' as Style, beard: false, number: '♥' },
  narrator: { name: 'Pádel Pro Tour', role: '', skin: '#c4d0e4', hair: '#c4d0e4', shirt: '#0b1a33', trim: '#39edea', style: 'crop' as Style, beard: false, number: '★' },
} as const;
export type CastId = keyof typeof CAST;

/** Story athletes. Base ratings for season 1; each season adds `grow` to every stat. */
export const STORY_ATHLETES: Record<string, ProfileSpec & { grow: number; bio: string; role: string }> = {
  rafa: {
    id: 'st_rafa', name: 'Rafa Quiroga', nationality: 'ARG', heightM: 1.86, hand: 'right', style: 'curls', beard: true, number: '9',
    shirt: '#e2462f', trim: '#ffd25a', shorts: '#16192a', skin: '#c98a62', hair: '#20141a',
    power: 74, speed: 64, control: 58, grow: 5,
    role: 'Tu primer compañero', bio: 'Pegador explosivo del club. Un remate que asusta y una cabeza que a veces se va del partido.',
  },
  teo: {
    id: 'st_teo', name: 'Teo Almirón', nationality: 'URU', heightM: 1.78, hand: 'left', style: 'crop', beard: false, number: '4',
    shirt: '#2a7de1', trim: '#c9f1ff', shorts: '#f1f3ff', skin: '#e3ab87', hair: '#5a3a22',
    power: 62, speed: 78, control: 76, grow: 5,
    role: 'Defensor incansable', bio: 'Zurdo, devuelve todo. No tiene remate, pero nunca regala un punto.',
  },
  kai: {
    id: 'st_kai', name: 'Kai Brenner', nationality: 'DEU', heightM: 1.9, hand: 'right', style: 'sweep', beard: false, number: '1',
    shirt: '#121212', trim: '#d6ff3f', shorts: '#121212', skin: '#f0c4a0', hair: '#e4c27a',
    power: 72, speed: 72, control: 70, grow: 7,
    role: 'Tu némesis', bio: 'Joven promesa con una víbora letal. Arrogante, rapidísimo y convencido de que el circuito es suyo.',
  },
  mateo: {
    id: 'st_mateo', name: 'Mateo Sandoval', nationality: 'ESP', heightM: 1.81, hand: 'left', style: 'band', beard: true, number: '33',
    shirt: '#121212', trim: '#d6ff3f', shorts: '#2a2a2a', skin: '#bb7a60', hair: '#3a3a3a',
    power: 66, speed: 64, control: 78, grow: 6,
    role: 'Veterano táctico', bio: 'Compañero de Kai. Lee todos tus globos y sabe exactamente cuándo bajar el ritmo.',
  },
};
export type StoryAthlete = keyof typeof STORY_ATHLETES;

/** Profile of a story athlete for a season, with an optional chemistry bonus (partner). */
export function storyProfile(key: StoryAthlete, season: number, bonus = { power: 0, speed: 0, control: 0 }) {
  const a = STORY_ATHLETES[key];
  const g = a.grow * Math.min(season - 1, 4);
  return makeProfile({
    ...a,
    power: a.power + g + bonus.power,
    speed: a.speed + g + bonus.speed,
    control: a.control + g + bonus.control,
  });
}

// ---- generated athletes for the circuit --------------------------------------------------

const FIRST_M = ['Pablo', 'Javi', 'Sergio', 'Marcos', 'Lucas', 'Adrián', 'Diego', 'Joaquín', 'Bruno', 'Fede', 'Iván', 'Martín', 'Óscar', 'Raúl', 'Tiago', 'Gonzalo', 'Ramiro', 'Nacho', 'Fran', 'Agus'];
const FIRST_F = ['Lucía', 'Paula', 'Carla', 'Ana', 'Julia', 'Marta', 'Elena', 'Sara', 'Noa', 'Irene', 'Abril', 'Malena'];
const LAST = ['Gómez', 'Castro', 'Navarro', 'Ruiz', 'Herrera', 'Molina', 'Ortiz', 'Delgado', 'Prieto', 'Campos', 'Rey', 'Benítez', 'Fuentes', 'Lorenzo', 'Medina', 'Crespo', 'Iglesias', 'Pastor', 'Vidal', 'Rojas', 'Acosta', 'Ferreira', 'Luna', 'Sosa', 'Quintana', 'Barrios'];
const NATIONS = ['ESP', 'ARG', 'ESP', 'ESP', 'MEX', 'URU', 'CHI', 'POR', 'ITA', 'FRA', 'PAR', 'ESP', 'ARG'];
const KITS: [string, string, string][] = [
  ['#1f8a5b', '#c8ffde', '#0f1b16'], ['#e2c24a', '#1b2a52', '#1b2a52'], ['#7a2d5b', '#ffc7e6', '#1d1020'], ['#2f6fd8', '#ffffff', '#ffffff'],
  ['#d8504a', '#ffe0a0', '#232323'], ['#3b3f4f', '#7affd8', '#3b3f4f'], ['#f08a2e', '#2a1a10', '#2a1a10'], ['#6c5ce7', '#e0dcff', '#1c1838'],
  ['#0aa4b5', '#d9fbff', '#0c2a30'], ['#ffffff', '#ff4f6d', '#1c2336'], ['#9fcb36', '#1d2a10', '#ffffff'], ['#b0323a', '#ffffff', '#ffffff'],
];
const SKINS = ['#f0c4a0', '#e3ab87', '#d3987d', '#c98a62', '#bb7a60', '#a86852', '#774741', '#5e3a2e'];
const HAIRS = ['#20141a', '#3a2418', '#5a3a22', '#a3714f', '#c9a36b', '#e4c27a', '#2c1e2a', '#8a8a8a'];
const STYLES: Style[] = ['band', 'cap', 'crop', 'curls', 'sweep', 'band', 'crop', 'visor', 'bun', 'braid'];

/** Deterministic random generator, so a saved career rebuilds the same athletes. */
export function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/** One athlete of the circuit with a rating close to `level`. */
export function circuitAthlete(id: string, level: number, seed: number): PlayerProfile {
  const r = seeded(seed);
  const pick = <T,>(list: readonly T[]) => list[Math.floor(r() * list.length)];
  const style = pick(STYLES);
  const female = FEMALE.includes(style);
  const kit = pick(KITS);
  const spread = () => level + (r() - 0.5) * 8;
  return makeProfile({
    id,
    name: fullName(pick(female ? FIRST_F : FIRST_M), pick(LAST)),
    nationality: pick(NATIONS),
    heightM: female ? 1.62 + r() * 0.16 : 1.72 + r() * 0.2,
    hand: r() < 0.18 ? 'left' : 'right',
    style,
    beard: !female && r() < 0.35,
    number: String(1 + Math.floor(r() * 40)).padStart(2, '0'),
    shirt: kit[0],
    trim: kit[1],
    shorts: kit[2],
    skin: pick(SKINS),
    hair: pick(HAIRS),
    power: spread(),
    speed: spread(),
    control: spread(),
  });
}

/** Ids of the original roster, for the stars of the top circuit. */
export const STARS = RANKING.map((p) => p.id);
