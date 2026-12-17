import { type Vec3, add, normalize, scale, sub, vec3 } from '../physics/vec3';
import type { StrokeKey } from '../shots/shotProfiles';

/**
 * Racket pose for a stroke, computed from the same arm kinematics as the rig in
 * src/game/players/rig.ts. It is used for contact tests in match play, where the
 * racket geometry must be deterministic and must run without a renderer (AI players,
 * headless tests, and the human player in match mode).
 *
 * Segment lengths and angle conventions follow rig.ts and gait.ts:
 *   upper arm 0.28 m, forearm to the racket pivot 0.28 m, head offset 0.2 m.
 * The shoulder sits at 1.40 m standing, and the torso leans forward by a fixed angle.
 */

export const SHOULDER_HEIGHT = 1.4;
const UPPER_ARM = 0.28;
const FOREARM_PIVOT = 0.28;
const HEAD_OFFSET = 0.2;
const SHOULDER_SIDE = 0.2;
const TORSO_LEAN = 0.15;
const TORSO_TOP = 0.46;

export interface PlayerPose {
  x: number;
  z: number;
  /** Yaw of the body, rad. Heading 0 faces +z. */
  heading: number;
  dominantHand: 'right' | 'left';
}

/** Unit forward (in the horizontal plane) and right vectors for a heading. */
export function bodyAxes(heading: number): { forward: Vec3; right: Vec3 } {
  const forward = vec3(Math.sin(heading), 0, Math.cos(heading));
  // right = forward × up, which is (−cos h, 0, sin h). At heading 0 the right hand is at −x.
  const right = vec3(-Math.cos(heading), 0, Math.sin(heading));
  return { forward, right };
}

/**
 * Racket head centre and face normal for a stroke key and face pitch. Points are returned in
 * world coordinates, using the body's forward and right axes.
 */
export function racketPose(player: PlayerPose, key: StrokeKey, facePitch: number): { head: Vec3; normal: Vec3 } {
  const { forward, right } = bodyAxes(player.heading);
  const up = vec3(0, 1, 0);
  const side = player.dominantHand === 'right' ? 1 : -1;
  // The racket arm is on the dominant side. The right hand is `right` (−x at heading 0).
  const sideVec = scale(right, side);

  // Torso lean moves the shoulder forward and down slightly.
  const torsoForward = TORSO_TOP * Math.sin(TORSO_LEAN);
  const torsoDrop = TORSO_TOP * (1 - Math.cos(TORSO_LEAN));
  const centre = vec3(player.x, SHOULDER_HEIGHT - torsoDrop, player.z);
  const shoulder = add(add(centre, scale(forward, torsoForward)), scale(sideVec, SHOULDER_SIDE));

  const A = key.arm;
  const AE = key.arm + key.elbow;
  const elbow = add(shoulder, combineForwardUp(forward, up, UPPER_ARM * Math.sin(A), -UPPER_ARM * Math.cos(A)));
  const pivot = add(elbow, combineForwardUp(forward, up, FOREARM_PIVOT * Math.sin(AE), -FOREARM_PIVOT * Math.cos(AE)));

  // The head points along the face direction set by the wrist (total rotation −facePitch).
  const head = add(pivot, combineForwardUp(forward, up, HEAD_OFFSET * Math.sin(facePitch), -HEAD_OFFSET * Math.cos(facePitch)));
  // Face normal (0, sin φ, cos φ) in rig space: forward × cos φ plus up × sin φ.
  const normal = normalize(combineForwardUp(forward, up, Math.cos(facePitch), Math.sin(facePitch)));
  return { head, normal };
}

function combineForwardUp(forward: Vec3, up: Vec3, f: number, u: number): Vec3 {
  return add(scale(forward, f), scale(up, u));
}

/**
 * Head velocity by central difference over the stroke. `keyAt` gives the stroke key at a
 * time. The face pitch is constant over the stroke.
 */
export function racketHeadVelocity(
  player: PlayerPose,
  keyAt: (t: number) => StrokeKey,
  facePitch: number,
  t: number,
  dt = 1 / 240,
): Vec3 {
  const a = racketPose(player, keyAt(t - dt), facePitch).head;
  const b = racketPose(player, keyAt(t + dt), facePitch).head;
  return scale(sub(b, a), 1 / (2 * dt));
}
