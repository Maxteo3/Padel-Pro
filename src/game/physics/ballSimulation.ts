import * as THREE from 'three';
import { type Vec3, add, length, lerp, scale, vec3 } from './vec3';
import { type PhysicsSettings, type SurfaceId, combineMaterial } from './ballParams';
import { dragAcceleration, magnusAcceleration, spinParameter } from './aero';
import { type BallBody, type ContactResult, resolveSphereContact } from './contact';
import {
  type ContactCandidate,
  floorCandidate,
  isOutsideFootprint,
  netCandidates,
  wallCandidates,
} from './courtContacts';

/** Outer simulation step. Rendering interpolates between outer steps. */
export const OUTER_STEP = 1 / 60;
/** Substeps per outer step. Substep 1/1200 s limits travel to 5 cm per substep at 60 m/s, under the 6.7 cm ball diameter. */
export const SUBSTEPS = 20;
/**
 * Upper bound on frame time fed to the accumulator. Shared with the player clock, so the
 * ball and the swing advance on the same game time when frames are slow. Otherwise a
 * swing and the ball fall out of step and contacts become impossible on a slow machine.
 */
export const MAX_FRAME_DELTA = 0.1;
/** Upper bound on outer steps per rendered frame. Prevents a spiral of death on slow machines. */
const MAX_OUTER_STEPS_PER_FRAME = 10;
/** Trail length in outer steps (12 s at 60 Hz). */
const HISTORY_LENGTH = 720;
/** Number of recent contact points kept for the debug overlay. */
const CONTACT_HISTORY = 40;
/** Minimum approach speed for a contact to be recorded as a visible debug mark. */
const MARK_MIN_SPEED = 0.05;

export type BallEventKind = 'impact' | 'out';

export interface BallEvent {
  kind: BallEventKind;
  /** Simulation time in seconds. */
  time: number;
  surface: SurfaceId | 'racket' | 'outside';
  /** Contact key, for example "floor" or "wall-east-glass". */
  key: string;
  point: Vec3;
  normal: Vec3;
  approachSpeed: number;
  reboundSpeed: number;
  sliding: boolean;
  /** Spin magnitude after the contact, rad/s. */
  spin: number;
  /** Reason, for out events. */
  reason?: string;
}

export interface ContactMark {
  point: Vec3;
  normal: Vec3;
  surface: SurfaceId;
  time: number;
}

export interface BallInit {
  position: Vec3;
  velocity: Vec3;
  /** Angular velocity in rad/s, world frame. */
  spin: Vec3;
}

export interface LastContact {
  surface: SurfaceId;
  sliding: boolean;
  normal: Vec3;
  time: number;
}

/**
 * Fixed-timestep rigid-ball simulation of a padel ball in the court.
 *
 * Time: the frame delta from the renderer goes into an accumulator. The
 * simulation advances in fixed OUTER_STEP increments, each split into SUBSTEPS.
 * The result depends only on simulated time, not on frame rate.
 *
 * Integration: semi-implicit Euler for forces, then position, then contacts.
 * Contacts are resolved with impulses (see contact.ts). Two contact iterations
 * per substep handle corners and overlapping surfaces.
 */
export class BallSimulation {
  readonly body: BallBody;
  /** Simulated time in seconds. */
  time = 0;
  stepCount = 0;
  /** Set when the ball leaves the court. The simulation stops advancing. */
  outOfPlay: string | null = null;
  /** Most recent contact with a real approach speed. */
  lastContact: LastContact | null = null;
  /** Interpolation factor for the current frame, in [0, 1). */
  alpha = 0;

  private prevPos: Vec3;
  private orientation = new THREE.Quaternion();
  private prevOrientation = new THREE.Quaternion();
  private accumulator = 0;
  private events: BallEvent[] = [];
  private activeKeys = new Set<string>();
  private history: Vec3[] = [];
  private marks: ContactMark[] = [];

  constructor(
    init: BallInit,
    private readonly settings: () => PhysicsSettings,
  ) {
    this.body = {
      pos: { ...init.position },
      vel: { ...init.velocity },
      omega: { ...init.spin },
    };
    this.prevPos = { ...init.position };
    this.pushHistory();
  }

  /** Advances the simulation by a rendered frame's delta. Returns the number of outer steps run. */
  advanceFrame(frameDelta: number): number {
    if (this.outOfPlay) {
      this.accumulator = 0;
      this.alpha = 0;
      return 0;
    }
    this.accumulator += Math.min(Math.max(frameDelta, 0), MAX_FRAME_DELTA);
    let steps = 0;
    while (this.accumulator >= OUTER_STEP - 1e-12 && steps < MAX_OUTER_STEPS_PER_FRAME) {
      this.stepOuter();
      this.accumulator -= OUTER_STEP;
      steps++;
    }
    if (steps === MAX_OUTER_STEPS_PER_FRAME) {
      this.accumulator = Math.min(this.accumulator, OUTER_STEP);
    }
    this.alpha = Math.min(1, Math.max(0, this.accumulator / OUTER_STEP));
    return steps;
  }

  /** Position interpolated between the last two outer steps. */
  renderPosition(): Vec3 {
    return lerp(this.prevPos, this.body.pos, this.alpha);
  }

  /** Orientation interpolated between the last two outer steps. */
  renderOrientation(out: THREE.Quaternion): THREE.Quaternion {
    return out.slerpQuaternions(this.prevOrientation, this.orientation, this.alpha);
  }

  /** Current orientation, not interpolated. */
  currentOrientation(): THREE.Quaternion {
    return this.orientation;
  }

  /** Returns and clears the events produced since the last call. */
  drainEvents(): BallEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  /** Centre position at the start of the last outer step. Used for swept contact tests. */
  previousPosition(): Vec3 {
    return this.prevPos;
  }

  /**
   * Applies a racket impact: replaces the ball's velocity and spin, and records an
   * impact event on the racket. The racket is outside the physics contact model, so
   * the simulator only takes the result.
   */
  applyRacketHit(vel: Vec3, omega: Vec3, incomingSpeed: number, normal: Vec3): void {
    this.body.vel = { ...vel };
    this.body.omega = { ...omega };
    this.events.push({
      kind: 'impact',
      time: this.time,
      surface: 'racket',
      key: 'racket',
      point: { ...this.body.pos },
      normal: { ...normal },
      approachSpeed: incomingSpeed,
      reboundSpeed: length(vel),
      sliding: false,
      spin: length(omega),
    });
  }

  /** Recent positions, oldest first. */
  historyPoints(): readonly Vec3[] {
    return this.history;
  }

  /** Recent contact points, oldest first. */
  contactMarks(): readonly ContactMark[] {
    return this.marks;
  }

  /** Spin magnitude in revolutions per minute. */
  spinRpm(): number {
    return (length(this.body.omega) * 60) / (2 * Math.PI);
  }

  /** Spin parameter S = R|ω|/|v| for the current state. */
  currentSpinParameter(): number {
    return spinParameter(this.body.omega, this.body.vel, this.settings().ball.radius);
  }

  private stepOuter(): void {
    this.prevPos = { ...this.body.pos };
    this.prevOrientation.copy(this.orientation);
    const s = this.settings();
    const dt = OUTER_STEP / SUBSTEPS;
    for (let i = 0; i < SUBSTEPS; i++) {
      this.substep(dt, s);
      if (this.outOfPlay) break;
    }
    this.stepCount++;
    this.time = this.stepCount * OUTER_STEP;
    this.pushHistory();
  }

  private substep(dt: number, s: PhysicsSettings): void {
    const p = s.ball;
    const body = this.body;
    const prevZ = body.pos.z;

    // 1. Forces: gravity, drag, Magnus.
    const accel = add(
      add(vec3(0, -p.gravity, 0), dragAcceleration(body.vel, p)),
      magnusAcceleration(body.vel, body.omega, p),
    );
    body.vel = add(body.vel, scale(accel, dt));

    // 2. Spin decay (viscous torque from air).
    body.omega = scale(body.omega, Math.exp(-p.spinDecayRate * dt));

    // 3. Position.
    body.pos = add(body.pos, scale(body.vel, dt));

    // 4. Orientation, from the angular velocity.
    this.integrateOrientation(body.omega, dt);

    // 5. Contacts, two iterations. Keys seen in the first iteration define the
    //    contact set for this substep.
    const touchedNow = new Set<string>();
    let grounded = false;
    for (let iter = 0; iter < 2; iter++) {
      const candidates = this.collectCandidates(p.radius, prevZ);
      for (const c of candidates) {
        if (iter === 0) touchedNow.add(c.key);
        if (c.key === 'floor') grounded = true;
        const material = combineMaterial(p, s.surfaces[c.surface]);
        const res = resolveSphereContact(body, c.normal, c.depth, material, p);
        if (res && iter === 0) this.recordContact(c, res);
      }
    }

    // 6. Rolling resistance while touching the floor.
    if (grounded) this.applyRollingResistance(p.rollingResistance * p.gravity * dt);

    // 7. Activity bookkeeping and out-of-play check.
    this.activeKeys = touchedNow;
    if (isOutsideFootprint(body.pos)) {
      this.markOut('over_wall');
    } else if (body.pos.y < -0.5) {
      this.markOut('below_floor');
    }
  }

  /** Collects contact candidates for the current centre position. */
  private collectCandidates(R: number, prevZ: number): ContactCandidate[] {
    const pos = this.body.pos;
    const list: ContactCandidate[] = [];
    const floor = floorCandidate(pos, R);
    if (floor) list.push(floor);
    for (const w of wallCandidates(pos, R)) list.push(w);
    for (const n of netCandidates(pos, R, prevZ)) list.push(n);
    return list;
  }

  /** Records an impact event for a new contact, and a debug mark for visible impacts. */
  private recordContact(c: ContactCandidate, res: ContactResult): void {
    const isNew = !this.activeKeys.has(c.key);
    const spin = length(this.body.omega);
    if (res.approachSpeed >= MARK_MIN_SPEED) {
      this.lastContact = {
        surface: c.surface,
        sliding: res.sliding,
        normal: res.normal,
        time: this.time,
      };
      this.marks.push({ point: res.point, normal: res.normal, surface: c.surface, time: this.time });
      if (this.marks.length > CONTACT_HISTORY) this.marks.shift();
    }
    if (isNew && res.approachSpeed > 0) {
      this.events.push({
        kind: 'impact',
        time: this.time,
        surface: c.surface,
        key: c.key,
        point: res.point,
        normal: res.normal,
        approachSpeed: res.approachSpeed,
        reboundSpeed: res.reboundSpeed,
        sliding: res.sliding,
        spin,
      });
    }
  }

  private applyRollingResistance(decrement: number): void {
    const v = this.body.vel;
    const horizontal = Math.hypot(v.x, v.z);
    if (horizontal < 1e-9) return;
    const newSpeed = Math.max(0, horizontal - decrement);
    const k = newSpeed / horizontal;
    this.body.vel = vec3(v.x * k, v.y, v.z * k);
  }

  private markOut(reason: string): void {
    if (this.outOfPlay) return;
    this.outOfPlay = reason;
    this.events.push({
      kind: 'out',
      time: this.time,
      surface: 'outside',
      key: 'out',
      point: { ...this.body.pos },
      normal: vec3(0, 0, 0),
      approachSpeed: length(this.body.vel),
      reboundSpeed: 0,
      sliding: false,
      spin: length(this.body.omega),
      reason,
    });
  }

  private integrateOrientation(omega: Vec3, dt: number): void {
    const w = length(omega);
    if (w < 1e-12) return;
    const axis = new THREE.Vector3(omega.x / w, omega.y / w, omega.z / w);
    const dq = new THREE.Quaternion().setFromAxisAngle(axis, w * dt);
    this.orientation.premultiply(dq).normalize();
  }

  private pushHistory(): void {
    this.history.push({ ...this.body.pos });
    if (this.history.length > HISTORY_LENGTH) this.history.shift();
  }
}
