import { MatchEngine, NO_HUMAN } from '../src/game/match/MatchEngine';
import { shotFlight } from '../src/game/match/shotFlight';
import { DEFAULT_SETTINGS as cfg } from '../src/game/physics/ballParams';
import { length } from '../src/game/physics/vec3';
for (const [type, h, z, depth] of [
  ['serve', 0.76, 8, 5.3],
  ['forehand', 0.86, 6.6, 7.3],
  ['forehandVolley', 1.2, 3.6, 7],
  ['chiquita', 0.76, 6, 2.8],
  ['lob', 0.76, 6, 8.3],
  ['smash', 1.89, 3.8, 6.5],
]) {
  const sets = ['early', 'good', 'perfect'].map((timing) =>
    Math.round(
      length(
        shotFlight({ x: -1.9, y: h, z: -z }, { x: 1.55, y: 0.0335, z: depth }, cfg, {
          type,
          incoming: 11,
          rally: 4,
          force: 1,
          timing,
        }).vel,
      ) * 3.6,
    ),
  );
  console.log(type, sets.join(' / '));
}
for (const grade of ['early', 'good', 'perfect']) {
  const e = new MatchEngine({ seed: 1, human: true });
  let count = 0;
  for (let i = 0; i < 1200 && e.match.pointIndex < 1; i++) {
    const r = e.ringInfo();
    const fire = r && !r.waitingForBounce && (r.shot === 'serve' ? r.perfect : r.grade === grade);
    e.step(fire ? { ...NO_HUMAN, shot: 'hit' } : NO_HUMAN);
    if (count !== e.contacts) {
      count++;
      const { speed, byUser, timing, team, label } = e.lastStroke;
      console.log(
        grade,
        count,
        byUser ? 'Me' : team,
        timing,
        label,
        speed,
        e.landing?.z?.toFixed(2),
        e.ringInfo()?.inSeconds?.toFixed(2),
      );
    }
  }
}
if (!process.argv[2]) process.exit(0);
for (const d of ['amateur', 'advanced', 'elite']) {
  let ctr = 0,
    max = 0,
    hit = 0,
    press = 0,
    avg = 0,
    pts = 0,
    fast = 0,
    shots = {},
    lengths = [];
  for (let seed = 1; seed <= 8; seed++) {
    const e = new MatchEngine({ seed, human: true, difficulty: { A: d, B: d } });
    let count = 0;
    for (let i = 0; i < 6400 && e.match.pointIndex < 8; i++) {
      const r = e.ringInfo();
      const fire = r && !r.waitingForBounce && (r.perfect || r.inSeconds < -0.04);
      if (fire && r.shot !== 'serve') press++;
      e.step(fire ? { ...NO_HUMAN, shot: 'hit' } : NO_HUMAN);
      if (count !== e.contacts) {
        count++;
        const { speed, byUser, label } = e.lastStroke;
        if (label === 'Saque') lengths.push(0);
        else if (byUser) hit++;
        lengths[lengths.length - 1]++;
        max = Math.max(max, e.stats.count);
        fast = Math.max(fast, speed);
        ctr++;
        avg += speed;
        shots[label] = (shots[label] || 0) + 1;
      }
    }
    pts += e.match.pointIndex;
  }
  console.log(
    d,
    {
      pts,
      max,
      hit,
      press,
      fast,
      avg: Math.round(avg / ctr),
      avgContacts: ctr / pts,
      short: lengths.filter((x) => x < 3).length,
    },
    shots,
  );
}
