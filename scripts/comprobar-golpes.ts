import { MatchEngine, NO_HUMAN } from '../src/game/match/MatchEngine';
import { DEFAULT_LINEUP, assignPlayer, ROSTER } from '../src/game/players/roster';
import { SHORT_FORMAT } from '../src/game/rules/scoring';

const ids = Object.keys(ROSTER);
const data: Record<string, { press: number; contact: number; expected: number; valid: number }> = {};
for (let i = 0; i < ids.length; i++) {
  const level = (['amateur', 'advanced', 'elite'] as const)[i % 3];
  const g = new MatchEngine({
    seed: i + 2,
    human: true,
    firstServer: i % 2 ? 'B' : 'A',
    lineup: assignPlayer(DEFAULT_LINEUP, 0, ids[i]),
    format: SHORT_FORMAT,
    difficulty: { A: 'advanced', B: level },
  });
  let pending = '',
    live = '',
    last = -1;
  for (let j = 0; j < 50000 && !g.match.score.winner && g.match.pointIndex < 14; j++) {
    const r = g.ringInfo();
    let fire = false;
    const at = [0, 0.22, 0.38, -0.07][g.match.pointIndex % 4];
    if (r && last !== g.contacts && !r.waitingForBounce && r.inSeconds <= (r.shot === 'serve' ? 0 : at)) {
      fire = true;
      if (r.shot !== 'serve') {
        last = g.contacts;
        pending = at === 0 ? 'center' : String(at);
        const d = (data[pending] ??= { press: 0, contact: 0, expected: 0, valid: 0 });
        d.press++;
      }
    }
    const contacts = g.contacts,
      point = g.match.pointIndex;
    g.step(fire ? { ...NO_HUMAN, shot: (['hit', 'lob', 'chiquita'] as const)[(i + point) % 3] } : NO_HUMAN);
    if (live && (g.contacts > contacts || g.match.rally?.bounces.B === 1 || g.match.pointIndex !== point)) {
      if (g.match.pointIndex === point || g.match.log[g.match.log.length - 1]?.winner === 'A') data[live].valid++;
      live = '';
    }
    for (const e of g.drainUi())
      if (pending && e.kind === 'shot' && e.timing) {
        data[pending].contact++;
        if (e.timing === 'perfect') data[pending].expected++;
        live = pending;
        pending = '';
      }
    if (g.match.pointIndex !== point) {
      pending = '';
      live = '';
      last = -1;
    }
  }
}
console.log(JSON.stringify(data));
