import {
  combineVectors,
  gamepadVector,
  keyboardVector,
  type GroundVector,
} from './inputMath';
import { GAMEPAD_BINDINGS, KEY_BINDINGS, SHOT_KEYS } from './bindings';
import type { ShotType } from '../shots/shotProfiles';

export interface InputSnapshot {
  /** Combined keyboard and gamepad movement, length at most 1. */
  move: GroundVector;
  sprint: boolean;
  /** True only on the frame the jump input started. */
  jumpPressed: boolean;
  /** Shot started this frame, or null. Consumed by the snapshot. */
  shot: ShotType | null;
  /** Which device produced the movement, for the HUD. */
  source: 'keyboard' | 'gamepad' | 'both' | 'none';
}

/**
 * Collects input from the keyboard and the first connected gamepad. Call
 * `snapshot()` once per frame. Jump is edge-triggered and consumed by the snapshot,
 * so holding the button does not jump repeatedly.
 */
export class InputManager {
  private held = new Set<string>();
  private jumpQueued = false;
  private padJumpWasDown = false;
  private shotQueued: ShotType | null = null;
  private padShotWasDown = new Set<number>();

  attach(target: Window): () => void {
    const onDown = (e: KeyboardEvent) => {
      if (isTextEntry(e.target)) return;
      if (KEY_BINDINGS.jump.includes(e.code) && !e.repeat) this.jumpQueued = true;
      const shotKey = SHOT_KEYS[e.code];
      if (shotKey && !e.repeat) this.shotQueued = shotKey;
      if (isMovementKey(e.code)) e.preventDefault();
      this.held.add(e.code);
    };
    const onUp = (e: KeyboardEvent) => {
      this.held.delete(e.code);
    };
    const onBlur = () => {
      // Losing focus with keys held would leave them stuck, so clear everything.
      this.held.clear();
      this.jumpQueued = false;
      this.shotQueued = null;
    };
    target.addEventListener('keydown', onDown);
    target.addEventListener('keyup', onUp);
    target.addEventListener('blur', onBlur);
    return () => {
      target.removeEventListener('keydown', onDown);
      target.removeEventListener('keyup', onUp);
      target.removeEventListener('blur', onBlur);
    };
  }

  /** A held movement key makes Shift a sprint instead of a lob in match mode. */
  moving(): boolean {
    const v = keyboardVector(this.held, KEY_BINDINGS);
    return Math.hypot(v.x, v.z) > 0;
  }

  snapshot(includePad = true): InputSnapshot {
    const kb = keyboardVector(this.held, KEY_BINDINGS);
    const pad = includePad ? readGamepad() : null;
    const padMove = pad ? gamepadVector(pad.axes, GAMEPAD_BINDINGS.stickDeadZone) : { x: 0, z: 0 };
    const move = combineVectors(kb, padMove);

    const kbActive = kb.x !== 0 || kb.z !== 0;
    const padActive = padMove.x !== 0 || padMove.z !== 0;
    const source = kbActive && padActive ? 'both' : kbActive ? 'keyboard' : padActive ? 'gamepad' : 'none';

    const sprint =
      KEY_BINDINGS.sprint.some((k) => this.held.has(k)) ||
      Boolean(pad?.buttons[GAMEPAD_BINDINGS.sprintButton]?.pressed);

    let jumpPressed = this.jumpQueued;
    this.jumpQueued = false;
    const padJumpDown = Boolean(pad?.buttons[GAMEPAD_BINDINGS.jumpButton]?.pressed);
    if (padJumpDown && !this.padJumpWasDown) jumpPressed = true;
    this.padJumpWasDown = padJumpDown;

    // Shot buttons: one shot per press, the same as jump. The first press in this frame wins.
    let shot = this.shotQueued;
    this.shotQueued = null;
    for (const [index, type] of Object.entries(GAMEPAD_BINDINGS.shotButtons)) {
      const btn = Number(index);
      const down = Boolean(pad?.buttons[btn]?.pressed);
      if (down && !this.padShotWasDown.has(btn)) {
        shot = shot ?? type;
        this.padShotWasDown.add(btn);
      } else if (!down) {
        this.padShotWasDown.delete(btn);
      }
    }

    return { move, sprint, jumpPressed, shot, source };
  }
}

interface PadLike {
  axes: readonly number[];
  buttons: ReadonlyArray<{ pressed: boolean }>;
  connected: boolean;
}

/** First connected gamepad, or null. Browsers only expose gamepads after a button press. */
function readGamepad(): PadLike | null {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return null;
  const pads = navigator.getGamepads();
  for (const pad of pads) {
    if (pad && pad.connected) return pad as PadLike;
  }
  return null;
}

function isMovementKey(code: string): boolean {
  return [...KEY_BINDINGS.forward, ...KEY_BINDINGS.back, ...KEY_BINDINGS.left, ...KEY_BINDINGS.right].includes(code);
}

function isTextEntry(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) {
    return !['range', 'button', 'checkbox', 'radio', 'submit', 'reset'].includes(target.type);
  }
  return false;
}

/** Shared instance used by the game. Attach it once from the app root. */
export const inputManager = new InputManager();
