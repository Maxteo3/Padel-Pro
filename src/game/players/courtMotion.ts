import * as THREE from 'three';
import { smoothstep } from '../shots/timing';
import { SHOT_PROFILES, type ShotType } from '../shots/shotProfiles';
import type { HumanShotKey } from '../match/userShots';
import type { Vec3 } from '../physics/vec3';
import type { Rig } from './rig';
import type { PoseParams } from './animation';
import { LEG_LOWER, LEG_UPPER, wrapPhase } from './gait';

export interface MotionCue {
  type: ShotType;
  choice: HumanShotKey;
  time: number;
  preparing: boolean;
  selectionAge?: number;
}
export interface CourtMotion {
  pose: PoseParams;
  phase: number;
  time: number;
  side: number;
  lateral: number;
  forward: number;
  look: number;
  lookUp?: number;
  cue: MotionCue | null;
  target?: Vec3 | null;
  splitAge?: number;
  pointAge?: number;
  pointIndex?: number;
  overheadIn?: number;
  won?: boolean;
  serving?: boolean;
  brake?: number;
  air?: number;
  landing?: number;
  signal?: number;
}

const V = THREE.Vector3;
const Q = THREE.Quaternion;
const down = new V(0, -1, 0);
const mix = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const bell = (t: number, mid: number, half: number) => smoothstep(1 - Math.abs(t - mid) / half);
const v = (x: number, y: number, z: number) => new V(x, y, z);
const rot = (x: number, y: number, z: number) => new Q().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));

// Two-bone IK. All targets are in root space so that the torso can twist
// independently of the feet and wrists. Project the knee/elbow guide into
// the plane perpendicular to the reach before solving the triangle.
function limb(
  a: THREE.Group,
  b: THREE.Group,
  end: THREE.Group,
  origin: THREE.Vector3,
  parent: THREE.Quaternion,
  goal: THREE.Vector3,
  guide: THREE.Vector3,
  orientation: THREE.Quaternion,
) {
  const reach = goal.clone().sub(origin);
  const lenA = -b.position.y,
    lenB = -end.position.y;
  const len = clamp(reach.length(), 0.04, lenA + lenB - 0.0001);
  if (reach.lengthSq() < 1e-9) reach.copy(down);
  reach.normalize();
  guide.addScaledVector(reach, -guide.dot(reach));
  if (guide.lengthSq() < 1e-8) guide.crossVectors(reach, Math.abs(reach.x) < 0.8 ? v(1, 0, 0) : down);
  const along = (len * len + lenA * lenA - lenB * lenB) / (2 * len);
  const bend = guide.setLength(Math.sqrt(Math.max(0, lenA * lenA - along * along)));
  const first = reach.clone().multiplyScalar(along).add(bend);
  const second = reach.multiplyScalar(len).sub(first);
  const qa = new Q().setFromUnitVectors(down, first.normalize());
  const qb = new Q().setFromUnitVectors(down, second.normalize());
  a.quaternion.copy(parent).invert().multiply(qa);
  b.quaternion.copy(qa).invert().multiply(qb);
  end.quaternion.copy(qb).invert().multiply(orientation);
}

export function animateAthlete(rig: Rig, m: CourtMotion) {
  const { side: s, phase, time, cue } = m;
  const spec = cue && SHOT_PROFILES[cue.type];
  const age = cue && spec ? cue.time - spec.contactTime : 0;
  const active =
    cue && spec
      ? smoothstep(cue.time / Math.min(0.16, spec.contactTime * 0.56)) *
        smoothstep((spec.duration - cue.time) / Math.min(0.215, (spec.duration - spec.contactTime) * 0.7))
      : 0;
  const back = cue?.type === 'backhand' || cue?.type === 'backhandVolley';
  const high = cue?.type === 'smash' || cue?.type === 'bandeja' || cue?.type === 'vibora';
  const lob = cue?.choice === 'lob' || cue?.type === 'lob';
  const power = cue?.choice === 'power';
  // Ease the live change from the neutral backswing into the power stroke.
  // A late press has less time to load the legs than a buffered request.
  const sincePress = cue?.selectionAge ?? 1;
  const blend = power ? smoothstep(sincePress / clamp(sincePress - age, 0.028, 0.105)) : 0;
  const serve = cue?.type === 'serve';
  const soft = cue?.choice === 'chiquita';
  const volley = cue?.type === 'backhandVolley' || cue?.type === 'forehandVolley';
  const wind = active * (1 - smoothstep((age + 0.19) / 0.19));
  const finish = active * smoothstep(age / 0.14);
  const strike = bell(age, 0, 0.205) * active;
  const turn = back ? -s : s;
  const clock = time + rig.offset;
  const breath = Math.sin(3.4 * clock);
  const cycle = clock * 5.6;
  const speed = Math.hypot(m.lateral, m.forward);
  const run = smoothstep(speed / 4.9),
    moving = smoothstep(speed / 1.55);
  const vx = m.lateral / Math.max(0.01, speed),
    vz = m.forward / Math.max(0.01, speed);
  const slow = 1 - moving;
  const brake = clamp(m.brake ?? 0, 0, 1);
  const point = Math.min(99, m.pointAge ?? 99);
  const react = smoothstep(point / 0.145) * smoothstep((0.97 - point) / 0.23);
  const win = m.won ? react : 0,
    lose = m.won ? 0 : react;
  const signal = (m.signal ?? 0) * (1 - active) * (1 - react);
  const split = m.splitAge ?? 99;
  const spring = bell(split, 0.097, 0.102) * slow * (1 - active);
  const settle = bell(split, 0.23, 0.118) * slow * (1 - active);
  const fly = clamp(m.air ?? 0, 0, 1);
  // Track the lob with the free hand while retreating. The striking action
  // then replaces the tracking pose, including when a different shot is chosen.
  const tracking = smoothstep((1.05 - (m.overheadIn ?? Infinity)) / 0.41) * (1 - active) * (1 - react) * (1 - fly);
  const retreat = smoothstep((-m.forward - 0.8) / 2.8) * (1 - active) * (1 - react) * (1 - fly);
  const style = (Math.floor(rig.offset * 2) + (m.pointIndex ?? 0)) % 3;
  const pumpFist = style === 1 ? win : 0,
    salute = style === 2 ? win : 0;
  const wipe = style !== 0 ? lose * bell(point, 0.49, 0.41) : 0;
  const windup = blend * active * bell(age, -0.15, 0.17);
  const release = blend * active * bell(age, 0.109, 0.175);
  const drive = power && !high ? blend * active * bell(age, 0.025, 0.23) : 0;
  const scissors = power && high ? blend * active * bell(age, 0.032, 0.205) * (1 - fly) : 0;
  const jump = high ? bell(age, 0.005, 0.192) * (1 - fly) * active : 0;
  const lift = 0.062 * spring + 0.119 * jump + 0.092 * scissors + 0.067 * win * bell(point, 0.34, 0.17);
  const land =
    (m.landing ?? 0) +
    0.68 * settle +
    (power && high ? bell(age, 0.228, 0.116) * 0.48 : 0) +
    (high ? bell(age, 0.2, 0.1) * 0.65 : 0);
  const hold = (m.serving ? 1 : 0) * (1 - active) * (1 - react);
  const poised = slow * (1 - active) * (1 - react) * (1 - fly);
  const sway = poised * (0.045 * Math.sin(cycle) + 0.023 * Math.sin(clock * 2));
  const bounce = poised * (0.017 * Math.cos(cycle * 2) + 0.009 * breath);
  const target = m.target ? rig.root.worldToLocal(v(m.target.x, m.target.y, m.target.z)) : null;
  const low = target && !high ? clamp((1.11 - target.y) * 1.44, 0, 1) * strike : 0;
  const reach = target ? clamp(target.x, -0.56, 0.56) * strike : 0;
  const lunge = low * (soft ? 1 : 0.66);
  const brace = brake * (1 - active) * (1 - fly);
  const sideLoad = clamp(reach * 3, -1, 1) * lunge;
  const hipX =
    sway +
    0.065 * sideLoad +
    0.06 * turn * (windup - release) +
    0.032 * moving * Math.sin(phase) +
    turn * (0.063 * wind - 0.047 * finish) +
    0.19 * reach;
  const hipZ =
    0.065 * (strike + finish) - 0.052 * wind + 0.079 * drive + 0.087 * lunge - 0.052 * tracking - 0.048 * brace;
  const dip =
    0.075 * windup +
    0.061 * tracking +
    0.048 * retreat +
    0.05 * lunge +
    0.034 * pumpFist +
    0.055 * wind +
    0.105 * low +
    0.058 * brake +
    0.1 * land;
  const hipY = Math.min(
    0.968 + 0.115 * fly,
    0.958 -
      0.68 * m.pose.crouch +
      0.041 * hold +
      0.067 * react +
      0.012 * breath +
      bounce -
      dip -
      0.036 * moving * Math.pow(Math.cos(phase), 2) +
      0.112 * fly +
      0.033 * jump,
  );
  const legSpan = -rig.kneeL.position.y - rig.ankleL.position.y;
  const sole = rig.footHeight ?? 0.075;
  const hipAdjustment = legSpan + sole - (LEG_UPPER + LEG_LOWER + 0.075);
  rig.body.position.set(hipX, hipY + lift + hipAdjustment, hipZ);
  const runTurn = vx * (0.32 * moving + 0.75 * run);
  const turnHip =
    runTurn * (1 - 0.78 * active) +
    s * (0.24 * tracking + 0.17 * retreat) +
    turn * (0.17 * windup - 0.22 * release) +
    turn * (0.28 * wind - 0.26 * finish) +
    0.066 * moving * Math.cos(phase);
  rig.body.rotation.set(0, turnHip, 0);

  // Short lateral shuffle at lower speeds, transitioning to a crossover run.
  // The planted shoe is level. The trailing foot rolls onto its toe only in flight.
  const stride = ((0.42 + 0.5 * run) * moving) / rig.root.scale.x;
  const stance =
    0.235 +
    0.029 * Math.cos(cycle) * poised +
    0.058 * settle +
    0.102 * (brake + low) +
    0.052 * lunge +
    0.031 * retreat +
    0.043 * tracking +
    0.05 * wind -
    0.121 * run -
    0.075 * react;
  for (const dir of [-1, 1]) {
    const left = dir < 0;
    const hip = left ? rig.hipL : rig.hipR,
      knee = left ? rig.kneeL : rig.kneeR,
      ankle = left ? rig.ankleL : rig.ankleR;
    const f = wrapPhase(phase + (left ? 0 : Math.PI)) / Math.PI;
    const swing = f > 1 ? Math.sin((f - 1) * Math.PI) : 0;
    const stroke = f < 1 ? 0.5 - f : smoothstep(f - 1) - 0.5;
    const travel = stroke * stride;
    const hop = poised * 0.034 * Math.pow(Math.max(0, dir * Math.sin(cycle)), 3);
    const footY =
      sole +
      lift +
      hop +
      (0.072 + 0.155 * run) * swing * moving +
      fly * (dir === s ? 0.145 : 0.07) +
      jump * (dir === s ? 0.07 : 0.016) +
      scissors * (dir === s ? 0.103 : 0.044) +
      0.054 * retreat * swing +
      (dir === turn ? 0.074 * release : 0.052 * windup) +
      (dir === s ? 0.045 * salute : 0);
    const pivot = turnHip + dir * (0.19 - 0.105 * run);
    let x = dir * stance + travel * vx - 0.086 * dir * run * Math.abs(vx) * Math.sin(turnHip) ** 2;
    let z =
      travel * vz +
      dir * 0.067 * slow +
      dir * s * (0.132 * wind - 0.11 * finish + 0.045 * hold) +
      0.105 * run * dir * -Math.sin(turnHip);
    // Transfer weight onto the lead foot. Scissor action trades the back and
    // front legs in the air and opens the stance again to cushion the landing.
    z +=
      dir * s * (0.176 * tracking + 0.216 * scissors * (1 - 2 * smoothstep((age + 0.093) / 0.178))) +
      dir * turn * (0.126 * windup - 0.15 * release) +
      0.175 * lunge * (dir === Math.sign(reach) ? 1 : -0.46) +
      0.14 * brace * vz * (dir === s ? 1 : -0.62);
    x += 0.046 * sideLoad + 0.118 * brace * vx * (dir === s ? 1 : -0.65);
    // A side step must not put both shoes through each other.
    if (Math.abs(vx) > 0.62) {
      z -= dir * vx * run * 0.092;
      x = dir * mix(dir * x, Math.max(0.085, dir * x), 1 - run);
    }
    const start = hip.position.clone().applyQuaternion(rig.body.quaternion).add(rig.body.position);
    // Clamp horizontal extension only, leaving the sole on the court.
    const floorReach = Math.sqrt(Math.max(0.001, (legSpan - 0.001) ** 2 - (start.y - footY) ** 2));
    const scale = Math.min(1, floorReach / Math.max(0.001, Math.hypot(x - start.x, z - start.z)));
    x = mix(start.x, x, scale);
    z = mix(start.z, z, scale);
    const toe =
      swing * moving * (0.21 + 0.55 * run) * Math.max(0, 2 - f) + 0.3 * fly + 0.21 * jump + (0.11 * hop) / 0.034;
    limb(
      hip,
      knee,
      ankle,
      start,
      rig.body.quaternion,
      v(x, footY, z),
      v(Math.sin(pivot), 0, Math.cos(pivot)),
      rot(toe, pivot, 0),
    );
  }

  const twist =
    turn * (0.78 * wind - (soft ? 0.24 : 0.7) * finish + 0.3 * windup - 0.3 * release) +
    s * (0.58 * tracking + 0.28 * retreat - 0.22 * pumpFist) +
    runTurn * 0.58 * (1 - active) -
    0.145 * moving * Math.cos(phase) +
    0.14 * m.look +
    0.055 * Math.sin(cycle) * poised +
    s * 0.3 * hold +
    0.22 * s * win;
  const lean =
    0.085 +
    0.49 * m.pose.lean +
    0.125 * run * vz +
    0.17 * low +
    0.16 * lunge +
    0.14 * drive +
    0.19 * release -
    0.11 * tracking -
    0.12 * windup -
    0.12 * brace +
    0.098 * wind -
    0.076 * finish +
    0.12 * land -
    0.21 * jump -
    0.155 * win +
    0.15 * lose -
    0.124 * hold +
    0.016 * breath;
  const tilt =
    -0.125 * sideLoad +
    0.14 * s * tracking -
    0.095 * s * salute -
    0.13 * s * scissors -
    0.165 * vx * run -
    0.3 * reach +
    0.044 * s * Math.sin(cycle) * poised -
    0.1 * s * win;
  rig.torso.rotation.set(lean, twist - turnHip, tilt, 'YXZ');
  const torsoQ = rig.body.quaternion.clone().multiply(rig.torso.quaternion);
  const base = rig.torso.position.clone().applyQuaternion(rig.body.quaternion).add(rig.body.position);
  const shoulder = (node: THREE.Group) => node.position.clone().applyQuaternion(torsoQ).add(base);
  const gaze = m.look + 0.06 * Math.sin(clock * 2.7) * poised + 0.24 * win * Math.sin(clock) + 0.22 * vx * run;
  rig.head.rotation.set(
    -lean * 0.8 -
      (m.lookUp ?? 0) -
      0.185 * tracking +
      0.1 * pumpFist -
      0.18 * win +
      0.39 * lose +
      0.028 * Math.sin(cycle),
    clamp(gaze - twist + 0.24 * salute * Math.sin(point * 6.8), -1.04, 1.04),
    -0.66 * tilt + 0.1 * lose * Math.sin(12 * point),
    'YXZ',
  );
  rig.chest.scale.y = 1 + 0.012 * breath;
  rig.eyes.scale.y = 1 - 0.95 * bell((clock + 0.43) % 3.16, 0.11, 0.085);
  rig.hairTie.rotation.set(
    0.02 + 0.19 * Math.cos(cycle) + 0.46 * run * Math.sin(phase * 2) + 0.44 * jump,
    0.51 * twist + 0.13 * Math.sin(cycle),
    0.23 * vx,
  );

  // Wrist paths include the free hand: counter-swing, service drop, balance,
  // pointing to a high ball, a partner signal and point reactions.
  const pump = Math.cos(phase) * (s < 0 ? 1 : -1) * moving;
  const mainOrigin = shoulder(rig.shoulderRacket),
    freeOrigin = shoulder(rig.shoulderFree);
  const arm = v(s * (0.205 + 0.065 * Math.sin(cycle) * poised), base.y + 0.23 + 0.042 * breath, 0.496);
  const free = v(-s * 0.12, base.y + 0.29 + 0.031 * breath, 0.49);
  arm.lerp(v(s * 0.325, mainOrigin.y - 0.26 + 0.132 * pump, mainOrigin.z + 0.19 + 0.325 * pump), moving);
  free.lerp(v(-s * 0.302, freeOrigin.y - 0.281 - 0.15 * pump, freeOrigin.z + 0.18 - 0.34 * pump), moving);
  // Backpedal with the blade high, then spread the arms when braking.
  arm.lerp(v(s * 0.36, base.y + 0.32 + 0.07 * pump, 0.36), retreat);
  free.lerp(v(-s * 0.36, base.y + 0.34 - 0.09 * pump, 0.31), retreat);
  arm.lerp(v(s * 0.47, base.y + 0.26, 0.36), brace);
  free.lerp(v(-s * 0.56, base.y + 0.36, 0.18), brace);
  arm.lerp(v(s * 0.4, base.y + 0.115, 0.12), hold);
  const drop = v(-s * 0.375, 1.01 / rig.root.scale.x, 0.26 / rig.root.scale.x);
  free.lerp(drop, hold);
  free.lerp(v(-s * 0.52, base.y + 0.51, 0.21), fly);
  arm.lerp(v(s * 0.46, base.y + 0.62, 0.28), fly);
  const face = rot(-0.17, 0.48 * s, -s * (2.55 + 0.11 * breath));
  face.slerp(rot(-0.75, 1.04 * s, s * 2.32), moving);
  face.slerp(rot(0.19, 0.72 * s, s * 1.12), hold);
  arm.lerp(v(s * 0.47, base.y + 0.61, -0.08), tracking);
  free.lerp(v(-s * 0.26, base.y + 0.86, 0.32), tracking);
  face.slerp(rot(-0.63, s * 0.76, s * 2.61), tracking);
  if (cue && spec) {
    const raised = high
      ? v(s * 0.42, 0.76, -0.075)
      : back
        ? v(-s * 0.285, 0.39, 0.294)
        : v(s * (volley ? 0.431 : 0.59), volley ? 0.39 : serve ? 0.22 : 0.26, volley ? 0.26 : -0.145);
    const follow = high
      ? v(-s * 0.24, 0.1, 0.33)
      : back
        ? v(s * 0.49, 0.52, 0.37)
        : soft
          ? v(s * 0.225, 0.26, 0.49)
          : lob
            ? v(s * 0.26, 0.72, 0.36)
            : v(-s * 0.255, 0.52, 0.424);
    raised.y += base.y;
    follow.y += base.y;
    if (high) {
      if (cue.type === 'bandeja') {
        raised.x = s * 0.52;
        raised.y -= 0.15;
        follow.y -= 0.13;
      } else if (cue.type === 'vibora') {
        raised.z -= 0.115;
        follow.x = -s * 0.43;
        follow.y += 0.105;
      } else {
        raised.y += 0.095;
        follow.z += 0.1;
      }
    }
    if (power) {
      if (high) {
        raised.lerp(v(s * 0.44, base.y + 0.79, -0.24), blend);
        follow.set(-s * 0.385, base.y + 0.13, 0.34);
      } else {
        raised.lerp(v(turn * 0.52, base.y + 0.285, back ? 0.29 : -0.145), blend);
        follow.set(-turn * 0.345, base.y + 0.65, 0.33);
      }
    }
    const pre = rot(
      high ? -0.34 - 0.68 * blend : -0.34,
      s * 0.56,
      (back ? -s : s) * (high ? 2.81 : serve ? 0.92 : 2.25),
    );
    const post = rot(
      power ? -0.83 : -0.61,
      -s * 0.54,
      (back ? s : -s) * (lob ? 2.86 : high ? (power ? 0.78 : 1.15) : 2.16),
    );
    const upswing = mix(volley ? 0.137 : 0.226, 0.143, blend);
    const into = smoothstep((age + upswing) / upswing);
    const out = smoothstep(age / (power ? 0.129 : volley ? 0.127 : 0.166));
    const pitch = high ? -0.11 - 0.13 * blend : spec.facePitch;
    const impact = rot(
      -pitch,
      0,
      s * (high ? 2.96 - 0.18 * blend : volley ? (back ? -1.46 : 1.6) : back ? 0.31 : 0.45),
    );
    const aim = target ?? v(s * 0.26, high ? 1.89 : 0.76, 0.48);
    aim.z -= 0.064;
    aim.sub(v(0, rig.racketFace.position.y, 0).applyQuaternion(impact));
    arm.lerp(raised.lerp(aim, into).lerp(follow, out), active);
    face.slerp(pre.slerp(impact, into).slerp(post, out), active);
    const balance = high
      ? v(-s * 0.247, base.y + 0.87, 0.35)
      : serve
        ? drop
        : back
          ? v(-s * 0.44, base.y + 0.35, 0.22)
          : v(-s * 0.26, base.y + 0.416, 0.51);
    balance.lerp(v(-s * 0.576, base.y + 0.16, -0.13), smoothstep((age + 0.27) / 0.39));
    balance.lerp(v(-s * 0.55, base.y + 0.44, 0.21), 0.56 * lunge);
    if (power) balance.lerp(v(-s * 0.44, base.y + 0.16, -0.19), blend * smoothstep((age + 0.1) / 0.22));
    free.lerp(balance, active);
  }
  arm.lerp(v(s * 0.35, base.y - 0.028, 0.088), react);
  face.slerp(rot(-0.33, s * 0.42, s * 0.52), react);
  free.lerp(v(-s * 0.31, base.y - 0.03, 0.08), lose);
  free.lerp(v(-s * 0.316, base.y + 0.89 - 0.215 * bell(point, 0.5, 0.143), 0.16), win);
  // Fist pump, racket salute and brow wipe vary with athlete and point.
  const pumpBeat = bell(point, 0.41, 0.187) + 0.63 * bell(point, 0.703, 0.145);
  free.lerp(v(-s * 0.36, base.y + 0.8 - 0.35 * pumpBeat, 0.24 + 0.14 * pumpBeat), pumpFist);
  arm.lerp(v(s * 0.43, base.y + 0.15, 0.19), pumpFist);
  free.lerp(v(-s * 0.57, base.y + 0.5 + 0.12 * Math.sin(point * 15), 0.19), salute);
  arm.lerp(v(s * (0.41 + 0.122 * Math.sin(10 * point)), base.y + 0.885, 0.105), salute);
  face.slerp(rot(-0.16, 0.23 * s, s * 2.87), salute);
  free.lerp(v(-s * (0.12 + 0.2 * Math.cos(6.7 * point)), base.y + 0.684, 0.35), wipe);
  free.lerp(v(-s * 0.46, base.y + 0.74, 0.34), signal);
  limb(rig.shoulderRacket, rig.elbowRacket, rig.racket, mainOrigin, torsoQ, arm, v(s, -0.84, -0.735), face);
  limb(
    rig.shoulderFree,
    rig.elbowFree,
    rig.handFree,
    freeOrigin,
    torsoQ,
    free,
    v(-s, -1, -0.78),
    rot(-0.67, 0, -s * 0.19),
  );
}
