import { describe, expect, it } from 'vitest';
import { BallSimulation, type BallInit } from '../../src/game/physics/ballSimulation';
import {
  DEFAULT_BALL_PARAMS,
  DEFAULT_SURFACES,
  type BallPhysicsParams,
  type PhysicsSettings,
  type SurfaceId,
  type SurfaceMaterial,
} from '../../src/game/physics/ballParams';
import { netTopHeightAt } from '../../src/game/court/dimensions';
import type { Vec3 } from '../../src/game/physics/vec3';

const FRAME = 1 / 60;
const R = DEFAULT_BALL_PARAMS.radius;

/** Settings with air effects switched off, for isolating one mechanism at a time. */
function isolated(overrides: Partial<BallPhysicsParams> = {}, surfaces?: Partial<Record<SurfaceId, SurfaceMaterial>>): PhysicsSettings {
  return {
    ball: { ...DEFAULT_BALL_PARAMS, dragCoefficient: 0, magnusLiftSlope: 0, spinDecayRate: 0, ...overrides },
    surfaces: { ...DEFAULT_SURFACES, ...surfaces },
  };
}

function makeSim(init: Partial<BallInit> & { position: Vec3 }, settings: PhysicsSettings = isolated()): BallSimulation {
  return new BallSimulation(
    {
      position: init.position,
      velocity: init.velocity ?? { x: 0, y: 0, z: 0 },
      spin: init.spin ?? { x: 0, y: 0, z: 0 },
    },
    () => settings,
  );
}

/** Advances by `seconds` of rendered frames at `frameDt`, calling `onFrame` after each. */
function run(sim: BallSimulation, seconds: number, frameDt = FRAME, onFrame?: (sim: BallSimulation) => void): void {
  const frames = Math.round(seconds / frameDt);
  for (let i = 0; i < frames; i++) {
    sim.advanceFrame(frameDt);
    onFrame?.(sim);
  }
}

describe('free flight', () => {
  it('follows the analytic parabola when drag, Magnus and spin decay are off', () => {
    const sim = makeSim({ position: { x: 0, y: 1, z: -8.5 }, velocity: { x: 0, y: 5.5, z: 14 } });
    run(sim, 0.5);
    const t = sim.time;
    expect(sim.body.pos.z).toBeCloseTo(-8.5 + 14 * t, 2);
    expect(sim.body.pos.y).toBeCloseTo(1 + 5.5 * t - 0.5 * 9.81 * t * t, 2);
  });

  it('applies drag that slows a fast ball', () => {
    const withDrag = makeSim(
      { position: { x: 0, y: 1, z: -8.5 }, velocity: { x: 0, y: 0, z: 20 } },
      isolated({ dragCoefficient: 0.5 }),
    );
    const noDrag = makeSim({ position: { x: 0, y: 1, z: -8.5 }, velocity: { x: 0, y: 0, z: 20 } });
    run(withDrag, 0.3);
    run(noDrag, 0.3);
    expect(withDrag.body.vel.z).toBeLessThan(noDrag.body.vel.z - 0.5);
    expect(withDrag.body.vel.z).toBeGreaterThan(0);
  });

  it('decays spin exponentially', () => {
    const k = 0.4;
    const sim = makeSim(
      { position: { x: 0, y: 2, z: -8.5 }, velocity: { x: 0, y: 0, z: 0 }, spin: { x: 100, y: 0, z: 0 } },
      isolated({ spinDecayRate: k, gravity: 0 }),
    );
    run(sim, 1.0);
    expect(sim.body.omega.x).toBeCloseTo(100 * Math.exp(-k * sim.time), 1);
  });

  it('Magnus force makes topspin dip the trajectory', () => {
    const flat = makeSim({ position: { x: 0, y: 1.5, z: -8.5 }, velocity: { x: 0, y: 0, z: 12 } }, isolated());
    const top = makeSim(
      { position: { x: 0, y: 1.5, z: -8.5 }, velocity: { x: 0, y: 0, z: 12 }, spin: { x: 200, y: 0, z: 0 } },
      isolated({ magnusLiftSlope: 0.2 }),
    );
    run(flat, 0.4);
    run(top, 0.4);
    // Expected dip about 0.07 m at 0.4 s. Require at least 3 cm.
    expect(flat.body.pos.y - top.body.pos.y).toBeGreaterThan(0.03);
  });
});

describe('floor bounce', () => {
  it('rebounds to e² times the drop height, within 3 %', () => {
    const h = 2.0;
    const sim = makeSim({ position: { x: 0, y: h, z: -3.5 } });
    const e = (DEFAULT_BALL_PARAMS.restitution + DEFAULT_SURFACES.turf.restitution) / 2;
    let bounced = false;
    let apex = 0;
    run(sim, 1.0, FRAME, (s) => {
      // A floor contact lasts a single substep, so frame samples can miss it. Use the impact event.
      for (const ev of s.drainEvents()) {
        if (ev.kind === 'impact' && ev.surface === 'turf' && !bounced) bounced = true;
      }
      if (bounced && s.body.vel.y > 0) apex = Math.max(apex, s.body.pos.y);
    });
    expect(bounced).toBe(true);
    expect(apex).toBeGreaterThan(0.5);
    expect(Math.abs(apex - e * e * h) / (e * e * h)).toBeLessThan(0.03);
  });

  it('loses height with every bounce (no energy gain)', () => {
    const sim = makeSim({ position: { x: 0, y: 1.5, z: -3.5 }, spin: { x: 60, y: 0, z: 0 } });
    const peaks: number[] = [];
    let rising = false;
    let last = Infinity;
    run(sim, 3.0, FRAME, (s) => {
      const vy = s.body.vel.y;
      if (vy > 0 && !rising) rising = true;
      if (vy < 0 && rising) {
        peaks.push(last);
        rising = false;
      }
      last = s.body.pos.y;
    });
    expect(peaks.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < peaks.length; i++) {
      expect(peaks[i]).toBeLessThan(peaks[i - 1]);
    }
  });

  it('emits one impact event per floor landing', () => {
    const sim = makeSim({ position: { x: 0, y: 1.0, z: -3.5 } });
    let turfImpacts = 0;
    let lastTurfBounces = 0;
    run(sim, 2.5, FRAME, (s) => {
      for (const ev of s.drainEvents()) {
        if (ev.kind === 'impact' && ev.surface === 'turf') {
          turfImpacts++;
          expect(ev.approachSpeed).toBeGreaterThan(0);
          expect(ev.reboundSpeed).toBeGreaterThan(0);
        }
      }
      lastTurfBounces = turfImpacts;
    });
    // A 1 m drop with e ≈ 0.725 bounces a few times before settling. Expect at least two events, and no event storm.
    expect(lastTurfBounces).toBeGreaterThanOrEqual(2);
    expect(lastTurfBounces).toBeLessThan(15);
  });
});

describe('spin and friction', () => {
  /** Forward speed after the first floor impact, sampled once the ball is back above 12 cm. */
  function forwardSpeedAfterBounce(spinX: number): number {
    const sim = makeSim({
      position: { x: 0, y: 0.5, z: -8.5 },
      velocity: { x: 0, y: 0, z: 12 },
      spin: { x: spinX, y: 0, z: 0 },
    }, isolated({}, { turf: { restitution: 0.7, friction: 0.55 } }));
    let bounced = false;
    let result = NaN;
    run(sim, 1.0, FRAME, (s) => {
      for (const ev of s.drainEvents()) {
        if (ev.kind === 'impact' && ev.surface === 'turf' && !bounced) bounced = true;
      }
      if (bounced && Number.isNaN(result) && s.body.pos.y > 0.12) result = s.body.vel.z;
    });
    return result;
  }

  it('topspin keeps more forward speed than a flat ball; backspin is no better than flat', () => {
    // Topspin lowers the slip at the contact point, so friction stays below the
    // Coulomb limit and removes less forward speed than on a flat ball.
    // A flat ball and a backspin ball both slide, so friction sits at μ·j_n in
    // both cases. Coulomb friction does not depend on slip speed, so they match.
    // This is the expected model behaviour, not a missing effect.
    const topspin = forwardSpeedAfterBounce(200);
    const flat = forwardSpeedAfterBounce(0);
    const slice = forwardSpeedAfterBounce(-200);
    expect(topspin).toBeGreaterThan(flat + 0.05);
    expect(slice).toBeLessThanOrEqual(flat + 1e-9);
  });

  it('a ball sliding on the floor reaches rolling (ω·R ≈ v) within a second', () => {
    const sim = makeSim(
      { position: { x: 0, y: R, z: -5 }, velocity: { x: 0, y: 0, z: 5 } },
      isolated({ rollingResistance: 0 }),
    );
    run(sim, 1.0);
    const v = sim.body.vel.z;
    const wx = sim.body.omega.x;
    expect(Math.abs(v - wx * R)).toBeLessThan(0.05 * Math.abs(v));
  });

  it('a resting ball settles without repeated micro-bounces', () => {
    const sim = makeSim({ position: { x: 0, y: 0.2, z: -3 } }, isolated({ rollingResistance: 0.04 }));
    let lateImpacts = 0;
    run(sim, 3.0, FRAME, (s) => {
      for (const ev of s.drainEvents()) {
        if (ev.kind === 'impact' && s.time > 1.5) lateImpacts++;
      }
    });
    expect(lateImpacts).toBe(0);
    const speed = Math.hypot(sim.body.vel.x, sim.body.vel.y, sim.body.vel.z);
    expect(speed).toBeLessThan(0.05);
  });
});

describe('net', () => {
  it('stops a ball that hits the net below its top edge', () => {
    const sim = makeSim({ position: { x: 0, y: 0.5, z: -3 }, velocity: { x: 0, y: 0, z: 10 } });
    let maxZ = -Infinity;
    run(sim, 0.5, FRAME, (s) => {
      maxZ = Math.max(maxZ, s.body.pos.z);
    });
    expect(maxZ).toBeLessThan(0);
    expect(sim.body.vel.z).toBeLessThan(0);
  });

  it('lets a ball pass above the net', () => {
    const sim = makeSim({ position: { x: 0, y: 1.4, z: -2 }, velocity: { x: 0, y: 0, z: 10 } });
    run(sim, 0.5);
    expect(sim.body.pos.z).toBeGreaterThan(0);
  });

  it('does not tunnel through the net at 50 m/s (smash speed)', () => {
    const sim = makeSim({ position: { x: 0, y: 0.5, z: -5 }, velocity: { x: 0, y: 0, z: 50 } });
    let maxZ = -Infinity;
    run(sim, 0.4, FRAME, (s) => {
      maxZ = Math.max(maxZ, s.body.pos.z);
    });
    expect(maxZ).toBeLessThan(0);
  });

  it('a ball dropped exactly on the apex bounces straight up and comes to rest there', () => {
    const sim = makeSim({ position: { x: 0, y: 2.0, z: 0 } });
    let netImpacts = 0;
    run(sim, 4.0, FRAME, (s) => {
      for (const ev of s.drainEvents()) if (ev.kind === 'impact' && ev.surface === 'net') netImpacts++;
    });
    // No lateral force exists on an exact apex, so the ball never leaves x = 0.
    expect(sim.body.pos.x).toBeCloseTo(0, 9);
    expect(netImpacts).toBeGreaterThanOrEqual(2);
    expect(sim.body.pos.y).toBeCloseTo(netTopHeightAt(0) + R, 3);
  });

  it('a ball dropped 1 cm off the apex slides off the shallow top slope', () => {
    // The net top drops 4 cm over 5 m, so the sliding force is tiny (about 0.08 m/s²).
    // The slide takes several seconds, but x must increase steadily.
    const sim = makeSim({ position: { x: 0.01, y: 2.0, z: 0 } });
    run(sim, 6.0);
    expect(sim.body.pos.x).toBeGreaterThan(0.2);
  });
});

describe('walls', () => {
  it('does not tunnel through the glass wall at 50 m/s', () => {
    const sim = makeSim({ position: { x: 0, y: 1, z: 0 }, velocity: { x: 50, y: 0, z: 0 } });
    let maxX = -Infinity;
    run(sim, 0.2, FRAME, (s) => {
      maxX = Math.max(maxX, s.body.pos.x);
    });
    expect(maxX).toBeLessThanOrEqual(5 + 1e-9);
  });

  it('glass rebounds with more energy than mesh (combined restitution 0.825 vs 0.675)', () => {
    const outgoing = (y: number): number => {
      const sim = makeSim({ position: { x: 4.0, y, z: 0 }, velocity: { x: 5, y: 0, z: 0 } });
      let vxAfter = NaN;
      // The ball needs about 0.2 s to reach the wall at 5 m/s from 1 m away.
      run(sim, 0.4, FRAME, (s) => {
        if (Number.isNaN(vxAfter) && s.body.vel.x < 0) vxAfter = s.body.vel.x;
      });
      return -vxAfter;
    };
    const glass = outgoing(1.5);
    const mesh = outgoing(3.5);
    const eGlass = (DEFAULT_BALL_PARAMS.restitution + DEFAULT_SURFACES.glass.restitution) / 2;
    const eMesh = (DEFAULT_BALL_PARAMS.restitution + DEFAULT_SURFACES.mesh.restitution) / 2;
    expect(glass / 5).toBeCloseTo(eGlass, 2);
    expect(mesh / 5).toBeCloseTo(eMesh, 2);
  });

  it('a ball that clears the wall top leaves the court and is flagged out', () => {
    const sim = makeSim({ position: { x: 4.5, y: 3.9, z: 0 }, velocity: { x: 10, y: 5, z: 0 } });
    let outEvents = 0;
    run(sim, 0.3, FRAME, (s) => {
      for (const ev of s.drainEvents()) if (ev.kind === 'out') outEvents++;
    });
    expect(sim.outOfPlay).toBe('over_wall');
    expect(outEvents).toBe(1);
  });
});

describe('determinism', () => {
  /** Runs until the simulation has taken exactly `steps` outer steps, then returns the state. */
  function stateAfterSteps(frameDt: number, steps: number): BallSimulation {
    const sim = makeSim(
      { position: { x: 0.3, y: 1.2, z: -6 }, velocity: { x: 0.5, y: 3, z: 12 }, spin: { x: 120, y: 40, z: 0 } },
      { ball: DEFAULT_BALL_PARAMS, surfaces: DEFAULT_SURFACES },
    );
    while (sim.stepCount < steps) sim.advanceFrame(frameDt);
    return sim;
  }

  it('gives identical state after the same number of fixed steps, for 30, 60 and 144 Hz frames', () => {
    const a = stateAfterSteps(1 / 30, 120).body.pos;
    const b = stateAfterSteps(1 / 60, 120).body.pos;
    const c = stateAfterSteps(1 / 144, 120).body.pos;
    for (const other of [b, c]) {
      expect(a.x).toBeCloseTo(other.x, 9);
      expect(a.y).toBeCloseTo(other.y, 9);
      expect(a.z).toBeCloseTo(other.z, 9);
    }
  });
});
