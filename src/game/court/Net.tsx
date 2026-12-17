import { useMemo } from 'react';
import * as THREE from 'three';
import { COURT, HALF_WIDTH, netTopHeightAt } from './dimensions';
import { buildVerticalStrip } from './geometry';
import { createNetTexture } from './textures';

/** Meters per texel cell of the net mesh pattern (about 6 cm squares). */
const NET_CELL = 0.06;

export function Net() {
  const netTexture = useMemo(() => createNetTexture(), []);

  // The net sheet and its collider come from the same vertex data.
  const sheet = useMemo(
    () =>
      buildVerticalStrip({
        x0: -HALF_WIDTH,
        x1: HALF_WIDTH,
        // Even segment count with x = 0 included so the centre sag is a vertex.
        segments: 10,
        lower: () => 0,
        upper: netTopHeightAt,
        uvScale: NET_CELL,
      }),
    [],
  );

  const band = useMemo(
    () =>
      buildVerticalStrip({
        x0: -HALF_WIDTH,
        x1: HALF_WIDTH,
        segments: 10,
        lower: netTopHeightAt,
        upper: (x) => netTopHeightAt(x) + COURT.NET_BAND_HEIGHT,
        uvScale: 1,
      }),
    [],
  );

  const postHeight = COURT.NET_HEIGHT_POST + COURT.NET_BAND_HEIGHT;

  return (
    <group>
      {/* Visible mesh sheet */}
      <mesh geometry={sheet.geometry} castShadow receiveShadow>
        <meshStandardMaterial
          map={netTexture}
          transparent
          alphaTest={0.02}
          depthWrite={false}
          side={THREE.DoubleSide}
          color="#e9ecef"
          roughness={0.6}
          metalness={0.1}
        />
      </mesh>

      {/* White top band */}
      <mesh geometry={band.geometry} castShadow>
        <meshStandardMaterial color="#f5f7fa" roughness={0.7} side={THREE.DoubleSide} />
      </mesh>

      {/* Net posts, fixed to the side walls */}
      {[-COURT.NET_POST_X, COURT.NET_POST_X].map((x) => (
        <mesh key={x} position={[x, postHeight / 2, 0]} castShadow>
          <cylinderGeometry args={[0.03, 0.03, postHeight, 16]} />
          <meshStandardMaterial color="#2b2f36" metalness={0.8} roughness={0.35} />
        </mesh>
      ))}

    </group>
  );
}
