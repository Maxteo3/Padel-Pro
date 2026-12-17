/**
 * Court dimensions in meters. This module is the single source of truth for
 * all court geometry, both visual and physical.
 *
 * Coordinate system (right-handed, Y up):
 *   - X axis: across the court (width). Side walls at x = ±WIDTH/2.
 *   - Y axis: vertical. Floor surface at y = 0.
 *   - Z axis: along the court (length). Net at z = 0, back walls at z = ±LENGTH/2.
 *
 * Reference: FIP padel regulations (playing area 20 × 10 m, net 0.88 m at the
 * posts and 0.92 m at the centre, service line 6.95 m from the net).
 * Wall heights are the values used by this project for Alpha 0.1; they must be
 * confirmed against the current FIP rulebook and the club-specific venue spec
 * before any competition use. See DEVELOPMENT_STATUS.md.
 */
export const COURT = {
  /** Playing length along Z (back wall to back wall). */
  LENGTH: 20,
  /** Playing width along X (side wall to side wall). */
  WIDTH: 10,
  /** Distance from the net to each service line. */
  SERVICE_LINE_FROM_NET: 6.95,
  /** Net height at the side posts (x = ±WIDTH/2). */
  NET_HEIGHT_POST: 0.88,
  /** Net height at the centre (x = 0). */
  NET_HEIGHT_CENTER: 0.92,
  /** Height of the glass panels on back and side walls. */
  GLASS_HEIGHT: 3.0,
  /** Total enclosure height (mesh rises above the glass up to this value). */
  WALL_TOTAL_HEIGHT: 4.0,
  /** Thickness of the glass panels. */
  GLASS_THICKNESS: 0.012,
  /** Width of the painted court lines. */
  LINE_WIDTH: 0.05,
  /** Net posts are fixed to the side walls at the ends of the net. */
  NET_POST_X: 5.0,
  /** Thickness of the net band (top white strip). */
  NET_BAND_HEIGHT: 0.05,
} as const;

export const HALF_LENGTH = COURT.LENGTH / 2;
export const HALF_WIDTH = COURT.WIDTH / 2;

/**
 * Returns the net top height at a given lateral position x.
 * The net is a straight line from the center height to the post height.
 */
export function netTopHeightAt(x: number): number {
  const t = Math.min(Math.abs(x), HALF_WIDTH) / HALF_WIDTH;
  return COURT.NET_HEIGHT_CENTER + (COURT.NET_HEIGHT_POST - COURT.NET_HEIGHT_CENTER) * t;
}

/** Z coordinates of the two service lines. */
export const SERVICE_LINE_Z = [
  -COURT.SERVICE_LINE_FROM_NET,
  COURT.SERVICE_LINE_FROM_NET,
] as const;
