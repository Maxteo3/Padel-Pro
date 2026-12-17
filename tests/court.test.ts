import { describe, expect, it } from 'vitest';
import {
  COURT,
  HALF_LENGTH,
  HALF_WIDTH,
  SERVICE_LINE_Z,
  netTopHeightAt,
} from '../src/game/court/dimensions';
import { buildVerticalStrip } from '../src/game/court/geometry';
import { DEFAULT_BALL_PARAMS as BALL } from '../src/game/physics/ballParams';

describe('court dimensions', () => {
  it('uses the official 20 x 10 m playing area', () => {
    expect(COURT.LENGTH).toBe(20);
    expect(COURT.WIDTH).toBe(10);
    expect(HALF_LENGTH).toBe(10);
    expect(HALF_WIDTH).toBe(5);
  });

  it('places the service lines 6.95 m from the net on each side', () => {
    expect(COURT.SERVICE_LINE_FROM_NET).toBe(6.95);
    expect(SERVICE_LINE_Z).toEqual([-6.95, 6.95]);
  });

  it('has the official net heights: 0.88 m at the posts, 0.92 m at the centre', () => {
    expect(netTopHeightAt(0)).toBeCloseTo(0.92, 10);
    expect(netTopHeightAt(HALF_WIDTH)).toBeCloseTo(0.88, 10);
    expect(netTopHeightAt(-HALF_WIDTH)).toBeCloseTo(0.88, 10);
  });

  it('interpolates the net height linearly and symmetrically', () => {
    expect(netTopHeightAt(2.5)).toBeCloseTo(0.9, 10);
    expect(netTopHeightAt(-2.5)).toBeCloseTo(netTopHeightAt(2.5), 10);
  });

  it('clamps the net height outside the court', () => {
    expect(netTopHeightAt(100)).toBeCloseTo(0.88, 10);
  });

  it('keeps the glass below the total enclosure height', () => {
    expect(COURT.GLASS_HEIGHT).toBeLessThan(COURT.WALL_TOTAL_HEIGHT);
  });
});

describe('net geometry', () => {
  const sheet = buildVerticalStrip({
    x0: -HALF_WIDTH,
    x1: HALF_WIDTH,
    segments: 10,
    lower: () => 0,
    upper: netTopHeightAt,
    uvScale: 0.06,
  });

  it('produces a sheet with the expected vertex and triangle counts', () => {
    // 11 columns x 2 rows = 22 vertices, 10 quads = 20 triangles = 60 indices.
    expect(sheet.positions.length / 3).toBe(22);
    expect(sheet.indices.length).toBe(60);
  });

  it('keeps every vertex on the z = 0 plane', () => {
    for (let i = 2; i < sheet.positions.length; i += 3) {
      expect(sheet.positions[i]).toBe(0);
    }
  });

  it('has its top edge matching the official net profile at the centre and posts', () => {
    // Columns are laid out as [lower, upper] pairs, starting at x = -5.
    const upperAt = (col: number) => sheet.positions[(col * 2 + 1) * 3 + 1];
    expect(upperAt(0)).toBeCloseTo(0.88, 6); // left post
    expect(upperAt(5)).toBeCloseTo(0.92, 6); // centre (x = 0)
    expect(upperAt(10)).toBeCloseTo(0.88, 6); // right post
  });

  it('only references valid vertex indices', () => {
    const vertexCount = sheet.positions.length / 3;
    for (const idx of sheet.indices) {
      expect(idx).toBeLessThan(vertexCount);
    }
  });
});

describe('ball parameters', () => {
  it('uses a realistic padel ball size and mass', () => {
    // Padel balls are about 6.5 to 6.8 cm in diameter and around 57 g.
    expect(BALL.radius * 2).toBeGreaterThan(0.065);
    expect(BALL.radius * 2).toBeLessThan(0.068);
    expect(BALL.mass).toBeCloseTo(0.057, 3);
  });

  it('uses a hollow-sphere moment of inertia by default (2/3 m r²)', () => {
    expect(BALL.inertiaFactor).toBeCloseTo(2 / 3, 12);
  });
});
