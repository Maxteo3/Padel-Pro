import type { PhysicsSettings } from '../physics/ballParams';
import { clamp, vec3, type Vec3 } from '../physics/vec3';
import type { ShotType } from '../shots/shotProfiles';
import type { TimingClass } from '../shots/timing';

export type Stroke = ShotType | 'chiquita' | 'dejada' | 'power';
export interface Swing {
  type: Stroke;
  timing: TimingClass;
  force: number;
  incoming: number; // actual incoming speed, m/s, after any wall or turf contacts
  rally: number;
  reach?: number; // deviation from the ideal stance in metres
  precision?: number; // closeness to the centre of the selected timing band
}
// Max. horizontal velocity and signed topspin. The local spin axis follows
// the stroke, so a crosscourt ball dips in its own vertical plane.
const shape: Record<Stroke, [number, number]> = {
  serve: [21.8, 40],
  forehand: [24.6, 86],
  backhand: [23.5, 64],
  forehandVolley: [25.8, -30],
  backhandVolley: [24.5, -35],
  smash: [33.5, 125],
  power: [41, 165],
  vibora: [29.2, 62],
  bandeja: [24.5, -26],
  chiquita: [14.2, -19],
  dejada: [9.8, -76],
  lob: [16, -23],
  slice: [20, -43],
};
export const band = (grade: TimingClass) => (grade === 'perfect' ? 2 : grade === 'good' ? 1 : 0);

export function shotFlight(from: Vec3, to: Vec3, settings: PhysicsSettings, s: Swing) {
  const p = settings.ball;
  const dx = to.x - from.x,
    dz = to.z - from.z,
    d = Math.max(0.01, Math.hypot(dx, dz));
  const fx = dx / d,
    fz = dz / d;
  const grade = band(s.timing);
  const [ceiling, rpm] = shape[s.type];
  const stretch = clamp(((s.reach ?? 0) - 0.16) / 0.7, 0, 1);
  const pace = clamp(s.force, 0.72, 1.22) * (1 - 0.085 * stretch) * (0.97 + 0.03 * (s.precision ?? 1));
  // A clean block can borrow some incoming pace. This bonus is bounded
  // and resets on a weak reply or a new serve.
  const carry = s.type === 'serve' ? 0 : clamp((s.incoming - 7) / 20, 0, 1);
  const pressure = s.type === 'serve' || grade === 0 ? 0 : Math.min(1, s.rally / 9);
  const boost = 1 + (0.047 * carry + 0.052 * pressure) * (grade / 2);
  const drive = grade === 2 && s.type !== 'serve' && s.type !== 'lob' && s.type !== 'chiquita' && s.type !== 'dejada';
  // Drive a clean contact lower and add topspin so the ball still dips in
  // bounds. Keep the high arc of a lob and short placement of a drop shot.
  const punch = drive ? (s.type === 'power' ? 1.09 : s.type === 'smash' ? 1.075 : 1.14) : 1;
  const spin =
    (s.type === 'lob' ? [-70, 16, 96][grade] : rpm * [0.21, 0.62, 1][grade]) * pace * (drive && rpm > 0 ? 1.27 : 1);
  const omega = vec3(spin * fz, 0, -spin * fx);
  // A high contact allows a steeper, faster finish. An upward drive needs more
  // topspin and net clearance. A rushed power shot sacrifices most of its gain.
  const power = s.type === 'power';
  const heightFactor = power ? 0.78 + 0.22 * clamp((from.y - 0.9) / 0.8, 0, 1) : 1;
  const speed = Math.min(
    48,
    ceiling * (power ? [0.43, 0.74, 1] : [0.575, 0.78, 1])[grade] * heightFactor * pace * boost * punch,
  );
  const drag = (0.5 * p.airDensity * Math.PI * p.radius ** 2) / p.mass;
  const frac = clamp(-from.z / (dz || 0.001), 0.025, 0.975);
  const soft = s.type === 'chiquita' || s.type === 'dejada',
    lob = s.type === 'lob';
  const clearance = drive
    ? power
      ? 0.052
      : 0.067
    : (power ? [0.39, 0.16, 0.069] : [0.41, 0.225, 0.114])[grade] + (soft ? 0.025 : 0);
  const top = 0.92 + p.radius + clearance;
  // Select the fastest playable flight for this contact. A low contact
  // imposes a minimum arc; changing only a speed cap flattens the grades.
  const required = top - from.y * (1 - frac) - to.y * frac;
  const minTime = Math.sqrt((2 * Math.max(0, required)) / (p.gravity * frac * (1 - frac)));
  const shapeTime = clamp(1 - 0.33 * (pace * boost - 1), 0.91, 1.15);
  const flightFloor = [1.19, 1.085, 1][grade] * minTime * shapeTime * (drive ? 0.91 : 1);
  let time = Math.max(
    power ? 0.205 : drive ? 0.245 : 0.31,
    flightFloor,
    (d * (1 + 0.5 * drag * p.dragCoefficient * d)) / speed,
  );
  if (lob) {
    // Lift is the reward on a lob. It goes higher and deeper instead of
    // turning a well-timed defensive ball into a flat drive.
    const natural = Math.sqrt((2 * d) / p.gravity);
    time = Math.max(minTime, (clamp(natural, 1.5, 2.02) + [0, 0.26, 0.54][grade]) * (1 + 0.16 * (pace * boost - 1)));
  }
  time = Math.min(time, lob ? 2.56 : 1.98);
  // Solve horizontal travel and drop together. The prediction uses the same
  // quadratic drag, Magnus lift and spin decay as the actual physics loop.
  const steps = 52;
  let vx = 0,
    vy = 0;
  for (let pass = 0; pass < 5; pass++) {
    const dt = time / steps;
    vx = (d / time) * (1 + 0.5 * drag * p.dragCoefficient * d);
    vy = (to.y - from.y) / time + 0.5 * p.gravity * time;
    let net = Infinity;
    const decay = Math.exp(-dt * p.spinDecayRate);
    for (let iter = 0; iter < 5; iter++) {
      let x = 0,
        y = from.y,
        u = vx,
        w = vy,
        rot = spin;
      net = Infinity;
      for (let i = 0; i < steps; i++) {
        const speed = Math.sqrt(u * u + w * w);
        const resist = drag * p.dragCoefficient * speed;
        const lift =
          drag * clamp(p.magnusLiftSlope * p.radius * rot, -p.magnusLiftMax * speed, p.magnusLiftMax * speed);
        const ax = -resist * u + lift * w,
          ay = -p.gravity - resist * w - lift * u;
        const stepX = (u + 0.5 * ax * dt) * dt,
          stepY = (w + 0.5 * ay * dt) * dt;
        if (x < frac * d && x + stepX >= frac * d) net = y + (stepY * (frac * d - x)) / stepX;
        x += stepX;
        y += stepY;
        u += ax * dt;
        w += ay * dt;
        rot *= decay;
      }
      vx += ((d - x) / time) * 1.14;
      vy += ((to.y - y) / time) * 1.08;
    }
    if (net >= top - 0.01) break;
    time += clamp((top - net) / (p.gravity * time * frac * (1 - frac)), 0.012, 0.25);
  }
  return { vel: vec3(vx * fx, vy, vx * fz), omega };
}
