import { HALF_WIDTH, COURT } from '../court/dimensions';
import { otherTeam, type Team } from './scoring';

/**
 * Point rules for padel. Pure state machine: rally events go in, a decision comes out.
 *
 * Side ownership: team A plays from the south half (z < 0) and team B from the north half
 * (z > 0). A bounce at z < 0 is on A's side, and a bounce at z > 0 is on B's side.
 *
 * Serve:
 *   - The serve must land in the diagonal service box on the receiver's half: between the
 *     net and the service line (6.95 m from the net), on the side opposite the server.
 *   - A serve that touches the net and still lands in the box is a let (replayed).
 *   - A serve outside the box or out of the court is a fault. Two faults give a double fault,
 *     which loses the point (handled by the match flow, which counts attempts).
 *
 * Rally:
 *   - Only the first bounce must be in the receiving half. If the receivers never hit
 *     the ball, the second bounce wins the point for the hitter, even back across the net.
 *   - In open play a net touch is legal if the ball clears the net and lands correctly.
 *   - The last hitter loses on a direct out and wins if the ball leaves after a legal bounce.
 */

/** Right-hand side of a team's server, as a sign on x. Team A faces +z, team B faces −z. */
export function serverRightSign(team: Team): -1 | 1 {
  return team === 'A' ? -1 : 1;
}

/** Side of the court, as a sign on z, that a team plays from. */
export function teamSideSign(team: Team): -1 | 1 {
  return team === 'A' ? -1 : 1;
}

/**
 * The service box a team's serve must land in. It is on the receiver's half, between the net
 * and the service line, on the diagonal from the server.
 */
export function inServiceBox(serverTeam: Team, serverSide: 'right' | 'left', x: number, z: number): boolean {
  const receiverSign = -teamSideSign(serverTeam); // receiver's half
  const depth = z * receiverSign; // positive on the receiver's side of the net
  if (depth <= 0 || depth > COURT.SERVICE_LINE_FROM_NET) return false;
  const serverXSign = serverSide === 'right' ? serverRightSign(serverTeam) : -serverRightSign(serverTeam);
  const targetXSign = -serverXSign;
  if (Math.abs(x) > HALF_WIDTH) return false;
  return x * targetXSign > 0;
}

export type RallyEvent =
  | { type: 'serveBounce'; x: number; z: number }
  | { type: 'serveNet' }
  | { type: 'serveOut' }
  | { type: 'hit'; team: Team }
  | { type: 'bounce'; x: number; z: number }
  | { type: 'wall'; z: number; surface: 'glass' | 'mesh' }
  | { type: 'net' }
  | { type: 'out'; x: number; z: number };

export type RallyDecision =
  | { kind: 'continue' }
  | { kind: 'point'; winner: Team; reason: PointReason }
  | { kind: 'let' }
  | { kind: 'serveFault'; reason: 'box' | 'net' | 'out' | 'wall' | 'mesh' };

export type PointReason =
  | 'double_bounce'
  | 'own_side_bounce'
  | 'wall_before_bounce'
  | 'own_mesh'
  | 'net'
  | 'out'
  | 'double_fault';

export interface RallyState {
  /** Team that served the point. */
  serveTeam: Team;
  serverSide: 'right' | 'left';
  /** True until the serve lands validly. */
  serving: boolean;
  /** True when the serve has touched the net in this attempt. */
  serveNetTouched: boolean;
  /** Last team to hit the ball, null before the first hit. */
  lastHitter: Team | null;
  /** Number of hits in this point. The serve is the first hit. */
  hits: number;
  /** Bounces on each side since the last hit. */
  bounces: Record<Team, number>;
}

export function startRally(serveTeam: Team, serverSide: 'right' | 'left'): RallyState {
  return {
    serveTeam,
    serverSide,
    serving: true,
    serveNetTouched: false,
    lastHitter: null,
    hits: 0,
    bounces: { A: 0, B: 0 },
  };
}

/** Owner of the half where a ball landed, by the sign of z. */
export function sideOwner(z: number): Team {
  return z < 0 ? 'A' : 'B';
}

/** Applies one event and returns the decision together with the next rally state. */
export function applyRallyEvent(r: RallyState, ev: RallyEvent): { state: RallyState; decision: RallyDecision } {
  const cont = (state: RallyState): { state: RallyState; decision: RallyDecision } => ({
    state,
    decision: { kind: 'continue' },
  });

  switch (ev.type) {
    case 'serveNet':
      return cont({ ...r, serveNetTouched: true });

    case 'serveOut':
      return { state: r, decision: { kind: 'serveFault', reason: 'out' } };

    case 'serveBounce': {
      const receiver = otherTeam(r.serveTeam);
      const landingOwner = sideOwner(ev.z);
      if (landingOwner !== receiver || !inServiceBox(r.serveTeam, r.serverSide, ev.x, ev.z)) {
        return { state: r, decision: { kind: 'serveFault', reason: 'box' } };
      }
      if (r.serveNetTouched) {
        return { state: { ...r, serving: false, serveNetTouched: false }, decision: { kind: 'let' } };
      }
      // The serve bounce counts as the receiver's first bounce.
      return cont({ ...r, serving: false, bounces: { A: 0, B: 0, [receiver]: 1 } as Record<Team, number> });
    }

    case 'hit': {
      // The serve stays pending until its bounce is judged, so keep `serving` as it is.
      // A hit resets the bounce count: the ball has been returned.
      return cont({
        ...r,
        lastHitter: ev.team,
        hits: r.hits + 1,
        bounces: { A: 0, B: 0 },
        serveNetTouched: r.serving ? r.serveNetTouched : false,
      });
    }

    case 'net':
      // FEP 14.e. The bounce (or a subsequent volley) decides the outcome.
      return cont(r);

    case 'out': {
      // Out before the serve has landed: a serve fault.
      if (r.serving) return { state: r, decision: { kind: 'serveFault', reason: 'out' } };
      const hitter = r.lastHitter ?? r.serveTeam;
      const winner = r.bounces[otherTeam(hitter)] ? hitter : otherTeam(hitter);
      return { state: r, decision: { kind: 'point', winner, reason: 'out' } };
    }

    case 'wall': {
      // Serve: any wall or mesh before the serve has bounced in the receiving box is a fault. The
      // rule for the metal mesh after the box bounce is the same, but only before the second bounce.
      if (r.serving) return { state: r, decision: { kind: 'serveFault', reason: 'wall' } };
      if (r.lastHitter === null) return cont(r);
      const receiver = otherTeam(r.serveTeam);
      const serveBounced = r.hits === 1 && r.lastHitter === r.serveTeam && r.bounces[receiver] === 1;
      if (serveBounced && ev.surface === 'mesh') {
        return { state: r, decision: { kind: 'serveFault', reason: 'mesh' } };
      }
      const hitter = r.lastHitter;
      const wallSide = sideOwner(ev.z);
      // A ball returning over the net after the legal bounce is still live.
      if (r.bounces[otherTeam(hitter)]) return cont(r);
      // Before the first bounce the hitter may use their own glass, not the mesh.
      if (wallSide === hitter) {
        if (ev.surface === 'mesh')
          return { state: r, decision: { kind: 'point', winner: otherTeam(hitter), reason: 'own_mesh' } };
        return cont(r);
      }
      return { state: r, decision: { kind: 'point', winner: otherTeam(hitter), reason: 'wall_before_bounce' } };
    }

    case 'bounce': {
      const hitter = r.lastHitter ?? r.serveTeam;
      const receiver = otherTeam(hitter);
      // A glass rebound or spin can take the ball back over the net before bounce two.
      if (r.bounces[receiver] > 0) {
        return { state: r, decision: { kind: 'point', winner: hitter, reason: 'double_bounce' } };
      }
      if (sideOwner(ev.z) === hitter) {
        return { state: r, decision: { kind: 'point', winner: receiver, reason: 'own_side_bounce' } };
      }
      return cont({ ...r, bounces: { ...r.bounces, [receiver]: 1 } });
    }
  }
}
