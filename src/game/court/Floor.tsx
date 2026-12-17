import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { COURT, HALF_LENGTH, HALF_WIDTH, SERVICE_LINE_Z } from './dimensions';
import { createTurfTexture } from './textures';

const LINE_HEIGHT = 0.004;
const LINE_COLOR = '#f4f7fb';

interface LineDef {
  /** Centre of the line on the floor plane. */
  x: number;
  z: number;
  /** Size along X and Z (meters). */
  sx: number;
  sz: number;
}

/**
 * Painted lines derived from COURT dimensions. Each line sits fully inside
 * the playing area: its outer edge lies on the boundary.
 */
function buildLines(): LineDef[] {
  const w = COURT.LINE_WIDTH;
  const inset = w / 2;
  const lines: LineDef[] = [];

  // Side lines (long, along Z).
  lines.push({ x: -HALF_WIDTH + inset, z: 0, sx: w, sz: COURT.LENGTH });
  lines.push({ x: HALF_WIDTH - inset, z: 0, sx: w, sz: COURT.LENGTH });

  // Back lines (along X).
  lines.push({ x: 0, z: -HALF_LENGTH + inset, sx: COURT.WIDTH, sz: w });
  lines.push({ x: 0, z: HALF_LENGTH - inset, sx: COURT.WIDTH, sz: w });

  // Service lines, parallel to the net, spanning the full width.
  for (const z of SERVICE_LINE_Z) {
    lines.push({ x: 0, z, sx: COURT.WIDTH, sz: w });
  }

  // Centre service line, from one service line to the other, splitting each service box.
  lines.push({ x: 0, z: 0, sx: w, sz: COURT.SERVICE_LINE_FROM_NET * 2 });

  return lines;
}

export function Floor() {
  const turf = useMemo(() => {
    const map = createTurfTexture();
    map.repeat.set(3, 6);
    return map;
  }, []);
  const lines = useMemo(() => buildLines(), []);
  const shade = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 1024;
    const ctx = c.getContext('2d')!;
    const light = ctx.createRadialGradient(250, 464, 11, 250, 464, 598);
    light.addColorStop(0, '#6ee6ff34');
    light.addColorStop(0.53, '#02134616');
    light.addColorStop(1, '#00165278');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 512, 1024);
    ctx.fillStyle = '#02174a42';
    ctx.fillRect(0, 0, 512, 156);
    ctx.fillRect(0, 868, 512, 156);
    ctx.fillStyle = '#5abff311';
    for (let i = 0; i < 10; i++) ctx.fillRect(0, 102.4 * i, 512, 51.2);
    const edge = ctx.createLinearGradient(0, 0, 512, 0);
    for (const s of [0, 1]) {
      edge.addColorStop(s, '#0014379e');
      edge.addColorStop(Math.abs(s - 0.044), '#021b4900');
    }
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, 512, 1024);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  useEffect(
    () => () => {
      turf.dispose();
      shade.dispose();
    },
    [turf, shade],
  );

  return (
    <group>
      {/* Turf visual, top surface exactly at y = 0 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[COURT.WIDTH, COURT.LENGTH]} />
        <meshBasicMaterial map={turf} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0004, 0]} receiveShadow>
        <planeGeometry args={[COURT.WIDTH, COURT.LENGTH]} />
        <shadowMaterial color="#00112d" opacity={0.43} transparent depthWrite={false} />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0007, 0]} renderOrder={-1}>
        <planeGeometry args={[COURT.WIDTH, COURT.LENGTH]} />
        <meshBasicMaterial map={shade} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      {/* Painted lines */}
      {lines.map((l, i) => (
        <mesh key={i} position={[l.x, LINE_HEIGHT / 2 + 0.0005, l.z]} receiveShadow>
          <boxGeometry args={[l.sx, LINE_HEIGHT, l.sz]} />
          <meshBasicMaterial color={LINE_COLOR} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}
