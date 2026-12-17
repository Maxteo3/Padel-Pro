import { MatchEngine, MENU_DIFFICULTY } from '../src/game/match/MatchEngine';
for (const level of Object.values(MENU_DIFFICULTY)) {
  const counts: Record<string, number> = {};
  const count = (k: string) => (counts[k] = (counts[k] || 0) + 1);
  let max = 0;
  for (let seed = 1; seed <= 120; seed++) {
    let lastTeam = '',
      state = '',
      hits = 0,
      outcome = '';
    const engine = new MatchEngine({
      seed,
      firstServer: seed % 2 ? 'A' : 'B',
      difficulty: { A: level, B: level },
      trace: ({ event, detail }) => {
        if (event === 'contact') {
          lastTeam = detail[0];
          hits++;
          count('hits');
          state = 'noPlan';
          outcome = detail.split(' ')[1];
          if (outcome === 'serve') count('serves');
        }
        if (event === 'receive') state = 'noSwing';
        if (event === 'press') state = 'miss';
        if (event === 'serveFault' || detail === 'serveFault') count('fault');
      },
    });
    for (let i = 0; i < 9000 && !engine.match.pointIndex; i++) engine.step();
    max = Math.max(max, hits);
    const end = engine.match.log[0]?.reason || 'timeout';
    count(end);
    if (end === 'double_bounce') {
      count(state);
      if (hits === 1) count('ace');
    } else if(engine.match.log[0]?.winner !== lastTeam) count('lost-' + outcome);
  }
  console.log(level, counts, 'max', max);
}
