import { useState } from 'react';
import { useCareer, drawCup, lastRound, rounds, pairRating, exportCareer, importCareer, type Pair, type Tie } from '../../stores/career';
import { useMatchStore } from '../../stores/matchStore';
import { ROSTER } from '../../game/players/roster';
import { portraits } from './portraits';
import { Icon } from './icons';

const pairName = (team: Pair) => team.map((id) => ROSTER[id].name.split(' ').slice(1).join(' ')).join(' / ');
function Fixture({ tie }: { tie?: Tie }) {
  return (
    <div className="fixture">
      {tie ? (
        [tie.a, tie.b].map((team, i) => (
          <div key={team[0]} className={tie.score?.[i] === 3 ? 'won' : ''}>
            <span>{pairName(team)}</span>
            <b>{tie.score?.[i] ?? Math.round(pairRating(team))}</b>
          </div>
        ))
      ) : (
        <span>Por definir</span>
      )}
    </div>
  );
}
export function Circuit({ play, change }: { play: () => void; change: () => void }) {
  const o = useMatchStore((s) => s.options);
  const { progress: p, setCup, saved, replace } = useCareer();
  const [backupNote, setBackupNote] = useState<string | null>(null);
  const download = () => {
    const url = URL.createObjectURL(new Blob([exportCareer(p)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'padel-pro-carrera.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setBackupNote('Copia descargada.');
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    const result = importCareer(await file.text());
    if ('error' in result) return setBackupNote(result.error);
    if (!window.confirm('¿Reemplazar tu carrera actual por la copia? No se puede deshacer.')) return;
    replace(result.progress);
    setBackupNote('Carrera restaurada.');
  };
  const [confirm, ask] = useState(false);
  const [preview, redraw] = useState(() => drawCup(o.lineup, o.difficulty));
  const cup = p.cup ?? preview;
  const live = cup.status === 'live';
  const tie = lastRound(cup)[0];
  const stage = rounds[cup.rounds.length - 1];
  const level = { locker: 'Fácil', herausfordernd: 'Avanzado', gnadenlos: 'Élite' }[cup.difficulty];
  const name =
    cup.status === 'won'
      ? '¡Campeones de la copa!'
      : cup.status === 'lost'
        ? 'Eliminados en ' + stage.toLowerCase()
        : stage + ' · ' + level;
  return (
    <div className="circuit">
      <div className="cup-intro">
        <div className="cup-portraits">
          {tie.a.map((id) => (
            <img key={id} alt={ROSTER[id].name} src={portraits[id]} />
          ))}
        </div>
        <div>
          <small>Copa del Tour · 8 parejas</small>
          <h2>{name}</h2>
          <strong>{pairName(tie.a)}</strong>
          <p>Primero en ganar 3 juegos · Punto de oro</p>
          <button
            className="toggle coop-toggle"
            role="switch"
            aria-checked={o.cupCoop}
            onClick={() => useMatchStore.getState().setOptions({ cupCoop: !o.cupCoop })}
            title="J1 con teclado izquierdo o mando 1, J2 con teclado derecho o mando 2"
          >
            Cooperativo · 2 jugadores
            <span />
          </button>
        </div>
        <div className="cup-actions">
          {confirm ? (
            <>
              <button
                className="go"
                onClick={() => {
                  redraw(drawCup(o.lineup, o.difficulty));
                  setCup(null);
                  ask(false);
                }}
              >
                Sí, dejar la copa
              </button>
              <button onClick={() => ask(false)}>Cancelar</button>
            </>
          ) : live ? (
            <>
              <button
                className="go"
                data-first
                data-start
                onClick={() => {
                  if (!p.cup) setCup(cup);
                  play();
                }}
              >
                <Icon name="play" />
                Jugar {stage.toLowerCase()}
              </button>
              {p.cup ? (
                <button onClick={() => ask(true)}>Abandonar copa</button>
              ) : (
                <button onClick={change}>Elegir pareja</button>
              )}
            </>
          ) : (
            <button
              className="go"
              data-first
              onClick={() => {
                redraw(drawCup(o.lineup, o.difficulty));
                setCup(null);
              }}
            >
              <Icon name="mix" />
              Nueva copa
            </button>
          )}
        </div>
      </div>
      <div className="cup-grid">
        {rounds.map((round, i) => (
          <section key={round}>
            <h3>{round}</h3>
            <div>
              {Array.from({ length: 4 / 2 ** i }, (_, j) => (
                <Fixture key={j} tie={cup.rounds[i]?.[j]} />
              ))}
            </div>
          </section>
        ))}
      </div>
      <p>Antes de jugar se muestra la media de cada pareja. Los demás cruces se simulan según esas medias.</p>
      <div className="career-line">
        <div>
          <small>Mi carrera</small>
          <h2>Nivel {1 + Math.floor(p.xp / 300)}</h2>
          <progress value={p.xp % 300} max={300} /> <span>{p.xp % 300} / 300 XP</span>
        </div>
        {[
          [p.matches, 'Partidos'],
          [p.wins, 'Victorias'],
          [p.titles, 'Copas'],
          [p.perfects, 'Perfectos'],
          [p.best, 'Máx. km/h'],
        ].map(([n, l]) => (
          <div key={l}>
            <h2>{n}</h2>
            <small>{l}</small>
          </div>
        ))}
      </div>
      <p>
        {saved
          ? 'Se guarda en este navegador al terminar cada partido.'
          : 'Guardado local no disponible. El progreso dura esta sesión.'}{' '}
        +50 XP por jugar, +50 por ganar y +150 por levantar la copa.
      </p>
      <div className="career-backup">
        <button type="button" onClick={download}>
          Exportar carrera
        </button>
        <label className="career-import">
          Importar carrera
          <input
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              void upload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        {backupNote && <span role="status">{backupNote}</span>}
      </div>
      {p.history.length > 0 && (
        <div className="cup-history">
          <h3>Últimos partidos</h3>
          {p.history.map((r, i) => (
            <div key={i}>
              <span>{r.label}</span>
              <b>{r.win ? 'Victoria' : 'Derrota'}</b>
              <span>{r.score}</span>
              <strong>+{r.xp} XP</strong>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
