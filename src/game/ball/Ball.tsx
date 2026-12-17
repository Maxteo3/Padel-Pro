import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { LAUNCH_PRESETS, type LaunchPresetName } from './ballConfig';
import { BallSimulation } from '../physics/ballSimulation';
import { DEFAULT_BALL_PARAMS } from '../physics/ballParams';
import { length } from '../physics/vec3';
import { createBallFeltTexture } from '../court/textures';
import { usePhysicsStore } from '../../stores/physicsStore';
import { useGameStore, type BallTelemetry } from '../../stores/gameStore';

/** Shared with the debug overlay. Null when no ball exists. */
export interface BallRuntime {
  sim: BallSimulation;
}

const TELEMETRY_INTERVAL = 0.2;

interface BallProps {
  preset: LaunchPresetName;
  runtimeRef: MutableRefObject<BallRuntime | null>;
}

export function Ball({ preset, runtimeRef }: BallProps) {
  const cfg = LAUNCH_PRESETS[preset];
  const [sim] = useState(
    () =>
      new BallSimulation(
        { position: cfg.position, velocity: cfg.velocity, spin: cfg.spin },
        () => usePhysicsStore.getState().settings,
      ),
  );
  const meshRef = useRef<THREE.Mesh>(null);
  const felt = useMemo(() => createBallFeltTexture(), []);
  const telemetryTimer = useRef(0);
  const tmpQuat = useMemo(() => new THREE.Quaternion(), []);

  useEffect(() => {
    runtimeRef.current = { sim };
    return () => {
      if (runtimeRef.current?.sim === sim) runtimeRef.current = null;
    };
  }, [sim, runtimeRef]);

  useFrame((_, delta) => {
    sim.advanceFrame(delta);

    const p = sim.renderPosition();
    const mesh = meshRef.current;
    if (mesh) {
      mesh.position.set(p.x, p.y, p.z);
      mesh.quaternion.copy(sim.renderOrientation(tmpQuat));
    }

    const events = sim.drainEvents();
    if (events.length > 0) useGameStore.getState().recordEvents(events);

    telemetryTimer.current += delta;
    if (telemetryTimer.current >= TELEMETRY_INTERVAL) {
      telemetryTimer.current = 0;
      useGameStore.getState().setTelemetry(buildTelemetry(sim));
    }
  });

  return (
    <mesh ref={meshRef} castShadow position={[cfg.position.x, cfg.position.y, cfg.position.z]}>
      <sphereGeometry args={[DEFAULT_BALL_PARAMS.radius, 32, 24]} />
      <meshStandardMaterial map={felt} roughness={0.95} metalness={0} color="#ffffff" />
    </mesh>
  );
}

export function buildTelemetry(sim: BallSimulation): BallTelemetry {
  const pos = sim.body.pos;
  const vel = sim.body.vel;
  const last = sim.lastContact;
  return {
    x: pos.x,
    y: pos.y,
    z: pos.z,
    vx: vel.x,
    vy: vel.y,
    vz: vel.z,
    speed: length(vel),
    spinRpm: sim.spinRpm(),
    spinParam: sim.currentSpinParameter(),
    simTime: sim.time,
    lastSurface: last?.surface ?? null,
    lastSliding: last?.sliding ?? null,
    outReason: sim.outOfPlay,
  };
}
