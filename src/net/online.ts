import Peer, { type DataConnection } from 'peerjs';
import { create } from 'zustand';
import { MatchEngine, MENU_DIFFICULTY, type HumanInput } from '../game/match/MatchEngine';
import { DEFAULT_FORMAT, SHORT_FORMAT, type MatchFormat, type Team } from '../game/rules/scoring';
import { ROSTER, RANKING, isLineup, type Lineup } from '../game/players/roster';
import { stadium } from '../game/audio/stadium';
import { useMatchStore, type MenuDifficulty, type MenuFormat } from '../stores/matchStore';
import { Lockstep, type TickMsg } from './lockstep';

/**
 * Online rooms. One person opens a room and gets a five-letter code; up to three more join with it.
 * Computers talk directly over WebRTC (PeerJS finds them with its free public broker). The host
 * decides the seats and the match settings, and relays the inputs during the match (see lockstep).
 */

export type SeatId = 'A0' | 'A1' | 'B0' | 'B1';
export const SEAT_IDS: SeatId[] = ['A0', 'A1', 'B0', 'B1'];
/** Changes when the match rules or the engine change: computers on different builds cannot play. */
const VERSION = 'tour9-online-1';
const PREFIX = 'padel-pro-tour-sala-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const NAME_KEY = 'padel-pro-online-name';
const TIMEOUT = 10000;

export interface Person {
  id: string;
  name: string;
  host?: boolean;
  /** Round trip to the host, in milliseconds. */
  ping: number | null;
}

export interface Room {
  people: Person[];
  seats: Record<SeatId, string | null>;
  lineup: Lineup;
  format: MenuFormat;
  golden: boolean;
  difficulty: MenuDifficulty;
}

export interface StartConfig {
  lineup: Lineup;
  format: MatchFormat;
  formatName: MenuFormat;
  difficulty: MenuDifficulty;
  firstServer: Team;
  seed: number;
  humans: string[];
  seats: Record<SeatId, string | null>;
  names: Record<string, string>;
  delay: number;
}

type LobbyMsg =
  | { t: 'hello'; name: string; version: string }
  | { t: 'welcome'; you: string }
  | { t: 'refuse'; reason: string }
  | { t: 'room'; room: Room }
  | { t: 'seat'; seat: SeatId }
  | { t: 'ping'; ts: number }
  | { t: 'pong'; ts: number }
  | { t: 'start'; config: StartConfig }
  | { t: 'quit' }
  | { t: 'end'; reason: string };
type Msg = LobbyMsg | TickMsg;

interface OnlineState {
  status: 'idle' | 'opening' | 'joining' | 'room' | 'error';
  role: 'host' | 'guest' | null;
  code: string;
  me: string;
  name: string;
  room: Room | null;
  error: string | null;
  notice: string | null;
  /** Settings of the match being played, or null. */
  config: StartConfig | null;
  /** Who the match is waiting for, while it waits. */
  waiting: string | null;
  desync: boolean;
}

export const useOnline = create<OnlineState>(() => ({
  status: 'idle',
  role: null,
  code: '',
  me: '',
  name: loadName(),
  room: null,
  error: null,
  notice: null,
  config: null,
  waiting: null,
  desync: false,
}));

function loadName() {
  try {
    return localStorage.getItem(NAME_KEY) || 'Jugador ' + Math.floor(10 + Math.random() * 90);
  } catch {
    return 'Jugador';
  }
}

// ---- connection state (not React state) ----------------------------------------------------

let peer: Peer | null = null;
/** Host: one connection per guest. Guest: the host, under the key 'host'. */
const links = new Map<string, DataConnection>();
const lastHeard = new Map<string, number>();
let pinger: ReturnType<typeof setInterval> | null = null;
let session: Lockstep | null = null;

const get = useOnline.getState;
const set = useOnline.setState;

export const onlineSession = () => session;
export const isOnlineMatch = () => !!session && !!get().config;

function code() {
  let s = '';
  for (let i = 0; i < 5; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return s;
}

function send(conn: DataConnection | undefined, msg: Msg) {
  if (conn?.open) conn.send(msg);
}
function broadcast(msg: Msg) {
  for (const c of links.values()) send(c, msg);
}

export function setName(name: string) {
  const n = name.slice(0, 16);
  set({ name: n });
  try {
    localStorage.setItem(NAME_KEY, n);
  } catch {
    /* private mode */
  }
}

function freshRoom(me: string): Room {
  const o = useMatchStore.getState().options;
  return {
    people: [{ id: me, name: get().name.trim() || 'Anfitrión', host: true, ping: 0 }],
    seats: { A0: me, A1: null, B0: null, B1: null },
    lineup: o.lineup,
    format: o.format,
    golden: o.golden,
    difficulty: o.difficulty,
  };
}

function shareRoom() {
  const room = get().room;
  if (room) broadcast({ t: 'room', room });
}

function updateRoom(change: (r: Room) => Room) {
  const room = get().room;
  if (!room) return;
  set({ room: change(room) });
  shareRoom();
}

function describeError(type: string) {
  switch (type) {
    case 'peer-unavailable':
      return 'No hay ninguna sala abierta con ese código.';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
      return 'No se pudo conectar con el servidor de salas. Revisa tu conexión a internet.';
    case 'browser-incompatible':
      return 'Este navegador no permite partidas online (WebRTC).';
    default:
      return 'Error de conexión (' + type + ').';
  }
}

// ---- host --------------------------------------------------------------------------------------

export function hostRoom(attempt = 0) {
  leaveRoom(false);
  const c = code();
  set({ status: 'opening', role: 'host', code: c, error: null, notice: null });
  const p = new Peer(PREFIX + c, { debug: 0 });
  peer = p;
  p.on('open', (id) => {
    if (peer !== p) return;
    set({ status: 'room', me: id, room: freshRoom(id) });
    startPinger();
  });
  p.on('connection', (conn) => {
    conn.on('data', (data) => onHostData(conn, data as Msg));
    conn.on('close', () => dropGuest(conn.peer, 'se desconectó'));
    conn.on('error', () => dropGuest(conn.peer, 'perdió la conexión'));
  });
  p.on('error', (err) => {
    if (peer !== p) return;
    const type = (err as { type?: string }).type ?? 'unknown';
    if (type === 'unavailable-id' && attempt < 4) return hostRoom(attempt + 1);
    if (type === 'peer-unavailable') return;
    fail(describeError(type));
  });
  p.on('disconnected', () => {
    // Lost the broker. Guests already connected keep playing; try to get back for new guests.
    if (peer === p && !p.destroyed) setTimeout(() => peer === p && !p.destroyed && p.reconnect(), 1500);
  });
}

function onHostData(conn: DataConnection, msg: Msg) {
  const id = conn.peer;
  lastHeard.set(id, performance.now());
  const room = get().room;
  if (!room) return;
  switch (msg.t) {
    case 'hello': {
      if (msg.version !== VERSION) return refuse(conn, 'Tenéis versiones distintas del juego. Actualizad los dos al mismo archivo.');
      if (get().config) return refuse(conn, 'La partida ya empezó. Espera a que termine.');
      if (room.people.length >= 4 && !room.people.some((p) => p.id === id)) return refuse(conn, 'La sala está llena (4 personas).');
      links.set(id, conn);
      const name = (msg.name || 'Invitado').slice(0, 16);
      send(conn, { t: 'welcome', you: id });
      updateRoom((r) => {
        const seats = { ...r.seats };
        const free = SEAT_IDS.find((s) => !seats[s] && s[0] === 'B') ?? SEAT_IDS.find((s) => !seats[s]);
        if (free && !Object.values(seats).includes(id)) seats[free] = id;
        return { ...r, people: [...r.people.filter((p) => p.id !== id), { id, name, ping: null }], seats };
      });
      break;
    }
    case 'seat':
      takeSeat(msg.seat, id);
      break;
    case 'pong': {
      const ping = Math.round(performance.now() - msg.ts);
      const r = get().room!;
      set({ room: { ...r, people: r.people.map((p) => (p.id === id ? { ...p, ping } : p)) } });
      break;
    }
    case 'quit': {
      const name = room.people.find((p) => p.id === id)?.name ?? 'Un jugador';
      endMatchForAll(name + ' salió del partido.');
      break;
    }
    case 'input':
      session?.receive(msg);
      break;
  }
}

function refuse(conn: DataConnection, reason: string) {
  send(conn, { t: 'refuse', reason });
  setTimeout(() => conn.close(), 400);
}

function dropGuest(id: string, why: string) {
  if (get().role !== 'host' || !links.has(id)) return;
  links.delete(id);
  lastHeard.delete(id);
  const room = get().room;
  const name = room?.people.find((p) => p.id === id)?.name ?? 'Un jugador';
  if (get().config) endMatchForAll(`${name} ${why}.`);
  updateRoom((r) => ({
    ...r,
    people: r.people.filter((p) => p.id !== id),
    seats: Object.fromEntries(SEAT_IDS.map((s) => [s, r.seats[s] === id ? null : r.seats[s]])) as Room['seats'],
  }));
  set({ notice: `${name} ${why}.` });
}

/** Sits a person in a seat, or frees it if they already sit there. The host may free anyone. */
export function takeSeat(seat: SeatId, who = get().me) {
  const { role, room, me } = get();
  if (!room) return;
  if (role === 'guest') return send(links.get('host'), { t: 'seat', seat });
  if (get().config) return;
  updateRoom((r) => {
    const seats = { ...r.seats };
    const owner = seats[seat];
    if (owner === who) seats[seat] = null;
    else if (!owner) seats[seat] = who;
    // The host can free a seat somebody else took.
    else if (who === me) seats[seat] = null;
    return { ...r, seats };
  });
}

/** Host settings of the match: players on court, format, golden point and CPU level. */
export function setRoomOptions(patch: Partial<Pick<Room, 'lineup' | 'format' | 'golden' | 'difficulty'>>) {
  if (get().role !== 'host') return;
  updateRoom((r) => ({ ...r, ...patch }));
}

export function shuffleLineup() {
  const ids = RANKING.map((p) => p.id).sort(() => Math.random() - 0.5);
  const lineup = ids.slice(0, 4) as Lineup;
  if (isLineup(lineup)) setRoomOptions({ lineup });
}

function startPinger() {
  stopPinger();
  pinger = setInterval(() => {
    const now = performance.now();
    if (get().role === 'host') {
      broadcast({ t: 'ping', ts: now });
      for (const [id, at] of lastHeard) if (now - at > TIMEOUT) dropGuest(id, 'dejó de responder');
    } else {
      const at = lastHeard.get('host') ?? now;
      if (now - at > TIMEOUT) lost('El anfitrión dejó de responder.');
    }
  }, 1000);
}
function stopPinger() {
  if (pinger) clearInterval(pinger);
  pinger = null;
}

/** Problems that stop a match from starting, or null. */
export function startProblem(room: Room | null): string | null {
  if (!room) return 'No hay sala.';
  if (room.people.length < 2) return 'Espera a que se una alguien más.';
  const seated = new Set(Object.values(room.seats).filter(Boolean));
  const idle = room.people.find((p) => !seated.has(p.id));
  if (idle) return `${idle.name} todavía no eligió puesto.`;
  return null;
}

export function startOnline() {
  const { role, room } = get();
  if (role !== 'host' || !room || startProblem(room)) return;
  const humans = SEAT_IDS.filter((s) => room.seats[s]);
  const worst = Math.max(0, ...room.people.map((p) => p.ping ?? 150));
  // Inputs must make the round trip within the delay: one tick is 1/60 s.
  const delay = Math.max(4, Math.min(24, Math.ceil((worst / 1000) * 60) + 4));
  const names: Record<string, string> = {};
  for (const p of room.people) names[p.id] = p.name;
  const config: StartConfig = {
    lineup: room.lineup,
    format: {
      ...(room.format === 'corto' ? SHORT_FORMAT : DEFAULT_FORMAT),
      setsToWin: room.format === 'tres' ? 2 : 1,
      goldenPoint: room.golden,
    },
    formatName: room.format,
    difficulty: room.difficulty,
    firstServer: Math.random() < 0.5 ? 'A' : 'B',
    seed: Math.floor(Math.random() * 1e9),
    humans,
    seats: room.seats,
    names,
    delay,
  };
  broadcast({ t: 'start', config });
  launch(config);
}

/** Ends the match on every computer. Host only. */
function endMatchForAll(reason: string) {
  broadcast({ t: 'end', reason });
  stopMatch(reason);
}

// ---- guest -------------------------------------------------------------------------------------

export function joinRoom(raw: string) {
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.length !== 5) return set({ error: 'El código tiene 5 letras o números.' });
  leaveRoom(false);
  set({ status: 'joining', role: 'guest', code: c, error: null, notice: null });
  const p = new Peer({ debug: 0 });
  peer = p;
  p.on('open', (id) => {
    if (peer !== p) return;
    set({ me: id });
    const conn = p.connect(PREFIX + c, { reliable: true, serialization: 'json' });
    links.set('host', conn);
    const timer = setTimeout(() => {
      if (peer === p && get().status === 'joining') fail('No se pudo llegar a la sala. Puede que una red o un cortafuegos lo impida.');
    }, 15000);
    conn.on('open', () => {
      lastHeard.set('host', performance.now());
      send(conn, { t: 'hello', name: get().name.trim() || 'Invitado', version: VERSION });
    });
    conn.on('data', (data) => {
      clearTimeout(timer);
      onGuestData(conn, data as Msg);
    });
    conn.on('close', () => lost('Se cerró la conexión con el anfitrión.'));
    conn.on('error', () => lost('Se perdió la conexión con el anfitrión.'));
  });
  p.on('error', (err) => {
    if (peer !== p) return;
    fail(describeError((err as { type?: string }).type ?? 'unknown'));
  });
}

function onGuestData(conn: DataConnection, msg: Msg) {
  lastHeard.set('host', performance.now());
  switch (msg.t) {
    case 'welcome':
      set({ status: 'room', me: msg.you });
      startPinger();
      break;
    case 'refuse':
      fail(msg.reason);
      break;
    case 'room':
      set({ room: msg.room, status: 'room' });
      break;
    case 'ping':
      send(conn, { t: 'pong', ts: msg.ts });
      break;
    case 'start':
      launch(msg.config);
      break;
    case 'end':
      if (get().config) stopMatch(msg.reason);
      else fail(msg.reason);
      break;
    case 'frame':
    case 'check':
      session?.receive(msg);
      break;
  }
}

function lost(reason: string) {
  if (get().role !== 'guest' || get().status === 'idle') return;
  if (get().config) stopMatch(reason);
  leaveRoom(false);
  set({ status: 'error', error: reason });
}

function fail(reason: string) {
  leaveRoom(false);
  set({ status: 'error', error: reason });
}

/** Closes the room (host) or leaves it (guest). */
export function leaveRoom(reset = true) {
  stopPinger();
  if (get().role === 'host') broadcast({ t: 'end', reason: 'El anfitrión cerró la sala.' });
  if (get().config) stopMatch(null);
  for (const c of links.values()) c.close();
  links.clear();
  lastHeard.clear();
  peer?.destroy();
  peer = null;
  set({ room: null, config: null, waiting: null, desync: false, ...(reset ? { status: 'idle', role: null, error: null, code: '' } : {}) });
}

// ---- the match -----------------------------------------------------------------------------------

/** Seats played on this computer, in court order. */
export function mySeats(): SeatId[] {
  const { config, me } = get();
  return config ? SEAT_IDS.filter((s) => config.seats[s] === me) : [];
}

function launch(config: StartConfig) {
  const st = useMatchStore.getState();
  const { me, role } = get();
  // Profiles must exist here too (they come from the shared roster).
  if (!config.lineup.every((id) => ROSTER[id])) {
    set({ error: 'Faltan jugadores en este ordenador. Actualiza el juego.' });
    return;
  }
  const mine = SEAT_IDS.filter((s) => config.seats[s] === me);
  session = new Lockstep({
    host: role === 'host',
    delay: config.delay,
    seats: config.humans,
    mine,
    send: (msg) => (role === 'host' ? broadcast(msg) : send(links.get('host'), msg)),
  });
  const short = (id: string) => ROSTER[id].name.split(' ').slice(1).join(' ');
  const level = MENU_DIFFICULTY[config.difficulty];
  const engine = new MatchEngine({
    format: config.format,
    humans: config.humans,
    teamNames: {
      A: short(config.lineup[0]) + ' / ' + short(config.lineup[1]),
      B: short(config.lineup[2]) + ' / ' + short(config.lineup[3]),
    },
    firstServer: config.firstServer,
    difficulty: { A: level, B: level },
    seed: config.seed,
    lineup: config.lineup,
    onImpact: stadium.impact,
  });
  stadium.unlock();
  set({ config, waiting: null, desync: false, notice: null });
  useMatchStore.setState({
    engine,
    screen: 'playing',
    matchId: st.matchId + 1,
    cupMatch: false,
    storyMatch: false,
    feed: [],
    hud: null,
    winnerIsYou: null,
    lastTiming: null,
    binding: null,
  });
}

/** Back to the room, with a message for everybody who did not choose it. */
export function stopMatch(reason: string | null) {
  session = null;
  set({ config: null, waiting: null, notice: reason });
  const st = useMatchStore.getState();
  if (st.engine) useMatchStore.setState({ engine: null, screen: 'menu', binding: null, hud: null });
}

/** Leaves the match being played: the host ends it for everybody, a guest asks the host to. */
export function quitMatch() {
  if (get().role === 'host') endMatchForAll('El anfitrión terminó el partido.');
  else {
    send(links.get('host'), { t: 'quit' });
    stopMatch(null);
  }
}

/** After the end of a match, everybody goes back to the room. */
export function backToRoom() {
  session = null;
  set({ config: null, waiting: null });
  useMatchStore.setState({ engine: null, screen: 'menu', binding: null, hud: null });
}

/** Name of whoever the match waits for. */
export function waitingFor(): string {
  const { role, room, config } = get();
  if (!session || !room || !config) return '';
  if (role !== 'host') return 'la red';
  const ids = new Set(session.missing().map((s) => config.seats[s as SeatId]));
  const names = room.people.filter((p) => ids.has(p.id)).map((p) => p.name);
  return names.join(', ') || 'la red';
}

export type { HumanInput };
