import type { Team } from '../rules/scoring';
import type { HumanShotKey } from '../match/userShots';
import { STANDARD, type Action } from './controls';
import { gamepadVector } from './inputMath';

/**
 * Local multiplayer: up to four people on one computer. Two people can share the keyboard (left and
 * right halves) and any number can use gamepads. Each person controls one player id (A0, A1, B0, B1).
 */

export type PlayMode = 'solo' | 'coop' | 'versus' | '2v1' | '2v2';
export type Device = 'kb1' | 'kb2' | 'pad0' | 'pad1' | 'pad2' | 'pad3';
export const DEVICES: Device[] = ['kb1', 'kb2', 'pad0', 'pad1', 'pad2', 'pad3'];

export const MODE_HUMANS: Record<PlayMode, string[]> = {
  solo: ['A0'],
  coop: ['A0', 'A1'],
  versus: ['A0', 'B0'],
  '2v1': ['A0', 'A1', 'B0'],
  '2v2': ['A0', 'A1', 'B0', 'B1'],
};

export const MODE_NAME: Record<PlayMode, string> = {
  solo: '1 jugador',
  coop: 'Cooperativo',
  versus: '1 vs 1',
  '2v1': '2 vs 1',
  '2v2': '2 vs 2',
};

export const MODE_HINT: Record<PlayMode, string> = {
  solo: 'Tú y un compañero controlado por la CPU.',
  coop: 'Dos personas en la misma pareja contra la CPU.',
  versus: 'Rivales: cada uno con un compañero CPU. Pantalla dividida.',
  '2v1': 'Dos personas juntas contra una con compañero CPU. Pantalla dividida.',
  '2v2': 'Cuatro personas, dos parejas. Pantalla dividida.',
};

export const DEVICE_NAME: Record<Device, string> = {
  kb1: 'Teclado izq.',
  kb2: 'Teclado der.',
  pad0: 'Mando 1',
  pad1: 'Mando 2',
  pad2: 'Mando 3',
  pad3: 'Mando 4',
};

/** Colour and tag of each person, J1 to J4. */
export const SEAT_COLOR = ['#3fb4ff', '#ff5a4f', '#5df07a', '#c88bff'];
export const SEAT_TAG = ['J1', 'J2', 'J3', 'J4'];

/** Default device for each person, by count of people. */
export function defaultDevices(count: number): Device[] {
  return count <= 2 ? ['kb1', 'kb2', 'pad0', 'pad1'] : ['kb1', 'kb2', 'pad0', 'pad1'];
}

export interface Seat {
  /** Player id on the court. */
  id: string;
  team: Team;
  /** 0..3, for J1..J4. */
  index: number;
  device: Device;
}

export function seatsFor(mode: PlayMode, devices: Device[]): Seat[] {
  return MODE_HUMANS[mode].map((id, index) => ({
    id,
    team: id[0] as Team,
    index,
    device: devices[index] ?? defaultDevices(4)[index],
  }));
}

type KeyAction = Action | 'hitAlt';
/** Physical keys of each keyboard half. The left half never uses the arrows when two people share it. */
export const KEYBOARD: Record<'kb1' | 'kb2', { move: Record<'up' | 'down' | 'left' | 'right', string[]>; keys: Partial<Record<KeyAction, string[]>> }> = {
  kb1: {
    move: { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'] },
    keys: {
      hit: ['Space'],
      power: ['KeyR'],
      lob: ['KeyG'],
      chiquita: ['KeyC', 'ControlLeft'],
      jump: ['KeyF'],
      sprint: ['ShiftLeft'],
      net: ['KeyQ'],
      back: ['KeyE'],
    },
  },
  kb2: {
    move: { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'] },
    keys: {
      hit: ['Enter', 'NumpadEnter', 'Numpad0'],
      power: ['ShiftRight', 'Numpad3'],
      lob: ['Period', 'Numpad1'],
      chiquita: ['Comma', 'Numpad2'],
      jump: ['Slash', 'Numpad5'],
      sprint: ['ControlRight', 'NumpadAdd'],
      net: ['KeyK', 'Numpad7'],
      back: ['KeyL', 'Numpad9'],
    },
  },
};

/** Key names for the help screens. */
export const KEY_LABEL: Record<'kb1' | 'kb2', Record<Action | 'move', string>> = {
  kb1: {
    move: 'W A S D',
    hit: 'Espacio',
    power: 'R',
    lob: 'G',
    chiquita: 'C',
    jump: 'F',
    sprint: 'Shift izq.',
    camera: 'V',
    net: 'Q',
    back: 'E',
  },
  kb2: {
    move: 'Flechas',
    hit: 'Intro / Num 0',
    power: 'Shift der. / Num 3',
    lob: '. / Num 1',
    chiquita: ', / Num 2',
    jump: '- / Num 5',
    sprint: 'Ctrl der. / Num +',
    camera: 'V',
    net: 'K / Num 7',
    back: 'L / Num 9',
  },
};

export interface SeatFrame {
  x: number;
  z: number;
  sprint: boolean;
  aim: { x: number; z: number } | null;
}

export interface SeatPending {
  jump: boolean;
  shot: HumanShotKey | null;
  partner: 'net' | 'back' | null;
}

const SHOT_ACTIONS: Partial<Record<Action, HumanShotKey>> = {
  hit: 'hit',
  power: 'power',
  lob: 'lob',
  chiquita: 'chiquita',
};

/** Keyboard and gamepad state for every person on the court. */
export class LocalInputs {
  private held = new Set<string>();
  private padOld = new Map<number, Set<number>>();
  readonly pending: Record<string, SeatPending> = {};
  private seats: Seat[] = [];

  setSeats(seats: Seat[]) {
    this.seats = seats;
    for (const s of seats) this.pending[s.id] = { jump: false, shot: null, partner: null };
  }

  clear() {
    this.held.clear();
    for (const p of Object.values(this.pending)) Object.assign(p, { jump: false, shot: null, partner: null });
  }

  /** Records a key press for whichever person uses it. Returns true when the key was used. */
  keyDown(code: string): boolean {
    this.held.add(code);
    let used = false;
    for (const s of this.seats) {
      if (s.device !== 'kb1' && s.device !== 'kb2') continue;
      const scheme = KEYBOARD[s.device];
      if (Object.values(scheme.move).some((k) => k.includes(code))) used = true;
      for (const [action, codes] of Object.entries(scheme.keys) as [Action, string[]][]) {
        if (!codes.includes(code)) continue;
        used = true;
        this.press(s.id, action);
      }
    }
    return used;
  }

  keyUp(code: string) {
    this.held.delete(code);
  }

  private press(id: string, action: Action) {
    const p = this.pending[id];
    if (!p) return;
    const shot = SHOT_ACTIONS[action];
    if (shot) p.shot = p.shot === 'power' ? p.shot : shot;
    else if (action === 'jump') p.jump = true;
    else if (action === 'net' || action === 'back') p.partner = action;
  }

  /**
   * Reads the movement of every person for this frame, and collects new gamepad presses.
   * `pause` is called when a gamepad other than the first presses Start.
   */
  frame(map: typeof STANDARD, deadZone: number, pause: () => void, camera: () => void): Record<string, SeatFrame> {
    const out: Record<string, SeatFrame> = {};
    let pads: Gamepad[] = [];
    try {
      pads = Array.from(navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p && p.connected !== false);
    } catch {
      pads = [];
    }
    for (const s of this.seats) {
      const frame: SeatFrame = { x: 0, z: 0, sprint: false, aim: null };
      if (s.device === 'kb1' || s.device === 'kb2') {
        const scheme = KEYBOARD[s.device];
        const down = (keys: string[]) => keys.some((k) => this.held.has(k));
        const x = Number(down(scheme.move.right)) - Number(down(scheme.move.left));
        const z = Number(down(scheme.move.up)) - Number(down(scheme.move.down));
        const len = Math.hypot(x, z) || 1;
        frame.x = x / len;
        frame.z = z / len;
        frame.sprint = down(scheme.keys.sprint ?? []);
      } else {
        const slot = Number(s.device.slice(3));
        const pad = pads[slot];
        if (pad) {
          const held = new Set<number>();
          pad.buttons.forEach((b, i) => {
            if (b?.pressed || b?.value > 0.52) held.add(i);
          });
          const old = this.padOld.get(slot) ?? new Set<number>();
          const fresh = [...held].filter((i) => !old.has(i));
          this.padOld.set(slot, held);
          const move = gamepadVector(pad.axes, deadZone);
          frame.x = move.x;
          frame.z = move.z;
          frame.sprint = held.has(map.sprint);
          const rx = pad.axes[2] ?? 0,
            ry = pad.axes[3] ?? 0;
          if (Math.hypot(rx, ry) > deadZone) {
            const sign = s.team === 'A' ? 1 : -1;
            frame.aim = { x: -sign * rx * 4.27, z: sign * (5.14 - ry * 3.41) };
          }
          if (fresh.includes(9) && slot !== 0) pause();
          for (const [action, button] of Object.entries(map) as [Action, number][]) {
            if (!fresh.includes(button)) continue;
            // The first gamepad's camera button is already handled by the menu controller.
            if (action === 'camera') {
              if (slot !== 0) camera();
            }
            else if (action !== 'sprint') this.press(s.id, action);
          }
        }
      }
      out[s.id] = frame;
    }
    return out;
  }
}
