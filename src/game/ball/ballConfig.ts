import type { Vec3 } from '../physics/vec3';

export interface LaunchPreset {
  label: string;
  position: Vec3;
  velocity: Vec3;
  /** Angular velocity in rad/s, world frame. */
  spin: Vec3;
}

/**
 * Launch presets for the physics test controls. Spin sign convention:
 *   - spin.x > 0 with velocity along +z is topspin (top surface moves forward).
 *   - spin.x < 0 is backspin / slice.
 *   - spin.y is sidespin around the vertical axis.
 */
export const LAUNCH_PRESETS = {
  flat: {
    label: 'Saque plano',
    position: { x: 0, y: 1.0, z: -8.5 },
    velocity: { x: 0, y: 5.5, z: 14 },
    spin: { x: 0, y: 0, z: 0 },
  },
  topspin: {
    label: 'Topspin',
    position: { x: 0, y: 1.0, z: -8.5 },
    velocity: { x: 0, y: 4.0, z: 15 },
    spin: { x: 200, y: 0, z: 0 },
  },
  slice: {
    label: 'Slice',
    position: { x: 0, y: 1.2, z: -8.5 },
    velocity: { x: 0, y: 4.5, z: 14 },
    spin: { x: -200, y: 0, z: 0 },
  },
  sidespin: {
    label: 'Efecto lateral',
    position: { x: 0, y: 1.0, z: -8.5 },
    velocity: { x: 0, y: 5.0, z: 14 },
    spin: { x: 0, y: -150, z: 0 },
  },
  drop: {
    label: 'Soltar',
    position: { x: 0, y: 2.0, z: -3.5 },
    velocity: { x: 0, y: 0, z: 0 },
    spin: { x: 0, y: 0, z: 0 },
  },
  /**
   * Feed for shot tests: crosses the net, bounces about 5 m in front of the south player,
   * and rises to forehand height on the controlled player's right side.
   */
  feed: {
    label: 'Pelota al jugador',
    position: { x: 0.2, y: 1.2, z: 8.0 },
    velocity: { x: -1.4, y: 5.0, z: -9.5 },
    spin: { x: 0, y: 0, z: 0 },
  },
} satisfies Record<string, LaunchPreset>;

export type LaunchPresetName = keyof typeof LAUNCH_PRESETS;

export const PRESET_ORDER: readonly LaunchPresetName[] = ['flat', 'topspin', 'slice', 'sidespin', 'drop', 'feed'];
