import { BallSimulation } from '../physics/ballSimulation';
import { type PhysicsSettings } from '../physics/ballParams';
import type { Vec3 } from '../physics/vec3';
import type { Sample } from '../ai/brain';

/**
 * Predicts the ball's path by running the same simulation that moves it, from its current state.
 * Friction, spin and the bounce are then exactly those of the match, not an approximation. The
 * approximate predictor misses by tens of centimetres after a bounce; this one does not.
 *
 * The copy is independent of the live ball, so it can be run as often as needed.
 */
export function predictExact(
  pos: Vec3,
  vel: Vec3,
  spin: Vec3,
  maxT: number,
  settings: PhysicsSettings,
  stopAtSecondBounce = false,
  firstBounce?: (x: number, z: number, time: number) => void,
): Sample[] {
  const sim = new BallSimulation({ position: { ...pos }, velocity: { ...vel }, spin: { ...spin } }, () => settings);
  const dt = 1 / 60;
  const out: Sample[] = [{ t: 0, pos: { ...pos }, vel: { ...vel }, bounced: false }];
  let bounces = 0;
  let wall: Sample['wall'];
  const steps = Math.round(maxT / dt);
  for (let i = 1; i <= steps; i++) {
    sim.advanceFrame(dt);
    if (sim.outOfPlay) break;
    const v = sim.body.vel;
    const p = sim.body.pos;
    const events = sim.drainEvents();
    for (const contact of events) if (contact.surface === 'glass' || contact.surface === 'mesh') wall = contact.surface;
    const floor = events.find((ev) => ev.surface === 'turf');
    const bounced = !!floor;
    if (floor && bounces === 0) firstBounce?.(floor.point.x, floor.point.z, floor.time);
    if (bounced) bounces++;
    if (stopAtSecondBounce && bounces >= 2) break;
    out.push({ t: i * dt, pos: { ...p }, vel: { ...v }, bounced, wall });
  }
  return out;
}
