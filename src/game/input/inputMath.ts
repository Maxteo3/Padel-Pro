/**
 * Pure input math, no DOM access, so it can be tested in Node.
 *
 * Ground movement uses world axes, not camera axes:
 *   x: positive to the right (+x), negative to the left.
 *   z: positive toward the far side of the court (toward +z), negative toward the player's own baseline.
 */
export interface GroundVector {
  x: number;
  z: number;
}

export interface KeyBindings {
  forward: readonly string[];
  back: readonly string[];
  left: readonly string[];
  right: readonly string[];
  sprint: readonly string[];
  jump: readonly string[];
}

/** Clamps a vector to the unit circle. Keeps diagonals from being faster than straight lines. */
export function clampToUnit(v: GroundVector): GroundVector {
  const len = Math.hypot(v.x, v.z);
  if (len <= 1) return v;
  return { x: v.x / len, z: v.z / len };
}

/**
 * Radial dead zone. Inputs inside `deadZone` return zero. Outside it, the magnitude
 * is rescaled from [deadZone, 1] to [0, 1], so the response starts smoothly at the edge
 * instead of jumping.
 */
export function radialDeadZone(x: number, y: number, deadZone: number): GroundVector {
  const m = Math.hypot(x, y);
  if (m <= deadZone) return { x: 0, z: 0 };
  const scaled = Math.min(1, (m - deadZone) / (1 - deadZone));
  return { x: (x / m) * scaled, z: (y / m) * scaled };
}

/** Keyboard vector from the set of held key codes. Opposite keys cancel out. */
export function keyboardVector(held: ReadonlySet<string>, bindings: KeyBindings): GroundVector {
  const any = (keys: readonly string[]) => keys.some((k) => held.has(k));
  const x = (any(bindings.right) ? 1 : 0) - (any(bindings.left) ? 1 : 0);
  const z = (any(bindings.forward) ? 1 : 0) - (any(bindings.back) ? 1 : 0);
  return clampToUnit({ x, z });
}

/**
 * Gamepad vector from the left stick, Standard mapping. Axis 0 is horizontal and
 * axis 1 is vertical, with up negative. The result is z-positive when the stick is pushed up.
 */
export function gamepadVector(axes: readonly number[], deadZone: number): GroundVector {
  const x = axes[0] ?? 0;
  const yUp = -(axes[1] ?? 0);
  return radialDeadZone(x, yUp, deadZone);
}

/** Sums keyboard and gamepad input, clamped so using both cannot exceed full speed. */
export function combineVectors(a: GroundVector, b: GroundVector): GroundVector {
  return clampToUnit({ x: a.x + b.x, z: a.z + b.z });
}
