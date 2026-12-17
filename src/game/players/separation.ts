import { clamp } from '../physics/vec3';
import { PLAYER_RADIUS, type MoveState, type Bounds } from './movement';
type Body = { id: string; move: MoveState; bounds: Bounds };
export const PERSONAL_SPACE = 2 * PLAYER_RADIUS + 0.1;

// Slide along the other body. Transfer any displacement refused by a wall
// to the unblocked player, giving the receiver priority at the strike.
export function separatePair(a: Body, b: Body, priority?: string) {
  const p = a.move,
    q = b.move;
  let dx = q.x - p.x,
    dz = q.z - p.z,
    d = Math.hypot(dx, dz);
  if (d >= PERSONAL_SPACE) return;
  if (d < 1e-8) {
    dx = a.id < b.id ? 1 : -1;
    dz = 0;
  } else {
    dx /= d;
    dz /= d;
  }
  const w = priority === a.id ? 0 : priority === b.id ? 1 : 0.5;
  // Resolve each axis separately so two different walls cannot trap a
  // diagonal overlap. The court spans more than one diameter on each axis.
  function separateAxis(axis: 'x' | 'z', offset: number, min: 'minX' | 'minZ', max: 'maxX' | 'maxZ') {
    const start = p[axis],
      end = q[axis];
    const ideal = clamp(start - offset * w, a.bounds[min], a.bounds[max]);
    q[axis] = clamp(end + offset + ideal - start, b.bounds[min], b.bounds[max]);
    p[axis] = clamp(start + q[axis] - end - offset, a.bounds[min], a.bounds[max]);
  }
  separateAxis('x', (PERSONAL_SPACE - d) * dx, 'minX', 'maxX');
  separateAxis('z', (PERSONAL_SPACE - d) * dz, 'minZ', 'maxZ');
  const closing = Math.max(0, (p.vx - q.vx) * dx + (p.vz - q.vz) * dz);
  p.vx -= dx * closing * w;
  p.vz -= dz * closing * w;
  q.vx += dx * closing * (1 - w);
  q.vz += dz * closing * (1 - w);
}
