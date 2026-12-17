import { DEFAULT_LINEUP, isLineup, type Lineup } from '../game/players/roster';
import { STANDARD, actions, canBind, type Symbols, type Action } from '../game/input/controls';
import { create } from 'zustand';
import { DEVICES, defaultDevices, type Device, type PlayMode } from '../game/input/localPlayers';
import type { MatchEngine, UiEvent, RingInfo } from '../game/match/MatchEngine';
import { MENU_DIFFICULTY } from '../game/match/MatchEngine';
import type { Team } from '../game/rules/scoring';
import { pointLabel, currentServer, type ScoreState } from '../game/rules/scoring';

export type MatchScreen = 'menu' | 'playing' | 'paused' | 'over';
export type MenuFormat = 'corto' | 'set' | 'tres';
export type MenuDifficulty = keyof typeof MENU_DIFFICULTY;

export interface MatchOptions {
  format: MenuFormat;
  difficulty: MenuDifficulty;
  /** Automatic aim: each shot finds a good target by itself. Off, the pointer on the court aims. */
  touch: 'auto' | 'show' | 'hide';
  autoAim: boolean;
  wide: boolean;
  lineup: Lineup;
  golden: boolean;
  first: Team | 'random';
  guide: 'full' | 'minimal' | 'off';
  volume: number;
  crowd: boolean;
  symbols: Symbols;
  pad: typeof STANDARD;
  deadZone: number;
  /** Who plays: alone, together, or against each other. */
  mode: PlayMode;
  /** Device of each person, J1 to J4. */
  devices: Device[];
  /** Play the cup as two people on the same team. */
  cupCoop: boolean;
  /** Show the opening presentation when the game starts. */
  intro: boolean;
}

export interface MatchHud {
  /** Score text, for the scoreboard. */
  pointsYou: string;
  pointsThem: string;
  gamesYou: number;
  gamesThem: number;
  setsYou: number;
  setsThem: number;
  /** Team that serves now. */
  serverIsYou: boolean;
  /** Ring information for the human's next shot, or null. */
  ring: RingInfo | null;
  partnerReceiving: boolean;
  /** Human's team, so the scoreboard can be oriented. */
  humanTeam: Team;
  /** Person the ring belongs to (A0, A1, B0, B1), when several people play. */
  ringOwner?: string | null;
  /** Person whose shot is already queued. */
  queuedId?: string | null;
  /** Player covering the ball now. */
  receiverId?: string | null;
}

export interface MatchUiState {
  screen: MatchScreen;
  connected: string;
  binding: Action | null;
  activePad: boolean;
  options: MatchOptions;
  hud: MatchHud | null;
  /** Most recent UI events, newest last. */
  feed: UiEvent[];
  /** Last shot timing shown on the ring, for a short time. */
  lastTiming: string | null;
  winnerIsYou: boolean | null;
  engine: MatchEngine | null;
  /** Changes with every new match, so the match view remounts cleanly. */
  cupMatch: boolean;
  /** The match belongs to the story career. */
  storyMatch: boolean;
  matchId: number;
  setOptions: (patch: Partial<MatchOptions>) => void;
  setScreen: (s: MatchScreen) => void;
  setEngine: (e: MatchEngine | null) => void;
  pushHud: (hud: MatchHud, events: UiEvent[]) => void;
  setWinner: (youWon: boolean) => void;
}

export const DEFAULT_MATCH_OPTIONS: MatchOptions = {
  format: 'corto',
  difficulty: 'herausfordernd',
  touch: 'auto',
  autoAim: true,
  wide: false,
  lineup: DEFAULT_LINEUP,
  golden: false,
  first: 'A',
  guide: 'full',
  volume: 70,
  crowd: true,
  symbols: 'auto',
  pad: STANDARD,
  deadZone: 0.18,
  mode: 'solo',
  devices: defaultDevices(4),
  cupCoop: false,
  intro: true,
};

const prefKey = 'padel-pro-tour-v1';
function restore(): MatchOptions {
  try {
    const raw = JSON.parse(localStorage.getItem(prefKey) ?? 'null');
    if (!raw || !isLineup(raw.lineup)) return DEFAULT_MATCH_OPTIONS;
    const opts = { ...DEFAULT_MATCH_OPTIONS, lineup: raw.lineup };
    for (const k of ['golden', 'autoAim', 'crowd', 'wide', 'cupCoop', 'intro'] as const) if (typeof raw[k] === 'boolean') opts[k] = raw[k];
    const choices = {
      format: ['corto', 'set', 'tres'],
      difficulty: ['locker', 'herausfordernd', 'gnadenlos'],
      first: ['A', 'B', 'random'],
      touch: ['auto', 'show', 'hide'],
      guide: ['full', 'minimal', 'off'],
      symbols: ['auto', 'xbox', 'ps'],
      mode: ['solo', 'coop', 'versus', '2v1', '2v2'],
    };
    for (const [k, values] of Object.entries(choices))
      if (values.includes(raw[k])) Object.assign(opts, { [k]: raw[k] });
    if (Number.isFinite(raw.volume) && raw.volume >= 0 && raw.volume <= 100) opts.volume = raw.volume;
    if ([0.1, 0.18, 0.28].includes(raw.deadZone)) opts.deadZone = raw.deadZone;
    if (Array.isArray(raw.devices) && raw.devices.length === 4 && raw.devices.every((d: Device) => DEVICES.includes(d)))
      opts.devices = raw.devices;
    if (raw.pad) {
      const pad = { ...raw.pad };
      // Keep a previous RT binding and use another free button for the new action.
      if (pad.power === undefined)
        pad.power = [7, 6, 4, 5, 10, 11, 14, 15, 8].find((i) => !Object.values(pad).includes(i));
      if (actions.every((k) => canBind(pad[k])) && new Set(actions.map((k) => pad[k])).size === actions.length)
        opts.pad = pad;
    }
    return opts;
  } catch {
    return DEFAULT_MATCH_OPTIONS;
  }
}

export const useMatchStore = create<MatchUiState>((set) => ({
  screen: 'menu',
  options: restore(),
  connected: '',
  activePad: false,
  binding: null,
  hud: null,
  feed: [],
  lastTiming: null,
  winnerIsYou: null,
  engine: null,
  cupMatch: false,
  storyMatch: false,
  matchId: 0,
  setOptions: (patch) =>
    set((s) => {
      const options = { ...s.options, ...patch };
      try {
        localStorage.setItem(prefKey, JSON.stringify({ ...options, tour: 9 }));
      } catch {
        /* private session */
      }
      return { options };
    }),
  setScreen: (screen) => set({ screen }),
  setEngine: (engine) => set({ engine }),
  pushHud: (hud, events) =>
    set((s) => {
      const feed = [...s.feed, ...events].slice(-4);
      const timing = events.find((e) => e.timing)?.timing ?? null;
      return { hud, feed, lastTiming: timing ? timingText(timing) : s.lastTiming };
    }),
  setWinner: (youWon) => set({ winnerIsYou: youWon }),
}));

/** Builds the HUD values from the score, for display. */
export function hudFromScore(
  score: ScoreState,
  humanTeam: Team,
  ring: RingInfo | null,
  partnerReceiving = false,
  extra: Pick<MatchHud, 'ringOwner' | 'queuedId' | 'receiverId'> = {},
): MatchHud {
  const other: Team = humanTeam === 'A' ? 'B' : 'A';
  return {
    pointsYou: pointLabel(score, humanTeam),
    pointsThem: pointLabel(score, other),
    gamesYou: score.games[humanTeam],
    gamesThem: score.games[other],
    setsYou: score.setsWon[humanTeam],
    setsThem: score.setsWon[other],
    serverIsYou: currentServer(score).team === humanTeam,
    ring,
    partnerReceiving,
    humanTeam,
    ...extra,
  };
}

export function timingText(t: string): string {
  const map: Record<string, string> = {
    perfect: 'PERFECTO',
    good: 'BUENO',
    late: 'MALO · TARDE',
    early: 'MALO · ANTICIPADO',
    mishit: 'MALO · FORZADO',
  };
  return map[t] ?? t;
}
