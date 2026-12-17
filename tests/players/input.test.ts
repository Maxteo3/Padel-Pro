import { describe, expect, it } from 'vitest';
import {
  clampToUnit,
  combineVectors,
  gamepadVector,
  keyboardVector,
  radialDeadZone,
} from '../../src/game/input/inputMath';
import { KEY_BINDINGS } from '../../src/game/input/bindings';

const len = (v: { x: number; z: number }) => Math.hypot(v.x, v.z);

describe('radial dead zone', () => {
  it('returns zero inside the dead zone', () => {
    expect(radialDeadZone(0.1, 0.05, 0.15)).toEqual({ x: 0, z: 0 });
  });

  it('starts from zero at the edge, with no jump', () => {
    const edge = radialDeadZone(0.151, 0, 0.15);
    expect(edge.x).toBeCloseTo(0.001 / 0.85, 4);
  });

  it('reaches full magnitude at the rim', () => {
    expect(len(radialDeadZone(1, 0, 0.15))).toBeCloseTo(1, 9);
    expect(len(radialDeadZone(0.7071, 0.7071, 0.15))).toBeCloseTo(1, 3);
  });

  it('keeps the direction of the stick', () => {
    const v = radialDeadZone(0.6, -0.8, 0.15);
    expect(v.x / v.z).toBeCloseTo(0.6 / -0.8, 9);
  });
});

describe('gamepad left stick', () => {
  it('maps pushing the stick up to forward (+z)', () => {
    // Standard mapping: up is negative on axis 1.
    const v = gamepadVector([0, -1], 0.15);
    expect(v.z).toBeCloseTo(1, 9);
    expect(v.x).toBeCloseTo(0, 9);
  });

  it('maps pushing right to +x', () => {
    const v = gamepadVector([1, 0], 0.15);
    expect(v.x).toBeCloseTo(1, 9);
  });

  it('ignores drift inside the dead zone', () => {
    expect(gamepadVector([0.05, -0.08], 0.15)).toEqual({ x: 0, z: 0 });
  });

  it('treats missing axes as centred', () => {
    expect(gamepadVector([], 0.15)).toEqual({ x: 0, z: 0 });
  });
});

describe('keyboard vector', () => {
  const held = (...codes: string[]) => new Set(codes);

  it('maps WASD to world axes', () => {
    expect(keyboardVector(held('KeyW'), KEY_BINDINGS)).toEqual({ x: 0, z: 1 });
    expect(keyboardVector(held('KeyS'), KEY_BINDINGS)).toEqual({ x: 0, z: -1 });
    expect(keyboardVector(held('KeyA'), KEY_BINDINGS)).toEqual({ x: -1, z: 0 });
    expect(keyboardVector(held('KeyD'), KEY_BINDINGS)).toEqual({ x: 1, z: 0 });
  });

  it('accepts arrow keys as well', () => {
    expect(keyboardVector(held('ArrowUp'), KEY_BINDINGS)).toEqual({ x: 0, z: 1 });
  });

  it('cancels opposite keys', () => {
    expect(keyboardVector(held('KeyW', 'KeyS'), KEY_BINDINGS)).toEqual({ x: 0, z: 0 });
  });

  it('gives unit length on diagonals, so they are not faster than straight lines', () => {
    const v = keyboardVector(held('KeyW', 'KeyD'), KEY_BINDINGS);
    expect(len(v)).toBeCloseTo(1, 9);
    expect(v.x).toBeCloseTo(Math.SQRT1_2, 9);
  });

  it('returns zero with no keys', () => {
    expect(keyboardVector(held(), KEY_BINDINGS)).toEqual({ x: 0, z: 0 });
  });
});

describe('combined input', () => {
  it('clamps the sum of keyboard and gamepad to unit length', () => {
    const v = combineVectors({ x: 0, z: 1 }, { x: 0, z: 1 });
    expect(len(v)).toBeCloseTo(1, 9);
  });

  it('leaves a single input untouched', () => {
    expect(combineVectors({ x: 0.4, z: 0 }, { x: 0, z: 0 })).toEqual({ x: 0.4, z: 0 });
  });

  it('clampToUnit does not scale vectors already inside the circle', () => {
    expect(clampToUnit({ x: 0.3, z: 0.4 })).toEqual({ x: 0.3, z: 0.4 });
  });
});
