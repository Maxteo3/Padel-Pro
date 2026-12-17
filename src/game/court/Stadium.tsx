import { useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { crowdState, crowdTick } from './crowdState';
import * as THREE from 'three';
import { COURT, HALF_LENGTH, HALF_WIDTH } from './dimensions';
import { createConcreteTexture } from './textures';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Cheap gradient sky dome. Replaces the physically-based Sky shader, which costs
 * several times more fill-rate per pixel and dominated the frame time in testing.
 */
const SKY_RADIUS = 400;
const skyMaterial = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: {
    zenith: { value: new THREE.Color('#3d78c8') },
    horizon: { value: new THREE.Color('#dfeaf6') },
    ground: { value: new THREE.Color('#b9c3cf') },
  },
  vertexShader: /* glsl */ `
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 zenith;
    uniform vec3 horizon;
    uniform vec3 ground;
    varying vec3 vDir;
    void main() {
      float h = vDir.y;
      vec3 c = h >= 0.0
        ? mix(horizon, zenith, smoothstep(0.0, 0.55, h))
        : mix(horizon, ground, smoothstep(0.0, -0.15, h));
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
    }
  `,
});

/** Stepped stands around the glass. */
const STAND_STEPS = 6;
const STEP_RISE = 0.45;
const STEP_RUN = 1.1;
const STAND_GAP = 2.2; // space between the court wall and the first step

export function Stadium() {
  const concrete = useMemo(() => {
    const t = createConcreteTexture();
    t.repeat.set(20, 20);
    return t;
  }, []);

  const standMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: '#07122a', roughness: 0.9 }), []);

  // Terraces built on the long sides and behind the back walls.
  const stands = useMemo(() => {
    const items: Array<{ position: [number, number, number]; size: [number, number, number]; rotY: number }> = [];
    for (let i = 0; i < STAND_STEPS; i++) {
      const height = (i + 1) * STEP_RISE;
      const offset = STAND_GAP + i * STEP_RUN + STEP_RUN / 2;
      const sideLen = COURT.LENGTH + 12;
      // East and west
      items.push({
        position: [HALF_WIDTH + offset, height / 2, 0],
        size: [STEP_RUN, height, sideLen],
        rotY: 0,
      });
      items.push({
        position: [-HALF_WIDTH - offset, height / 2, 0],
        size: [STEP_RUN, height, sideLen],
        rotY: 0,
      });
      // North and south (behind the back walls)
      const backLen = COURT.WIDTH + 12;
      items.push({
        position: [0, height / 2, HALF_LENGTH + offset],
        size: [backLen, height, STEP_RUN],
        rotY: 0,
      });
      items.push({
        position: [0, height / 2, -HALF_LENGTH - offset],
        size: [backLen, height, STEP_RUN],
        rotY: 0,
      });
    }
    return items;
  }, []);

  return (
    <group>
      {/* Concrete ground surrounding the court */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[120, 120]} />
        <meshStandardMaterial map={concrete} color="#142a51" roughness={0.95} />
      </mesh>

      {/* Stepped stands */}
      {stands.map((s, i) => (
        <mesh key={i} position={s.position} rotation={[0, s.rotY, 0]} material={standMaterial}>
          <boxGeometry args={s.size} />
        </mesh>
      ))}

      <Audience />
      <group>
        {[-1, 1].map((side) => (
          <group key={side}>
            <mesh position={[5.185 * side, 0.022, 0]}>
              <boxGeometry args={[0.035, 0.027, 20]} />
              <meshBasicMaterial color="#72eee5" toneMapped={false} />
            </mesh>
            <mesh position={[6.97 * side, 0.25, 0]}>
              <boxGeometry args={[0.14, 0.5, 24]} />
              <meshStandardMaterial color="#122e53" />
            </mesh>
            <mesh position={[6.97 * side, 0.504, 0]}>
              <boxGeometry args={[0.14, 0.025, 24]} />
              <meshBasicMaterial color="#469ed7" toneMapped={false} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 0.01, -10.18]}>
          <boxGeometry args={[10.39, 0.022, 0.035]} />
          <meshBasicMaterial color="#72eee5" toneMapped={false} />
        </mesh>
      </group>
      <Boards />

      {/* Gradient sky dome */}
      <mesh material={skyMaterial} renderOrder={-1} frustumCulled={false}>
        <sphereGeometry args={[SKY_RADIUS, 32, 16]} />
      </mesh>
    </group>
  );
}

// ---- Crowd -------------------------------------------------------------------
// Spectators are instanced parts (seat, torso, head, arms, hair, caps, flags) animated in the vertex
// shader, so hundreds of people move at almost no cost. Each person has a type and a rhythm:
//   0 calm    · follows the ball, claps when a point ends
//   1 clapper · claps fast and stands up halfway on good points
//   2 waver   · stands and waves both arms on big points
//   3 flag    · waves a flag the whole match, harder on points
//   4 jumper  · stands and jumps with arms up when the crowd roars
// Everyone turns their head to follow the ball, joins the Mexican wave and celebrates the match.

const crowdUniforms = {
  uTime: { value: 0 },
  uHype: { value: 0 },
  uCheer: { value: 0 },
  uCheerSide: { value: 0 },
  uParty: { value: 0 },
  uWave: { value: -10 },
  uHush: { value: 0 },
  uBall: { value: new THREE.Vector3(0, 1, 0) },
};

const CROWD_COMMON = /* glsl */ `
#include <common>
attribute vec4 aAnim;
uniform float uTime;
uniform float uHype;
uniform float uCheer;
uniform float uCheerSide;
uniform float uParty;
uniform float uWave;
uniform float uHush;
uniform vec3 uBall;
vec3 crowdRx(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); }
vec3 crowdRy(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); }
vec3 crowdRz(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z); }
vec3 crowdArm(float side, float type, float t, float ex, float waveW) {
  vec3 rest = vec3(-1.12, -side * 0.08, 0.0);
  float c = 0.5 + 0.5 * sin(t * mix(7.0, 14.0, ex));
  vec3 clap = vec3(-1.38, -side * (0.1 + 0.34 * c), 0.0);
  float w = 0.5 + 0.5 * sin(t * 6.0 + side * 1.3);
  vec3 up = vec3(-2.72 + 0.14 * sin(t * 5.0), 0.0, -side * (0.12 + 0.42 * w));
  vec3 flagUp = vec3(-2.5, 0.0, -0.12 + 0.32 * sin(t * 2.4));
  vec3 idle = rest;
  vec3 hot = clap;
  if (type > 1.5 && type < 2.5) hot = up;
  if (type > 3.5) hot = up;
  if (type > 2.5 && type < 3.5 && side > 0.0) {
    idle = flagUp;
    hot = flagUp + vec3(0.0, 0.0, 0.3 * sin(t * 7.0));
  }
  vec3 pose = mix(idle, hot, ex);
  return mix(pose, vec3(-2.85, 0.0, -side * 0.16), waveW);
}
`;

const CROWD_SETUP = /* glsl */ `
#include <beginnormal_vertex>
float cType = aAnim.x;
float cT = uTime * aAnim.z + aAnim.y * 6.2831853;
vec3 cPos = vec3(instanceMatrix[3]);
float cSupport = clamp(sign(cPos.z) * uCheerSide, 0.0, 1.0);
float cTemper = 0.55 + 0.45 * fract(aAnim.y * 7.13);
float cEx = clamp(max(uCheer * (0.5 + 0.5 * uHype) * (0.75 + 0.45 * cSupport) * cTemper * (cType > 0.5 && cType < 1.5 ? 1.7 : 1.0), uParty), 0.0, 1.0);
float cFront = uWave * 0.105 - 0.08;
float cWaveW = (uWave > 0.0 && uWave < 14.0) ? exp(-pow((aAnim.w - cFront) * 10.0, 2.0)) : 0.0;
float cEager = cType > 3.5 || (cType > 1.5 && cType < 2.5) ? 1.0 : cType > 0.5 && cType < 1.5 ? 0.55 : 0.2;
float cStand = max(cWaveW, smoothstep(0.25, 0.65, cEx) * cEager);
float cJump = (cType > 3.5 ? 1.0 : 0.3 * uParty) * cEx * abs(sin(cT * 4.6)) * 0.2;
float cSway = sin(cT * 1.1) * 0.022 * (1.0 - cStand) + sin(cT * 3.2) * 0.04 * cEx * (1.0 - cWaveW);
float cLift = cStand * 0.36 + cJump;
vec3 cFwd = normalize(vec3(instanceMatrix[2]));
vec3 cRight = normalize(vec3(instanceMatrix[0]));
vec3 cD = uBall - (cPos + vec3(0.0, 1.0, 0.0));
float cYaw = clamp(atan(dot(cD, cRight), dot(cD, cFwd)), -1.1, 1.1) * (1.0 - 0.7 * cWaveW) * (1.0 - 0.5 * uParty);
float cPitch = -clamp(atan(cD.y, length(vec2(dot(cD, cRight), dot(cD, cFwd)))), -0.5, 0.7) * 0.55;
float cSide = CROWD_SIDE;
vec3 cArm = crowdArm(cSide, cType, cT, cEx, cWaveW);
#if CROWD_PART >= 3
  objectNormal = crowdRz(crowdRy(crowdRx(objectNormal, cArm.x), cArm.y), cArm.z);
#elif CROWD_PART == 2
  objectNormal = crowdRy(crowdRx(objectNormal, cPitch), cYaw);
#endif
`;

const CROWD_MOVE = /* glsl */ `
#include <begin_vertex>
vec3 cp = transformed;
#if CROWD_PART == 5
  if (cp.x > 0.03) cp.z += sin(cT * 8.0 - cp.x * 10.0) * 0.14 * cp.x * (1.0 + cEx);
#endif
#if CROWD_PART >= 3
  cp = crowdRz(crowdRy(crowdRx(cp, cArm.x), cArm.y), cArm.z) + vec3(cSide * 0.19, 0.47, 0.03);
#elif CROWD_PART == 2
  cp = crowdRy(crowdRx(cp - vec3(0.0, 0.58, 0.03), cPitch), cYaw) + vec3(0.0, 0.58, 0.03);
#endif
#if CROWD_PART >= 1
  cp.y += cLift;
  cp.z += cStand * 0.08;
  cp.x += cSway * max(0.0, cp.y);
#endif
transformed = cp;
`;

/** Lambert material for one body part, with the crowd animation in its vertex shader. */
function crowdMaterial(part: number, side = 0) {
  const mat = new THREE.MeshLambertMaterial({ color: '#a0b3db', toneMapped: false });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, crowdUniforms);
    shader.defines = { ...shader.defines, CROWD_PART: part, CROWD_SIDE: side.toFixed(1) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', CROWD_COMMON)
      .replace('#include <beginnormal_vertex>', CROWD_SETUP)
      .replace('#include <begin_vertex>', CROWD_MOVE);
  };
  mat.customProgramCacheKey = () => 'crowd-' + part + '-' + side;
  return mat;
}

type Person = { matrix: THREE.Matrix4; anim: [number, number, number, number]; skin: string; shirt: string; pants: string; hair: string; cap: boolean; flag: string | null };

/** People of one section of the stands. The section is drawn on its own render layer. */
function buildSection(people: Person[], layer: number, parts: Record<string, THREE.BufferGeometry>, mats: Record<string, THREE.Material>) {
  const meshes: THREE.InstancedMesh[] = [];
  const make = (geo: THREE.BufferGeometry, mat: THREE.Material, list: Person[], tint: (p: Person) => string) => {
    if (!list.length) return;
    const g = geo.clone();
    const anim = new Float32Array(list.length * 4);
    list.forEach((p, i) => anim.set(p.anim, i * 4));
    g.setAttribute('aAnim', new THREE.InstancedBufferAttribute(anim, 4));
    const mesh = new THREE.InstancedMesh(g, mat, list.length);
    const color = new THREE.Color();
    list.forEach((p, i) => {
      mesh.setMatrixAt(i, p.matrix);
      mesh.setColorAt(i, color.set(tint(p)));
    });
    // The animation moves vertices outside the static bounds: never cull the crowd.
    mesh.frustumCulled = false;
    mesh.layers.set(layer);
    meshes.push(mesh);
  };
  make(parts.seat, mats.seat, people, (p) => p.pants);
  make(parts.torso, mats.torso, people, (p) => p.shirt);
  make(parts.head, mats.head, people, (p) => p.skin);
  make(parts.hair, mats.head, people, (p) => p.hair);
  make(parts.cap, mats.head, people.filter((p) => p.cap), (p) => p.shirt);
  make(parts.arm, mats.armL, people, (p) => p.skin);
  make(parts.arm, mats.armR, people, (p) => p.skin);
  make(parts.flag, mats.flag, people.filter((p) => p.flag), (p) => p.flag!);
  return meshes;
}

function Audience() {
  const crowd = useMemo(() => {
    const shirts = ['#21579c', '#839fc7', '#435579', '#099687', '#975c76', '#cf754b', '#3e6bb3', '#9193db', '#c4d0e4', '#e2c24a', '#d8504a'];
    const faces = ['#bb7a60', '#a86852', '#774741', '#d3987d', '#e3ab87', '#5e3a2e'];
    const hair = ['#2c1e2a', '#160f21', '#462536', '#a3714f', '#c9a36b', '#8a8a8a'];
    const flags = ['#39edea', '#daff56', '#ff5a4f', '#ffffff', '#3fb4ff', '#ffb62e'];
    let seed = 87;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const get = (list: string[]) => list[Math.floor(random() * list.length)];
    const oval = (x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0) =>
      new THREE.SphereGeometry(1, 7, 5).scale(w, h, d).rotateX(tilt).translate(x, y, z);
    const block = (x: number, y: number, z: number, w: number, h: number, d: number) =>
      new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const merge = (list: THREE.BufferGeometry[]) => {
      const g = mergeGeometries(list.map((x) => x.toNonIndexed()));
      list.forEach((x) => x.dispose());
      return g;
    };
    const pair = (f: (s: number) => THREE.BufferGeometry) => [-1, 1].map(f);
    const parts = {
      seat: merge([
        block(0, 0.013, -0.015, 0.497, 0.074, 0.457),
        block(0, 0.218, -0.163, 0.461, 0.451, 0.063),
        ...pair((s) => oval(s * 0.109, 0.101, 0.192, 0.096, 0.103, 0.255)),
        ...pair((s) => block(s * 0.11, -0.107, 0.369, 0.121, 0.389, 0.121)),
      ]),
      torso: merge([
        oval(0, 0.28, 0, 0.208, 0.283, 0.129, 0.12),
        ...pair((s) => oval(s * 0.183, 0.432, 0.031, 0.07, 0.07, 0.08)),
      ]),
      head: merge([oval(0, 0.651, 0.036, 0.122, 0.148, 0.125)]),
      hair: merge([oval(0, 0.733, 0.009, 0.129, 0.108, 0.137, 0.18)]),
      cap: merge([oval(0, 0.751, 0.025, 0.134, 0.088, 0.147), block(0, 0.738, 0.151, 0.221, 0.021, 0.154)]),
      arm: merge([oval(0, -0.2, 0, 0.052, 0.225, 0.058), oval(0, -0.44, 0.005, 0.046, 0.055, 0.048)]),
      flag: merge([
        oval(0, -0.2, 0, 0.052, 0.225, 0.058),
        oval(0, -0.44, 0.005, 0.046, 0.055, 0.048),
        block(0, -0.78, 0.02, 0.018, 0.7, 0.018),
        new THREE.PlaneGeometry(0.42, 0.28, 6, 1).translate(0.22, -0.98, 0.02),
      ]),
    };
    const mats = {
      seat: crowdMaterial(0),
      torso: crowdMaterial(1),
      head: crowdMaterial(2),
      armL: crowdMaterial(3, -1),
      armR: crowdMaterial(4, 1),
      flag: crowdMaterial(5, 1),
    };
    (mats.flag as THREE.MeshLambertMaterial).side = THREE.DoubleSide;
    const sections: Record<'side' | 'north' | 'south', Person[]> = { side: [], north: [], south: [] };
    const transform = new THREE.Object3D();
    const add = (section: keyof typeof sections, x: number, y: number, z: number, dir: number) => {
      transform.position.set(x, y, z);
      transform.rotation.set(0, dir + (random() - 0.5) * 0.55, 0);
      transform.scale.set(0.93 + random() * 0.13, 0.85 + random() * 0.31, 1);
      transform.updateMatrix();
      const roll = random();
      const type = roll < 0.34 ? 0 : roll < 0.6 ? 1 : roll < 0.78 ? 2 : roll < 0.87 ? 3 : 4;
      const around = (Math.atan2(x, z) + Math.PI) / (Math.PI * 2);
      sections[section].push({
        matrix: transform.matrix.clone(),
        anim: [type, random(), 0.85 + random() * 0.35, around],
        skin: get(faces),
        shirt: get(shirts),
        pants: random() > 0.7 ? '#3b3f4f' : '#1c345f',
        hair: get(hair),
        cap: random() > 0.8,
        flag: type === 3 ? get(flags) : null,
      });
    };
    for (let i = 0; i < STAND_STEPS; i++) {
      const y = (i + 1) * STEP_RISE,
        d = STAND_GAP + i * STEP_RUN + 0.29;
      for (let j = -18; j <= 18; j++) {
        if (j % 10 === 0) continue;
        const lane = j * 0.63 + (i % 2) * 0.17;
        for (const side of [-1, 1]) if (random() > 0.17) add('side', side * (HALF_WIDTH + d), y, lane, -side * Math.PI * 0.5);
        if (Math.abs(lane) < 7 && random() > 0.17) add('north', lane, y, HALF_LENGTH + d, Math.PI);
        if (Math.abs(lane) < 7 && random() > 0.17) add('south', lane, y, -HALF_LENGTH - d, 0);
      }
    }
    // Layer 0 is seen by every camera. The stand behind a camera is only drawn by the other one.
    const meshes = [
      ...buildSection(sections.side, 0, parts, mats),
      ...buildSection(sections.north, 1, parts, mats),
      ...buildSection(sections.south, 2, parts, mats),
    ];
    return { meshes, parts, mats };
  }, []);
  useEffect(
    () => () => {
      for (const mesh of crowd.meshes) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      Object.values(crowd.parts).forEach((g) => g.dispose());
      Object.values(crowd.mats).forEach((m) => m.dispose());
    },
    [crowd],
  );
  useFrame((_, dt) => {
    crowdTick(Math.min(dt, 0.1));
    const s = crowdState;
    const u = crowdUniforms;
    u.uTime.value = s.time;
    u.uHype.value = s.hype;
    const since = s.time - s.cheerAt;
    u.uCheer.value = since >= 0 ? Math.exp(-since * 0.75) : 0;
    u.uCheerSide.value = s.cheerSide;
    u.uParty.value = THREE.MathUtils.clamp((s.partyUntil - s.time) / 1.5, 0, 1);
    u.uWave.value = s.time - s.waveAt;
    u.uHush.value = s.hush;
    u.uBall.value.set(s.ball.x, s.ball.y, s.ball.z);
  });
  return (
    <>
      {crowd.meshes.map((mesh, i) => (
        <primitive key={i} object={mesh} />
      ))}
    </>
  );
}



function Boards() {
  const map = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 2048;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#08122c';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#67ece1';
    ctx.fillRect(0, 0, c.width, 5);
    ctx.fillRect(0, 123, c.width, 5);
    ctx.font = 'italic 900 74px Arial, sans-serif';
    ctx.textAlign = 'center';
    for (const x of [512, 1536]) {
      ctx.fillStyle = '#eff8ff';
      ctx.fillText('PÁDEL', x - 85, 91);
      ctx.fillStyle = '#39edea';
      ctx.fillText('PRO', x + 143, 91);
    }
    for (const x of [40, 984, 1928]) {
      ctx.fillStyle = '#daff56';
      for (let i = 0; i < 3; i++) {
        const l = x + i * 30;
        ctx.beginPath();
        ctx.moveTo(l, 91);
        ctx.lineTo(l + 18, 37);
        ctx.lineTo(l + 34, 37);
        ctx.lineTo(l + 16, 91);
        ctx.fill();
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, []);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <group>
      <mesh position={[0, 0.45, 10.8]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[13, 0.9]} />
        <meshBasicMaterial map={map} toneMapped={false} />
      </mesh>
      {[-1, 1].flatMap((side) =>
        [-5, 5].map((z) => (
          <mesh key={side + '/' + z} position={[5.55 * side, 0.36, z]} rotation={[0, (-side * Math.PI) / 2, 0]}>
            <planeGeometry args={[10, 0.72]} />
            <meshBasicMaterial map={map} toneMapped={false} />
          </mesh>
        )),
      )}
    </group>
  );
}
