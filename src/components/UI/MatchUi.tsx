import { Circuit } from './Circuit';
import { Tutorial, startWithGuide, useTutorial } from './Tutorial';
import { TouchControls } from './TouchControls';
import { PointReplay } from './PointReplay';
import { useCareer, nextLineup } from '../../stores/career';
import { useEffect, useRef, useState } from 'react';
import { ShotPreview } from './ShotPreview';
import { Icon, Brand, type IconId } from './icons';
import { portraits } from './portraits';
import {
  DEFAULT_MATCH_OPTIONS,
  useMatchStore as useMatch,
  timingText,
  type MenuDifficulty,
  type MenuFormat,
} from '../../stores/matchStore';
import { RALLY_RATE } from '../../game/match/playAssist';
import { MatchEngine, MENU_DIFFICULTY } from '../../game/match/MatchEngine';
import { DEFAULT_FORMAT, SHORT_FORMAT, type MatchFormat } from '../../game/rules/scoring';
import { ROSTER, MATCHUPS, RANKING, assignPlayer, type Lineup } from '../../game/players/roster';
import { useController, isPs } from '../../game/input/matchPad';
import { actions, ACTION_NAME, STANDARD, KEY, buttonLabel, type Action } from '../../game/input/controls';
import { stadium, useAudio } from '../../game/audio/stadium';
import {
  DEVICES,
  DEVICE_NAME,
  KEY_LABEL,
  MODE_HINT,
  MODE_HUMANS,
  MODE_NAME,
  SEAT_COLOR,
  SEAT_TAG,
  type PlayMode,
} from '../../game/input/localPlayers';
import { StoryPage } from './Story';
import { OnlinePage, OnlineHud } from './Online';
import { useOnline, isOnlineMatch, mySeats, quitMatch, backToRoom } from '../../net/online';
import { viewTeams } from '../../game/match/MatchView';
import { useStory, matchSetup, type MatchSetup } from '../../stores/story';

const roles = ['Tu jugador', 'Tu pareja', 'Rival 1', 'Rival 2'];
const SLOT_IDS = ['A0', 'A1', 'B0', 'B1'];
/** Role of a court slot for the chosen mode: a person (J1–J4) or the computer. */
function roleOf(mode: PlayMode, k: number) {
  const n = MODE_HUMANS[mode].indexOf(SLOT_IDS[k]);
  if (mode === 'solo') return roles[k];
  if (n >= 0) return SEAT_TAG[n] + (k < 2 ? ' · Equipo 1' : ' · Equipo 2');
  return k < 2 ? 'CPU · Equipo 1' : 'CPU · Equipo 2';
}
const formats: Record<MenuFormat, string> = { corto: '3 juegos', set: '1 set', tres: 'Mejor de 3' };
const levels: Record<MenuDifficulty, string> = { locker: 'Fácil', herausfordernd: 'Avanzado', gnadenlos: 'Élite' };
const sorted = RANKING;
type Page = 'play' | 'story' | 'online' | 'matches' | 'ranking' | 'cup' | 'settings' | 'controls';
const pages: [Page, string, IconId][] = [
  ['play', 'Jugar', 'play'],
  ['story', 'Trayectoria', 'star'],
  ['online', 'Online', 'online'],
  ['matches', 'Partidos', 'players'],
  ['ranking', 'Clasificación', 'trophy'],
  ['cup', 'Torneo', 'bracket'],
  ['settings', 'Ajustes', 'settings'],
  ['controls', 'Controles', 'pad'],
];
const state = useMatch.getState;

export function startMatch(tournament = false, story: MatchSetup | null = null) {
  const st = state();
  const cup = tournament ? useCareer.getState().progress.cup : null;
  if (tournament && cup?.status !== 'live') return;
  const o = story
    ? { ...st.options, format: story.format, golden: true, difficulty: story.difficulty, lineup: story.lineup, first: 'random' as const }
    : cup
      ? { ...st.options, format: 'corto' as const, golden: true, difficulty: cup.difficulty, lineup: nextLineup(cup) }
      : st.options;
  const humans = story ? ['A0'] : cup ? (o.cupCoop ? ['A0', 'A1'] : ['A0']) : MODE_HUMANS[o.mode];
  const names = (i: number) =>
    o.lineup
      .slice(i, i + 2)
      .map((id) => ROSTER[id].name.split(' ').slice(1).join(' '))
      .join(' / ');
  const versus = humans.some((id) => id[0] === 'B');
  const format: MatchFormat = {
    ...(o.format === 'corto' ? SHORT_FORMAT : DEFAULT_FORMAT),
    setsToWin: o.format === 'tres' ? 2 : 1,
    goldenPoint: o.golden,
  };
  const level = MENU_DIFFICULTY[o.difficulty];
  const engine = new MatchEngine({
    format,
    humans,
    teamNames: { A: names(0), B: names(2) },
    firstServer: o.first === 'random' ? (Math.random() < 0.5 ? 'A' : 'B') : o.first,
    difficulty: versus ? { A: level, B: level } : { A: 'advanced', B: level },
    seed: Math.floor(Math.random() * 1e9),
    lineup: o.lineup,
    onImpact: stadium.impact,
  });
  stadium.unlock();
  useMatch.setState({
    engine,
    screen: 'playing',
    matchId: st.matchId + 1,
    cupMatch: !!cup,
    storyMatch: !!story,
    feed: [],
    hud: null,
    winnerIsYou: null,
    lastTiming: null,
    binding: null,
  });
}
function menu() {
  useMatch.setState({ engine: null, screen: 'menu', binding: null, hud: null });
}
/** Starts the next match of the career story, with today's profiles. */
export function startStoryMatch() {
  const d = useStory.getState().data;
  const setup = d && matchSetup(d);
  if (setup) startMatch(false, setup);
}
function Options<K extends string>({
  label,
  values,
  value,
  onChange,
}: {
  label: string;
  values: Record<K, string>;
  value: K;
  onChange: (v: K) => void;
}) {
  return (
    <section className="pick">
      <h3>{label}</h3>
      <div role="group" aria-label={label}>
        {(Object.keys(values) as K[]).map((k) => (
          <button key={k} aria-pressed={value === k} onClick={() => onChange(k)}>
            {values[k]}
          </button>
        ))}
      </div>
    </section>
  );
}
function Toggle({ label, value, update }: { label: string; value: boolean; update: (x: boolean) => void }) {
  return (
    <button className="toggle" role="switch" aria-checked={value} onClick={() => update(!value)}>
      {label}
      <span />
    </button>
  );
}
function VolumeButton() {
  const volume = useMatch((s) => s.options.volume);
  const last = useRef(70);
  return (
    <button
      className="sound"
      aria-label={volume ? 'Silenciar' : 'Activar sonido'}
      title={volume ? 'Silenciar' : 'Activar sonido'}
      onClick={() => {
        if (volume) last.current = volume;
        state().setOptions({ volume: volume ? 0 : last.current });
        stadium.unlock();
        if (!volume) stadium.click();
      }}
    >
      <Icon name={volume ? 'audio' : 'muted'} />
    </button>
  );
}
function Settings({ paused = false }: { paused?: boolean }) {
  const o = useMatch((s) => s.options),
    set = state().setOptions;
  const adjust = (v: number) => {
    stadium.unlock();
    set({ volume: Math.max(0, Math.min(100, v)) });
  };
  return (
    <div className="settings">
      <div className="settings-col">
        <h2>Juego</h2>
        <Options
          label="Dirección del tiro"
          value={o.autoAim ? 'auto' : 'manual'}
          values={{ auto: 'Automática', manual: 'Manual' }}
          onChange={(v) => set({ autoAim: v === 'auto' })}
        />
        {!paused && (
          <>
            <Options
              label="Primer saque"
              value={o.first}
              onChange={(first) => set({ first })}
              values={{ A: 'Tu equipo', B: 'Rival', random: 'Al azar' }}
            />
            <Toggle label="Punto de oro al empatar 40-40" value={o.golden} update={(golden) => set({ golden })} />
          </>
        )}
        <p>
          {o.autoAim
            ? 'El juego elige el destino del golpe.'
            : 'Apuntá con el mouse, el stick derecho o tocá el campo rival antes de golpear.'}
        </p>
        <Options
          label="Botones táctiles"
          value={o.touch}
          onChange={(touch) => set({ touch })}
          values={{ auto: 'Auto', show: 'Mostrar', hide: 'Ocultar' }}
        />
        <p>
          Arrastrá el círculo para moverte. Llegá al borde para correr. Red y Fondo le indican a tu pareja dónde cubrir.
        </p>
      </div>
      <div className="settings-col">
        <h2>Imagen y sonido</h2>
        <Options
          label="Cámara"
          value={o.wide ? 'wide' : 'close'}
          onChange={(v) => set({ wide: v === 'wide' })}
          values={{ close: 'Cercana', wide: 'Panorámica' }}
        />
        <Options
          label="Ayuda de golpe"
          value={o.guide}
          onChange={(guide) => set({ guide })}
          values={{ full: 'Aro y bote', minimal: 'Solo bote', off: 'Ninguna' }}
        />
        <h3>Volumen</h3>
        <div className="volume">
          <button aria-label="Bajar volumen" onClick={() => adjust(o.volume - 10)}>
            −
          </button>
          <input
            aria-label="Volumen"
            type="range"
            min={0}
            max={100}
            value={o.volume}
            onChange={(e) => adjust(+e.target.value)}
          />
          <b>{o.volume}%</b>
          <button aria-label="Subir volumen" onClick={() => adjust(o.volume + 10)}>
            +
          </button>
        </div>
        <Toggle label="Aplausos al final del punto" value={o.crowd} update={(crowd) => set({ crowd })} />
        {!paused && <Toggle label="Intro al abrir el juego" value={o.intro} update={(intro) => set({ intro })} />}
        <button
          className="line-action"
          title="Paleta · Piso · Vidrio · Reja"
          onClick={() => {
            stadium.unlock();
            stadium.preview();
          }}
        >
          <Icon name="audio" />
          Probar sonido
        </button>
      </div>
    </div>
  );
}
function Controls() {
  const { pad, symbols, deadZone } = useMatch((s) => s.options),
    binding = useMatch((s) => s.binding),
    connected = useMatch((s) => s.connected);
  const ps = isPs(),
    set = state().setOptions;
  const bind = (k: Action | null) => useMatch.setState({ binding: k });
  return (
    <div className="controls">
      <button className="line-action tutorial-open" onClick={() => useTutorial.getState().show()}>
        Ver cómo se juega
      </button>
      <div className="bindings">
        <div className="bindrow heading">
          <span>Acción</span>
          <span>Teclado</span>
          <span>Mando</span>
        </div>
        <div className="bindrow">
          <span>Mover</span>
          <span>WASD / flechas</span>
          <span>Stick izq.</span>
        </div>
        <div className="bindrow">
          <span>Apuntar</span>
          <span>Mouse</span>
          <span>Stick der.</span>
        </div>
        {actions.map((k) => (
          <div key={k} className="bindrow">
            <span>{ACTION_NAME[k]}</span>
            <span>{KEY[k]}</span>
            <button
              aria-label={'Cambiar ' + ACTION_NAME[k]}
              aria-pressed={binding === k}
              onClick={() => bind(binding === k ? null : k)}
            >
              {binding === k ? 'Pulsa…' : buttonLabel(pad[k], ps)} <Icon name="edit" />
            </button>
          </div>
        ))}
        <div className="bindrow">
          <span>Pausa</span>
          <span>Esc</span>
          <span>{buttonLabel(9, ps)}</span>
        </div>
        <div className="bindrow heading multi-keys">
          <span>Varios jugadores</span>
          <span>Teclado izq.</span>
          <span>Teclado der.</span>
        </div>
        {(['move', 'hit', 'power', 'lob', 'chiquita', 'jump', 'sprint', 'net', 'back'] as const).map((k) => (
          <div key={'kb-' + k} className="bindrow">
            <span>{k === 'move' ? 'Mover' : ACTION_NAME[k]}</span>
            <span>{KEY_LABEL.kb1[k]}</span>
            <span>{KEY_LABEL.kb2[k]}</span>
          </div>
        ))}
      </div>
      <div className="settings-col">
        <h2>
          <Icon name="pad" />
          {connected ? 'Mando conectado' : 'Jugar con mando'}
        </h2>
        <p>{connected ? connected : 'Conecta un mando USB o Bluetooth y pulsa un botón para detectarlo.'}</p>
        <Options
          label="Símbolos"
          value={symbols}
          onChange={(symbols) => set({ symbols })}
          values={{ auto: 'Auto', xbox: 'Xbox', ps: 'PlayStation' }}
        />
        <Options
          label="Zona muerta del stick"
          value={String(deadZone)}
          onChange={(v) => set({ deadZone: +v })}
          values={{ '0.1': '10 %', '0.18': '18 %', '0.28': '28 %' }}
        />
        <p>
          {binding
            ? 'Pulsa el nuevo botón en tu mando. Para cancelar usa Esc o el botón de pausa.'
            : 'Selecciona un botón de la tabla y pulsa el que quieres usar. Si ya tiene una función, ambas se intercambian.'}
        </p>
        <p>El golpe potente se activa con una pelota alta o en subida. Espera el aro verde para pegar más fuerte.</p>
        <p>
          Usa la cruceta para moverte, {buttonLabel(0, ps)} para aceptar y {buttonLabel(1, ps)} para volver. Cambia de
          pestaña con {buttonLabel(4, ps)} y {buttonLabel(5, ps)}.
        </p>
        <button
          className="line-action"
          onClick={() => {
            bind(null);
            set({ pad: STANDARD, deadZone: 0.18, symbols: 'auto' });
          }}
        >
          Restablecer controles
        </button>
      </div>
    </div>
  );
}
function Matchups({ done }: { done: () => void }) {
  const current = useMatch((s) => s.options.lineup);
  return (
    <section className="matchups">
      <p>Elige un cruce y después ajusta la duración y el nivel. Controlas al primer jugador de la izquierda.</p>
      <div className="fixtures">
        {MATCHUPS.map(({ title, lineup }, i) => {
          const pair = (start: number) => {
            const players = lineup.slice(start, start + 2).map((id) => ROSTER[id]);
            return (
              <span className="duo">
                <span className="duo-portraits">
                  {players.map((p) => (
                    <img key={p.id} src={portraits[p.id]} alt="" />
                  ))}
                </span>
                <span className="duo-names">{players.map((p) => p.name.split(' ')[1]).join(' / ')}</span>
                <span className="duo-grade">
                  Media <b>{Math.round((players[0].rating + players[1].rating) / 2)}</b>
                </span>
              </span>
            );
          };
          const active = lineup.every((id, j) => id === current[j]);
          return (
            <button
              key={title}
              data-first={i === 0 ? '' : undefined}
              className="fixture"
              aria-pressed={active}
              onClick={() => {
                state().setOptions({ lineup });
                done();
              }}
            >
              <span className="fixture-head">
                {title}
                <Icon name={active ? 'check' : 'arrow'} />
              </span>
              <span className="fixture-body">
                {pair(0)}
                <i>VS</i>
                {pair(2)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Ranking() {
  return (
    <div className="ranking" tabIndex={0} aria-label="Clasificación de personajes">
      <table>
        <caption>{RANKING.length} personajes · Ordenados por media de juego</caption>
        <thead>
          <tr>
            <th>Pos.</th>
            <th>Personaje</th>
            <th>País</th>
            <th>Potencia</th>
            <th>Velocidad</th>
            <th>Control</th>
            <th>Media</th>
          </tr>
        </thead>
        <tbody>
          {RANKING.map((p) => {
            const rank = RANKING.findIndex((a) => a.rating === p.rating) + 1;
            return (
              <tr key={p.id}>
                <td>
                  <span className={rank <= 3 ? 'podium' : ''}>{rank}</span>
                </td>
                <td>
                  <img src={portraits[p.id]} alt="" />
                  {p.name}
                </td>
                <td>{p.nationality}</td>
                <td>{p.power}</td>
                <td>{p.speed}</td>
                <td>{p.control}</td>
                <td>
                  <b>{p.rating}</b>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
function Card({ id, label, chosen, click }: { id: string; label: string; chosen?: boolean; click: () => void }) {
  const p = ROSTER[id];
  return (
    <button
      className={'athlete-card' + (chosen ? ' selected' : '')}
      onClick={click}
      aria-label={label + ' · ' + p.name + ' · media ' + p.rating}
      style={{ '--kit': p.shirt } as React.CSSProperties}
    >
      <span className="avatar">
        <img alt="" src={portraits[id]} />
      </span>
      <span className="card-label">
        <small>{label}</small>
        <b>{p.name}</b>
      </span>
      <span className="rating">{p.rating}</span>
    </button>
  );
}

/** Number of connected gamepads, refreshed while the menu is open. */
function usePadCount() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const read = () => {
      try {
        setCount(Array.from(navigator.getGamepads?.() ?? []).filter((p) => p && p.connected !== false).length);
      } catch {
        setCount(0);
      }
    };
    read();
    const timer = setInterval(read, 800);
    return () => clearInterval(timer);
  }, []);
  return count;
}

/** Who plays and with which device: alone, cooperative, or rivals with a split screen. */
function PlayersPick() {
  const o = useMatch((s) => s.options),
    set = state().setOptions;
  const pads = usePadCount();
  const humans = MODE_HUMANS[o.mode];
  return (
    <section className="pick players-pick">
      <h3>Jugadores</h3>
      <div role="group" aria-label="Jugadores">
        {(Object.keys(MODE_NAME) as PlayMode[]).map((m) => (
          <button key={m} aria-pressed={o.mode === m} onClick={() => set({ mode: m })}>
            {MODE_NAME[m]}
          </button>
        ))}
      </div>
      <p className="mode-hint">{MODE_HINT[o.mode]}</p>
      {humans.length > 1 && (
        <div className="seats">
          {humans.map((id, i) => {
            const dev = o.devices[i];
            const clash = o.devices.slice(0, humans.length).filter((d) => d === dev).length > 1;
            const pad = dev.startsWith('pad');
            return (
              <button
                key={id}
                className={'seat' + (clash ? ' clash' : '')}
                style={{ '--seat': SEAT_COLOR[i] } as React.CSSProperties}
                title="Cambiar mando o teclado"
                onClick={() => {
                  const next = [...o.devices];
                  next[i] = DEVICES[(DEVICES.indexOf(dev) + 1) % DEVICES.length];
                  set({ devices: next });
                }}
              >
                <b>{SEAT_TAG[i]}</b>
                <span>{DEVICE_NAME[dev]}</span>
                <small>
                  {clash
                    ? 'Repetido: elige otro'
                    : pad
                      ? pads > Number(dev.slice(3))
                        ? 'Conectado'
                        : 'Conecta y pulsa un botón'
                      : KEY_LABEL[dev as 'kb1' | 'kb2'].move + ' · ' + KEY_LABEL[dev as 'kb1' | 'kb2'].hit}
                </small>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function Play({ settings }: { settings: () => void }) {
  const o = useMatch((s) => s.options),
    set = state().setOptions;
  const [slot, setSlot] = useState(0),
    [choosing, open] = useState(false),
    [preview, show] = useState('');
  const [page, setPage] = useState(0);
  const perPage = 12;
  const total = Math.ceil(sorted.length / perPage);
  const which = (id: string) => Math.floor(sorted.findIndex((p) => p.id === id) / perPage);
  function switchPage(d: number) {
    const next = (page + total + d) % total;
    setPage(next);
    show(sorted[next * perPage].id);
  }
  const shown = choosing && preview ? preview : o.lineup[slot];
  function setPlayer(id: string) {
    set({ lineup: assignPlayer(o.lineup, slot, id) });
    show('');
    open(false);
  }
  function cycle(d: number) {
    const j = sorted.findIndex((p) => p.id === shown),
      candidate = sorted[(j + d + sorted.length) % sorted.length].id;
    if (choosing) {
      show(candidate);
      setPage(which(candidate));
    } else setPlayer(candidate);
  }
  function shuffle() {
    const pool = RANKING.map((p) => p.id);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    set({ lineup: pool.slice(0, 4) as Lineup });
    setSlot(0);
  }
  const avg = (i: number) => Math.round((ROSTER[o.lineup[i]].rating + ROSTER[o.lineup[i + 1]].rating) / 2);
  return (
    <main className="play-grid">
      <ShotPreview player={ROSTER[shown]} role={roles[slot]} change={cycle} />
      {choosing ? (
        <section className="setup select-pane" data-modal>
          <div className="pane-heading">
            <div>
              <small>
                {roles[slot]} · {sorted.length} jugadores
              </small>
              <h1>Elige jugador</h1>
            </div>
            <div className="roster-pages">
              <button data-page="-1" aria-label="Página anterior" onClick={() => switchPage(-1)}>
                <Icon name="prev" />
              </button>
              <b>
                {page + 1} / {total}
              </b>
              <button data-page="1" aria-label="Página siguiente" onClick={() => switchPage(1)}>
                <Icon name="next" />
              </button>
            </div>
            <button
              data-back
              aria-label="Cancelar selección"
              onClick={() => {
                open(false);
                show('');
              }}
            >
              <Icon name="close" />
            </button>
          </div>
          <div className="choices">
            {sorted.slice(page * perPage, (page + 1) * perPage).map((p) => {
              const inUse = o.lineup.indexOf(p.id);
              return (
                <div key={p.id} onMouseEnter={() => show(p.id)} onFocus={() => show(p.id)}>
                  <Card
                    id={p.id}
                    label={inUse < 0 ? p.nationality : roleOf(o.mode, inUse)}
                    chosen={shown === p.id}
                    click={() => setPlayer(p.id)}
                  />
                </div>
              );
            })}
          </div>
          <p>
            Usa las flechas de página o {buttonLabel(4, isPs())} y {buttonLabel(5, isPs())} para ver más jugadores.
            Elige a alguien de la pista para intercambiar lugares.
          </p>
        </section>
      ) : (
        <section className="setup">
          <div className="pane-heading">
            <h1>Partido rápido</h1>
            <button className="mix" onClick={shuffle} title="Cambiar las dos parejas">
              <Icon name="mix" />
              Al azar
            </button>
          </div>
          <div className="teams">
            {[0, 2].map((i) => (
              <section key={i} className={'team team-' + i}>
                <h3>
                  {o.mode === 'solo' || o.mode === 'coop' ? (i ? 'Rivales' : 'Tu equipo') : i ? 'Equipo 2' : 'Equipo 1'}
                  <span>Media {avg(i)}</span>
                </h3>
                <div>
                  {[i, i + 1].map((k) => (
                    <Card
                      key={k}
                      id={o.lineup[k]}
                      label={roleOf(o.mode, k)}
                      chosen={k === slot}
                      click={() => {
                        setSlot(k);
                        setPage(which(o.lineup[k]));
                        show(o.lineup[k]);
                        open(true);
                      }}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
          <PlayersPick />
          <Options label="Formato" values={formats} value={o.format} onChange={(format) => set({ format })} />
          <Options
            label={o.mode === 'solo' || o.mode === 'coop' ? 'Nivel rival' : 'Nivel de la CPU'}
            values={levels}
            value={o.difficulty}
            onChange={(difficulty) => set({ difficulty })}
          />
          <button className="extra" onClick={settings}>
            <Icon name="settings" />
            <span>
              {o.golden ? 'Punto de oro' : 'Ventaja'} · {o.autoAim ? 'Mira automática' : 'Mira manual'} ·{' '}
              {Math.round(100 * RALLY_RATE)} %
            </span>
            <Icon name="next" />
          </button>
          <button className="go" data-first data-start onClick={() => startWithGuide(() => startMatch())}>
            <Icon name="play" />
            Empezar partido
            <Icon name="arrow" />
          </button>
        </section>
      )}
    </main>
  );
}
function Lobby() {
  const [page, set] = useState<Page>(
    useOnline.getState().status !== 'idle' ? 'online' : state().storyMatch ? 'story' : state().cupMatch ? 'cup' : 'play',
  );
  const connected = useMatch((s) => s.connected);
  const go = (dest: Page) => {
    useMatch.setState({ binding: null });
    set(dest);
  };
  return (
    <div className="lobby" data-lobby>
      <Tutorial />
      <header>
        <Brand />
        <nav>
          {pages.map(([k, label, name]) => (
            <button key={k} aria-pressed={k === page} onClick={() => go(k)}>
              <Icon name={name} />
              {label}
            </button>
          ))}
        </nav>
        <div className="devices">
          <button
            className={'pad-status' + (connected ? ' live' : '')}
            onClick={() => go('controls')}
            title={connected || 'Configurar mando'}
          >
            <Icon name="pad" />
            <span>{connected ? 'Conectado' : 'Mando'}</span>
          </button>
          <VolumeButton />
        </div>
      </header>
      {page === 'play' ? (
        <Play settings={() => go('settings')} />
      ) : page === 'story' ? (
        <StoryPage play={startStoryMatch} />
      ) : page === 'online' ? (
        <OnlinePage />
      ) : (
        <main className="secondary">
          <div className="pane-heading">
            <h1>{pages.find((a) => a[0] === page)?.[1]}</h1>
            <button data-back className="mix" onClick={() => go('play')}>
              <Icon name="prev" />
              Volver
            </button>
          </div>
          {page === 'cup' ? (
            <Circuit play={() => startMatch(true)} change={() => go('play')} />
          ) : page === 'matches' ? (
            <Matchups done={() => go('play')} />
          ) : page === 'settings' ? (
            <Settings />
          ) : page === 'ranking' ? (
            <Ranking />
          ) : (
            <Controls />
          )}
          {page === 'settings' && (
            <footer>
              <button
                className="line-action"
                onClick={() =>
                  state().setOptions({
                    ...DEFAULT_MATCH_OPTIONS,
                    lineup: state().options.lineup,
                    pad: state().options.pad,
                  })
                }
              >
                Restaurar ajustes
              </button>
              <button className="go" data-first onClick={() => go('play')}>
                Listo
                <Icon name="check" />
              </button>
            </footer>
          )}
        </main>
      )}
    </div>
  );
}

function CourtHud() {
  const hud = useMatch((s) => s.hud),
    o = useMatch((s) => s.options),
    pad = useMatch((s) => s.activePad),
    feed = useMatch((s) => s.feed);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setBlocked(!stadium.unlocked()), 900);
    return () => clearInterval(timer);
  }, []);
  const ev = feed[feed.length - 1],
    r = hud?.ring,
    ps = isPs();
  const engine = state().engine,
    queued = engine?.shotQueued,
    last = engine?.lastStroke;
  const history = engine?.stats.recent ?? [];
  const previous = engine && engine.stats.count > 1 ? history[history.length - 2] : undefined;
  const change = last && previous ? last.speed - previous.speed : null;
  const stamp = last && engine && engine.time - last.time < 2.4 ? last : null;
  const humans = engine?.humanIds ?? ['A0'];
  const multi = humans.length > 1;
  const online = isOnlineMatch() ? useOnline.getState().config : null;
  // Seats played on this computer: online, only your own.
  const localIds: string[] = online ? mySeats() : humans;
  const split = !!engine && viewTeams(engine).length > 1;
  const order = ['A0', 'A1', 'B0', 'B1'].filter((id) => humans.includes(id));
  const owner = hud?.ringOwner ?? hud?.queuedId ?? null;
  const seat = owner ? order.indexOf(owner) : -1;
  const device =
    owner && localIds.length > 1 && localIds.includes(owner) ? o.devices[localIds.indexOf(owner)] : null;
  const key = (a: Action) =>
    multi && device
      ? device === 'kb1' || device === 'kb2'
        ? KEY_LABEL[device][a].split(' / ')[0]
        : buttonLabel(o.pad[a], ps)
      : pad
        ? buttonLabel(o.pad[a], ps)
        : a === 'hit'
          ? 'Espacio'
          : KEY[a];
  const label = (i: number) => [i, i + 1].map((j) => engine?.players[j].athlete.name.split(' ')[1]).join(' / ');
  const tags = (team: string) =>
    order
      .map((id, n) => (id[0] === team ? n : -1))
      .filter((n) => n >= 0)
      .map((n) => (
        <em key={n} className="seat-chip" style={{ background: SEAT_COLOR[n] }}>
          {SEAT_TAG[n]}
        </em>
      ));
  const receiver = engine?.players.find((p) => p.id === hud?.receiverId);
  const cup = state().cupMatch ? useCareer.getState().progress.cup : null;
  const story = state().storyMatch ? useStory.getState().data : null;
  return (
    <>
      {online && <OnlineHud />}
      {localIds.length <= 1 && (o.touch === 'show' || (o.touch === 'auto' && navigator.maxTouchPoints > 0)) && (
        <TouchControls serve={r?.shot === 'serve'} />
      )}
      {hud && (
        <div className={'scoreboard' + (split ? ' split' : '')} aria-label="Marcador">
          <div className="score-head">
            <span>
              {online
                ? 'Online · ' + formats[online.formatName] + ' · CPU ' + levels[online.difficulty].toLowerCase()
                : story
                ? 'Trayectoria · ' + (useStory.getState().data?.cup?.labels[(useStory.getState().data?.cup?.rounds.length ?? 1) - 1] ?? '')
                : cup
                  ? 'Copa · ' + levels[cup.difficulty]
                  : formats[o.format] + ' · ' + levels[o.difficulty]}
            </span>
            <b>S</b>
            <b>J</b>
            <b>Pts</b>
          </div>
          {[true, false].map((you) => (
            <div className={'score-row ' + (you ? 'own' : '')} key={String(you)}>
              <span>
                {multi && tags(you ? 'A' : 'B')}
                {label(you ? 0 : 2)}
                {hud.serverIsYou === you && <i title="Saque" />}
              </span>
              <b>{you ? hud.setsYou : hud.setsThem}</b>
              <b>{you ? hud.gamesYou : hud.gamesThem}</b>
              <b>{you ? hud.pointsYou : hud.pointsThem}</b>
            </div>
          ))}
          {stamp && (
            <div className={'last-shot ' + (stamp.team === 'A' ? 'mine' : 'theirs')}>
              <span>{stamp.label}</span>
              {change !== null && change !== 0 && (
                <small title="Cambio con respecto al golpe anterior">
                  {change > 0 ? '+' : ''}
                  {change}
                </small>
              )}
              <i style={{ width: Math.min(100, stamp.speed / 1.35) + '%' }} />
              <b>{stamp.speed} km/h</b>
            </div>
          )}
        </div>
      )}
      <div className="match-help">
        <VolumeButton />
        <button
          aria-label="Cambiar cámara"
          title={o.wide ? 'Acercar' : 'Panorámica'}
          onClick={() => state().setOptions({ wide: !o.wide })}
        >
          <Icon name="camera" />
          <kbd>{key('camera')}</kbd>
        </button>
        <button aria-label="Pausa" onClick={() => state().setScreen('paused')}>
          <Icon name="pause" />
          <kbd>{pad ? buttonLabel(9, ps) : 'Esc'}</kbd>
        </button>
      </div>
      {blocked && o.volume > 0 && (
        <button
          className="unlock"
          onClick={() => {
            stadium.unlock();
            setBlocked(false);
          }}
        >
          Haz clic para activar el sonido
        </button>
      )}
      <div className="feed" aria-live="polite">
        {ev && ev.kind === 'shot' && ev.timing && stamp?.byUser && (
          <div className={'feed-item shot result ' + ev.timing} key={stamp.time}>
            <b>{timingText(ev.timing)}</b>
            <span>
              {stamp.label} · {stamp.speed} km/h
            </span>
          </div>
        )}
        {ev &&
          !ev.timing &&
          !r &&
          !hud?.partnerReceiving &&
          (!stamp || engine!.lastPointAt >= stamp.time || ev.kind !== 'point') && (
            <div className={'feed-item ' + ev.kind} key={engine?.contacts + '-' + ev.text}>
              {ev.text}
            </div>
          )}
      </div>
      {o.guide === 'full' && (r || queued || hud?.partnerReceiving) && (
        <div
          className={
            'timing' +
            (r?.perfect ? ' ready' : r?.ready ? ' decent' : '') +
            (split ? ' side-' + ((owner ?? hud?.receiverId ?? 'A')[0] === 'A' ? 'a' : 'b') : '')
          }
        >
          {multi && seat >= 0 && (
            <em className="seat-chip big" style={{ background: SEAT_COLOR[seat] }}>
              {SEAT_TAG[seat]}
            </em>
          )}
          {r?.attack && (
            <div className={'attack-prompt' + (r.perfect ? ' fire' : '')}>
              <svg viewBox="0 0 16 20" aria-hidden="true">
                <path d="M9.5 0 1 11h5L5 20l10-12H9Z" fill="currentColor" />
              </svg>
              <b>{r.attack === 'high' ? 'Pelota alta' : 'En subida'}</b>
              <kbd>{key('power')}</kbd>Potente
            </div>
          )}
          <strong className="timing-label">
            {queued
              ? engine?.powerQueued
                ? 'Potente preparado'
                : 'Golpe preparado'
              : !r
                ? 'Va ' + (receiver ?? engine?.players[1])?.athlete.name.split(' ')[0]
                : r.pickup
                  ? r.ready
                    ? '¡Ahora! · Bueno'
                    : '¡Ahora! · Forzado'
                  : r.perfect
                    ? '¡Ahora! · Perfecto'
                    : r.waitingForBounce
                      ? 'Espera el bote'
                      : r.ready
                        ? 'Bueno'
                        : r.shot === 'serve'
                          ? 'Tu saque · Espera el verde'
                          : r.gap > 1.4
                            ? 'Ve al aro azul'
                            : 'Espera el verde'}
          </strong>
          {r && (
            <>
              <div>
                <kbd>{key('hit')}</kbd>
                {r.shot === 'serve' ? 'Sacar' : 'Golpear'}
              </div>
              {r.shot !== 'serve' && (
                <>
                  <div>
                    <kbd>{key('chiquita')}</kbd>Chiquita
                  </div>
                  <div>
                    <kbd>{key('lob')}</kbd>Globo
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}
      {o.guide === 'full' && r?.shot === 'serve' && engine?.match.pointIndex === 0 && (
        <div className="guide-key">
          <span>
            <i />
            Bote
          </span>
          <span>
            <i />
            Bueno
          </span>
          <span>
            <i />
            Perfecto
          </span>
        </div>
      )}
    </>
  );
}

function BreakScreen({ over }: { over: boolean }) {
  const [tab, set] = useState<'main' | 'settings' | 'controls' | 'history'>('main');
  const engine = useMatch((s) => s.engine)!,
    win = useMatch((s) => s.winnerIsYou);
  const cup = state().cupMatch;
  const story = state().storyMatch;
  const versus = engine.versus;
  const winnerTeam = engine.match.score.winner;
  const score = engine.match.score;
  const { recent, personalContacts, personalBest, perfect, average, longest, peak } = engine.stats;
  const resume = () => state().setScreen('playing');
  const online = isOnlineMatch();
  return (
    <div className="overlay">
      {tab === 'main' ? (
        <section className="break" data-modal role="dialog">
          <Brand />
          <h1>
            {over
              ? versus && winnerTeam
                ? '¡Gana ' + (engine.teamNames?.[winnerTeam] ?? 'Equipo ' + winnerTeam) + '!'
                : win
                  ? '¡Victoria!'
                  : 'Fin del partido'
              : 'Pausa'}
          </h1>
          <p>
            {over
              ? (versus ? 'Equipo 1 – Equipo 2' : win ? 'Ganó tu equipo' : 'Ganaron los rivales') +
                ' · ' +
                score.sets.map((s) => s.games.A + ' – ' + s.games.B).join('  /  ')
              : 'Juegos ' +
                score.games.A +
                ' – ' +
                score.games.B +
                ' · Sets ' +
                score.setsWon.A +
                ' – ' +
                score.setsWon.B}
          </p>
          {recent.length > 0 && (
            <div className="match-stats">
              <div className="rally-title">
                <strong>Tu partido</strong>
                <span>Récord en pista · {peak} km/h</span>
              </div>
              <div className="rally-numbers">
                <div>
                  <b>{personalContacts ? average : '–'}</b>Media<small>km/h</small>
                </div>
                <div>
                  <b>{personalBest || '–'}</b>Máxima<small>km/h</small>
                </div>
                <div>
                  <b>
                    {perfect}
                    <em>/{personalContacts}</em>
                  </b>
                  Perfectos<small>golpes</small>
                </div>
                <div>
                  <b>{longest}</b>Mejor rally<small>golpes</small>
                </div>
              </div>
              <div className="rally-plot" aria-label="Últimas velocidades de salida en kilómetros por hora">
                {recent.map((shot, i) => (
                  <div
                    key={i}
                    className={shot.team === 'A' ? 'us' : 'them'}
                    title={shot.label + ' · ' + shot.speed + ' km/h'}
                  >
                    {shot.speed}
                    <i style={{ height: Math.round((shot.speed / peak) * 28) + 'px' }} />
                  </div>
                ))}
              </div>
              <div className="rally-legend">
                <span>Tu equipo</span>
                <span>Rivales</span>
                <small>Últimos golpes · km/h</small>
              </div>
            </div>
          )}
          {online && !over && <p className="online-pause">El partido está detenido para todos mientras estés en pausa.</p>}
          <button
            data-first
            data-back={over && (cup || story || online) ? '' : undefined}
            className="go"
            onClick={() => (over ? (online ? backToRoom() : cup || story ? menu() : startMatch()) : resume())}
          >
            <Icon name="play" />
            {over
              ? online
                ? 'Volver a la sala'
                : story
                  ? 'Continuar trayectoria'
                  : cup
                    ? 'Ver torneo'
                    : 'Revancha'
              : 'Seguir jugando'}
          </button>
          {engine.book.points.length > 0 && <button onClick={() => set('history')}>Puntos y repeticiones</button>}
          {!over && (
            <>
              <button onClick={() => set('settings')}>Ajustes</button>
              <button onClick={() => set('controls')}>Controles</button>
            </>
          )}
          {online && !over && <button onClick={quitMatch}>Abandonar el partido</button>}
          {!((cup || story || online) && over) && !online && (
            <button
              data-back={over ? '' : undefined}
              onClick={() => {
                if (over) useMatch.setState({ cupMatch: false, storyMatch: false });
                menu();
              }}
            >
              {over ? 'Volver al menú' : cup || story ? 'Salir sin avanzar' : 'Terminar partido'}
            </button>
          )}
        </section>
      ) : (
        <section className="secondary" data-modal role="dialog">
          <div className="pane-heading">
            <h1>{tab === 'history' ? 'Puntos y repeticiones' : tab === 'settings' ? 'Ajustes' : 'Controles'}</h1>
            <button
              data-back
              className="mix"
              onClick={() => {
                useMatch.setState({ binding: null });
                set('main');
              }}
            >
              Volver
            </button>
          </div>
          {tab === 'history' ? (
            <PointReplay points={engine.book.points} />
          ) : tab === 'settings' ? (
            <Settings paused />
          ) : (
            <Controls />
          )}
        </section>
      )}
    </div>
  );
}
export function MatchUi() {
  const screen = useMatch((s) => s.screen);
  useController();
  useAudio();
  return screen === 'menu' ? <Lobby /> : screen === 'playing' ? <CourtHud /> : <BreakScreen over={screen === 'over'} />;
}
