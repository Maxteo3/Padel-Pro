import type { MenuDifficulty } from '../stores/matchStore';

/** Speakers of the story scenes. `partner` and `nemesis` follow the current story. */
export type Speaker = 'coach' | 'press' | 'agent' | 'family' | 'narrator' | 'partner' | 'nemesis' | 'nemesis2' | 'hero' | 'sponsor';

/** Changes a choice makes. Numbers are added; `flags` are set. */
export interface Effects {
  morale?: number;
  fatigue?: number;
  chem?: number;
  fame?: number;
  followers?: number;
  money?: number;
  heat?: number;
  power?: number;
  speed?: number;
  control?: number;
  stamina?: number;
  satisfaction?: number;
  injury?: number;
  flags?: Record<string, string | number | boolean>;
}

export interface Choice {
  label: string;
  hint?: string;
  fx?: Effects;
  /** Line the speaker answers with after the choice. */
  reply?: string;
  /** Special action handled by the story store. */
  action?: string;
}

export interface Scene {
  id: string;
  speaker: Speaker;
  /** Second face on the scene, if any. */
  with?: Speaker;
  title?: string;
  lines: string[];
  choices?: Choice[];
  mood?: 'tense' | 'happy' | 'calm';
}

// ---- circuits ---------------------------------------------------------------------------

export interface Tier {
  name: string;
  difficulty: MenuDifficulty;
  /** Typical rating of the field. */
  level: [number, number];
  /** Ranking points and prize money by result: champion, final, semifinal, quarterfinal. */
  points: [number, number, number, number];
  prize: [number, number, number, number];
}

export const TIERS: Tier[] = [
  { name: 'Circuito Local', difficulty: 'locker', level: [56, 66], points: [100, 60, 35, 15], prize: [400, 200, 100, 50] },
  { name: 'Circuito Regional', difficulty: 'locker', level: [64, 74], points: [250, 150, 90, 45], prize: [1500, 800, 400, 200] },
  { name: 'Challenger Nacional', difficulty: 'herausfordernd', level: [70, 80], points: [600, 360, 220, 110], prize: [5000, 2500, 1200, 600] },
  { name: 'Pro Tour', difficulty: 'herausfordernd', level: [77, 87], points: [1500, 900, 540, 270], prize: [15000, 8000, 4000, 2000] },
  { name: 'Élite Masters', difficulty: 'gnadenlos', level: [82, 93], points: [3000, 1800, 1080, 540], prize: [60000, 30000, 15000, 7000] },
];

export type Condition = 'indoor' | 'calor' | 'viento' | 'noche' | 'lluvia';
export const CONDITIONS: Record<Condition, { name: string; text: string }> = {
  indoor: { name: 'Pista cubierta', text: 'Pista cubierta y rápida: la pelota sale viva del cristal.' },
  calor: { name: 'Calor', text: 'Mucho calor: la pelota vuela y las piernas pesan antes.' },
  viento: { name: 'Viento', text: 'Viento cruzado: cuidado con los globos.' },
  noche: { name: 'Noche', text: 'Partido nocturno con luces: pista lenta y público encendido.' },
  lluvia: { name: 'Humedad', text: 'Ha llovido: la pelota pesa y cuesta sacarla por tres.' },
};

export interface Stop {
  name: string;
  tier: number;
  kind: 'cup' | 'exhibition';
  condition: Condition;
  /** Finals at this stop are played to one set instead of three games. */
  longFinal?: boolean;
  /** Story key: the nemesis is seeded to meet you here. */
  nemesis?: boolean;
  /** Only reachable with enough ranking or fame (the Masters). */
  qualify?: { rank: number; fame: number };
  blurb: string;
}

export interface Season {
  title: string;
  subtitle: string;
  goal: string;
  stops: Stop[];
}

export const SEASONS: Season[] = [
  {
    title: 'Temporada 1',
    subtitle: 'El ascenso',
    goal: 'Ganar un torneo local y entrar en el Top 80 del ranking.',
    stops: [
      { name: 'Torneo de bienvenida del Club', tier: 0, kind: 'exhibition', condition: 'noche', blurb: 'Tu primer partido con Rafa delante de la gente del club.' },
      { name: 'Open Local de Primavera', tier: 0, kind: 'cup', condition: 'calor', blurb: 'Ocho parejas del barrio con ganas de bajarte los humos.' },
      { name: 'Nocturno de Verano', tier: 0, kind: 'cup', condition: 'noche', nemesis: true, blurb: 'Las gradas llenas y un invitado inesperado en el cuadro.' },
      { name: 'Challenger Regional', tier: 1, kind: 'cup', condition: 'viento', blurb: 'Aquí ya nadie regala nada. Puntos de ranking de verdad.' },
      { name: 'Máster Regional', tier: 1, kind: 'cup', condition: 'indoor', nemesis: true, longFinal: true, blurb: 'Cierre de temporada. Solo los mejores del año.' },
    ],
  },
  {
    title: 'Temporada 2',
    subtitle: 'El salto a la élite y la revancha',
    goal: 'Ganar a Kai Brenner y entrar en el Top 40.',
    stops: [
      { name: 'Nacional de Pretemporada', tier: 2, kind: 'cup', condition: 'calor', blurb: 'Primer torneo del nivel nacional. Te miran con curiosidad.' },
      { name: 'Open de la Costa', tier: 2, kind: 'cup', condition: 'viento', blurb: 'Brisa de mar y pistas de exterior. Globos con trampa.' },
      { name: 'Exhibición benéfica: la revancha', tier: 2, kind: 'exhibition', condition: 'noche', nemesis: true, blurb: 'Un partido a solas contra Brenner y Sandoval. Televisado.' },
      { name: 'Pro Tour · Valle Alto', tier: 3, kind: 'cup', condition: 'lluvia', blurb: 'Tu debut en el Pro Tour. Las estrellas del circuito.' },
      { name: 'Final Nacional', tier: 3, kind: 'cup', condition: 'indoor', nemesis: true, longFinal: true, blurb: 'El cierre del año. Brenner quiere su revancha.' },
    ],
  },
  {
    title: 'Temporada 3',
    subtitle: 'Masters y consagración',
    goal: 'Clasificarte para el Élite Masters y levantarlo.',
    stops: [
      { name: 'Open Internacional', tier: 3, kind: 'cup', condition: 'indoor', blurb: 'Parejas de todo el mundo. Aquí se ganan las invitaciones.' },
      { name: 'Pro Tour · Puerto Norte', tier: 3, kind: 'cup', condition: 'viento', nemesis: true, blurb: 'Torneo grande. Kai Brenner es primer cabeza de serie.' },
      { name: 'Open de las Estrellas', tier: 4, kind: 'cup', condition: 'calor', blurb: 'El último torneo antes del Masters. Cada punto cuenta.' },
      { name: 'ÉLITE MASTERS', tier: 4, kind: 'cup', condition: 'noche', nemesis: true, longFinal: true, qualify: { rank: 16, fame: 60 }, blurb: 'Las ocho mejores parejas del año. El final de la historia.' },
    ],
  },
];

/** Seasons after the story: the same Pro Tour year with the Masters at the end. */
export function freeSeason(n: number): Season {
  return {
    title: 'Temporada ' + n,
    subtitle: 'Leyenda del circuito',
    goal: 'Defender tu ranking y volver a ganar el Masters.',
    stops: [
      { name: 'Open Internacional', tier: 3, kind: 'cup', condition: 'indoor', blurb: 'Arranca un nuevo año.' },
      { name: 'Grand Slam del Atlántico', tier: 4, kind: 'cup', condition: 'viento', nemesis: true, blurb: 'Uno de los grandes del calendario.' },
      { name: 'Pro Tour · Sierra', tier: 3, kind: 'cup', condition: 'calor', blurb: 'Altura, pelota rápida y calor.' },
      { name: 'Open de las Estrellas', tier: 4, kind: 'cup', condition: 'noche', blurb: 'Antesala del Masters.' },
      { name: 'ÉLITE MASTERS', tier: 4, kind: 'cup', condition: 'indoor', nemesis: true, longFinal: true, qualify: { rank: 16, fame: 60 }, blurb: 'Las ocho mejores parejas del año.' },
    ],
  };
}

export function seasonOf(n: number): Season {
  return SEASONS[n - 1] ?? freeSeason(n);
}

// ---- sponsors -----------------------------------------------------------------------------

export interface Sponsor {
  id: string;
  name: string;
  personality: string;
  demand: string;
  /** Money for every tournament played. */
  fee: number;
  /** Bonus when the demand is met in a tournament. */
  bonus: number;
  /** Needed to receive the offer. */
  requires: { fame: number; season: number };
  color: string;
}

export const SPONSORS: Sponsor[] = [
  {
    id: 'club',
    name: 'Club Náutico Brisa',
    personality: 'El club de tu barrio. Valora la regularidad y no perder los estribos.',
    demand: 'Ganar al menos un partido por torneo y no hablar mal de tu pareja.',
    fee: 250,
    bonus: 300,
    requires: { fame: 0, season: 1 },
    color: '#3fb4ff',
  },
  {
    id: 'volt',
    name: 'Volt Rackets',
    personality: 'Marca técnica de palas. Quiere espectáculo: winners y remates vistosos.',
    demand: 'Conseguir 6 golpes perfectos o un golpe de 115 km/h en el torneo.',
    fee: 900,
    bonus: 1400,
    requires: { fame: 25, season: 1 },
    color: '#d6ff3f',
  },
  {
    id: 'titan',
    name: 'Titán Sports',
    personality: 'La marca top del circuito. Solo patrocina ganadores con buena imagen.',
    demand: 'Llegar a semifinales en cada torneo y mantener la fama por encima de 50.',
    fee: 6000,
    bonus: 9000,
    requires: { fame: 50, season: 2 },
    color: '#ffb62e',
  },
];

// ---- equipment ------------------------------------------------------------------------------

export interface Gear {
  id: string;
  slot: 'paddle' | 'shoes' | 'care';
  name: string;
  text: string;
  price: number;
  power?: number;
  speed?: number;
  control?: number;
  stamina?: number;
  /** Sold at half price by this sponsor. */
  brand?: string;
}

export const GEAR: Gear[] = [
  { id: 'pala-club', slot: 'paddle', name: 'Pala del Club', text: 'La de toda la vida. Ni frío ni calor.', price: 0 },
  { id: 'volt-spark', slot: 'paddle', name: 'Volt Spark', text: 'Redonda y blanda. +3 control.', price: 900, control: 3, brand: 'volt' },
  { id: 'volt-thunder', slot: 'paddle', name: 'Volt Thunder', text: 'Diamante para pegadores. +4 potencia.', price: 1800, power: 4, brand: 'volt' },
  { id: 'titan-carbon', slot: 'paddle', name: 'Titán Carbon Pro', text: 'Carbono 18K. +4 potencia, +3 control.', price: 7500, power: 4, control: 3, brand: 'titan' },
  { id: 'titan-elite', slot: 'paddle', name: 'Titán Élite X', text: 'La pala de los campeones. +6 potencia, +5 control.', price: 22000, power: 6, control: 5, brand: 'titan' },
  { id: 'zapas-basic', slot: 'shoes', name: 'Zapatillas básicas', text: 'Cumplen.', price: 0 },
  { id: 'zapas-grip', slot: 'shoes', name: 'Grip Pro', text: 'Suela espiga. +3 velocidad.', price: 1100, speed: 3 },
  { id: 'zapas-aero', slot: 'shoes', name: 'Aero Run', text: 'Ligerísimas. +5 velocidad.', price: 5200, speed: 5, brand: 'titan' },
  { id: 'fisio', slot: 'care', name: 'Plan de fisioterapia', text: 'Recuperas mejor. +6 resistencia, para siempre.', price: 2600, stamina: 6 },
  { id: 'nutricion', slot: 'care', name: 'Nutricionista', text: 'Llegas más fresco a las finales. +6 resistencia.', price: 6000, stamina: 6 },
];

// ---- weekly actions -------------------------------------------------------------------------

export interface WeekAction {
  id: string;
  name: string;
  text: string;
  icon: string;
}

export const WEEK_ACTIONS: WeekAction[] = [
  { id: 'fisico', name: 'Entrenamiento físico', text: 'Velocidad y resistencia. Cansa bastante.', icon: '🏃' },
  { id: 'tecnico', name: 'Entrenamiento técnico', text: 'Potencia o control con Marta.', icon: '🎯' },
  { id: 'pareja', name: 'Entrenar con tu pareja', text: 'Más química en la pista.', icon: '🤝' },
  { id: 'descanso', name: 'Descanso y fisio', text: 'Quita fatiga y cura molestias.', icon: '🛌' },
  { id: 'patrocinio', name: 'Acto de patrocinio', text: 'Dinero y contento al patrocinador.', icon: '📸' },
  { id: 'redes', name: 'Redes y prensa', text: 'Fama y seguidores… con riesgo de polémica.', icon: '📱' },
  { id: 'campus', name: 'Campus intensivo', text: 'Una semana de alto rendimiento. Cuesta dinero.', icon: '⛺' },
];

// ---- achievements ---------------------------------------------------------------------------

export const ACHIEVEMENTS: Record<string, { name: string; text: string }> = {
  debut: { name: 'Debut', text: 'Jugaste tu primer partido de la trayectoria.' },
  primera: { name: 'Primera victoria', text: 'Ganaste tu primer partido.' },
  titulo: { name: 'Campeón', text: 'Ganaste tu primer torneo.' },
  remontada: { name: 'Remontada', text: 'Ganaste un partido yendo dos juegos abajo.' },
  rosco: { name: 'Rosco', text: 'Ganaste un partido sin ceder un juego.' },
  nemesis: { name: 'Cazador', text: 'Ganaste a Kai Brenner.' },
  quimica: { name: 'Química perfecta', text: 'Llegaste a 100 de química con tu pareja.' },
  canon: { name: 'Cañón', text: 'Pegaste un golpe a 120 km/h o más.' },
  perfecto: { name: 'Reloj suizo', text: '8 golpes perfectos en un partido.' },
  patrocinio: { name: 'Profesional', text: 'Firmaste tu primer patrocinio.' },
  viral: { name: 'Viral', text: 'Superaste los 50.000 seguidores.' },
  top50: { name: 'Top 50', text: 'Entraste en el Top 50 del ranking.' },
  top10: { name: 'Top 10', text: 'Entraste en el Top 10 del ranking.' },
  masters: { name: 'Maestro', text: 'Ganaste el Élite Masters.' },
  millonario: { name: 'Bien pagado', text: 'Acumulaste 100.000 € en premios.' },
};
