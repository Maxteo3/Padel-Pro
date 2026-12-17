// Each ranked pair plays both ends against the same advanced baseline.
// Full games use real movement, contact, service rotation and scoring.
import { MatchEngine, MENU_DIFFICULTY } from '../src/game/match/MatchEngine';
import { MATCHUPS, type Lineup } from '../src/game/players/roster';
import { SHORT_FORMAT, type Team } from '../src/game/rules/scoring';
import type { RecordedPoint } from '../src/game/match/pointBook';

const proc = (globalThis as unknown as { process: { argv: string[]; exitCode?: number } }).process;
const args = proc.argv.filter((a) => !a.startsWith('--'));
const check = proc.argv.includes('--comprobar');
const count = Number(args[2] ?? 12);
if (!Number.isInteger(count) || count < 2 || count > 500) throw Error('Indicá entre 2 y 500 partidos por nivel.');
const all = [];
// Serves by the level of the server. Each match has one team at the evaluated level and one at Advanced.
const serves: Record<string, { points: number; second: number; doubleFaults: number }> = {};
for (const level of Object.values(MENU_DIFFICULTY)) {
  const points: RecordedPoint[] = [];
  let won = 0,
    wonPoints = 0,
    steps = 0;
  const fixtures = [];
  for (let i = 0; i < count; i++) {
    const flip = i % 2 === 1,
      group = Math.floor(i / 2);
    const [a, b, c, d] = MATCHUPS[group % MATCHUPS.length].lineup;
    const lineup: Lineup = flip ? [c, d, a, b] : [a, b, c, d];
    const team: Team = flip ? 'A' : 'B';
    const firstServer: Team = group % 2 ? 'B' : 'A';
    const seed = 12007 + group * 31;
    const e = new MatchEngine({
      lineup,
      seed,
      firstServer,
      format: { ...SHORT_FORMAT, goldenPoint: true },
      difficulty: flip ? { A: level, B: 'advanced' } : { A: 'advanced', B: level },
    });
    while (!e.match.score.winner && e.steps < 250000) e.step();
    if (!e.match.score.winner) throw Error('Partido inconcluso ' + level + ' ' + i);
    const p = e.book.points;
    if (p.length !== e.match.pointIndex) throw Error('Registro incompleto');
    if (e.match.score.winner === team) won++;
    wonPoints += p.filter((v) => v.winner === team).length;
    for (const v of p) {
      const lv = v.server === team ? level : 'advanced';
      const b = (serves[lv] ??= { points: 0, second: 0, doubleFaults: 0 });
      b.points++;
      if (v.attempts === 2) b.second++;
      if (v.reason === 'double_fault') b.doubleFaults++;
    }
    steps += e.steps;
    points.push(...p);
    fixtures.push({
      semilla: seed,
      equipo: team,
      saca: firstServer,
      alineacion: lineup,
      juegos: e.match.score.sets[0].games,
      ganador: e.match.score.winner,
      puntos: p.length,
    });
  }
  const faults = points.filter((p) => p.reason === 'double_fault').length;
  const rallies = points.map((p) => p.shots.length).sort((a, b) => a - b);
  const strokes = points.flatMap((p) => p.shots);
  const pct = (n: number, d = points.length) => (d ? Math.round((n * 1000) / d) / 10 : null);
  const countRange = (a: number, b = Infinity) => rallies.filter((n) => n >= a && n <= b).length;
  const reasons: Record<string, number> = {};
  for (const p of points) reasons[p.reason] = (reasons[p.reason] ?? 0) + 1;
  all.push({
    nivel: level,
    partidos: count,
    // Wins of the pair at this level, playing against an Advanced pair (not the wins of the rival).
    victorias: won,
    puntos: points.length,
    puntosGanados: wonPoints,
    victoriasPct: pct(won, count),
    segundosSimulados: Math.round(steps / 60),
    doblesFaltas: faults,
    doblesFaltasPct: pct(faults),
    segundosSaques: points.filter((p) => p.attempts === 2).length,
    devolucionesEnJuegoPct: pct(points.filter((p) => p.inPlay).length, points.length - faults),
    golpesPorPunto: Number((strokes.length / points.length).toFixed(2)),
    mediana: rallies[Math.floor((rallies.length - 1) * 0.5)],
    p90: rallies[Math.ceil(0.9 * rallies.length) - 1],
    maximo: rallies[rallies.length - 1],
    distribucion: {
      '0-2': countRange(0, 2),
      '3-5': countRange(3, 5),
      '6-10': countRange(6, 10),
      '11-20': countRange(11, 20),
      '21+': countRange(21),
    },
    chiquitas: strokes.filter((s) => s.label === 'Chiquita').length,
    dejadas: strokes.filter((s) => s.label === 'Dejada').length,
    salidasDePared: strokes.filter((s) => s.label === 'Salida de pared').length,
    salidasDeParedPctGolpes: pct(strokes.filter((s) => s.label === 'Salida de pared').length, strokes.length),
    vibora: strokes.filter((s) => s.label === 'Víbora').length,
    slice: strokes.filter((s) => s.label === 'Slice').length,
    // How points end, in % of points. Unforced errors: net (own-side bounce), long or wide (wall before the
    // bounce), out of the court. Double bounce: the defender did not reach it.
    motivosPct: Object.fromEntries(Object.entries(reasons).map(([k, v]) => [k, pct(v)])),
    erroresPct: pct((reasons.own_side_bounce ?? 0) + (reasons.net ?? 0) + (reasons.wall_before_bounce ?? 0) + (reasons.out ?? 0)),
    detalle: fixtures,
  });
}
const saquePorNivel = Object.fromEntries(
  Object.entries(serves).map(([lv, b]) => [
    lv,
    {
      puntosSacados: b.points,
      segundoSaquePct: Math.round((1000 * b.second) / b.points) / 10,
      doblesFaltasPct: Math.round((1000 * b.doubleFaults) / b.points) / 10,
    },
  ]),
);
console.log(
  JSON.stringify(
    {
      formato:
        'Primero en ganar 3 juegos con punto de oro. En cada nivel, la pareja de ese nivel juega contra una pareja Avanzado: "victorias" son las de la pareja de ese nivel, no las del rival. Los porcentajes de devolución excluyen las dobles faltas. Los golpes se cuentan desde el último intento de saque. "saquePorNivel" agrupa los saques según el nivel de quien saca.',
      resultados: all,
      saquePorNivel,
    },
    null,
    2,
  ),
);

// Target bands. Wide on purpose: a run of 12 matches per level has a few points of noise.
if (check) {
  const fails: string[] = [];
  const within = (name: string, v: number | null, lo: number, hi: number) => {
    if (v === null || v < lo || v > hi) fails.push(`${name} = ${v} (esperado ${lo}–${hi})`);
  };
  for (const r of all) {
    const short = r.distribucion['0-2'];
    within(`${r.nivel}: puntos de 0–2 golpes %`, Math.round((1000 * short) / r.puntos) / 10, 0, 22);
    within(`${r.nivel}: errores no forzados %`, r.erroresPct, 12, 50);
    within(`${r.nivel}: doble bote %`, r.motivosPct.double_bounce ?? 0, 40, 88);
  }
  const df = (lv: string) => saquePorNivel[lv]?.doblesFaltasPct ?? null;
  within('dobles faltas amateur %', df('amateur'), 1.5, 7);
  within('dobles faltas elite %', df('elite'), 0, 3.5);
  if (fails.length) {
    console.error('Fuera de banda:\n  ' + fails.join('\n  '));
    proc.exitCode = 1;
  } else console.error('Todas las métricas dentro de banda.');
}
