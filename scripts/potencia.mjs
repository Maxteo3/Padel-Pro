import { MatchEngine, NO_HUMAN } from '../src/game/match/MatchEngine';
for (const grade of ['early', 'good', 'perfect'])
  for (const shot of ['hit', 'power']) {
    const e = new MatchEngine({ human: true, seed: 22 });
    let target;
    for (let i = 0; i < 750 && e.contacts < 3; i++) {
      const r = e.ringInfo();
      const press = r && !r.waitingForBounce && (r.shot === 'serve' ? r.perfect : r.grade === grade);
      if (press && r.shot !== 'serve') target = e.reception.strike;
      e.step(press ? { ...NO_HUMAN, shot: r.shot === 'serve' ? 'hit' : shot } : NO_HUMAN);
    }
    console.log(
      grade,
      shot,
      e.contacts,
      e.lastStroke?.label,
      e.lastStroke?.timing,
      e.lastStroke?.speed,
      e.landing?.z.toFixed(1),
      target?.pos.y.toFixed(2),
    );
  }
