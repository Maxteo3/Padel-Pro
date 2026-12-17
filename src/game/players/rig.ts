import type * as THREE from 'three';
import type { RigAngles } from './animation';
export { buildAthlete as buildRig } from './athlete';

export interface Rig {
  root: THREE.Group;
  body: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  eyes: THREE.Group;
  hairTie: THREE.Group;
  handFree: THREE.Group;
  offset: number;
  footHeight?: number;
  /** Shoulder and elbow of the arm holding the racket (dominant side). */
  shoulderRacket: THREE.Group;
  elbowRacket: THREE.Group;
  /** Shoulder of the other arm. */
  shoulderFree: THREE.Group;
  elbowFree: THREE.Group;
  ankleL: THREE.Group;
  ankleR: THREE.Group;
  hipL: THREE.Group;
  kneeL: THREE.Group;
  hipR: THREE.Group;
  kneeR: THREE.Group;
  chest: THREE.Mesh;
  /** Wrist group: the racket hangs from it. Rotating it changes the face angle. */
  racket: THREE.Group;
  /** Racket face plane. Its position is the head centre, and its +z is the face normal. */
  racketFace: THREE.Mesh;
  dispose: () => void;
}

/**
 * Applies computed angles to the rig. Angle convention: a forward angle A becomes a
 * rotation of −A about x, because the segments hang down the −y axis.
 * Knee flexion is applied directly to the child group.
 */
export function applyRigAngles(rig: Rig, a: RigAngles): void {
  rig.body.position.y = a.bodyY;
  rig.torso.rotation.x = -a.lean;
  rig.shoulderFree.rotation.x = -a.armFree;
  rig.shoulderRacket.rotation.x = -a.armRacket;
  rig.elbowRacket.rotation.x = -a.elbowRacket;
  rig.hipL.rotation.x = -a.legL.thigh;
  rig.kneeL.rotation.x = a.legL.knee;
  rig.hipR.rotation.x = -a.legR.thigh;
  rig.kneeR.rotation.x = a.legR.knee;
  rig.ankleL.rotation.x = a.legL.thigh - a.legL.knee;
  rig.ankleR.rotation.x = a.legR.thigh - a.legR.knee;
  rig.elbowFree.rotation.x = -0.49;
  rig.chest.scale.y = a.breath;
  rig.racket.rotation.x = a.wrist;
}
