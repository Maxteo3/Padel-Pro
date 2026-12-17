import { useState, useEffect } from 'react';
import type { RecordedPoint } from '../../game/match/pointBook';
import { ROSTER } from '../../game/players/roster';
import { timingText } from '../../stores/matchStore';
import { Icon } from './icons';

const reason = {
  double_bounce: 'Doble pique',
  own_side_bounce: 'A la red',
  wall_before_bounce: 'Pared directa',
  own_mesh: 'Reja propia',
  net: 'Red',
  out: 'Fuera',
  double_fault: 'Doble falta',
};
const colors = ['#d6ff51', '#59e5ff', '#ff977a', '#ffbea2'];
const X = (z: number) => 300 + z * 29;
const Y = (x: number) => 150 - x * 29;
function Video({ point: p }: { point: RecordedPoint }) {
  const [t, seek] = useState(0);
  const [playing, play] = useState(true);
  const { frames, duration } = p;
  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const time = Math.min(duration, t + Math.max(0, now - start) / 1000);
      seek(time);
      if (time >= duration) play(false);
      else id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, duration]);
  const end = frames.findIndex((f) => f.t >= t);
  const i = end < 0 ? frames.length - 1 : end;
  const b = frames[i],
    a = frames[Math.max(0, i - 1)];
  if (!b) return <p>Sin imágenes para este punto.</p>;
  const frac = b.t === a.t ? 1 : Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
  const lerp = (a: number, b: number) => a + (b - a) * frac;
  const [x, y, z] = a.ball.map((v, j) => lerp(v, b.ball[j]));
  const shot = p.shots.filter((s) => s.time <= t).pop();
  return (
    <div className="replay">
      <h3>
        Punto {p.index} · {p.winner === 'A' ? 'Tu equipo' : 'Rivales'} · {reason[p.reason]}
      </h3>
      <p>
        {p.shots.length} golpes · {p.walls} en pared · {p.attempts}º saque {p.server === 'A' ? 'propio' : 'rival'} ·{' '}
        {Math.max(0, ...p.shots.map((s) => s.speed))} km/h máx.
      </p>
      <svg className="replay-court" viewBox="-10 -14 620 328" aria-label="Vista táctica del punto">
        <rect x="10" y="5" width="580" height="290" rx="3" fill="#215895" stroke="#afdcf6" strokeWidth="4" />
        <path d="M99 5V295M501 5V295M94 150H506" stroke="#98c9f2" strokeWidth="2" />
        <path d="M300 2V298" stroke="#f4fdff" strokeWidth="5" />
        <path d="M300 2V298" stroke="#13386b" strokeDasharray="4 4" strokeWidth="2" />
        {a.players.map(([px, pz], j) => (
          <g key={j} transform={'translate(' + X(lerp(pz, b.players[j][1])) + ' ' + Y(lerp(px, b.players[j][0])) + ')'}>
            <circle r="13" fill={colors[j]} stroke="#0d2743" strokeWidth="2" />
            <text fill="#08182d" y="5" fontWeight="900" fontSize="13" textAnchor="middle">
              {j === 0 ? 'Yo' : j === 1 ? '2' : j === 2 ? 'A' : 'B'}
            </text>
          </g>
        ))}
        <polyline
          points={[
            ...frames.slice(Math.max(0, i - 6), i).map((f) => X(f.ball[2]) + ',' + Y(f.ball[0])),
            X(z) + ',' + Y(x),
          ].join(' ')}
          stroke="#fff48c"
          opacity=".64"
          strokeWidth="3"
          fill="none"
        />
        <circle cx={X(z)} cy={Y(x)} r={5 + Math.min(6, y)} fill="#ffef67" stroke="#172639" strokeWidth="1.5" />
      </svg>
      <div className="playback">
        <button
          data-first
          aria-label={playing ? 'Pausar repetición' : 'Reproducir'}
          onClick={() => {
            if (t >= duration) seek(0);
            play(!playing);
          }}
        >
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
        <input
          aria-label="Posición de la repetición"
          type="range"
          min={0}
          max={duration}
          step=".01"
          value={t}
          onChange={(e) => {
            play(false);
            seek(Number(e.target.value));
          }}
        />
        <span>
          {t.toFixed(1)} / {duration.toFixed(1)} s
        </span>
      </div>
      <div className="shot-caption">
        {shot ? (
          <>
            <b>{ROSTER[shot.player].name}</b> · {shot.label} · {shot.speed} km/h · {timingText(shot.timing)}
          </>
        ) : (
          'Preparando el saque'
        )}
      </div>
    </div>
  );
}
export function PointReplay({ points }: { points: RecordedPoint[] }) {
  const [point, set] = useState(points[points.length - 1]);
  return (
    <div className="replay-grid">
      <Video key={point.index} point={point} />
      <div className="point-list">
        {[...points].reverse().map((p) => (
          <button key={p.index} aria-pressed={p === point} onClick={() => set(p)}>
            <b>{p.index}</b>
            <span>
              {p.winner === 'A' ? 'Tu equipo' : 'Rivales'} · {p.shots.length} golpes<small>{p.scoreboard}</small>
            </span>
            <Icon name="play" />
          </button>
        ))}
      </div>
    </div>
  );
}
