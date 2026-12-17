import type { KeyBindings } from './inputMath';
import type { ShotType } from '../shots/shotProfiles';

/**
 * Default bindings, as data. Remapping means editing this object. A settings screen
 * will edit the same structure later (master spec, section 8).
 *
 * Keys use KeyboardEvent.code, so they follow the physical key position and are not
 * affected by the keyboard layout.
 *
 * Reserved for debug and test: Space (flat serve), 1–5 (launch presets), G (drop),
 * R (reset), F3 (physics debug). Movement and jump must not use these.
 */
export const KEY_BINDINGS: KeyBindings = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  jump: ['KeyF'],
};

/**
 * Shot keys. Each key starts one stroke. Keys are physical codes, as with movement.
 * Reserved elsewhere: Space, 1–6, G, R, F3, F (jump), W A S D (movement).
 */
export const SHOT_KEYS: Readonly<Record<string, ShotType>> = {
  KeyJ: 'forehand',
  KeyK: 'backhand',
  KeyL: 'forehandVolley',
  KeyH: 'backhandVolley',
  KeyI: 'lob',
  KeyO: 'bandeja',
  KeyP: 'vibora',
  KeyU: 'smash',
};

export const DEBUG_KEY = 'F3';

export const GAMEPAD_BINDINGS = {
  /** Standard mapping: button 0 is the south face button (A on Xbox layout). */
  jumpButton: 0,
  /** Standard mapping: button 5 is the right shoulder button (RB). */
  sprintButton: 5,
  /** Radial dead zone applied to the left stick. */
  stickDeadZone: 0.15,
  /** Standard mapping: X forehand, B backhand, Y lob, RT smash. */
  shotButtons: { 2: 'forehand', 1: 'backhand', 3: 'lob', 7: 'smash' } as Readonly<Record<number, ShotType>>,
} as const;
