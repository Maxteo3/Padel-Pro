import { useMemo, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { BallRuntime } from './Ball';

/** Points kept in the trajectory trail. Matches the simulation history length. */
const TRAIL_POINTS = 720;
const MAX_MARKS = 40;
const VELOCITY_SCALE = 0.08; // m of arrow per m/s
const SPIN_SCALE = 1 / 250; // m of arrow per rad/s
const NORMAL_LENGTH = 0.15;

const COLOR = {
  trail: '#ffd400',
  velocity: '#3ddc84',
  spin: '#ff4fd8',
  contact: '#ff5a5a',
};

/**
 * Debug overlay for the ball physics. Mounted only while the debug panel is
 * open, so it has no cost otherwise.
 */
export function BallDebug({ runtimeRef }: { runtimeRef: MutableRefObject<BallRuntime | null> }) {
  const objects = useMemo(() => {
    const trailGeo = new THREE.BufferGeometry();
    const trailPos = new Float32Array(TRAIL_POINTS * 3);
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
    trailGeo.setDrawRange(0, 0);
    const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: COLOR.trail }));
    trail.frustumCulled = false;

    const velocity = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(),
      0.1,
      new THREE.Color(COLOR.velocity).getHex(),
      0.06,
      0.035,
    );
    const spin = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(),
      0.1,
      new THREE.Color(COLOR.spin).getHex(),
      0.06,
      0.035,
    );
    velocity.visible = false;
    spin.visible = false;

    const markGeo = new THREE.BufferGeometry();
    const markPos = new Float32Array(MAX_MARKS * 2 * 3);
    markGeo.setAttribute('position', new THREE.BufferAttribute(markPos, 3));
    markGeo.setDrawRange(0, 0);
    const normals = new THREE.LineSegments(markGeo, new THREE.LineBasicMaterial({ color: COLOR.contact }));
    normals.frustumCulled = false;

    const pointGeo = new THREE.BufferGeometry();
    const pointPos = new Float32Array(MAX_MARKS * 3);
    pointGeo.setAttribute('position', new THREE.BufferAttribute(pointPos, 3));
    pointGeo.setDrawRange(0, 0);
    const points = new THREE.Points(
      pointGeo,
      new THREE.PointsMaterial({ color: COLOR.contact, size: 7, sizeAttenuation: false }),
    );
    points.frustumCulled = false;

    return { trail, trailGeo, trailPos, velocity, spin, normals, markGeo, markPos, points, pointGeo, pointPos };
  }, []);

  useFrame(() => {
    const sim = runtimeRef.current?.sim;
    const { trailGeo, trailPos, velocity, spin, markGeo, markPos, pointGeo, pointPos } = objects;

    if (!sim) {
      velocity.visible = false;
      spin.visible = false;
      trailGeo.setDrawRange(0, 0);
      markGeo.setDrawRange(0, 0);
      pointGeo.setDrawRange(0, 0);
      return;
    }

    // Trajectory trail from the simulation history.
    const hist = sim.historyPoints();
    const n = Math.min(hist.length, TRAIL_POINTS);
    for (let i = 0; i < n; i++) {
      const q = hist[hist.length - n + i];
      trailPos[i * 3] = q.x;
      trailPos[i * 3 + 1] = q.y;
      trailPos[i * 3 + 2] = q.z;
    }
    (trailGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    trailGeo.setDrawRange(0, n);

    // Ball centre, interpolated to match the rendered sphere.
    const p = sim.renderPosition();
    const origin = new THREE.Vector3(p.x, p.y, p.z);

    // Velocity arrow.
    const v = sim.body.vel;
    const speed = Math.hypot(v.x, v.y, v.z);
    if (speed > 0.05) {
      velocity.visible = true;
      velocity.position.copy(origin);
      velocity.setDirection(new THREE.Vector3(v.x, v.y, v.z).normalize());
      velocity.setLength(Math.max(0.05, speed * VELOCITY_SCALE), 0.06, 0.035);
    } else {
      velocity.visible = false;
    }

    // Spin axis arrow, offset so it does not hide behind the ball.
    const w = sim.body.omega;
    const wMag = Math.hypot(w.x, w.y, w.z);
    if (wMag > 1) {
      spin.visible = true;
      spin.position.copy(origin);
      spin.setDirection(new THREE.Vector3(w.x, w.y, w.z).normalize());
      spin.setLength(Math.min(1.2, Math.max(0.12, wMag * SPIN_SCALE)), 0.06, 0.035);
    } else {
      spin.visible = false;
    }

    // Contact points and normals.
    const marks = sim.contactMarks();
    const m = Math.min(marks.length, MAX_MARKS);
    for (let i = 0; i < m; i++) {
      const mk = marks[marks.length - m + i];
      const o = i * 6;
      markPos[o] = mk.point.x;
      markPos[o + 1] = mk.point.y;
      markPos[o + 2] = mk.point.z;
      markPos[o + 3] = mk.point.x + mk.normal.x * NORMAL_LENGTH;
      markPos[o + 4] = mk.point.y + mk.normal.y * NORMAL_LENGTH;
      markPos[o + 5] = mk.point.z + mk.normal.z * NORMAL_LENGTH;
      pointPos[i * 3] = mk.point.x;
      pointPos[i * 3 + 1] = mk.point.y;
      pointPos[i * 3 + 2] = mk.point.z;
    }
    (markGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (pointGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    markGeo.setDrawRange(0, m * 2);
    pointGeo.setDrawRange(0, m);
  });

  return (
    <group>
      <primitive object={objects.trail} />
      <primitive object={objects.velocity} />
      <primitive object={objects.spin} />
      <primitive object={objects.normals} />
      <primitive object={objects.points} />
    </group>
  );
}
