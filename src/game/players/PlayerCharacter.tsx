import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { buildRig, applyRigAngles } from './rig';
import type { PlayerProfile } from './roster';
import {
  DEFAULT_MOVE_PARAMS,
  NO_INPUT,
  createMoveState,
  horizontalSpeed,
  playerBounds,
  stepMovement,
  type MoveInput,
  type MoveState,
  type Side,
} from './movement';
import {
  ANIM_LABEL,
  POSE_TARGETS,
  blendPose,
  computeRigAngles,
  selectAnimState,
  type AnimState,
  type PoseParams,
} from './animation';
import { advancePhase } from './gait';
import { inputManager } from '../input/InputManager';
import { useGameStore, type ShotSummary } from '../../stores/gameStore';
import { usePhysicsStore } from '../../stores/physicsStore';
import type { BallRuntime } from '../ball/Ball';
import { MAX_FRAME_DELTA as BALL_CLOCK_MAX_DELTA } from '../physics/ballSimulation';
import { ShotController, closestApproach } from '../shots/contactDetection';
import { resolveRacketImpact } from '../shots/impact';
import { SHOT_PROFILES } from '../shots/shotProfiles';
import type { TimingClass } from '../shots/timing';
import { length, type Vec3 } from '../physics/vec3';

/** Upper bound on movement substep length. Keeps motion stable at low frame rates. */
const MAX_SUBSTEP = 1 / 120;
/**
 * Upper bound on the frame time used for movement and animation. A long frame (tab
 * switch, shader compile, GC pause) would otherwise let the character cross the court
 * in one step.
 */
const MAX_FRAME_DELTA = BALL_CLOCK_MAX_DELTA;
const TELEMETRY_INTERVAL = 0.2;
/** Distance from the racket head centre within which the ball can be struck, m. Head radius plus ball radius. */
const REACH = 0.22;
/** Restitution of the racket face. */
const RACKET_RESTITUTION = 0.85;

const TIMING_LABEL: Record<TimingClass, string> = {
  perfect: 'perfecto',
  good: 'bueno',
  late: 'tardío',
  early: 'adelantado',
  mishit: 'fallo de contacto',
};

export interface PlayerCharacterProps {
  profile: PlayerProfile;
  start: { x: number; z: number; heading: number };
  side: Side;
  /** Human-controlled players read input and can hit. Others stand in ready stance until AI arrives (Stage 5). */
  controlled: boolean;
  /** The ball simulation, read by the controlled player for contact tests. */
  ballRef?: MutableRefObject<BallRuntime | null>;
}

interface AnimRuntime {
  state: AnimState;
  pose: PoseParams;
  phase: number;
  time: number;
  telemetryTimer: number;
}

export function PlayerCharacter({ profile, start, side, controlled, ballRef }: PlayerCharacterProps) {
  const rig = useMemo(() => {
    const r = buildRig(profile);
    r.racketFace.position.y = -.20; // Match the original test-bench contact model.
    r.root.position.set(start.x, 0, start.z);
    r.root.rotation.y = start.heading;
    return r;
    // The start pose is read once, when the character is created.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);
  const bounds = useMemo(() => playerBounds(side), [side]);
  const moveRef = useRef<MoveState>(createMoveState(start.x, start.z, start.heading));
  const animRef = useRef<AnimRuntime>({
    state: 'ready',
    pose: POSE_TARGETS.ready,
    phase: 0,
    time: 0,
    telemetryTimer: 0,
  });
  const shotRef = useRef(new ShotController());
  const headPrev = useMemo(() => new THREE.Vector3(), []);
  const headNow = useMemo(() => new THREE.Vector3(), []);
  const normalNow = useMemo(() => new THREE.Vector3(), []);
  const headVel = useMemo(() => new THREE.Vector3(), []);
  const headValid = useRef(false);

  useEffect(() => () => rig.dispose(), [rig]);

  useFrame((_, rawDelta) => {
    const anim = animRef.current;
    const delta = Math.min(rawDelta, MAX_FRAME_DELTA);
    const input = controlled ? inputManager.snapshot() : null;
    const sprintHeld = input?.sprint ?? false;
    const shot = shotRef.current;

    // Movement in fixed substeps. Frame time does not change the path length.
    const substeps = Math.min(30, Math.max(1, Math.ceil(delta / MAX_SUBSTEP)));
    const dt = delta / substeps;
    let s = moveRef.current;
    let frameDistance = 0;
    for (let i = 0; i < substeps; i++) {
      const mi: MoveInput = input
        ? { dirX: input.move.x, dirZ: input.move.z, sprint: input.sprint, jump: input.jumpPressed && i === 0 }
        : NO_INPUT;
      s = stepMovement(s, mi, dt, DEFAULT_MOVE_PARAMS, bounds);
      frameDistance += s.distanceThisStep;
    }
    moveRef.current = s;

    // A shot starts on its key press. press() ignores the request if a shot is running.
    if (input?.shot) shot.press(input.shot);

    // Animation: state, pose blending, gait phase from distance.
    anim.state = selectAnimState(anim.state, s, sprintHeld);
    anim.pose = blendPose(anim.pose, POSE_TARGETS[anim.state], delta);
    anim.phase = advancePhase(anim.phase, frameDistance, anim.pose.stride);
    anim.time += delta;

    // Joint angles. During a shot the racket arm follows the stroke, and the wrist aims the face.
    const angles = computeRigAngles(anim.pose, anim.phase, anim.time);
    const activeProfile = shot.profile;
    if (activeProfile) {
      const key = shot.pose();
      angles.armRacket = key.arm;
      angles.elbowRacket = key.elbow;
      // In the rig's convention the face normal pitch is −(arm + elbow + wrist), so the
      // wrist is chosen to reach the face pitch the shot asks for.
      angles.wrist = key.arm + key.elbow - activeProfile.facePitch;
    }
    applyRigAngles(rig, angles);
    rig.root.position.set(s.x, s.y, s.z);
    rig.root.rotation.y = s.heading;
    rig.root.updateMatrixWorld(true);

    rig.racketFace.getWorldPosition(headNow);
    rig.racketFace.getWorldDirection(normalNow);
    headVel.set(0, 0, 0);
    if (headValid.current && delta > 0) {
      headVel.copy(headNow).sub(headPrev).multiplyScalar(1 / delta);
    }

    // Contact: swept test between the ball's last step and the racket head's motion this frame.
    const ball = ballRef?.current?.sim;
    if (shot.active && shot.shot && ball && headValid.current && delta > 0 && !ball.outOfPlay) {
      const app = closestApproach(ball.previousPosition(), ball.body.pos, headPrev, headNow);
      const tAt = shot.time + app.s * delta;
      const cand = shot.evaluate(tAt, app.dist, REACH);
      if (cand) {
        const ballSettings = usePhysicsStore.getState().settings.ball;
        const incoming = length(ball.body.vel);
        const spec = SHOT_PROFILES[shot.shot];
        const impact = resolveRacketImpact({
          ballPos: ball.body.pos,
          ballVel: ball.body.vel,
          ballOmega: ball.body.omega,
          ballRadius: ballSettings.radius,
          inertiaFactor: ballSettings.inertiaFactor,
          headPos: vec(headNow),
          faceNormal: vec(normalNow),
          headVel: vec(headVel),
          racketRestitution: RACKET_RESTITUTION,
          shotPower: spec.power,
          shotBrush: spec.brush,
          timing: cand.timing,
          sweet: cand.sweet,
          rng: Math.random,
        });
        if (impact) {
          shot.commit(cand);
          ball.applyRacketHit(impact.vel, impact.omega, incoming, impact.normal);
          const summary: ShotSummary = {
            label: spec.label,
            outcome: 'hit',
            timing: TIMING_LABEL[cand.timing],
            sweetPct: Math.round(cand.sweet * 100),
            outgoingSpeed: impact.outgoingSpeed,
            spinRpm: impact.spinRpm,
          };
          useGameStore.getState().setLastShot(summary);
        }
      }
    }
    headPrev.copy(headNow);
    headValid.current = true;

    // Advance the action clock. A swing that ends without a hit is reported as a miss.
    const label = shot.shot ? SHOT_PROFILES[shot.shot].label : 'Golpe';
    const ended = shot.advance(delta);
    if (ended && ended.outcome === 'miss') {
      useGameStore.getState().setLastShot({ label, outcome: 'miss' });
    }

    if (controlled && input) {
      anim.telemetryTimer += delta;
      if (anim.telemetryTimer >= TELEMETRY_INTERVAL) {
        anim.telemetryTimer = 0;
        useGameStore.getState().setPlayerTelemetry({
          x: s.x,
          y: s.y,
          z: s.z,
          speed: horizontalSpeed(s),
          stateLabel: ANIM_LABEL[anim.state],
          sprinting: anim.state === 'sprinting',
          grounded: s.grounded,
          inputSource: input.source,
        });
      }
    }
  });

  return <primitive object={rig.root} />;
}

function vec(v: THREE.Vector3): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
}
