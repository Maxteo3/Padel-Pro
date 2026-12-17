/**
 * Minimal 3D vector helpers for the physics core. Plain objects, no three.js
 * dependency, so the simulation can be tested in Node without a renderer.
 */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const vec3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });

export const ZERO: Vec3 = Object.freeze({ x: 0, y: 0, z: 0 }) as Vec3;

export const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });

export const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });

export const scale = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });

export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

export const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});

export const length = (a: Vec3): number => Math.sqrt(dot(a, a));

/** Unit vector in the direction of `a`. Returns ZERO for near-zero input. */
export const normalize = (a: Vec3): Vec3 => {
  const len = length(a);
  return len < 1e-12 ? { x: 0, y: 0, z: 0 } : scale(a, 1 / len);
};

export const distance = (a: Vec3, b: Vec3): number => length(sub(a, b));

export const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});

export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
