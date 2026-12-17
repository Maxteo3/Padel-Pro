import { useState } from 'react';
import {
  useOnline,
  hostRoom,
  joinRoom,
  leaveRoom,
  setName,
  takeSeat,
  setRoomOptions,
  shuffleLineup,
  startOnline,
  startProblem,
  SEAT_IDS,
  type SeatId,
} from '../../net/online';
import { useMatchStore, type MenuDifficulty, type MenuFormat } from '../../stores/matchStore';
import { ROSTER, RANKING, type Lineup } from '../../game/players/roster';
import { DEVICE_NAME, SEAT_COLOR, SEAT_TAG } from '../../game/input/localPlayers';
import { portraits } from './portraits';
import { Icon } from './icons';

const FORMATS: Record<MenuFormat, string> = { corto: '3 juegos', set: '1 set', tres: 'Mejor de 3' };
const LEVELS: Record<MenuDifficulty, string> = { locker: 'Fácil', herausfordernd: 'Avanzado', gnadenlos: 'Élite' };

export function OnlinePage() {
  const status = useOnline((s) => s.status);
  return <main className="secondary online">{status === 'room' ? <RoomView /> : <Entrance />}</main>;
}

function Entrance() {
  const { status, name, error, notice } = useOnline();
  const [code, setCode] = useState('');
  const busy = status === 'opening' || status === 'joining';
  return (
    <>
      <div className="pane-heading">
        <h1>Jugar online</h1>
      </div>
      <p className="online-intro">
        Juega con amigos en otros ordenadores: una persona abre una sala y las demás entran con su código. Hasta 4
        personas; los puestos que nadie ocupe los juega la CPU.
      </p>
      {(error || notice) && <p className={'online-msg' + (error ? ' bad' : '')}>{error ?? notice}</p>}
      <div className="online-entrance">
        <label className="online-name">
          Tu nombre
          <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder="Tu nombre" />
        </label>
        <section>
          <h2>Crear una sala</h2>
          <p>Te damos un código para compartir. Tú eliges jugadores, formato y nivel de la CPU.</p>
          <button className="go" disabled={busy} onClick={() => hostRoom()}>
            {status === 'opening' ? 'Abriendo sala…' : 'Crear sala'} <Icon name="next" />
          </button>
        </section>
        <section>
          <h2>Unirse a una sala</h2>
          <p>Escribe el código de 5 letras que te pasaron.</p>
          <form
            className="join"
            onSubmit={(e) => {
              e.preventDefault();
              joinRoom(code);
            }}
          >
            <input
              className="code-input"
              value={code}
              maxLength={5}
              placeholder="ABCDE"
              autoCapitalize="characters"
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
            <button className="go" disabled={busy || code.trim().length !== 5}>
              {status === 'joining' ? 'Conectando…' : 'Entrar'} <Icon name="next" />
            </button>
          </form>
        </section>
      </div>
      {busy && (
        <button className="mix online-cancel" onClick={() => leaveRoom()}>
          <Icon name="close" /> Cancelar
        </button>
      )}
      <p className="online-note">
        Necesitáis internet y el mismo archivo del juego. La partida va directa entre vuestros navegadores; un servicio
        público gratuito (PeerJS) solo os ayuda a encontraros. Si una red muy cerrada lo bloquea, prueba con otra
        conexión.
      </p>
    </>
  );
}

function RoomView() {
  const { room, role, code, me, notice } = useOnline();
  const devices = useMatchStore((s) => s.options.devices);
  const [copied, setCopied] = useState(false);
  if (!room) return null;
  const host = role === 'host';
  const nameOf = (id: string | null) => room.people.find((p) => p.id === id)?.name ?? '';
  const humans = SEAT_IDS.filter((s) => room.seats[s]);
  const mine = SEAT_IDS.filter((s) => room.seats[s] === me);
  const problem = startProblem(room);
  const copy = () => {
    navigator.clipboard?.writeText(code).then(
      () => setCopied(true),
      () => setCopied(false),
    );
    setTimeout(() => setCopied(false), 1500);
  };
  const cycle = (slot: number, d: number) => {
    const ids = RANKING.map((p) => p.id);
    let i = ids.indexOf(room.lineup[slot]);
    for (let n = 0; n < ids.length; n++) {
      i = (i + d + ids.length) % ids.length;
      if (!room.lineup.includes(ids[i])) break;
    }
    const lineup = [...room.lineup] as Lineup;
    lineup[slot] = ids[i];
    setRoomOptions({ lineup });
  };
  return (
    <>
      <div className="pane-heading">
        <h1>Sala online</h1>
        <button className="mix" onClick={() => leaveRoom()}>
          <Icon name="close" /> {host ? 'Cerrar sala' : 'Salir de la sala'}
        </button>
      </div>
      {notice && <p className="online-msg">{notice}</p>}
      <div className="room-code">
        <span>Código de la sala</span>
        <b>{code}</b>
        <button className="mix" onClick={copy}>
          <Icon name={copied ? 'check' : 'edit'} /> {copied ? 'Copiado' : 'Copiar'}
        </button>
        <small>{host ? 'Pásaselo a tus amigos para que entren.' : 'Estás dentro. El anfitrión empieza el partido.'}</small>
      </div>
      <div className="room-grid">
        <section className="room-people">
          <h2>Personas ({room.people.length}/4)</h2>
          <ul>
            {room.people.map((p) => (
              <li key={p.id}>
                <b>
                  {p.name}
                  {p.id === me && ' (tú)'}
                </b>
                <span>{p.host ? 'Anfitrión' : p.ping === null ? '…' : p.ping + ' ms'}</span>
              </li>
            ))}
          </ul>
          <h2>Tus controles</h2>
          {mine.length === 0 ? (
            <p className="dim">Elige un puesto en la pista.</p>
          ) : mine.length === 1 ? (
            <p>Teclado (WASD o flechas, Espacio golpe), ratón, mando o pantalla táctil.</p>
          ) : (
            <ul className="room-devices">
              {mine.map((s, i) => (
                <li key={s}>
                  {s[0] === 'A' ? 'Equipo 1' : 'Equipo 2'}: <b>{DEVICE_NAME[devices[i]]}</b>
                </li>
              ))}
            </ul>
          )}
          {mine.length > 1 && <p className="dim">Puedes cambiarlos en Jugar → Jugadores.</p>}
        </section>
        <section className="room-court">
          {(['A', 'B'] as const).map((team) => (
            <div key={team} className="room-team">
              <h2>{team === 'A' ? 'Equipo 1' : 'Equipo 2'}</h2>
              {SEAT_IDS.filter((s) => s[0] === team).map((seat) => {
                const slot = SEAT_IDS.indexOf(seat);
                const athlete = ROSTER[room.lineup[slot]];
                const owner = room.seats[seat];
                const n = humans.indexOf(seat);
                return (
                  <div key={seat} className={'room-seat' + (owner === me ? ' mine' : '')} style={n >= 0 ? { borderColor: SEAT_COLOR[n] } : undefined}>
                    <img src={portraits[athlete.id]} alt="" />
                    <div>
                      <span className="who">
                        {n >= 0 && (
                          <em className="seat-chip" style={{ background: SEAT_COLOR[n] }}>
                            {SEAT_TAG[n]}
                          </em>
                        )}
                        {owner ? nameOf(owner) : 'CPU'}
                      </span>
                      <b>
                        {host && (
                          <button aria-label="Jugador anterior" onClick={() => cycle(slot, -1)}>
                            <Icon name="prev" />
                          </button>
                        )}
                        {athlete.name}
                        {host && (
                          <button aria-label="Jugador siguiente" onClick={() => cycle(slot, 1)}>
                            <Icon name="next" />
                          </button>
                        )}
                      </b>
                      <small>Media {athlete.rating}</small>
                    </div>
                    <SeatButton seat={seat} owner={owner} host={host} me={me} />
                  </div>
                );
              })}
            </div>
          ))}
        </section>
      </div>
      <div className="room-settings">
        <div>
          <h3>Formato</h3>
          <div className="seg">
            {(Object.keys(FORMATS) as MenuFormat[]).map((f) => (
              <button key={f} disabled={!host} aria-pressed={room.format === f} onClick={() => setRoomOptions({ format: f })}>
                {FORMATS[f]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <h3>Nivel de la CPU</h3>
          <div className="seg">
            {(Object.keys(LEVELS) as MenuDifficulty[]).map((l) => (
              <button key={l} disabled={!host} aria-pressed={room.difficulty === l} onClick={() => setRoomOptions({ difficulty: l })}>
                {LEVELS[l]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <h3>Reglas</h3>
          <div className="seg">
            <button disabled={!host} aria-pressed={room.golden} onClick={() => setRoomOptions({ golden: !room.golden })}>
              Punto de oro
            </button>
            {host && (
              <button onClick={shuffleLineup}>
                <Icon name="mix" /> Jugadores al azar
              </button>
            )}
          </div>
        </div>
      </div>
      <footer className="room-start">
        <span className={problem ? 'dim' : 'ok'}>
          {host ? (problem ?? '¡Todo listo!') : 'Esperando a que el anfitrión empiece el partido…'}
        </span>
        {host && (
          <button className="go" disabled={!!problem} onClick={startOnline}>
            <Icon name="play" /> Empezar partido
          </button>
        )}
      </footer>
    </>
  );
}

function SeatButton({ seat, owner, host, me }: { seat: SeatId; owner: string | null; host: boolean; me: string }) {
  if (owner === me)
    return (
      <button className="mix small" onClick={() => takeSeat(seat)}>
        Dejar
      </button>
    );
  if (!owner)
    return (
      <button className="mix small take" onClick={() => takeSeat(seat)}>
        Ocupar
      </button>
    );
  if (host)
    return (
      <button className="mix small" onClick={() => takeSeat(seat)} title="Pasar este puesto a la CPU">
        Liberar
      </button>
    );
  return <span className="taken">Ocupado</span>;
}

/** Messages over the court during an online match. */
export function OnlineHud() {
  const waiting = useOnline((s) => s.waiting);
  const desync = useOnline((s) => s.desync);
  const config = useOnline((s) => s.config);
  if (!config) return null;
  return (
    <>
      {waiting && (
        <div className="online-wait" role="status">
          <i className="spinner" /> Esperando a {waiting}…
        </div>
      )}
      {desync && (
        <div className="online-desync" role="alert">
          Los ordenadores ya no ven el mismo partido (desincronización). Usad el mismo navegador y la misma versión del
          juego, y volved a empezar.
        </div>
      )}
    </>
  );
}
