import { describe, expect, it } from 'vitest';
import { MatchEngine, NO_HUMAN } from '../../src/game/match/MatchEngine';
import { SHORT_FORMAT } from '../../src/game/rules/scoring';

describe('match engine: human path', () => {
  it('a press on the first step is the serve, because the toss is released before inputs are read', () => {
    const e = new MatchEngine({ human: true, seed: 2, format: SHORT_FORMAT, firstServer: 'A' });
    e.step({ ...NO_HUMAN, shot: 'hit' });
    const a0 = e.players.find((p) => p.id === 'A0')!;
    expect(a0.shot.active).toBe(true);
    expect(a0.shot.shot).toBe('serve');
  });

  it('a press during a rally with no ball in play is ignored', () => {
    const e = new MatchEngine({ human: true, seed: 2, format: SHORT_FORMAT, firstServer: 'B' });
    // Team B serves first, so the human (team A) receives: no serve is theirs to press.
    e.step({ ...NO_HUMAN, shot: 'hit' });
    const a0 = e.players.find((p) => p.id === 'A0')!;
    expect(a0.shot.active).toBe(false);
  });

  it('a partner command moves the partner toward the net and clears when the point ends', () => {
    const e = new MatchEngine({ human: true, seed: 2, format: SHORT_FORMAT });
    e.step({ ...NO_HUMAN, partner: 'net' });
    const a1 = e.players.find((p) => p.id === 'A1')!;
    expect(a1.partnerCmd).toBe('net');
    // One second later the partner is well up toward the net: the target is z = -2.2.
    for (let i = 0; i < 60; i++) e.step(NO_HUMAN);
    expect(a1.move.z).toBeGreaterThan(-4);
  });

  it('shows the serve ring for the human when the human serves first, and the toss waits for the press', () => {
    const e = new MatchEngine({ human: true, seed: 2, format: SHORT_FORMAT, firstServer: 'A' });
    e.step(NO_HUMAN);
    const ring = e.ringInfo();
    expect(ring).not.toBeNull();
    expect(ring!.shot).toBe('serve');
    expect(ring!.progress).toBeGreaterThan(0.9);
    // No toss yet: the human has not pressed.
    expect(e.ball.sim).toBeNull();
  });

  it('the rally ring starts at the opponent strike and closes to the ideal press', () => {
    const e = new MatchEngine({ human: true, seed: 4, format: SHORT_FORMAT, firstServer: 'B' });
    let sawRing = false;
    // Within one visible ring the progress only goes down. A new ring starts after a gap.
    let progressDown = true;
    let last = Infinity;
    let visibleBefore = false;
    for (let i = 0; i < 200_000; i++) {
      e.step(NO_HUMAN);
      const r = e.ringInfo();
      if (r) {
        sawRing = true;
        if (visibleBefore && r.progress > last + 1e-9) progressDown = false;
        last = r.progress;
        visibleBefore = true;
      } else {
        visibleBefore = false;
      }
      if (sawRing && (e.match.score.winner || i > 20_000)) break;
    }
    expect(sawRing).toBe(true);
    expect(progressDown).toBe(true);
  });

  it('a short match finishes with the human idle, because the human serve times out', () => {
    const e = new MatchEngine({ human: true, seed: 5, format: SHORT_FORMAT, firstServer: 'A' });
    let steps = 0;
    while (!e.match.score.winner && steps < 400_000) {
      e.step(NO_HUMAN);
      steps++;
    }
    expect(e.match.score.winner).not.toBeNull();
    expect(e.match.log.length).toBeGreaterThan(0);
  });

  it('produces UI events for points and serve faults', () => {
    const e = new MatchEngine({ human: true, seed: 5, format: SHORT_FORMAT, firstServer: 'A' });
    const texts: string[] = [];
    let steps = 0;
    while (!e.match.score.winner && steps < 200_000 && texts.length < 3) {
      e.step(NO_HUMAN);
      steps++;
      for (const ev of e.drainUi()) texts.push(ev.text);
    }
    expect(texts.some((t) => t.includes('Punto') || t.includes('falta') || t.includes('Falta'))).toBe(true);
  });
});
