import { describe, expect, it } from 'vitest';
import { applyRallyEvent, startRally, type RallyState } from '../../src/game/rules/pointRules';

/** A rally where team A has just hit the ball (no serve in play). */
function afterHit(hitter: 'A' | 'B'): RallyState {
  const r = startRally(hitter, 'right');
  return applyRallyEvent({ ...r, serving: false, hits: 0, lastHitter: hitter }, { type: "hit", team: hitter }).state;
}

describe('walls and mesh (reglamento 7, 13 e/f/j, 14)', () => {
  it('the hitter touching the other side wall before that side bounces loses the point', () => {
    const r = afterHit('A');
    const out = applyRallyEvent(r, { type: 'wall', z: 5, surface: 'glass' });
    expect(out.decision).toEqual({ kind: 'point', winner: 'B', reason: 'wall_before_bounce' });
  });

  it('the same wall touch after the other side has bounced is a valid return', () => {
    // A rally ball: the serve and one return have already been hit (two hits), so this is not a serve.
    const r = { ...afterHit('A'), hits: 2, bounces: { A: 0, B: 1 } as Record<'A' | 'B', number> };
    const out = applyRallyEvent(r, { type: 'wall', z: 5, surface: 'mesh' });
    expect(out.decision.kind).toBe('continue');
  });

  it('the hitter touching its own metal mesh loses the point', () => {
    const r = afterHit('A');
    const out = applyRallyEvent(r, { type: 'wall', z: -6, surface: 'mesh' });
    expect(out.decision).toEqual({ kind: 'point', winner: 'B', reason: 'own_mesh' });
  });

  it('the hitter touching its own glass is fine', () => {
    const r = afterHit('A');
    const out = applyRallyEvent(r, { type: 'wall', z: -6, surface: 'glass' });
    expect(out.decision.kind).toBe('continue');
  });

  it('a serve that touches any wall before it bounces in the box is a fault', () => {
    const r = startRally('A', 'right');
    const out = applyRallyEvent(r, { type: 'wall', z: 2, surface: 'glass' });
    expect(out.decision).toEqual({ kind: 'serveFault', reason: 'wall' });
  });

  it('a serve that bounces in the box and then touches the metal mesh before the second bounce is a fault', () => {
    const served: RallyState = { ...afterHit('A'), bounces: { A: 0, B: 1 } as Record<'A' | 'B', number> };
    const out = applyRallyEvent(served, { type: 'wall', z: 7, surface: 'mesh' });
    expect(out.decision).toEqual({ kind: 'serveFault', reason: 'mesh' });
  });

  it('the same serve touching the glass after its box bounce is fine', () => {
    const served: RallyState = { ...afterHit('A'), bounces: { A: 0, B: 1 } as Record<'A' | 'B', number> };
    const out = applyRallyEvent(served, { type: 'wall', z: 7, surface: 'glass' });
    expect(out.decision.kind).toBe('continue');
  });
});
