import * as THREE from 'three';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useMatchStore } from '../../stores/matchStore';
import type { MatchEngine } from './MatchEngine';

// Court decals. The player guide does not follow the ball: its centre is the
// foot position selected by the receiver. The gold dot is a different point.
const flat: [number, number, number] = [-Math.PI / 2, 0, 0];
type Decal = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
const sky = '#62ebff',
  white = '#d5faff',
  gold = '#ffda41',
  green = '#baff45';
function decal(id: 'feet' | 'window' | 'landing' | 'pulse') {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(192, 192);
  ctx.strokeStyle = ctx.fillStyle = ctx.shadowColor = 'white';
  const ring = (radius: number, w: number, blur: number, opacity = 1) => {
    ctx.globalAlpha = opacity;
    ctx.shadowBlur = blur;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, 2 * Math.PI);
    ctx.stroke();
  };
  if (id === 'feet') {
    ring(145, 23, 30, 0.38);
    ring(145, 10, 12, 0.97);
  } else if (id === 'window') {
    const g = ctx.createRadialGradient(0, 0, 34, 0, 0, 150);
    g.addColorStop(0, '#ffffff03');
    g.addColorStop(0.75, '#ffffff10');
    g.addColorStop(1, '#ffffff3c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 145, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'white';
    ring(145, 7, 15);
    ring(145, 3, 4);
    ctx.globalAlpha = 0.95;
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(-14, -151);
      ctx.lineTo(0, -131);
      ctx.lineTo(14, -151);
      ctx.fill();
    }
    ring(0.1, 17, 6);
  } else if (id === 'landing') {
    ring(143, 14, 19, 0.9);
    ring(143, 6, 6);
    ring(0.1, 46, 12);
    ring(0.1, 22, 4);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.fillRect(-6, 106, 12, 57);
    }
  } else ring(145, 9, 8);
  const t = new THREE.CanvasTexture(canvas);
  t.anisotropy = 4;
  return t;
}
export function ContactGuides({ engine }: { engine: MatchEngine }) {
  const maps = useMemo(
    () => ({ feet: decal('feet'), window: decal('window'), landing: decal('landing'), pulse: decal('pulse') }),
    [],
  );
  useEffect(() => () => Object.values(maps).forEach((m) => m.dispose()), [maps]);
  const foot = useRef<Decal>(null!),
    zone = useRef<Decal>(null!),
    spot = useRef<Decal>(null!),
    pulse = useRef<Decal>(null!),
    path = useRef<THREE.Group>(null!),
    success = useRef<Decal>(null!);
  const dash = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#fff0ac',
        transparent: true,
        opacity: 0.77,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  useEffect(() => () => dash.dispose(), [dash]);
  useFrame(() => {
    const guide = useMatchStore.getState().options.guide;
    const human = engine.players[0].move;
    const r = engine.ringInfo(),
      target = engine.landing,
      ball = engine.ball.sim?.body.pos;
    const full = guide === 'full',
      time = engine.time;
    const last = engine.lastStroke;
    const elapsed = last?.byUser ? time - last.time : Infinity;
    const active = engine.shotQueued;
    const paint = r?.perfect ? green : r?.ready ? '#ffac50' : sky;
    foot.current.visible = full;
    if (full) {
      foot.current.position.set(human.x, 0.025, human.z);
      foot.current.material.color.set(active ? green : r?.ready ? paint : white);
      foot.current.material.opacity = r?.perfect ? 1 : 0.85;
      foot.current.scale.setScalar(1.09);
    }
    success.current.visible = full && elapsed < 0.32;
    if (success.current.visible) {
      success.current.position.set(human.x, 0.027, human.z);
      success.current.scale.setScalar(1.19 + elapsed * 4.2);
      success.current.material.color.set(
        last?.timing === 'perfect' ? green : last?.timing === 'good' ? '#ffac50' : sky,
      );
      success.current.material.opacity = (1 - elapsed / 0.32) ** 1.5;
    }
    zone.current.visible = full && !!r;
    if (full && r) {
      zone.current.position.set(r.x, 0.027, r.z);
      zone.current.material.color.set(paint);
      zone.current.material.opacity = r.perfect ? 1 : r.ready ? 0.99 : 0.88;
      zone.current.scale.setScalar(2.65 * r.radius);
    }
    const age = target ? time - target.at : Infinity;
    const show = guide !== 'off' && age < 0.32 && !!target && !!ball;
    spot.current.visible = show;
    pulse.current.visible = show && age >= 0;
    path.current.visible = false;
    if (!show || !target || !ball) return;
    const size = target.z > 0 ? 0.48 : 0.36;
    spot.current.position.set(target.x, 0.032, target.z);
    spot.current.material.opacity = age < 0 ? 1 : Math.max(0, 1 - age / 0.32);
    spot.current.scale.setScalar(size * 2.65);
    if (age >= 0) {
      pulse.current.position.copy(spot.current.position);
      pulse.current.scale.setScalar(2.65 * (size + age * 2.45));
      pulse.current.material.opacity = 1 - age / 0.32;
      return;
    }
    // A short dashed approach on the floor. Keep the middle of the court clear.
    const dx = ball.x - target.x,
      dz = ball.z - target.z,
      dist = Math.hypot(dx, dz);
    if (dist < size + 0.2) return;
    path.current.visible = true;
    path.current.position.set(target.x, 0.028, target.z);
    path.current.rotation.y = Math.atan2(dx, dz);
    const reach = Math.min(dist - 0.12, 3.55);
    path.current.children.forEach((d, i) => {
      const z = size + 0.16 + 0.24 * i;
      d.visible = z < reach;
      d.position.z = z;
    });
  });
  return (
    <>
      <mesh ref={foot} rotation={flat} renderOrder={2}>
        <planeGeometry />
        <meshBasicMaterial map={maps.feet} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={zone} rotation={flat} renderOrder={3}>
        <planeGeometry />
        <meshBasicMaterial map={maps.window} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={success} rotation={flat} renderOrder={4}>
        <planeGeometry />
        <meshBasicMaterial map={maps.pulse} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <group ref={path}>
        {Array.from({ length: 14 }, (_, i) => (
          <mesh key={i} rotation={flat} material={dash} renderOrder={4}>
            <planeGeometry args={[0.032, 0.12]} />
          </mesh>
        ))}
      </group>
      <mesh ref={spot} rotation={flat} renderOrder={5}>
        <planeGeometry />
        <meshBasicMaterial map={maps.landing} transparent color={gold} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={pulse} rotation={flat} renderOrder={6}>
        <planeGeometry />
        <meshBasicMaterial map={maps.pulse} transparent color={gold} depthWrite={false} toneMapped={false} />
      </mesh>
    </>
  );
}
