import { describe, expect, it } from 'vitest';
import { MatchEngine, NO_HUMAN } from '../../src/game/match/MatchEngine';
import { predictExact } from '../../src/game/match/ballPrediction';
import { DEFAULT_SETTINGS } from '../../src/game/physics/ballParams';
import { SHOT_NAMES, playerWindow } from '../../src/game/match/userShots';
import { vec3 } from '../../src/game/physics/vec3';

describe('contact and selectable trajectories', () => {
  it('requires proximity to the actual player, even at the forecast time', () => {
    const face = vec3(0,.85,-5);
    const human = { x:.2, z:-5.6 };
    expect(playerWindow(vec3(0,.85,-1),face,human,.02,true).perfect).toBe(false);
    expect(playerWindow(face,face,{ x:4, z:-5.6 },.02,true).perfect).toBe(false);
    expect(playerWindow(face,face,human,.02,false).perfect).toBe(false);
    expect(playerWindow(face,face,human,.02,true).perfect).toBe(true);
  });

  it('waits for the floor on both sides of the serve before returning it', () => {
    const events: string[] = [];
    const engine = new MatchEngine({seed: 1, firstServer:'B', human:true, trace: e => events.push(e.event)});
    for (let i=0;i<220 && !events.includes('serveBounce');i++) {
      const ring = engine.ringInfo();
      if (ring?.waitingForBounce) {
        expect(ring.perfect).toBe(false);
        expect(ring.ready).toBe(false);
      }
      engine.step({...NO_HUMAN,shot:'hit'});
      expect(engine.humanAction()).toBeNull();
    }
    expect(events).toContain('serviceDrop');
    expect(events.indexOf('serviceDrop')).toBeLessThan(events.indexOf('contact'));
    expect(events.indexOf('contact')).toBeLessThan(events.indexOf('serveBounce'));
  });

  for (const choice of ['chiquita','hit','lob'] as const) {
    it('triggers ' + choice + ' on a live return and checks its first bounce', () => {
      const engine = new MatchEngine({seed:1,human:true});
      let received = false, pressed = false;
      for (let i=0;i<500 && engine.contacts<3;i++) {
        const before = engine.contacts;
        const ring = engine.ringInfo();
        const serve = ring?.shot === 'serve' && ring.inSeconds <= .001;
        const fire = ring && ring.shot !== 'serve' && ring.perfect;
        if (fire) {
          pressed = true;
          const h = engine.players.find(p => p.isHuman)!;
          const b = engine.ball.sim!.body.pos;
          expect(Math.hypot(h.move.x-b.x,h.move.z-b.z)).toBeLessThan(1.49);
          expect(engine.match.rally?.serving).toBe(false);
        }
        engine.step(serve || fire ? {...NO_HUMAN,shot:serve ? 'hit' : choice} : NO_HUMAN);
        if (before === 1 && engine.contacts === 2) {
          received = true;
          expect(engine.ringInfo()?.progress).toBeCloseTo(1);
          expect(engine.ringInfo()?.perfect).toBe(false);
        }
      }
      expect(received && pressed).toBe(true);
      expect(engine.contacts).toBe(3);
      expect(engine.drainUi()).toContainEqual(expect.objectContaining({kind:'shot',text:SHOT_NAMES[choice], timing:'perfect'}));
      const body = engine.ball.sim!.body;
      const path = predictExact(body.pos,body.vel,body.omega,3,DEFAULT_SETTINGS,true);
      const z = path.find(p => p.bounced)!.pos.z;
      const apex = Math.max(...path.map(p=>p.pos.y));
      expect(z).toBeGreaterThan(0);
      expect(z).toBeLessThan(10);
      if (choice === 'chiquita') expect(z).toBeLessThan(4);
      if (choice === 'hit') { expect(z).toBeGreaterThan(4); expect(apex).toBeLessThan(4); }
      if (choice === 'lob') { expect(z).toBeGreaterThan(6.5); expect(apex).toBeGreaterThan(4); }
    });
  }
});
