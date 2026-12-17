import { useEffect } from 'react';
import { useMatchStore } from '../../stores/matchStore';
import type { BallEvent } from '../physics/ballSimulation';
import type { MatchEngine } from '../match/MatchEngine';

import { pcm, sampleRate, type Clip } from './impacts';

// No looping sources. Audio variations never consume the match's random stream.
class StadiumAudio {
  private ctx?: AudioContext;
  private master?: GainNode;
  private samples = new Map<Clip, AudioBuffer>();
  private lastImpact = new Map<string, number>();
  private demo = new Set<AudioBufferSourceNode>();
  private lastFoot = 0;
  private ready = false;
  private airborne = false;
  private queued = false;
  private lastFault = '';
  private seed = 8943;
  private rand() {
    return (this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0) / 4294967296;
  }
  unlocked() {
    return this.ctx?.state === 'running';
  }
  unlock() {
    if (typeof window === 'undefined' || !window.AudioContext) return;
    try {
      if (!this.ctx) {
        const c = (this.ctx = new AudioContext());
        const compressor = c.createDynamicsCompressor();
        compressor.threshold.value = -12;
        compressor.ratio.value = 6;
        compressor.connect(c.destination);
        this.master = c.createGain();
        this.master.connect(compressor);
        for (const id of Object.keys(pcm) as Clip[]) {
          const bytes = atob(pcm[id]);
          const buffer = c.createBuffer(1, bytes.length / 2, sampleRate);
          const data = buffer.getChannelData(0);
          for (let i = 0; i < data.length; i++) {
            const value = bytes.charCodeAt(2 * i) | (bytes.charCodeAt(2 * i + 1) << 8);
            data[i] = (value << 16) / 2147483648;
          }
          this.samples.set(id, buffer);
        }
        this.sync();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
    } catch {
      /* Controls remain available even if audio is restricted. */
    }
  }
  sync() {
    if (!this.ctx || !this.master) return;
    const state = useMatchStore.getState(),
      now = this.ctx.currentTime;
    const volume = state.options.volume / 100;
    const gain = this.master.gain;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(document.hidden ? 0 : volume, now, 0.013);
    if (state.screen === 'playing' || document.hidden) this.stopDemo();
    if (state.screen !== 'playing') {
      this.ready = false;
      this.lastFoot = now;
    }
  }
  private env(at: number, duration: number, vol: number, x: number, attack = 0.002) {
    const c = this.ctx!,
      g = c.createGain(),
      pan = c.createStereoPanner();
    pan.pan.value = Math.min(0.8, Math.max(-0.8, -x * 0.137));
    g.gain.setValueAtTime(0.00001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + attack);
    g.gain.exponentialRampToValueAtTime(0.00001, at + duration);
    g.connect(pan).connect(this.master!);
    return g;
  }
  private tone(f: number, end: number, dur: number, amp: number, x = 0, delay = 0) {
    if (!this.ctx || !this.master) return;
    const c = this.ctx,
      t = c.currentTime + delay,
      a = c.createOscillator();
    a.frequency.setValueAtTime(f, t);
    a.frequency.exponentialRampToValueAtTime(end, t + dur * 0.74);
    a.connect(this.env(t, dur, amp, x));
    a.start(t);
    a.stop(t + dur + 0.015);
  }
  private play(id: Clip, x: number, volume: number, rate = 1, delay = 0, preview = false) {
    const c = this.ctx,
      buffer = this.samples.get(id);
    if (!c || !this.master || !buffer) return;
    const sample = c.createBufferSource(),
      gain = c.createGain(),
      pan = c.createStereoPanner();
    sample.buffer = buffer;
    sample.playbackRate.value = rate;
    gain.gain.value = volume;
    pan.pan.value = Math.min(0.72, Math.max(-0.72, -x * 0.115));
    sample.connect(gain).connect(pan).connect(this.master);
    if (preview) {
      this.demo.add(sample);
      sample.onended = () => this.demo.delete(sample);
    }
    sample.start(c.currentTime + delay);
  }
  private stopDemo() {
    for (const voice of this.demo) voice.stop();
    this.demo.clear();
  }
  preview() {
    this.stopDemo();
    this.play('drive', 0, 0.91, 1, 0, true);
    this.play('floor', -1, 0.66, 1, 0.6, true);
    this.play('backGlass', -2, 0.72, 1, 0.97, true);
    this.play('wire', 2, 0.66, 1, 1.59, true);
  }
  click() {
    this.tone(746, 551, 0.079, 0.058);
  }
  impact = (e: BallEvent) => {
    if (!this.ctx || e.kind !== 'impact' || e.surface === 'outside') return;
    const x = e.point.x,
      far = e.point.z > 0 ? 0.79 : 1;
    const jitter = (this.rand() - 0.5) * 0.05;
    if (e.surface === 'racket') {
      const speed = e.reboundSpeed;
      const clip =
        speed > 27 ? 'smash' : speed > 19 ? 'crack' : speed > 13 ? (this.rand() > 0.5 ? 'drive' : 'punch') : 'cut';
      this.play(
        clip,
        x,
        far * (0.61 + 0.39 * Math.min(1, speed / 22)),
        0.954 + Math.min(0.095, speed * 0.0035) + jitter,
      );
      return;
    }
    // Reject resting contacts on this panel only. A floor/glass combination can be very quick.
    if (e.approachSpeed < 0.34 || this.ctx.currentTime - (this.lastImpact.get(e.key) ?? -1) < 0.055) return;
    this.lastImpact.set(e.key, this.ctx.currentTime);
    const force = Math.min(1, e.approachSpeed / (e.surface === 'turf' ? 6 : 13));
    const volume = far * (0.21 + 0.54 * Math.sqrt(force));
    const rate = 0.93 + 0.09 * force + jitter;
    switch (e.surface) {
      case 'turf':
        this.play('floor', x, volume, rate);
        break;
      case 'glass':
        this.play(Math.abs(e.normal.z) > 0.5 ? 'backGlass' : 'sideGlass', x, volume, rate);
        break;
      case 'mesh':
        this.play('wire', x, volume * 0.91, rate);
        break;
      case 'net':
        this.play('net', x, volume, 0.78 * rate);
        break;
    }
  };
  /** Fanfare of the opening presentation: a rising chord, a bright answer and the crowd. */
  introSting() {
    if (!this.ctx) return;
    [130.81, 196, 261.63, 329.63].forEach((n, i) => this.tone(n, n, 1.5, 0.075, 0, i * 0.11));
    [392, 523.25, 659.25, 783.99, 1046.5].forEach((n, i) => this.tone(n, n * 1.003, 1.2, 0.055, 0, 0.62 + i * 0.075));
    this.tone(1046.5, 1046.5, 1.8, 0.05, 0, 1.15);
    this.play('claps', 0, 0.55, 1, 0.75);
    this.play('claps', 0, 0.4, 0.94, 1.6);
  }
  opening() {
    [329.63, 493.88, 659.25].forEach((n, i) => this.tone(n, n, 0.29, 0.068, 0, i * 0.084));
  }
  update(engine: MatchEngine) {
    if (!this.ctx) return;
    const p = engine.players[0].move,
      now = this.ctx.currentTime,
      v = Math.hypot(p.vx, p.vz);
    if (p.grounded && v > 1.45 && now - this.lastFoot > Math.max(0.15, 0.35 - 0.033 * v)) {
      this.lastFoot = now;
      this.tone(116 + this.rand() * 22, 59, 0.086, 0.043, p.x);
    }
    if (this.airborne && p.grounded) this.tone(148, 64, 0.119, 0.088, p.x);
    this.airborne = !p.grounded;
    if (engine.shotQueued && !this.queued && useMatchStore.getState().options.guide === 'full')
      this.tone(366, 522, 0.08, 0.046, p.x);
    this.queued = engine.shotQueued;
    const fault =
      engine.match.serveAttempt === 2 && engine.match.phase === 'serve' ? engine.match.pointIndex + '-2' : '';
    if (fault && this.lastFault !== fault) {
      this.tone(392, 330, 0.165, 0.075);
      this.tone(294, 247, 0.29, 0.067, 0, 0.115);
    }
    this.lastFault = fault;
    const cue = !!engine.ringInfo()?.perfect;
    if (cue && !this.ready && useMatchStore.getState().options.guide === 'full') this.tone(922, 1150, 0.092, 0.033);
    this.ready = cue;
  }
  score(won: boolean, final: boolean) {
    if (final) {
      (won ? [392, 493.88, 587.33, 783.99, 987.77, 1174.66] : [370, 329.63, 293.66, 246.94]).forEach((note, i) => {
        this.tone(note, note, 0.62, 0.106, 0, 0.46 + i * 0.14);
        this.tone(note * 0.5, note * 0.5, 0.61, 0.119, 0, 0.46 + i * 0.14);
      });
    }
    const notes = won ? [493.88, 622.25, 739.99] : [440, 329.63];
    notes.forEach((hz, i) => this.tone(hz, hz, 0.35, 0.115, 0, i * 0.085));
    if (final && won) this.tone(987.77, 987.77, 0.72, 0.15, 0, 0.32);
    if (!useMatchStore.getState().options.crowd) return;
    this.play('claps', 0, final ? 0.46 : 0.3, 1, 0.09);
  }
}
export const stadium = new StadiumAudio();
export function useAudio() {
  useEffect(() => {
    const unlock = () => stadium.unlock();
    const click = (e: MouseEvent) => {
      if ((e.target as Element)?.closest('button')) {
        unlock();
        stadium.click();
      }
    };
    const sync = () => stadium.sync();
    const off = useMatchStore.subscribe((s, prev) => {
      if (prev.options !== s.options || prev.screen !== s.screen) sync();
      if (s.matchId !== prev.matchId) stadium.opening();
    });
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    window.addEventListener('click', click, true);
    document.addEventListener('visibilitychange', sync);
    return () => {
      off();
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      window.removeEventListener('click', click, true);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);
}
