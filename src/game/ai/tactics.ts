import { clamp } from '../physics/vec3';
import type { Spot } from './reception';

type Position = Spot & { vx: number; vz: number };

// Score lanes at the opponents' interception depth, not just at the bounce.
// A straight drive toward an open corner can still feed a volley in the middle.
export function openLane(from: Spot, depth: number, opponents: Position[], lob: boolean) {
  const distance = Math.abs(depth - from.z);
  const room = (x: number) =>
    Math.min(
      ...opponents.map((m) => {
        // Only extrapolate the first step. Players can brake and change direction.
        const px = clamp(m.x + 0.15 * m.vx, -4.7, 4.7);
        const pz = Math.abs(m.z + 0.15 * m.vz);
        const t = lob ? 1 : clamp((Math.abs(from.z) + pz) / distance, 0, 1);
        const lateral = Math.abs(from.x + (x - from.x) * t - px);
        const run = lob ? Math.max(0, Math.abs(depth) - pz) : Math.max(0, pz - Math.abs(depth) - 1.5);
        return Math.hypot(lateral, 0.65 * run);
      }),
    );
  return [-3.65, 0, 3.65].reduce((a, b) => (room(a) >= room(b) ? a : b));
}

// Protect the unoccupied half, keeping the pair roughly level and closing
// the central gap if the receiver is pulled out wide.
export function coverLane(homeX: number, receiver: Spot, sign: number): Spot {
  const lane = Math.abs(receiver.x) < 0.9 ? Math.sign(homeX) : -Math.sign(receiver.x);
  return {
    x: lane * clamp(2.65 - 0.3 * Math.abs(receiver.x), 1.25, 2.35),
    z: sign * clamp(Math.abs(receiver.z) * 0.82 + 0.65, 2.6, 7.3),
  };
}

// At contact, choose between the two corners, the alleys and the seam.
// Compare the lane through each defender with the run to the actual bounce.
// An opponent moving across the court is vulnerable behind their first step.
export function perfectTarget(
  from: Spot & { y: number },
  base: Spot & { y: number },
  opponents: Position[],
  type: import('../match/shotFlight').Stroke,
) {
  if (type === 'serve' || !opponents.length) return base;
  const lob = type === 'lob',
    drop = type === 'chiquita';
  const overhead = (type === 'smash' || type === 'power' || type === 'vibora') && from.y > 1.45;
  const depths =
    type === 'dejada' ? [1.35, 1.75] : lob ? [8.85] : drop ? [2.1, 3.26] : overhead ? [6.35, 7.45] : [5.6, 8.35];
  const sign = Math.sign(base.z);
  const seam = clamp(opponents.reduce((x, p) => x + p.x + p.vx * 0.14, 0) / opponents.length, -2.5, 2.5);
  let best = base,
    bestScore = -Infinity;
  for (const depth of depths) {
    const z = depth * sign;
    for (const x of [-4.25, -2.85, seam, 2.85, 4.25]) {
      const length = Math.hypot(x - from.x, z - from.z);
      const room = Math.min(
        ...opponents.map((p) => {
          const px = clamp(p.x + p.vx * 0.19, -4.65, 4.65);
          const pz = clamp((p.z + p.vz * 0.16) * sign, 0.5, 9.65);
          const t = clamp((pz - sign * from.z) / (depth - sign * from.z), 0, 1);
          const across = Math.abs(from.x + (x - from.x) * t - px);
          const behind = Math.max(0, pz - depth);
          const lane = Math.hypot(across, behind * 0.78);
          const chase = Math.hypot(px - x, pz - depth);
          if (lob) return chase;
          // A pass directly within volley reach takes priority over a free corner.
          return 0.72 * lane + 0.28 * chase - (lane < 0.98 && t < 0.96 ? 1.15 : 0);
        }),
      );
      // Use a shorter angle into the fence when both defenders stay back.
      // A low drive needs more court to dip, so favour depth from the baseline.
      const baseline = Math.abs(from.z) > 5.2 && from.y < 1.35;
      const score =
        room +
        0.065 * Math.abs(x) -
        0.04 * length +
        (!lob && !drop && !overhead && depth > 8 ? (baseline ? 0.71 : 0.25) : 0);
      if (score > bestScore) {
        best = { x, y: base.y, z };
        bestScore = score;
      }
    }
  }
  return best;
}
