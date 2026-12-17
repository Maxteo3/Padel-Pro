import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { COURT, HALF_LENGTH, HALF_WIDTH } from './dimensions';
import { createFenceTexture } from './textures';

interface WallDef {
  id: string;
  /** Centre of the wall on the floor plane. */
  position: [number, number, number];
  /** Rotation about Y so local +X runs along the wall and local +Z points into the court. */
  rotationY: number;
  /** Length along the wall (meters). */
  length: number;
}

const WALLS: readonly WallDef[] = [
  { id: 'back-north', position: [0, 0, HALF_LENGTH], rotationY: 0, length: COURT.WIDTH },
  { id: 'back-south', position: [0, 0, -HALF_LENGTH], rotationY: Math.PI, length: COURT.WIDTH },
  { id: 'side-east', position: [HALF_WIDTH, 0, 0], rotationY: -Math.PI / 2, length: COURT.LENGTH },
  { id: 'side-west', position: [-HALF_WIDTH, 0, 0], rotationY: Math.PI / 2, length: COURT.LENGTH },
];

/** Spacing between vertical frame posts along each wall. */
const POST_SPACING = 2.5;
const FRAME_COLOR = '#193150';
const MESH_HEIGHT = COURT.WALL_TOTAL_HEIGHT - COURT.GLASS_HEIGHT;

/**
 * `openView` drops the back wall behind the camera of team A. In split screen both back walls stay,
 * each on the layer of the camera that looks at it: layer 1 (camera behind team A) sees the north
 * wall, layer 2 (camera behind team B) the south one.
 */
export function Walls({ openView = false, split = false }: { openView?: boolean; split?: boolean }) {
  const fenceBase = useMemo(() => createFenceTexture(), []);

  return (
    <>
      {WALLS.filter((wall) => split || !openView || wall.id !== 'back-south').map((wall) => (
        <WallSection
          key={wall.id + (split ? '-split' : '')}
          wall={wall}
          fenceBase={fenceBase}
          layer={split ? (wall.id === 'back-north' ? 1 : wall.id === 'back-south' ? 2 : 0) : 0}
        />
      ))}
    </>
  );
}

interface WallSectionProps {
  wall: WallDef;
  fenceBase: THREE.CanvasTexture;
  layer?: number;
}

function WallSection({ wall, fenceBase, layer = 0 }: WallSectionProps) {
  const { length, position, rotationY } = wall;
  const root = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    root.current?.traverse((o) => o.layers.set(layer));
  }, [layer]);

  const glassMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#bfe9ff',
        transparent: true,
        opacity: 0.11,
        roughness: 0.04,
        metalness: 0,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    [],
  );

  const fenceMaterial = useMemo(() => {
    // Each wall gets its own texture clone so the repeat matches its length.
    const tex = fenceBase.clone();
    tex.repeat.set(length / 0.12, MESH_HEIGHT / 0.12);
    tex.needsUpdate = true;
    return new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      opacity: 0.62,
      color: '#435575',
      metalness: 0.6,
      roughness: 0.4,
      side: THREE.DoubleSide,
    });
  }, [fenceBase, length]);

  const postCount = Math.floor(length / POST_SPACING) + 1;
  const postXs = Array.from({ length: postCount }, (_, i) => -length / 2 + i * POST_SPACING);

  return (
    <>
      {/* Visual group: local +Z points into the court */}
      <group ref={root} position={position} rotation={[0, rotationY, 0]}>
        {/* Glass panel */}
        <mesh position={[0, COURT.GLASS_HEIGHT / 2, 0]} renderOrder={2} material={glassMaterial}>
          <planeGeometry args={[length, COURT.GLASS_HEIGHT]} />
        </mesh>

        <mesh position={[0, COURT.GLASS_HEIGHT, 0.015]}>
          <boxGeometry args={[length, 0.027, 0.04]} />
          <meshBasicMaterial color="#83c7e4" transparent opacity={0.56} depthWrite={false} />
        </mesh>
        {/* Mesh panel above the glass */}
        <mesh position={[0, COURT.GLASS_HEIGHT + MESH_HEIGHT / 2, 0]} material={fenceMaterial}>
          <planeGeometry args={[length, MESH_HEIGHT]} />
        </mesh>

        {/* Base rail */}
        <mesh position={[0, 0.03, 0]}>
          <boxGeometry args={[length, 0.06, 0.09]} />
          <meshStandardMaterial color={FRAME_COLOR} metalness={0.25} roughness={0.35} />
        </mesh>

        {/* Top rail */}
        <mesh position={[0, COURT.WALL_TOTAL_HEIGHT, 0]}>
          <boxGeometry args={[length, 0.05, 0.07]} />
          <meshStandardMaterial color={FRAME_COLOR} metalness={0.25} roughness={0.35} />
        </mesh>

        {/* Vertical posts */}
        {postXs.map((x) => (
          <mesh key={x} position={[x, COURT.WALL_TOTAL_HEIGHT / 2, 0]}>
            <boxGeometry args={[0.06, COURT.WALL_TOTAL_HEIGHT, 0.06]} />
            <meshStandardMaterial color={FRAME_COLOR} metalness={0.25} roughness={0.35} />
          </mesh>
        ))}
      </group>
    </>
  );
}
