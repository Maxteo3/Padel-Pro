import { describe, it, expect, vi } from 'vitest';
import { MatchEngine, NO_HUMAN } from '../../src/game/match/MatchEngine';
import { touchReturn, type Reception } from '../../src/game/ai/reception';
import { predictTrajectory, createRng } from '../../src/game/ai/brain';
import { predictExact } from '../../src/game/match/ballPrediction';
import { vec3 } from '../../src/game/physics/vec3';
import { DEFAULT_SETTINGS } from '../../src/game/physics/ballParams';
import { playerBounds, createMoveState } from '../../src/game/players/movement';
import { PERSONAL_SPACE, separatePair } from '../../src/game/players/separation';
import { DEFAULT_LINEUP } from '../../src/game/players/roster';
import { touchState } from '../../src/game/input/touch';
import { advance, drawCup, decodeProgress, lastRound, nextLineup, useCareer } from '../../src/stores/career';
import { SHORT_FORMAT } from '../../src/game/rules/scoring';

describe('Defensa y colocación', () => {
  const ball = { pos: vec3(0, 1, 8), vel: vec3(0, 0, 12) };
  it('detecta la salida del cristal en los dos predictores', () => {
    const drills = predictTrajectory(ball, 0.3);
    const live = predictExact(ball.pos, ball.vel, vec3(0, 0, 0), 0.3, DEFAULT_SETTINGS);
    for (const path of [drills, live]) {
      expect(path[0].wall).toBeUndefined();
      expect(path.some((s) => s.wall === 'glass' && s.vel.z < 0)).toBe(true);
      expect(path[path.length - 1].pos.z).toBeLessThan(9.8);
    }
  });
  it('elige dejada cerca de la red, chiquita al fondo y evita arriesgar bajo presión', () => {
    const r: Reception = {
      id: 'B0',
      strike: { ...ball, pos: vec3(1, 1, 2), t: 1, bounced: false },
      shot: 'forehand',
      cost: 1,
      stand: { x: 1, z: 3 },
    };
    expect(touchReturn(r, [7, 6], 4, 0.1, false)).toBe('dejada');
    r.strike.pos.z = 7;
    expect(touchReturn(r, [2, 6], 4, 0.1, false)).toBe('chiquita');
    expect(touchReturn(r, [7, 6], 4, 0.1, true)).toBeNull();
    r.strike.wall = 'glass';
    expect(touchReturn(r, [7, 6], 4, 0.1, false)).toBeNull();
  });
  for (const sign of [-1, 1])
    it('busca el carril libre también con un golpe bueno, lado ' + sign, () => {
      const e = new MatchEngine({ human: true, seed: 1, firstServer: 'B' });
      while (e.steps < 200 && !(e.contacts === 1 && e.ringInfo()?.grade === 'good')) e.step();
      expect(e.ringInfo()?.grade).toBe('good');
      e.step({ ...NO_HUMAN, shot: 'hit' });
      while (e.steps < 250 && e.contacts === 1) {
        for (let i = 2; i < 4; i++) Object.assign(e.players[i].move, { x: (i - 1) * sign, z: 5, vx: 0, vz: 0 });
        e.step();
      }
      expect(e.lastStroke).toMatchObject({ byUser: true, timing: 'good' });
      expect(e.landing!.x * sign).toBeLessThan(-1.5);
    });
});
describe('Espacio entre compañeros', () => {
  const bounds = playerBounds('south');
  const body = (id: string, x: number, z = -3) => ({ id, move: createMoveState(x, z, 0), bounds });
  it('respeta la posición de quien recibe y preserva la velocidad tangencial', () => {
    const a = body('0', 0),
      b = body('1', 0.3);
    b.move.vx = -3;
    b.move.vz = 2;
    separatePair(a, b, '0');
    expect(a.move.x).toBe(0);
    expect(b.move.x).toBeCloseTo(PERSONAL_SPACE);
    expect(b.move.vz).toBe(2);
    expect(b.move.vx).toBe(0);
  });
  it('desliza a ambos cuando cada uno ya está contra una pared diferente', () => {
    const a = body('0', bounds.minX, bounds.maxZ - 0.03),
      b = body('1', bounds.minX + 0.03, bounds.maxZ);
    separatePair(a, b);
    expect(Math.hypot(b.move.x - a.move.x, b.move.z - a.move.z)).toBeCloseTo(PERSONAL_SPACE);
    expect(a.move.x).toBeCloseTo(bounds.minX);
    expect(b.move.z).toBeCloseTo(bounds.maxZ);
  });
  for (const x of [bounds.maxX, bounds.minX])
    it('resuelve coincidencia en la esquina ' + x, () => {
      const a = body('0', x, bounds.minZ),
        b = body('1', x, bounds.minZ);
      separatePair(a, b);
      expect(b.move.x - a.move.x).toBeCloseTo(PERSONAL_SPACE);
      for (const p of [a, b]) {
        expect(p.move.x).toBeGreaterThanOrEqual(bounds.minX);
        expect(p.move.x).toBeLessThanOrEqual(bounds.maxX);
      }
    });
});
describe('Registro del partido y controles', () => {
  it('guarda un punto con el resultado, las posiciones y los contactos sin modificar el motor', () => {
    const e = new MatchEngine({ human: true, firstServer: 'B', seed: 1 });
    while (e.steps < 600 && !e.match.pointIndex) e.step();
    const p = e.book.points[0];
    expect(p).toMatchObject({ ...e.match.log[0], server: 'B', attempts: 1, inPlay: false });
    expect(p.frames.length).toBeGreaterThan(10);
    expect(p.frames[0].players.length).toBe(4);
    expect(p.shots[0].player).toBe(e.players[2].athlete.id);
    expect(p.frames[p.frames.length - 1].t).toBeCloseTo(p.duration);
    const serialized = JSON.stringify(p);
    for (let i = 0; i < 120; i++) e.step();
    expect(JSON.stringify(e.book.points[0])).toBe(serialized);
  });
  it('limita las diagonales táctiles y libera el gesto durante la pausa', () => {
    touchState.tilt(1, 1);
    expect(Math.hypot(touchState.x, touchState.z)).toBeCloseTo(1);
    expect(touchState.sprint).toBe(true);
    touchState.queue.add('power');
    touchState.clear();
    expect(touchState.queue.size).toBe(0);
    expect(touchState.sprint).toBe(false);
    expect(touchState.x).toBe(0);
  });
});
describe('Copa y carrera', () => {
  const draw = () => drawCup(DEFAULT_LINEUP, 'locker', createRng(22));
  it('16 personajes distintos, 3 victorias para ser campeón, sin duplicar el título', () => {
    let cup = draw();
    expect(new Set(cup.rounds[0].flatMap((t) => [...t.a, ...t.b])).size).toBe(16);
    for (const n of [4, 2, 1]) {
      expect(lastRound(cup).length).toBe(n);
      expect(nextLineup(cup).slice(0, 2)).toEqual(DEFAULT_LINEUP.slice(0, 2));
      cup = advance(cup, [3, 1], createRng(n));
    }
    expect(cup.status).toBe('won');
    expect(advance(cup, [3, 0])).toBe(cup);
  });
  it('cierra el cuadro con una derrota y valida el guardado', () => {
    const cup = advance(draw(), [2, 3]);
    expect(cup.status).toBe('lost');
    const p = { ...decodeProgress(null), cup };
    expect(decodeProgress(JSON.stringify(p))).toEqual(p);
    expect(decodeProgress('{"cup":false}').cup).toBeNull();
    expect(decodeProgress(JSON.stringify(p).replace('martin', 'missing')).cup).toBeNull();
  });
  it('contabiliza cada partido terminado una sola vez y restaura el cuadro', () => {
    let raw = '';
    vi.stubGlobal('localStorage', {
      setItem: (_: string, value: string) => {
        raw = value;
      },
    });
    try {
      const cup = draw();
      const st = useCareer.getState();
      st.setCup(cup);
      const e = new MatchEngine({ seed: 3, lineup: nextLineup(cup), format: { ...SHORT_FORMAT, goldenPoint: true } });
      st.finish(e, true);
      expect(decodeProgress(raw).matches).toBe(0);
      while (!e.match.score.winner && e.steps < 120000) e.step();
      st.finish(e, true);
      st.finish(e, true);
      const p = decodeProgress(raw);
      expect(p.matches).toBe(1);
      expect(p.cup?.status).toBe(e.match.score.winner === 'A' ? 'live' : 'lost');
      expect(p.xp).toBe(e.match.score.winner === 'A' ? 100 : 50);
      expect(p.history[0].label).toBe('Cuartos');
      expect(e.book.points.every((p) => !p.frames.length)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      useCareer.setState({ progress: decodeProgress(null) });
    }
  });
});
