import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { usePlayerRig } from '../../game/players/usePlayerRig';
import { animateAthlete } from '../../game/players/courtMotion';
import { type PlayerProfile } from '../../game/players/roster';
import { POSE_TARGETS } from '../../game/players/animation';
import { smoothstep } from '../../game/shots/timing';
import type { HumanShotKey } from '../../game/match/userShots';

import { SHOT_PROFILES, type ShotType } from '../../game/shots/shotProfiles';
import { useMatchStore } from '../../stores/matchStore';
import { buttonLabel } from '../../game/input/controls';
import { padState, isPs } from '../../game/input/matchPad';
import { Icon } from './icons';
const actions = [
  { id: 'move', name: 'Pasos', hint: 'Desplazamientos, salto, festejos y recuperación.' },
  { id: 'chiquita', name: 'Chiquita', hint: 'C · Tiro suave a los pies del rival.' },
  { id: 'hit', name: 'Normal', hint: 'Espacio · Golpe firme hacia el fondo.' },
  { id: 'lob', name: 'Globo', hint: 'G · Por encima de los rivales.' },
  { id: 'power', name: 'Potente', hint: 'Ataque en subida y remate en suspensión.' },
] as const;
type Demo = 'move' | HumanShotKey;
type DemoProps = { choice: Demo; player: PlayerProfile; angle: MutableRefObject<number> };

function Demonstration({ choice, player, angle }: DemoProps) {
  const rig = usePlayerRig(player);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const ball = useRef<THREE.Mesh>(null!);
  const elapsed = useRef(0),
    phase = useRef(0);
  const shadow = useRef<THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>(null!);
  const map = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, '#021027df');
    g.addColorStop(0.54, '#01102b80');
    g.addColorStop(1, '#01102b00');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  }, []);
  useEffect(() => () => map.dispose(), [map]);
  useEffect(() => () => rig.dispose(), [rig]);
  useEffect(() => {
    camera.position.set(0, 1.23, Math.max(3.5, (3.27 * size.height) / size.width));
    camera.lookAt(0, 0.977, 0);
  }, [camera, size]);
  useEffect(() => {
    elapsed.current = 0;
    phase.current = 0;
  }, [choice, player]);
  useFrame((_, delta) => {
    const dt = Math.min(0.065, delta);
    const time = (elapsed.current += dt);
    const t = time % 8.72;
    const n = Math.floor(time / 2.68);
    const motion = choice === 'move',
      power = choice === 'power';
    const overhead = power && n % 2 === 0;
    const back = choice === 'hit' && n % 2 === 1;
    const type: ShotType = overhead ? 'smash' : back ? 'backhand' : choice === 'lob' ? 'lob' : 'forehand';
    const shotTime = ((time % 2.68) - 0.49) / 1.87;
    const spec = SHOT_PROFILES[type];
    const h = shotTime - spec.contactTime;
    const cue =
      !motion && shotTime > 0 && shotTime < spec.duration ? { type, time: shotTime, choice, preparing: false } : null;
    const side = player.dominantHand === 'right' ? -1 : 1;
    const slide = (x: number) =>
      0.255 * (smoothstep((x - 0.68) / 0.56) - 2 * smoothstep((x - 1.54) / 0.78) + smoothstep((x - 2.64) / 0.52));
    const lateral = choice === 'move' ? (slide(t + 0.005) - slide(t - 0.005)) * 100 : 0;
    const x = choice === 'move' ? slide(t) : 0;
    const reverse = motion ? 0.34 * (smoothstep((t - 2.92) / 0.59) - smoothstep((t - 4.75) / 0.62)) : 0;
    const forward = motion
      ? -3.35 * Math.max(0, 1 - Math.abs(t - 3.21) / 0.35) + 2.58 * Math.max(0, 1 - Math.abs(t - 5.05) / 0.4)
      : 0;
    phase.current += (Math.PI * Math.hypot(lateral, forward) * dt) / 0.42;
    const air = choice === 'move' ? Math.max(0, 1 - ((t - 4.24) / 0.32) ** 2) : 0;
    const y = 0.17 * air;
    const framing = power ? 0.172 : 0;
    camera.position.z = Math.max(3.5 + framing * 3.4, (3.27 * size.height) / size.width);
    camera.lookAt(0, 0.977 + framing + 0.112 * air + (player.heightM > 1.86 ? 0.055 : 0), 0);
    const a = choice === 'move' ? (t - 4.56) / 0.225 : -1;
    const landing = a > 0 && a < 1 ? Math.sin(a * Math.PI) : 0;
    angle.current += dt * 3.1 * padState.turn;
    const yaw = angle.current - 0.26 + 0.13 * Math.sin(time * 1.5);
    rig.root.rotation.y = yaw;
    rig.root.position.set(x, y, -reverse);
    const height = overhead ? 1.89 : power ? 1.03 : choice === 'chiquita' ? 0.588 : 0.77;
    const target = rig.root.localToWorld(
      new THREE.Vector3((back ? -side : side) * (overhead ? 0.298 : 0.375), height, overhead ? 0.38 : 0.49),
    );
    animateAthlete(rig, {
      pose: air ? POSE_TARGETS.running : POSE_TARGETS.ready,
      phase: phase.current,
      time,
      side,
      lateral,
      forward,
      look: 0.24 + 0.27 * Math.sin(1.82 * time),
      lookUp: 0.06 + 0.11 * air + (overhead ? 0.32 * smoothstep(-h / 0.33) : 0),
      overheadIn: overhead ? -h : Infinity,
      cue,
      target,
      splitAge: choice === 'move' ? t - 0.25 : shotTime + 0.16,
      pointAge: motion ? t - (t < 7.31 ? 5.82 : 7.4) : 99,
      pointIndex: Math.floor(time / 8.72) + (t > 7.31 ? 1 : 0),
      won: t < 7.31,
      air,
      landing,
      brake: Math.max(0, 1 - Math.abs(t - 2.33) * 8),
    });
    shadow.current.position.x = x;
    shadow.current.material.opacity = 0.86 - 0.4 * air;

    ball.current.visible = choice !== 'move' && Math.abs(h) < 0.265;
    if (ball.current.visible) {
      const u = Math.abs(h);
      const rise =
        h < 0
          ? overhead
            ? 2.9
            : power
              ? -1.92
              : 2.1
          : overhead
            ? -3.5
            : choice === 'lob'
              ? 5.8
              : choice === 'chiquita'
                ? 0.48
                : 1.21;
      ball.current.position
        .set(
          (back ? -side : side) * (h < 0 ? 1 : -1) * u * (power && h > 0 ? 4.95 : 2.38),
          rise * u - 3.6 * u * u,
          (power && h > 0 ? 4.05 : 2.35) * u,
        )
        .applyQuaternion(rig.root.quaternion)
        .add(target);
      ball.current.scale.setScalar(smoothstep((0.265 - u) / 0.057));
    }
  });
  return (
    <>
      <mesh ref={shadow} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]}>
        <planeGeometry args={[1.58, 0.91]} />
        <meshBasicMaterial transparent map={map} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[10, 10]} />
        <shadowMaterial transparent opacity={0.37} color="#010d20" />
      </mesh>
      <primitive object={rig.root} />
      <mesh ref={ball}>
        <sphereGeometry args={[0.055, 20, 14]} />
        <meshStandardMaterial color="#d5ff13" emissive="#afbc00" />
      </mesh>
    </>
  );
}

export function ShotPreview({
  player,
  role,
  change,
}: {
  player: PlayerProfile;
  role: string;
  change: (d: number) => void;
}) {
  const [action, select] = useState<(typeof actions)[number]>(actions[0]);

  const controller = useMatchStore((s) => s.activePad);
  const mapped = useMatchStore((s) => s.options.pad.power);
  const key = controller ? buttonLabel(mapped, isPs()) : 'R';
  const angle = useRef(0),
    drag = useRef<number | null>(null);
  useEffect(() => {
    angle.current = 0;
  }, [player]);
  const [first, last] = player.name.split(' ');
  return (
    <section className="poster" aria-label="Vista 3D del jugador">
      <div className="poster-art">
        <div className="slash" />
        <div className="big-num" aria-hidden="true">
          {player.number}
        </div>
      </div>
      <div className="poster-grade">
        <strong>{player.rating}</strong>
        <b>MEDIA</b>
        <span>{player.nationality}</span>
      </div>
      <div className="rotate">
        {action.id === 'power' ? (
          <span className="demo-hint">
            <kbd>{key}</kbd> Pelota alta
          </span>
        ) : (
          <>
            <Icon name="rotate" /> Girar
          </>
        )}
      </div>
      <div className="studio">
        <div
          className="demo-player"
          title="Arrastra para girar al jugador"
          onPointerDown={(e) => {
            drag.current = e.clientX;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (drag.current !== null) {
              angle.current += (e.clientX - drag.current) * 0.014;
              drag.current = e.clientX;
            }
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
        >
          <Canvas
            shadows="soft"
            gl={{ alpha: true, antialias: true }}
            camera={{ position: [0, 1.23, 3.31], fov: 37 }}
            dpr={[1, 1.8]}
          >
            <hemisphereLight args={['#fffbfb', '#b3c7fa', 1.23]} />
            <directionalLight
              position={[-3, 5, 4]}
              intensity={2.58}
              color="#ffeddd"
              castShadow
              shadow-mapSize={[1024, 1024]}
              shadow-normalBias={0.012}
              shadow-bias={-0.0003}
              shadow-camera-left={-1.8}
              shadow-camera-right={1.8}
              shadow-camera-top={2.4}
              shadow-camera-bottom={-1.2}
            />
            <directionalLight position={[3, 2, -2]} intensity={4.5} color="#68c7ff" />
            <directionalLight position={[-2, 3, -4]} intensity={2.6} color="#bcfff5" />
            <Demonstration choice={action.id} player={player} angle={angle} />
          </Canvas>
        </div>
      </div>
      <div className="identity">
        <button aria-label="Jugador anterior" onClick={() => change(-1)}>
          <Icon name="prev" />
        </button>
        <div aria-live="polite">
          <div className="role">
            {role} <span> / </span>{' '}
            {player.dominantHand === 'left'
              ? player.category === 'male'
                ? 'Zurdo'
                : 'Zurda'
              : player.category === 'male'
                ? 'Diestro'
                : 'Diestra'}{' '}
            <span> / </span> {player.heightM.toFixed(2).replace('.', ',')} m
          </div>
          <h2>
            {first} <i>{last}</i>
          </h2>
        </div>
        <button aria-label="Jugador siguiente" onClick={() => change(1)}>
          <Icon name="next" />
        </button>
      </div>
      <div className="stats">
        {(
          [
            ['Potencia', player.power],
            ['Velocidad', player.speed],
            ['Control', player.control],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <div>
              {label}
              <b>{value}</b>
            </div>
            <span>
              <em style={{ width: value + '%' }} />
            </span>
          </div>
        ))}
      </div>
      <div className="demos" aria-label="Demostración">
        {actions.map((a) => (
          <button
            key={a.id}
            className={a.id === 'power' ? 'demo-power' : ''}
            aria-pressed={action === a}
            title={a.hint}
            onClick={() => select(a)}
          >
            {a.id === 'power' && (
              <svg viewBox="0 0 16 20" aria-hidden="true">
                <path d="M9.5 0 1 11h5L5 20l10-12H9Z" fill="currentColor" />
              </svg>
            )}
            {a.name}
          </button>
        ))}
      </div>
    </section>
  );
}
