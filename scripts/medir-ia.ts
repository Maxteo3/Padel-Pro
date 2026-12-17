import { MatchEngine, MENU_DIFFICULTY, NO_HUMAN } from '../src/game/match/MatchEngine';
import { createRng } from '../src/game/ai/brain';

// One independent opening point per seed. Same placement sequence for each level.
// The simulated user presses Space at the ring and relies on automatic footwork.
for (const level of Object.values(MENU_DIFFICULTY)) {
  const aim = createRng(177);
  let legal = 0, contacts = 0, good = 0, delay = 0, hits = 0;
  for (let seed = 1; seed <= 100; seed++) {
    let tries = 0, bounceTime = 0, returned = false, confirmed = false;
    const target = { x: 0.5 + 3.7 * aim(), z: 2.5 + 3.8 * aim() };
    const engine = new MatchEngine({
      human: true, seed, firstServer: 'A', difficulty: { A: level, B: level },
      trace: ({ time, event, detail }) => {
        if (event === 'serveBounce' && detail === 'continue') {
          legal++;
          bounceTime = time;
        }
        if (event === 'contact') {
          hits++;
          if (detail.includes(' serve ')) {
            tries++;
            bounceTime = 0;
          } else if (bounceTime && !returned && detail[0] === 'B') {
            returned = true;
            contacts++;
            delay += time - bounceTime;
          }
        }
        const volley = event === 'contact' && detail[0] === 'A';
        const landed = event === 'bounce' && detail === 'continue';
        if (returned && !confirmed && (volley || landed)) {
          good++;
          confirmed = true;
        }
      },
    });
    for (let step = 0; step < 10000 && !engine.match.pointIndex; step++) {
      const ring = engine.ringInfo();
      if (ring && ring.inSeconds <= 1 / 120) {
        engine.step({ ...NO_HUMAN, shot: 'hit', aim: ring.shot === 'serve' && !tries ? target : null });
      } else engine.step();
    }
    if (!engine.match.pointIndex) throw new Error(`Punto inconcluso en ${level}, semilla ${seed}`);
  }
  console.log({ nivel: level, saquesValidos: legal, contactos: contacts, devolucionesEnJuego: good,
    segundosDesdeBote: (delay / contacts).toFixed(3), golpesPorPunto: hits / 100 });
}
