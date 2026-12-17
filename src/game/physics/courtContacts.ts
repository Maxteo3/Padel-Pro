import { type Vec3, dot, length, normalize, sub, vec3 } from './vec3';
import type { SurfaceId } from './ballParams';
import { COURT, HALF_LENGTH, HALF_WIDTH, netTopHeightAt } from '../court/dimensions';

/**
 * A potential contact between the ball's centre and one court surface.
 * `depth` is how far the ball penetrates the surface (R − distance). Positive means contact.
 */
export interface ContactCandidate {
  /** Stable identifier used to detect when a contact begins. */
  key: string;
  surface: SurfaceId;
  normal: Vec3;
  depth: number;
}

/** Height of the glass/mesh boundary on the walls. Below it is glass, above it is mesh. */
export const GLASS_TOP = COURT.GLASS_HEIGHT;
/** Top of the enclosure. Above this the ball can leave the court. */
export const ENCLOSURE_TOP = COURT.WALL_TOTAL_HEIGHT;

/** Net top profile as polyline vertices (left post, centre, right post). */
const NET_TOP_VERTICES: readonly Vec3[] = [
  vec3(-HALF_WIDTH, netTopHeightAt(-HALF_WIDTH), 0),
  vec3(0, netTopHeightAt(0), 0),
  vec3(HALF_WIDTH, netTopHeightAt(HALF_WIDTH), 0),
];

/** Closest point on segment [a, b] to point p. */
export function closestPointOnSegment(p: Vec3, a: Vec3, b: Vec3): Vec3 {
  const ab = sub(b, a);
  const abLen2 = dot(ab, ab);
  if (abLen2 < 1e-12) return a;
  const t = Math.min(1, Math.max(0, dot(sub(p, a), ab) / abLen2));
  return vec3(a.x + ab.x * t, a.y + ab.y * t, a.z + ab.z * t);
}

/** Floor at y = 0. Free space is above. */
export function floorCandidate(pos: Vec3, R: number): ContactCandidate | null {
  const depth = R - pos.y;
  if (depth <= 0) return null;
  return { key: 'floor', surface: 'turf', normal: vec3(0, 1, 0), depth };
}

/**
 * Side and back walls as vertical planes. Each wall is solid up to ENCLOSURE_TOP.
 * The material depends on the contact height: glass below GLASS_TOP, mesh above.
 * The ball centre is used for the choice, which is an approximation at the boundary.
 */
export function wallCandidates(pos: Vec3, R: number): ContactCandidate[] {
  if (pos.y > ENCLOSURE_TOP) return [];
  const surface: SurfaceId = pos.y <= GLASS_TOP ? 'glass' : 'mesh';
  const out: ContactCandidate[] = [];
  const walls: Array<{ key: string; normal: Vec3; distance: number }> = [
    { key: 'wall-east', normal: vec3(-1, 0, 0), distance: HALF_WIDTH - pos.x },
    { key: 'wall-west', normal: vec3(1, 0, 0), distance: pos.x + HALF_WIDTH },
    { key: 'wall-north', normal: vec3(0, 0, -1), distance: HALF_LENGTH - pos.z },
    { key: 'wall-south', normal: vec3(0, 0, 1), distance: pos.z + HALF_LENGTH },
  ];
  for (const w of walls) {
    const depth = R - w.distance;
    if (depth > 0) out.push({ key: `${w.key}-${surface}`, surface, normal: w.normal, depth });
  }
  return out;
}

/**
 * Net as a thin sheet in the plane z = 0 spanning the court width, with its top
 * edge at netTopHeightAt(x). Two contacts are possible:
 *   - face: the centre is below the top edge and within R of the sheet, normal ±z
 *     pointing to the side the ball came from (`prevZ`, the position before this substep).
 *   - edge: the centre is within R of the top edge polyline. The normal points from
 *     the closest edge point to the centre. A ball centred exactly on the apex
 *     (x = 0) has a vertical normal, which is an unstable equilibrium. Any lateral
 *     offset makes it roll off.
 */
export function netCandidates(pos: Vec3, R: number, prevZ: number): ContactCandidate[] {
  const out: ContactCandidate[] = [];
  const inside = Math.abs(pos.x) <= HALF_WIDTH;

  if (inside && pos.y <= netTopHeightAt(pos.x)) {
    // The face normal points back toward the side the ball came from. Using the
    // current z is wrong near z = 0: a ball that has just crossed would be pushed
    // to the far side and appear to pass through.
    const side = prevZ > 0 ? 1 : prevZ < 0 ? -1 : pos.z >= 0 ? 1 : -1;
    const depth = R - Math.abs(pos.z);
    if (depth > 0) {
      out.push({ key: 'net-face', surface: 'net', normal: vec3(0, 0, side), depth });
    }
  }

  // Edge contact against the two segments of the top profile.
  let best: { dist: number; point: Vec3 } | null = null;
  for (let i = 0; i < NET_TOP_VERTICES.length - 1; i++) {
    const q = closestPointOnSegment(pos, NET_TOP_VERTICES[i], NET_TOP_VERTICES[i + 1]);
    const d = length(sub(pos, q));
    if (!best || d < best.dist) best = { dist: d, point: q };
  }
  if (best && best.dist < R) {
    const offset = sub(pos, best.point);
    // Degenerate case: the centre is exactly on the edge. Use an upward normal.
    const normal = best.dist > 1e-9 ? normalize(offset) : vec3(0, 1, 0);
    out.push({ key: 'net-edge', surface: 'net', normal, depth: R - best.dist });
  }
  return out;
}

/** True when the ball centre is outside the court footprint (only possible over a wall). */
export function isOutsideFootprint(pos: Vec3): boolean {
  return Math.abs(pos.x) > HALF_WIDTH || Math.abs(pos.z) > HALF_LENGTH;
}
