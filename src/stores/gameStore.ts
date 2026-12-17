import { create } from 'zustand';
import type { LaunchPresetName } from '../game/ball/ballConfig';
import type { BallEvent } from '../game/physics/ballSimulation';
import type { SurfaceId } from '../game/physics/ballParams';

export type { LaunchPresetName };

/** Telemetry sampled at about 5 Hz from the simulation. Not updated per frame. */
export interface BallTelemetry {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Speed in m/s. */
  speed: number;
  /** Spin magnitude in rpm. */
  spinRpm: number;
  /** Spin parameter S = R|ω|/|v|. */
  spinParam: number;
  /** Simulated time in seconds. */
  simTime: number;
  lastSurface: SurfaceId | null;
  lastSliding: boolean | null;
  outReason: string | null;
}

/** Summary of the last shot, shown in the HUD. */
export interface ShotSummary {
  label: string;
  outcome: 'hit' | 'miss';
  timing?: string;
  sweetPct?: number;
  outgoingSpeed?: number;
  spinRpm?: number;
}

/** Telemetry for the human-controlled player, sampled at about 5 Hz. */
export interface PlayerTelemetry {
  x: number;
  y: number;
  z: number;
  speed: number;
  /** Animation state label, in Spanish, for the HUD. */
  stateLabel: string;
  sprinting: boolean;
  grounded: boolean;
  /** Source of the last movement input. */
  inputSource: 'keyboard' | 'gamepad' | 'both' | 'none';
}

interface GameState {
  lastShot: ShotSummary | null;
  shotCount: number;
  setLastShot: (s: ShotSummary) => void;
  playerTelemetry: PlayerTelemetry | null;
  setPlayerTelemetry: (t: PlayerTelemetry) => void;
  /** Incremented to remount the ball from scratch. */
  ballKey: number;
  /** Preset of the current ball. Null until the first launch. */
  activePreset: LaunchPresetName | null;
  /** Floor impacts of the current ball. Reset on every launch. */
  floorBounces: number;
  /** Short human-readable description of the last event. */
  lastEvent: string | null;
  telemetry: BallTelemetry | null;
  debugVisible: boolean;
  spawnBall: (preset: LaunchPresetName) => void;
  resetBall: () => void;
  recordEvents: (events: BallEvent[]) => void;
  setTelemetry: (t: BallTelemetry) => void;
  toggleDebug: () => void;
}

const SURFACE_LABEL: Record<string, string> = {
  turf: 'suelo',
  glass: 'cristal',
  mesh: 'malla',
  net: 'red',
  racket: 'raqueta',
};

export const useGameStore = create<GameState>((set) => ({
  lastShot: null,
  shotCount: 0,
  setLastShot: (summary) => set((st) => ({ lastShot: summary, shotCount: st.shotCount + 1 })),
  playerTelemetry: null,
  setPlayerTelemetry: (t) => set({ playerTelemetry: t }),
  ballKey: 0,
  activePreset: null,
  floorBounces: 0,
  lastEvent: null,
  telemetry: null,
  debugVisible: false,
  spawnBall: (preset) =>
    set((s) => ({
      ballKey: s.ballKey + 1,
      activePreset: preset,
      floorBounces: 0,
      lastEvent: null,
      telemetry: null,
    })),
  resetBall: () =>
    set((s) => ({
      ballKey: s.ballKey + 1,
      floorBounces: 0,
      lastEvent: null,
      telemetry: null,
    })),
  recordEvents: (events) =>
    set((s) => {
      let floorBounces = s.floorBounces;
      let lastEvent = s.lastEvent;
      for (const ev of events) {
        if (ev.kind === 'out') {
          lastEvent = `Fuera de juego (${ev.reason})`;
        } else {
          if (ev.surface === 'turf') floorBounces++;
          lastEvent = `Impacto en ${SURFACE_LABEL[ev.surface] ?? ev.surface} · ${ev.approachSpeed.toFixed(1)} m/s`;
        }
      }
      return { floorBounces, lastEvent };
    }),
  setTelemetry: (t) => set({ telemetry: t }),
  toggleDebug: () => set((s) => ({ debugVisible: !s.debugVisible })),
}));
