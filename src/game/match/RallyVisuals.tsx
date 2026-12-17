import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ENGINE_DT, type MatchEngine } from './MatchEngine';
import { useMatchStore } from '../../stores/matchStore';
import { ContactGuides } from './ContactGuides';
import { padState } from '../input/matchPad';

const BALL_RADIUS = 0.095;
const TRAIL_LENGTH = 10;
const FLAT: [number, number, number] = [-Math.PI / 2, 0, 0];

// Record the flight at fixed physics intervals, independently of render frequency.
// Reuse the same vectors and discard the old trajectory at a hit or a new point.
export function createTrail() {
  const samples = Array.from({ length: TRAIL_LENGTH + 2 }, () => new THREE.Vector3());
  let last: MatchEngine['ball']['sim'] = null;
  let contacts = 0;
  return {
    samples,
    count: 0,
    impact: new THREE.Vector3(),
    hitTime: -Infinity,
    sample(engine: MatchEngine) {
      const sim = engine.ball.sim;
      if (!sim || sim !== last || engine.contacts !== contacts) this.count = 0;
      last = sim;
      if (sim && engine.contacts !== contacts) {
        this.hitTime = engine.time;
        this.impact.copy(sim.body.pos);
      }
      contacts = engine.contacts;
      if (!sim) return;
      const next = samples.pop()!;
      samples.unshift(next.copy(sim.body.pos));
      this.count = Math.min(this.count + 1, samples.length);
    },
  };
}

function texture(draw: (ctx: CanvasRenderingContext2D) => void, size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(size / 2, size / 2);
  ctx.scale(size / 2, size / 2);
  draw(ctx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function disk(ctx: CanvasRenderingContext2D, stops: [number, string][]) {
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [r, c] of stops) g.addColorStop(r, c);
  ctx.fillStyle = g;
  ctx.fillRect(-1, -1, 2, 2);
}

function makeMaps() {
  return {
    spot: texture(
      (ctx) =>
        disk(ctx, [
          [0, '#fff'],
          [0.22, '#ffffffef'],
          [0.48, '#ffffff66'],
          [1, '#ffffff00'],
        ]),
      128,
    ),
    glint: texture((ctx) => {
      disk(ctx, [
        [0, '#fff'],
        [0.19, '#ffeb81e5'],
        [0.55, '#ffe35944'],
        [1, '#ffeb8100'],
      ]);
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        ctx.moveTo(0, 0);
        ctx.lineTo(-0.1, -0.1);
        ctx.lineTo(0, -0.98);
        ctx.lineTo(0.1, -0.1);
        ctx.rotate(Math.PI / 2);
      }
      ctx.fillStyle = '#fff';
      ctx.fill();
    }, 128),
    ball: texture((ctx) => {
      // Wrapped seam on the felt follows the simulation's spin quaternion.
      ctx.fillStyle = '#fff221';
      ctx.fillRect(-1, -1, 2, 2);
      ctx.strokeStyle = '#fffde6';
      ctx.lineWidth = 0.068;
      ctx.beginPath();
      for (let i = 0; i <= 128; i++) {
        const x = i / 64 - 1;
        ctx.lineTo(x, 0.5 * Math.sin(x * Math.PI * 2));
      }
      ctx.stroke();
    }, 128),
  };
}

type VisualProps = {
  pending: MutableRefObject<{ aim: { x: number; z: number } | null }>;
  engine: MatchEngine;
  trail: ReturnType<typeof createTrail>;
  accumulator: MutableRefObject<number>;
};

export function RallyVisuals({ engine, trail, accumulator, pending }: VisualProps) {
  const maps = useMemo(makeMaps, []);
  useEffect(() => () => Object.values(maps).forEach((map) => map.dispose()), [maps]);
  const ball = useRef<THREE.Mesh>(null!);
  const halo = useRef<THREE.Sprite>(null!);
  const spot = useRef<THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>(null!);
  const tail = useRef<THREE.Group>(null!);
  const sparks = useRef<THREE.Group>(null!);
  const aimMark = useRef<THREE.Group>(null!);
  const pos = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ camera }) => {
    const alpha = Math.min(1, accumulator.current / ENGINE_DT);
    const body = engine.ball.sim?.body.pos ?? engine.serveBallPosition();
    ball.current.visible = halo.current.visible = spot.current.visible = !!body;
    if (body) {
      if (trail.count > 1) pos.lerpVectors(trail.samples[1], trail.samples[0], alpha);
      else pos.copy(body);
      // Interpolate the short free-hand release before the first service bounce.
      const release = engine.serviceRelease();
      if (release) {
        pos.x = THREE.MathUtils.lerp(pos.x, release.pos.x, release.weight);
        pos.z = THREE.MathUtils.lerp(pos.z, release.pos.z, release.weight);
      }
      // A small perspective correction keeps the far-side ball readable. The collider never changes.
      const radius = Math.max(BALL_RADIUS, camera.position.distanceTo(pos) * 0.006);
      pos.y = Math.max(radius, pos.y);
      ball.current.position.copy(pos);
      ball.current.scale.setScalar(radius);
      if (engine.ball.sim) engine.ball.sim.renderOrientation(ball.current.quaternion);
      else ball.current.quaternion.identity();
      halo.current.position.copy(pos);
      halo.current.scale.setScalar(radius * 5.0);
      spot.current.position.set(pos.x, 0.017, pos.z);
      spot.current.scale.setScalar(0.55 + Math.min(pos.y, 4) * 0.11);
      spot.current.material.opacity = 0.84 / (1 + pos.y * 0.44);
    }
    const v = engine.ball.sim?.body.vel;
    const heat = v ? THREE.MathUtils.smoothstep(Math.hypot(v.x, v.y, v.z), 8, 32) : 0;
    const depth = 4 + Math.round(heat * (TRAIL_LENGTH - 4));
    tail.current.children.forEach((item, i) => {
      item.visible = i < depth && i + 2 < trail.count && engine.match.phase === 'rally';
      if (!item.visible) return;
      const material = (item as THREE.Sprite).material;
      material.color.setHex(heat > 0.72 ? 0xffd659 : 0xfffbd0);
      material.opacity = (0.54 + 0.38 * heat) * (1 - i / depth);
      item.scale.setScalar((0.32 + 0.17 * heat) * (1 - (0.58 * i) / depth));
      item.position.lerpVectors(trail.samples[i + 2], trail.samples[i + 1], alpha);
      item.position.y = Math.max(0.08, item.position.y);
    });
    const age = (engine.time - trail.hitTime) / 0.235;
    sparks.current.visible = age < 1 && !!engine.ball.sim;
    if (sparks.current.visible) {
      const power = THREE.MathUtils.clamp((engine.lastStroke?.speed ?? 0) / 110, 0.32, 1.25);
      sparks.current.position.copy(trail.impact);
      sparks.current.children.forEach((item, i) => {
        const a = i * 2.4;
        const reach = (0.28 + (i % 3) * 0.1) * (0.25 + age) * (0.48 + 0.72 * power);
        (item as THREE.Sprite).material.color.setHex(i % 3 ? (power > 0.8 ? 0xffd969 : 0x8affff) : 0xffffff);
        item.position.set(Math.cos(a) * reach, Math.sin(a) * reach + age * 0.3, Math.sin(2 * a) * reach);
        item.scale.setScalar((1 - age) * (i % 3 === 0 ? 0.36 : 0.18));
      });
    }
    const st = useMatchStore.getState();
    const aim = padState.aim ?? (st.activePad ? null : pending.current.aim);
    aimMark.current.visible = !st.options.autoAim && !!aim && aim.z > 0;
    if (aim) aimMark.current.position.set(THREE.MathUtils.clamp(aim.x, -4.35, 4.35), 0.033, Math.min(8.65, aim.z));
  });
  return (
    <>
      <ContactGuides engine={engine} />
      <group ref={aimMark}>
        {[-1, 1].map((s) => (
          <mesh key={s} rotation={[0, s * 0.785, 0]}>
            <boxGeometry args={[0.045, 0.012, 0.51]} />
            <meshBasicMaterial color="#f8ff9d" toneMapped={false} />
          </mesh>
        ))}
      </group>
      <mesh ref={spot} rotation={FLAT} renderOrder={7}>
        <planeGeometry />
        <meshBasicMaterial color="#010d2a" map={maps.spot} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <group ref={tail}>
        {Array.from({ length: TRAIL_LENGTH }, (_, i) => (
          <sprite key={i} renderOrder={8} scale={0.38 - i * 0.022}>
            <spriteMaterial
              map={maps.spot}
              transparent
              depthWrite={false}
              color="#fffbd0"
              opacity={0.79 * (1 - i / TRAIL_LENGTH)}
              toneMapped={false}
            />
          </sprite>
        ))}
      </group>
      <group ref={sparks}>
        {Array.from({ length: 12 }, (_, i) => (
          <sprite key={i} renderOrder={9}>
            <spriteMaterial
              map={i % 3 ? maps.spot : maps.glint}
              transparent
              depthWrite={false}
              color={i % 3 ? '#8affff' : '#fff'}
              toneMapped={false}
            />
          </sprite>
        ))}
      </group>
      <sprite ref={halo} renderOrder={10}>
        <spriteMaterial
          map={maps.spot}
          color="#ffec50"
          opacity={0.66}
          depthTest={false}
          depthWrite={false}
          transparent
          toneMapped={false}
        />
      </sprite>
      <mesh ref={ball} renderOrder={11}>
        <sphereGeometry args={[1, 24, 16]} />
        <meshStandardMaterial
          map={maps.ball}
          emissive="#ffc000"
          emissiveIntensity={0.48}
          roughness={0.84}
          depthTest={false}
          depthWrite={false}
          transparent
          toneMapped={false}
        />
      </mesh>
    </>
  );
}
