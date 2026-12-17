import * as THREE from 'three';

export interface StripOptions {
  /** Start and end X of the strip (meters). */
  x0: number;
  x1: number;
  /** Number of quads along X. Must include any kink in the profile (e.g. x = 0 for the net). */
  segments: number;
  /** Lower Y edge as a function of X. */
  lower: (x: number) => number;
  /** Upper Y edge as a function of X. */
  upper: (x: number) => number;
  /** Meters per UV unit. Gives square texel density independent of strip size. */
  uvScale: number;
}

export interface StripData {
  geometry: THREE.BufferGeometry;
  /** Flat [x, y, z, ...] array, for physics trimesh colliders. */
  positions: Float32Array;
  /** Triangle indices for physics trimesh colliders. */
  indices: Uint32Array;
}

/**
 * Builds a flat strip in the XY plane at z = 0 facing +Z.
 * Used for the net sheet and the top band. The same vertex data feeds both the
 * render geometry and the physics collider, so visible and collision shapes match.
 */
export function buildVerticalStrip(opts: StripOptions): StripData {
  const { x0, x1, segments, lower, upper, uvScale } = opts;
  const vertexCount = (segments + 1) * 2;
  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);

  for (let i = 0; i <= segments; i++) {
    const x = x0 + ((x1 - x0) * i) / segments;
    const yLow = lower(x);
    const yHigh = upper(x);

    const lo = i * 2;
    const hi = lo + 1;

    positions.set([x, yLow, 0], lo * 3);
    positions.set([x, yHigh, 0], hi * 3);

    uvs.set([(x - x0) / uvScale, yLow / uvScale], lo * 2);
    uvs.set([(x - x0) / uvScale, yHigh / uvScale], hi * 2);
  }

  const indices = new Uint32Array(segments * 6);
  for (let i = 0; i < segments; i++) {
    const a = i * 2; // lower, left
    const b = a + 1; // upper, left
    const c = a + 2; // lower, right
    const d = a + 3; // upper, right
    indices.set([a, c, b, b, c, d], i * 6);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();

  return { geometry, positions, indices };
}
