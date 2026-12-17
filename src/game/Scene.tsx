import { useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { Court } from './court/Court';
import { Lighting } from './court/Lighting';
import { Stadium } from './court/Stadium';
import { Ball, type BallRuntime } from './ball/Ball';
import { BallDebug } from './ball/BallDebug';
import { PlayerCharacter } from './players/PlayerCharacter';
import { ROSTER } from './players/roster';
import { useGameStore } from '../stores/gameStore';

/**
 * Camera presets. `default` is the play view. `side` is a debug view used by
 * automated checks (?cam=side): at about 7.5 m a 6.7 cm ball spans several pixels.
 */
const CAMERA_PRESETS = {
  default: { position: [0, 5.2, 9.0] as [number, number, number], target: [0, 0.6, 0] as [number, number, number] },
  side: { position: [-7.5, 2.4, 0] as [number, number, number], target: [0, 0.9, 0] as [number, number, number] },
  /** Overhead view of the south half, used to check player coverage. */
  top: { position: [0, 13, -4.4] as [number, number, number], target: [0, 0, -4.5] as [number, number, number] },
  /** Close view of the controlled player, for checking posture and animation. */
  closeup: { position: [-3.0, 1.7, -3.6] as [number, number, number], target: [-1.2, 1.0, -6.6] as [number, number, number] },
  /** Profile view of the controlled player. With the camera on −x looking +x, +z is screen right. */
  profile: { position: [-4.4, 1.2, -6.5] as [number, number, number], target: [-1.6, 0.9, -6.5] as [number, number, number] },
};

function activeCamera() {
  const param = new URLSearchParams(window.location.search).get('cam');
  if (param === 'side') return CAMERA_PRESETS.side;
  if (param === 'top') return CAMERA_PRESETS.top;
  if (param === 'closeup') return CAMERA_PRESETS.closeup;
  if (param === 'profile') return CAMERA_PRESETS.profile;
  return CAMERA_PRESETS.default;
}

export function GameScene() {
  const ballKey = useGameStore((s) => s.ballKey);
  const activePreset = useGameStore((s) => s.activePreset);
  const debugVisible = useGameStore((s) => s.debugVisible);
  const cam = activeCamera();
  const runtimeRef = useRef<BallRuntime | null>(null);

  return (
    <Canvas
      shadows="soft"
      dpr={[1, 2]}
      camera={{ position: cam.position, fov: 45, near: 0.1, far: 800 }}
      gl={{
        antialias: true,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.05,
      }}
    >
      <color attach="background" args={['#a9c4de']} />

      <Lighting />
      <Stadium />
      <Court />

      {/* Controlled player on the south side, a partner beside him, and two static rivals on the north side. */}
      <PlayerCharacter profile={ROSTER.martin} start={{ x: -1.6, z: -6.5, heading: 0 }} side="south" controlled ballRef={runtimeRef} />
      <PlayerCharacter profile={ROSTER.tomas} start={{ x: 1.6, z: -6.5, heading: 0 }} side="south" controlled={false} />
      <PlayerCharacter profile={ROSTER.iker} start={{ x: -1.6, z: 6.5, heading: Math.PI }} side="north" controlled={false} />
      <PlayerCharacter profile={ROSTER.sofia} start={{ x: 1.6, z: 6.5, heading: Math.PI }} side="north" controlled={false} />

      {/* No ball until the player launches one. Remounted on every spawn/reset via key. */}
      {activePreset && <Ball key={ballKey} preset={activePreset} runtimeRef={runtimeRef} />}
      {debugVisible && <BallDebug runtimeRef={runtimeRef} />}

      <OrbitControls
        target={cam.target}
        minDistance={3}
        maxDistance={60}
        maxPolarAngle={Math.PI * 0.49}
        enableDamping
        dampingFactor={0.08}
      />
    </Canvas>
  );
}
