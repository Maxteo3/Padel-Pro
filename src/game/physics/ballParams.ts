/**
 * Physics parameters in SI units: meters, kilograms, seconds, radians.
 *
 * Every value here is tunable at runtime from the debug panel. Defaults are
 * starting points for Stage 2, not calibrated measurements. Calibration against
 * real padel ball bounce and drag data is listed in TODO.md.
 */

export type SurfaceId = 'turf' | 'glass' | 'mesh' | 'net';

export interface SurfaceMaterial {
  /** Coefficient of restitution of the surface alone (0 to 1). */
  restitution: number;
  /** Coulomb friction coefficient of the surface alone. */
  friction: number;
}

export interface BallPhysicsParams {
  /** Mass in kg. A padel ball is about 57 g. */
  mass: number;
  /** Radius in m. A padel ball is about 3.35 cm. */
  radius: number;
  /**
   * Moment of inertia as a fraction of m·r². Hollow sphere: 2/3.
   * Solid sphere: 2/5. Padel balls are hollow rubber with a felt cover.
   */
  inertiaFactor: number;
  /** Ball's own coefficient of restitution. Combined with the surface value. */
  restitution: number;
  /** Ball's own friction coefficient. Combined with the surface value. */
  friction: number;
  /** Quadratic drag coefficient Cd (dimensionless). */
  dragCoefficient: number;
  /** Air density in kg/m³ at about 20 °C, sea level. */
  airDensity: number;
  /** Magnus lift slope: C_L = slope · S, where S is the spin parameter R·|ω|/|v|. */
  magnusLiftSlope: number;
  /** Upper bound for the lift coefficient, to keep extreme spins physically plausible. */
  magnusLiftMax: number;
  /** Exponential spin decay rate in 1/s. Models viscous torque from the air. */
  spinDecayRate: number;
  /**
   * Rolling resistance as a dimensionless coefficient. Applied as a horizontal
   * deceleration of c_rr · g while the ball is in contact with the floor.
   */
  rollingResistance: number;
  /** Gravitational acceleration in m/s². */
  gravity: number;
  /**
   * Approach speeds below this (m/s) use zero restitution. Prevents a resting
   * ball from jittering with micro-bounces caused by gravity every substep.
   */
  restingSpeed: number;
}

export interface PhysicsSettings {
  ball: BallPhysicsParams;
  surfaces: Record<SurfaceId, SurfaceMaterial>;
}

export const DEFAULT_BALL_PARAMS: BallPhysicsParams = {
  mass: 0.057,
  radius: 0.0335,
  inertiaFactor: 2 / 3,
  restitution: 0.75,
  friction: 0.5,
  dragCoefficient: 0.5,
  airDensity: 1.2,
  magnusLiftSlope: 0.2,
  magnusLiftMax: 0.25,
  spinDecayRate: 0.4,
  rollingResistance: 0.04,
  gravity: 9.81,
  restingSpeed: 0.3,
};

export const DEFAULT_SURFACES: Record<SurfaceId, SurfaceMaterial> = {
  turf: { restitution: 0.7, friction: 0.55 },
  glass: { restitution: 0.9, friction: 0.2 },
  mesh: { restitution: 0.6, friction: 0.4 },
  net: { restitution: 0.5, friction: 0.5 },
};

export const DEFAULT_SETTINGS: PhysicsSettings = {
  ball: DEFAULT_BALL_PARAMS,
  surfaces: DEFAULT_SURFACES,
};

/**
 * Combines ball and surface material for one contact.
 * Restitution uses the arithmetic mean, friction uses the geometric mean.
 * Both are standard, simple choices. They are documented so they can be swapped.
 */
export function combineMaterial(ball: BallPhysicsParams, surface: SurfaceMaterial): SurfaceMaterial {
  return {
    restitution: (ball.restitution + surface.restitution) / 2,
    friction: Math.sqrt(ball.friction * surface.friction),
  };
}
