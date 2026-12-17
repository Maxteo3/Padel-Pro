import { NO_HUMAN, type HumanInput } from '../game/match/MatchEngine';
import type { HumanShotKey } from '../game/match/userShots';

/**
 * Online play in lockstep. The match engine is deterministic: the same options, seed and inputs give
 * the same match. So every computer runs its own engine and only the inputs travel. The host
 * gathers the inputs of all seats for each engine step (a "tick") and sends the complete frame to
 * everybody, itself included; nobody steps a tick before its frame is complete. Local input is
 * scheduled `delay` ticks ahead, which hides the network round trip.
 */

/** Compact input of one seat: [moveX, moveZ, flags, shot, aimX, aimZ]. */
export type PackedInput = [number, number, number, number, number, number];
export type Frame = Record<string, PackedInput>;

const SHOTS: (HumanShotKey | null)[] = [null, 'hit', 'power', 'lob', 'chiquita'];
const round = (n: number, k = 1000) => Math.round(n * k) / k;

export function pack(i: HumanInput): PackedInput {
  const flags = (i.sprint ? 1 : 0) | (i.jump ? 2 : 0) | (i.partner === 'net' ? 4 : 0) | (i.partner === 'back' ? 8 : 0) | (i.aim ? 16 : 0);
  return [round(i.moveX), round(i.moveZ), flags, Math.max(0, SHOTS.indexOf(i.shot)), i.aim ? round(i.aim.x, 100) : 0, i.aim ? round(i.aim.z, 100) : 0];
}

export function unpack(p: PackedInput): HumanInput {
  const [mx, mz, f, s, ax, az] = p;
  return {
    moveX: mx,
    moveZ: mz,
    sprint: !!(f & 1),
    jump: !!(f & 2),
    partner: f & 4 ? 'net' : f & 8 ? 'back' : null,
    shot: SHOTS[s] ?? null,
    aim: f & 16 ? { x: ax, z: az } : null,
  };
}

export const IDLE: PackedInput = pack(NO_HUMAN);

/** Messages of a match in progress. */
export type TickMsg =
  /** Guest to host: the inputs of its seats for one tick. */
  | { t: 'input'; k: number; inputs: Frame }
  /** Host to everybody: the complete inputs of one tick. */
  | { t: 'frame'; k: number; inputs: Frame }
  /** Host to everybody: a fingerprint of the match after tick k, to detect desyncs. */
  | { t: 'check'; k: number; h: number };

export interface LockstepOptions {
  host: boolean;
  /** Ticks of input delay. */
  delay: number;
  /** Every human seat of the match. */
  seats: string[];
  /** The seats played on this computer. */
  mine: string[];
  /** Sends a message: to the host (guest) or to every guest (host). */
  send: (msg: TickMsg) => void;
}

export class Lockstep {
  /** Next tick to run. */
  tick = 0;
  /** Next tick that needs this computer's input. */
  produced: number;
  private frames = new Map<number, Frame>();
  private partial = new Map<number, Frame>();
  private hashes = new Map<number, number>();
  private remote = new Map<number, number>();
  desync = false;

  constructor(readonly o: LockstepOptions) {
    this.produced = o.delay;
    // The first ticks happen before anybody's input can arrive: everybody stands still.
    const idle: Frame = {};
    for (const s of o.seats) idle[s] = IDLE;
    for (let k = 0; k < o.delay; k++) this.frames.set(k, idle);
  }

  /** True when this computer still has to give its input for the tick `delay` ahead. */
  needsInput() {
    return this.produced <= this.tick + this.o.delay;
  }

  /** Input of this computer's seats for the next tick it owes. */
  submit(inputs: Record<string, HumanInput>) {
    const k = this.produced++;
    const frame: Frame = {};
    for (const s of this.o.mine) frame[s] = pack(inputs[s] ?? NO_HUMAN);
    if (this.o.host) this.merge(k, frame);
    else this.o.send({ t: 'input', k, inputs: frame });
  }

  /** A guest's input reached the host. */
  merge(k: number, inputs: Frame) {
    if (!this.o.host || k < this.tick || this.frames.has(k)) return;
    const f = { ...(this.partial.get(k) ?? {}), ...inputs };
    if (this.o.seats.every((s) => f[s])) {
      this.partial.delete(k);
      this.frames.set(k, f);
      this.o.send({ t: 'frame', k, inputs: f });
    } else this.partial.set(k, f);
  }

  receive(msg: TickMsg) {
    if (msg.t === 'input') this.merge(msg.k, msg.inputs);
    else if (msg.t === 'frame') {
      if (!this.o.host && msg.k >= this.tick) this.frames.set(msg.k, msg.inputs);
    } else if (msg.t === 'check') {
      this.remote.set(msg.k, msg.h);
      this.compare(msg.k);
    }
  }

  /** Seats whose input for the current tick has not arrived (host only). */
  missing(): string[] {
    if (this.frames.has(this.tick)) return [];
    const f = this.partial.get(this.tick) ?? {};
    return this.o.seats.filter((s) => !f[s]);
  }

  ready() {
    return this.frames.has(this.tick);
  }

  /** Inputs of the current tick, by seat. Advances to the next tick. */
  next(): Record<string, HumanInput> {
    const f = this.frames.get(this.tick)!;
    this.frames.delete(this.tick);
    this.tick++;
    const out: Record<string, HumanInput> = {};
    for (const [s, p] of Object.entries(f)) out[s] = unpack(p);
    return out;
  }

  /** Records the fingerprint of the match after a tick. The host shares it every 60 ticks. */
  fingerprint(k: number, h: number) {
    if (k % 60 !== 0) return;
    if (this.o.host) this.o.send({ t: 'check', k, h });
    else {
      this.hashes.set(k, h);
      this.compare(k);
    }
  }

  private compare(k: number) {
    const a = this.hashes.get(k),
      b = this.remote.get(k);
    if (a === undefined || b === undefined) return;
    if (a !== b) this.desync = true;
    this.hashes.delete(k);
    this.remote.delete(k);
  }
}

/** Fingerprint of the state everybody must agree on: ball, players and score. */
export function matchHash(e: {
  time: number;
  ball: { sim: { body: { pos: { x: number; y: number; z: number } } } | null };
  players: { move: { x: number; z: number } }[];
  match: { pointIndex: number };
}): number {
  let h = 2166136261;
  const mix = (n: number) => {
    h ^= Math.round(n * 1000) | 0;
    h = Math.imul(h, 16777619);
  };
  mix(e.match.pointIndex);
  const b = e.ball.sim?.body.pos;
  if (b) {
    mix(b.x);
    mix(b.y);
    mix(b.z);
  }
  for (const p of e.players) {
    mix(p.move.x);
    mix(p.move.z);
  }
  return h >>> 0;
}
