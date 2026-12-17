import { touchState } from '../input/touch';
import { useCareer } from '../../stores/career';
import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Court } from '../court/Court';
import { Lighting } from '../court/Lighting';
import { Stadium } from '../court/Stadium';
import { clockRate } from './playAssist';
import { RallyVisuals, createTrail } from './RallyVisuals';
import { usePlayerRig } from '../players/usePlayerRig';

import { POSE_TARGETS, blendPose, selectAnimState, type AnimState, type PoseParams } from '../players/animation';
import { advancePhase } from '../players/gait';
import { smoothstep } from '../shots/timing';
import { animateAthlete } from '../players/courtMotion';
import type { Vec3 } from '../physics/vec3';
import { padState } from '../input/matchPad';
import { combineVectors } from '../input/inputMath';
import { stadium } from '../audio/stadium';
import { inputManager } from '../input/InputManager';
import { ENGINE_DT, NO_HUMAN, type HumanInput, type MatchEngine } from './MatchEngine';
import { useMatchStore, hudFromScore } from '../../stores/matchStore';
import { LocalInputs, SEAT_COLOR, SEAT_TAG, type Seat } from '../input/localPlayers';
import { crowdCheer, crowdParty, crowdState, crowdWave } from '../court/crowdState';
import { useStory } from '../../stores/story';
import type { Team } from '../rules/scoring';
import { isOnlineMatch, mySeats, onlineSession, useOnline, waitingFor } from '../../net/online';
import { matchHash } from '../../net/lockstep';

/**
 * Match view. The engine is the source of truth: this component steps it, feeds it the human's
 * input, and draws its players and ball. The engine itself never touches React or the renderer.
 *
 * With several people the input comes from `LocalInputs` (two keyboard halves and up to four
 * gamepads). When people play on both teams the screen is split: the left half looks from behind
 * team A, the right half from behind team B.
 */

const HUD_INTERVAL = 1 / 30;

/** Input requests collected between engine steps. One-shot requests are cleared once used. */
interface Pending {
  jump: boolean;
  hit: boolean;
  power: boolean;
  lob: boolean;
  chiquita: boolean;
  partner: 'net' | 'back' | null;
  aim: { x: number; z: number } | null;
}

/**
 * Seats of the people in this match. `all` numbers them J1–J4 in court order; `local` are the ones
 * played on this computer (all of them offline, your own online), each with one of its devices.
 */
function useSeats(engine: MatchEngine): { all: Seat[]; local: Seat[] } {
  return useMemo(() => {
    const devices = useMatchStore.getState().options.devices;
    const order = ['A0', 'A1', 'B0', 'B1'].filter((id) => engine.humanIds.includes(id));
    const all = order.map((id, index) => ({ id, team: id[0] as Team, index, device: devices[index] }));
    if (!isOnlineMatch()) return { all, local: all };
    const mine: string[] = mySeats();
    const local = all.filter((s) => mine.includes(s.id)).map((s, i) => ({ ...s, device: devices[i] }));
    return { all, local };
  }, [engine]);
}

/** Teams watched on this computer: both means split screen. */
export function viewTeams(engine: MatchEngine): Team[] {
  const ids: string[] = isOnlineMatch() ? mySeats() : engine.humanIds;
  const teams = (['A', 'B'] as Team[]).filter((t) => ids.some((id) => id[0] === t));
  return teams.length ? teams : ['A'];
}

export function MatchView({ engine }: { engine: MatchEngine }) {
  const pending = useRef<Pending>({
    jump: false,
    hit: false,
    power: false,
    lob: false,
    chiquita: false,
    partner: null,
    aim: null,
  });
  const accumulator = useRef(0);
  const trail = useMemo(createTrail, []);
  const hudTimer = useRef(0);
  const { all: seats, local: localSeats } = useSeats(engine);
  const online = useMemo(() => isOnlineMatch(), [engine]);
  // Several people on this computer: one input per seat from keyboard halves and gamepads.
  const multi = localSeats.length > 1;
  const teams = useMemo(() => viewTeams(engine), [engine]);
  const split = teams.length > 1;
  const local = useMemo(() => {
    const l = new LocalInputs();
    l.setSeats(localSeats);
    return l;
  }, [localSeats]);

  // Keyboard one-shots. Space hits, G lobs, C plays short, Q and E command the partner.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const st = useMatchStore.getState();
      if (e.code === 'Escape') {
        if (st.screen === 'playing') st.setScreen('paused');
        else if (st.screen === 'paused') st.setScreen('playing');
        return;
      }
      if (st.screen !== 'playing') return;
      if (e.code === 'KeyV') {
        st.setOptions({ wide: !st.options.wide });
        return;
      }
      if (multi) {
        if (local.keyDown(e.code)) e.preventDefault();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        pending.current.hit = true;
      } else if (e.code === 'KeyR') {
        pending.current.power = true;
      } else if (e.code === 'KeyG' || ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !inputManager.moving())) {
        pending.current.lob = true;
      } else if (e.code === 'KeyC' || e.code === 'ControlLeft' || e.code === 'ControlRight') {
        pending.current.chiquita = true;
      } else if (e.code === 'KeyQ') {
        pending.current.partner = 'net';
      } else if (e.code === 'KeyE') {
        pending.current.partner = 'back';
      }
    };
    const onUp = (e: KeyboardEvent) => local.keyUp(e.code);
    const onBlur = () => local.clear();
    const unsubscribe = useMatchStore.subscribe((st, prev) => {
      if (st.screen === prev.screen) return;
      touchState.clear();
      inputManager.snapshot(false);
      local.clear();
      Object.assign(pending.current, {
        jump: false,
        hit: false,
        power: false,
        lob: false,
        chiquita: false,
        partner: null,
      });
    });
    inputManager.snapshot(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      unsubscribe();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [local, multi]);

  return (
    <>
      <Canvas
        shadows="soft"
        dpr={[1, navigator.maxTouchPoints > 0 ? 1.1 : split ? 1.25 : 1.5]}
        camera={{ position: [0, 8.7, -17.3], fov: 43, near: 0.1, far: 500 }}
        gl={{ antialias: true, powerPreference: 'high-performance', toneMappingExposure: 1.05 }}
      >
        <color attach="background" args={['#a9c4de']} />
        {split ? <SplitCameras engine={engine} /> : <CameraLook engine={engine} team={teams[0]} />}
        <MatchDriver
          engine={engine}
          pending={pending}
          accumulator={accumulator}
          hudTimer={hudTimer}
          trail={trail}
          local={multi ? local : null}
          seats={localSeats}
          online={online}
        />
        <Lighting />
        <Stadium />
        <Court openView split={split || teams[0] === 'B'} />
        {engine.snapshot().map((p) => (
          <EnginePlayerRig key={p.id} engine={engine} id={p.id} />
        ))}
        {seats.length > 1 && seats.map((s) => <SeatMarker key={s.id} engine={engine} seat={s} />)}
        <RallyVisuals pending={pending} engine={engine} trail={trail} accumulator={accumulator} />
        {!split && <PointerPlane pending={pending} />}
      </Canvas>
      {split && <div className="split-divider" aria-hidden="true" />}
    </>
  );
}

/** Steps the engine each frame and feeds it the human's input. Lives inside the Canvas. */
function MatchDriver({
  engine,
  pending,
  accumulator,
  hudTimer,
  trail,
  local,
  seats,
  online,
}: {
  engine: MatchEngine;
  pending: MutableRefObject<Pending>;
  accumulator: MutableRefObject<number>;
  hudTimer: MutableRefObject<number>;
  trail: ReturnType<typeof createTrail>;
  local: LocalInputs | null;
  seats: Seat[];
  online: boolean;
}) {
  const lastHits = useRef(0);
  const stalled = useRef(0);
  useFrame((_, dt) => {
    const st = useMatchStore.getState();
    const ball = engine.ball.sim?.body.pos ?? engine.serveBallPosition();
    if (ball) Object.assign(crowdState.ball, ball);
    if (st.screen !== 'playing') return;

    accumulator.current += Math.min(dt, 0.1) * clockRate(engine.match.phase);
    let first = true;
    // Several people: one input per seat, from the keyboard halves and the gamepads.
    const seatFrames = local
      ? local.frame(
          st.options.pad,
          st.options.deadZone,
          () => st.setScreen('paused'),
          () => st.setOptions({ wide: !st.options.wide }),
        )
      : null;
    const mv = local ? null : inputManager.snapshot(false);
    const move = mv ? combineVectors(combineVectors(mv.move, padState), touchState) : null;
    if (!local && mv) {
      const q = padState.queue;
      touchState.queue.forEach((a) => q.add(a));
      touchState.queue.clear();
      pending.current.jump ||= q.has('jump');
      pending.current.hit ||= q.has('hit');
      pending.current.power ||= q.has('power');
      pending.current.lob ||= q.has('lob');
      pending.current.chiquita ||= q.has('chiquita');
      if (q.has('net') || q.has('back')) pending.current.partner = q.has('net') ? 'net' : 'back';
      q.clear();
      pending.current.jump ||= mv.jumpPressed;
    } else {
      padState.queue.clear();
      touchState.queue.clear();
    }
    /** Inputs of the people on this computer for one step. One-shots go into the first step only. */
    const sample = (first: boolean): Record<string, HumanInput> => {
      const inputs: Record<string, HumanInput> = {};
      if (local && seatFrames) {
        for (const [id, f] of Object.entries(seatFrames)) {
          const p = local.pending[id];
          const team = id[0];
          // Looking from behind a team, screen right is world -X for A and +X for B.
          inputs[id] = {
            ...NO_HUMAN,
            moveX: team === 'A' ? -f.x : f.x,
            moveZ: team === 'A' ? f.z : -f.z,
            sprint: f.sprint,
            jump: first && !!p?.jump,
            shot: first ? (p?.shot ?? null) : null,
            aim: st.options.autoAim ? null : f.aim,
            partner: first ? (p?.partner ?? null) : null,
          };
        }
        if (first) for (const p of Object.values(local.pending)) Object.assign(p, { jump: false, shot: null, partner: null });
      } else if (mv && move) {
        const p = pending.current;
        const id = seats[0]?.id ?? 'A0';
        // Looking down +Z from behind team A, screen right is world -X; team B sees it mirrored.
        const flip = id[0] === 'B' ? -1 : 1;
        const padAim = padState.aim && { x: padState.aim.x * flip, z: padState.aim.z * flip };
        inputs[id] = {
          moveX: -move.x * flip,
          moveZ: move.z * flip,
          sprint: mv.sprint || padState.sprint || touchState.sprint,
          jump: first && p.jump,
          shot: first ? (p.power ? 'power' : p.hit ? 'hit' : p.lob ? 'lob' : p.chiquita ? 'chiquita' : null) : null,
          aim: st.options.autoAim ? null : (padAim ?? (st.activePad ? null : p.aim)),
          partner: first ? p.partner : null,
        };
        if (first) {
          p.jump = false;
          p.hit = false;
          p.power = false;
          p.lob = false;
          p.chiquita = false;
          p.partner = null;
        }
      }
      return inputs;
    };
    const session = online ? onlineSession() : null;
    let submitted = false;
    while (accumulator.current >= ENGINE_DT) {
      const points = engine.match.pointIndex;
      if (session) {
        // Online: give this computer's input for the tick `delay` ahead, then run the next tick
        // only when everybody's input for it is here.
        while (session.needsInput()) {
          session.submit(sample(!submitted));
          submitted = true;
        }
        if (!session.ready()) {
          accumulator.current = Math.min(accumulator.current, ENGINE_DT * 3);
          stalled.current += dt;
          break;
        }
        stalled.current = 0;
        engine.step(session.next());
        session.fingerprint(session.tick, matchHash(engine));
      } else engine.step(sample(first));
      if (points !== engine.match.pointIndex) {
        const last = engine.match.log[engine.match.log.length - 1];
        const ownWin = last?.winner === 'A';
        stadium.score(engine.versus ? true : ownWin, !!engine.match.score.winner);
        // The crowd reacts to the rally length; the end behind the winners celebrates more.
        const rally = crowdState.rallyShots;
        crowdCheer(Math.min(1, 0.45 + rally * 0.06), last?.winner === 'A' ? -1 : 1);
        if (engine.match.score.winner) crowdParty(8);
        else if (rally >= 9) crowdWave();
        crowdState.rallyShots = 0;
      }
      trail.sample(engine);
      accumulator.current -= ENGINE_DT;
      first = false;
      if (engine.match.score.winner) break;
    }
    if (engine.contacts !== lastHits.current) {
      lastHits.current = engine.contacts;
      crowdState.rallyShots++;
      if (crowdState.rallyShots > 6) crowdState.hype = Math.min(1, crowdState.hype + 0.05);
    }
    crowdState.hush = engine.match.phase === 'serve' ? 1 : Math.max(0, crowdState.hush - dt * 2);

    stadium.update(engine);
    if (session) {
      // Tell the people here who the match is waiting for (a slow connection, or someone paused).
      const o = useOnline.getState();
      const waiting = stalled.current > 0.4 ? waitingFor() : null;
      if (waiting !== o.waiting) useOnline.setState({ waiting });
      if (session.desync && !o.desync) useOnline.setState({ desync: true });
    }
    hudTimer.current += dt;
    if (hudTimer.current >= HUD_INTERVAL || (!first && engine.ringInfo() !== null)) {
      hudTimer.current = 0;
      // Online, only the prompts of this computer's seats.
      let ring = engine.ringInfo(),
        owner = engine.ringOwner();
      if (online) {
        ring = null;
        owner = null;
        for (const s of seats) {
          ring = engine.ringInfo(s.id);
          if (ring) {
            owner = s.id;
            break;
          }
        }
      }
      const hud = hudFromScore(engine.match.score, 'A', ring, engine.partnerReceiving(), {
        ringOwner: owner,
        queuedId: engine.queuedId,
        receiverId: engine.receiverId,
      });
      st.pushHud(hud, engine.drainUi());
    }
    if (engine.match.score.winner) {
      st.pushHud(hudFromScore(engine.match.score, 'A', null), engine.drainUi());
      if (online) useOnline.setState({ waiting: null });
      else if (st.storyMatch) useStory.getState().finishMatch(engine);
      else if (!engine.versus) useCareer.getState().finish(engine, st.cupMatch);
      st.setWinner(engine.match.score.winner === (seats[0]?.team ?? 'A'));
      st.setScreen('over');
    }
  });
  return null;
}

/** Places a camera behind one team, the same framing as the single-player view. */
function aimCamera(
  camera: THREE.PerspectiveCamera,
  team: Team,
  aspect: number,
  wide: number,
  extra: number,
) {
  const portrait = THREE.MathUtils.smoothstep(1 - aspect, 0.04, 0.49);
  const depth = THREE.MathUtils.lerp(16.75 + 1.2 * wide, 14 + wide, portrait);
  const heightCam = THREE.MathUtils.lerp(6.4 + 2.3 * wide, 19 + 2 * wide, portrait);
  const sign = team === 'A' ? 1 : -1;
  camera.position.set(0, heightCam, -depth * sign);
  const span = THREE.MathUtils.lerp(0.658 - 0.15 * wide, 0.33 - 0.025 * wide, portrait);
  const fov = Math.max(
    THREE.MathUtils.lerp(44 - wide, 0, portrait),
    THREE.MathUtils.radToDeg(2 * Math.atan(span / aspect)),
  );
  camera.lookAt(0, 0, sign * THREE.MathUtils.lerp(-4.91 + 0.82 * wide, -4.7, portrait));
  camera.rotateX(THREE.MathUtils.degToRad(extra * 0.5 * (1 - 0.7 * portrait)));
  camera.fov = fov + extra;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
}

/** Raises the upper edge of the view for a lob, keeping the near baseline in place. */
function lobLift(engine: MatchEngine, current: number, dt: number) {
  const height = engine.ball.sim?.body.pos.y ?? 0;
  const goal = THREE.MathUtils.clamp((height - 2.7) * 3.15, 0, 14);
  if (useMatchStore.getState().screen !== 'playing') return current;
  return THREE.MathUtils.damp(current, goal, goal > current ? 8 : 4, dt);
}

function CameraLook({ engine, team = 'A' }: { engine: MatchEngine; team?: Team }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const extra = useRef(0);
  const wide = useRef(Number(useMatchStore.getState().options.wide));
  useEffect(() => {
    // Layer 1 holds what only the camera behind team A sees, layer 2 the same for team B.
    camera.layers.enable(team === 'A' ? 1 : 2);
    camera.layers.disable(team === 'A' ? 2 : 1);
  }, [camera, team]);
  useFrame((_, dt) => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const st = useMatchStore.getState();
    if (st.screen === 'playing') wide.current = THREE.MathUtils.damp(wide.current, Number(st.options.wide), 7, dt);
    extra.current = lobLift(engine, extra.current, dt);
    aimCamera(camera, team, size.width / size.height, wide.current, extra.current);
  });
  return null;
}

/**
 * Split screen: the default camera watches from behind team A (left half) and a second camera from
 * behind team B (right half). Each half hides the stand right behind its own camera.
 */
function SplitCameras({ engine }: { engine: MatchEngine }) {
  const camera = useThree((s) => s.camera);
  const north = useMemo(() => new THREE.PerspectiveCamera(43, 1, 0.1, 500), []);
  const extra = useRef(0);
  const wide = useRef(Number(useMatchStore.getState().options.wide));
  useEffect(() => {
    camera.layers.enable(1);
    camera.layers.disable(2);
    north.layers.enable(2);
    north.layers.disable(1);
  }, [camera, north]);
  useFrame(({ gl, scene, size }, dt) => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const st = useMatchStore.getState();
    if (st.screen === 'playing') wide.current = THREE.MathUtils.damp(wide.current, Number(st.options.wide), 7, dt);
    extra.current = lobLift(engine, extra.current, dt);
    const half = Math.floor(size.width / 2);
    const aspect = half / size.height;
    aimCamera(camera, 'A', aspect, wide.current, extra.current);
    aimCamera(north, 'B', aspect, wide.current, extra.current);
    gl.setScissorTest(true);
    gl.setViewport(0, 0, half, size.height);
    gl.setScissor(0, 0, half, size.height);
    gl.render(scene, camera);
    gl.setViewport(half, 0, size.width - half, size.height);
    gl.setScissor(half, 0, size.width - half, size.height);
    gl.render(scene, north);
    gl.setScissorTest(false);
    gl.setViewport(0, 0, size.width, size.height);
  }, 1);
  return null;
}

/** Ground plane under the court. Pointer moves give the aim, and a click is a hit. */
function PointerPlane({ pending }: { pending: MutableRefObject<Pending> }) {
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, 0.003, 0]}
      onPointerMove={(e) => {
        pending.current.aim = { x: e.point.x, z: e.point.z };
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        const st = useMatchStore.getState();
        if (st.screen !== 'playing') return;
        pending.current.aim = { x: e.point.x, z: e.point.z };
        if (e.pointerType === 'touch' && !st.options.autoAim) return;
        pending.current.hit = true;
      }}
    >
      <planeGeometry args={[12, 24]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  );
}

/** Coloured ring on the floor and a J1–J4 badge over the head of each person. */
function SeatMarker({ engine, seat }: { engine: MatchEngine; seat: Seat }) {
  const color = SEAT_COLOR[seat.index];
  const textures = useMemo(() => {
    const badge = document.createElement('canvas');
    badge.width = 128;
    badge.height = 72;
    const c = badge.getContext('2d')!;
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(6, 4, 116, 52, 18);
    c.fill();
    c.beginPath();
    c.moveTo(52, 54);
    c.lineTo(64, 70);
    c.lineTo(76, 54);
    c.fill();
    c.fillStyle = '#08121f';
    c.font = 'italic 900 40px Arial, sans-serif';
    c.textAlign = 'center';
    c.fillText(SEAT_TAG[seat.index], 64, 45);
    const ring = document.createElement('canvas');
    ring.width = ring.height = 128;
    const r = ring.getContext('2d')!;
    r.strokeStyle = color;
    r.lineWidth = 9;
    r.shadowColor = color;
    r.shadowBlur = 10;
    r.beginPath();
    r.arc(64, 64, 48, 0, Math.PI * 2);
    r.stroke();
    return { badge: new THREE.CanvasTexture(badge), ring: new THREE.CanvasTexture(ring) };
  }, [color, seat.index]);
  useEffect(() => () => Object.values(textures).forEach((t) => t.dispose()), [textures]);
  const tag = useRef<THREE.Sprite>(null!);
  const floor = useRef<THREE.Mesh>(null!);
  useFrame(() => {
    const p = engine.players.find((q) => q.id === seat.id);
    if (!p) return;
    tag.current.position.set(p.move.x, p.move.y + 2.35, p.move.z);
    floor.current.position.set(p.move.x, 0.021, p.move.z);
  });
  return (
    <>
      <sprite ref={tag} scale={[0.62, 0.35, 1]} renderOrder={12}>
        <spriteMaterial map={textures.badge} depthTest={false} transparent toneMapped={false} />
      </sprite>
      <mesh ref={floor} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
        <planeGeometry args={[1.25, 1.25]} />
        <meshBasicMaterial map={textures.ring} transparent depthWrite={false} toneMapped={false} />
      </mesh>
    </>
  );
}

/** One player on the court, drawn from the engine's state. */
function EnginePlayerRig({ engine, id }: { engine: MatchEngine; id: string }) {
  const player = engine.players.find((p) => p.id === id)!;
  const profile = player.athlete;
  const rig = usePlayerRig(profile);
  useEffect(() => () => rig.dispose(), [rig]);
  const target = useRef<Vec3 | null>(null);
  const anim = useRef({
    speed: 0,
    brake: 0,
    yaw: 0,
    pitch: 0,
    state: 'ready' as AnimState,
    pose: POSE_TARGETS.ready as PoseParams,
    phase: 0,
    time: 0,
    lastX: NaN,
    lastZ: NaN,
  });

  useFrame(() => {
    const p = engine.players.find((q) => q.id === id);
    if (!p) return;
    const a = anim.current;
    const dt = Math.min(0.1, engine.time - a.time);
    if (dt <= 0) return;
    const moved = Number.isNaN(a.lastX) ? 0 : Math.hypot(p.move.x - a.lastX, p.move.z - a.lastZ);
    a.lastX = p.move.x;
    a.lastZ = p.move.z;
    a.time = engine.time;
    a.state = selectAnimState(a.state, p.move, Math.hypot(p.move.vx, p.move.vz) > 5);
    if (a.state === 'idle' && engine.match.phase === 'rally') a.state = 'ready';
    a.pose = blendPose(a.pose, POSE_TARGETS[a.state], dt);
    const sign = p.team === 'A' ? 1 : -1;
    const lateral = p.move.vx * sign,
      forward = p.move.vz * sign;
    const speed = Math.hypot(lateral, forward);
    a.brake = Math.max(
      a.brake * Math.exp(-10 * dt),
      smoothstep((a.speed - speed) / dt / 14) * Math.min(1, a.speed / 3),
    );
    a.speed = speed;
    if (moved < 1.5) a.phase = advancePhase(a.phase, moved, 0.42 + 0.5 * smoothstep(speed / 4.9));
    rig.root.position.set(p.move.x, p.move.y, p.move.z);
    rig.root.rotation.y = p.move.heading;
    const ball = engine.ball.sim?.body.pos ?? engine.serveBallPosition();
    const dx = ball ? sign * (ball.x - p.move.x) : 0;
    const dz = ball ? Math.abs(ball.z - p.move.z) : 1;
    const yaw = THREE.MathUtils.clamp(Math.atan2(dx, Math.max(0.82, dz)), -0.97, 0.97);
    const pitch = ball
      ? THREE.MathUtils.clamp(Math.atan2(ball.y - 1.45, Math.max(1, Math.hypot(dx, dz))), -0.42, 0.66)
      : 0;
    a.yaw = THREE.MathUtils.damp(a.yaw, yaw, 11, dt);
    a.pitch = THREE.MathUtils.damp(a.pitch, pitch, 11, dt);
    const cue = engine.movementCue(id);
    const current = engine.strikeTarget(id);
    if (current || !cue) target.current = current;
    const log = engine.match.log;
    const received = engine.match.rally?.lastHitter !== p.team;
    const sinceCommand = a.time - engine.commandAt;
    animateAthlete(rig, {
      pose: a.pose,
      phase: a.phase,
      time: a.time,
      side: profile.dominantHand === 'right' ? -1 : 1,
      forward,
      lateral,
      look: a.yaw,
      lookUp: a.pitch,
      cue,
      target: target.current,
      splitAge: received && engine.match.phase === 'rally' ? a.time - engine.lastContactAt : 99,
      pointAge: a.time - engine.lastPointAt,
      pointIndex: engine.match.pointIndex,
      overheadIn: engine.overheadLead(id),
      won: log[log.length - 1]?.winner === p.team,
      signal: p.partnerCmd ? smoothstep(sinceCommand / 0.14) * smoothstep((0.54 - sinceCommand) / 0.22) : 0,
      serving: engine.waitingToServe(id),
      brake: a.brake,
      air: smoothstep(p.move.y / 0.44),
      landing: Math.sin((Math.PI * p.move.landTimer) / 0.2),
    });
  });

  return <primitive object={rig.root} />;
}
