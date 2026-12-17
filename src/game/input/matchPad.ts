import { useEffect } from 'react';
import { useMatchStore as store } from '../../stores/matchStore';
import { actions, canBind, rebind, type Action } from './controls';
import { gamepadVector } from './inputMath';

export const padState = {
  x: 0,
  z: 0,
  sprint: false,
  turn: 0,
  aim: null as { x: number; z: number } | null,
  queue: new Set<Action>(),
  clear() {
    this.queue.clear();
    this.x = this.z = 0;
    this.aim = null;
    this.sprint = false;
    this.turn = 0;
  },
};
export function isPs() {
  const { connected, options } = store.getState();
  return (
    options.symbols === 'ps' ||
    (options.symbols === 'auto' &&
      !/xbox/i.test(connected) &&
      /054c|sony|dual(shock|sense)|playstation|wireless controller/i.test(connected))
  );
}

function scope() {
  return document.querySelector<HTMLElement>('[data-modal]') ?? document.querySelector<HTMLElement>('[data-lobby]');
}
function focusButton(btn: HTMLElement) {
  btn.dataset.focused = '';
  btn.focus({ preventScroll: true });
  btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function navigate(x: number, y: number, confirm = false) {
  const root = scope();
  if (!root) return;
  const table = root.querySelector<HTMLElement>('.ranking');
  if (table && y && !confirm) {
    const before = table.scrollTop;
    table.scrollTop += y * Math.max(60, table.clientHeight * 0.68);
    if (table.scrollTop !== before) return;
  }
  const all = [...root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter(
    (b) => b.getClientRects().length > 0,
  );
  const active = document.activeElement as HTMLButtonElement;
  const preferred = all.find((b) => b.hasAttribute('data-first')) ?? all[0];
  if (!preferred) return;
  if (!all.includes(active)) {
    focusButton(preferred);
    if (confirm) preferred.click();
    return;
  }
  if (confirm) {
    active.click();
    return;
  }
  const a = active.getBoundingClientRect();
  let best = Infinity,
    next: HTMLButtonElement | undefined;
  for (const b of all) {
    if (b === active) continue;
    const r = b.getBoundingClientRect();
    const dx = (r.left + r.right - a.left - a.right) / 2,
      dy = (r.top + r.bottom - a.top - a.bottom) / 2;
    const along = x * dx + y * dy;
    if (along < 4) continue;
    const cross = Math.abs(x ? dy : dx);
    const split = x ? Math.max(0, r.top - a.bottom, a.top - r.bottom) : Math.max(0, r.left - a.right, a.left - r.right);
    const cost = along + 0.35 * cross + split * 3.1;
    if (cost < best) {
      best = cost;
      next = b;
    }
  }
  if (next) focusButton(next);
}
function back() {
  const button = scope()?.querySelector<HTMLButtonElement>('[data-back]');
  if (button) button.click();
  else if (store.getState().screen === 'paused') store.getState().setScreen('playing');
}
export function useController() {
  useEffect(() => {
    let frame = 0,
      old = new Set<number>(),
      last = '',
      repeat = 0,
      prevDir = '',
      latched = false;
    const reset = store.subscribe((s, p) => {
      if (s.screen !== p.screen) {
        padState.clear();
        latched = true;
      }
    });
    const keyboard = (e: KeyboardEvent) => {
      const st = store.getState();
      if (e.isTrusted && st.activePad) store.setState({ activePad: false });
      if (e.code === 'Escape' && !e.repeat) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (st.binding) store.setState({ binding: null });
        else if (st.screen === 'playing') st.setScreen('paused');
        else back();
      }
      if (
        !(e.target instanceof HTMLInputElement) &&
        st.screen !== 'playing' &&
        e.code.startsWith('Arrow') &&
        !st.binding
      ) {
        e.preventDefault();
        navigate(
          Number(e.code === 'ArrowRight') - Number(e.code === 'ArrowLeft'),
          Number(e.code === 'ArrowDown') - Number(e.code === 'ArrowUp'),
        );
      }
    };
    const pointer = () => {
      document.querySelectorAll('[data-focused]').forEach((b) => b.removeAttribute('data-focused'));
      if (store.getState().activePad) store.setState({ activePad: false });
    };
    const poll = (now: number) => {
      frame = requestAnimationFrame(poll);
      let pad: Gamepad | undefined;
      try {
        pad = Array.from(navigator.getGamepads?.() ?? []).find((p): p is Gamepad => !!p && p.connected !== false);
      } catch {
        /* blocked by embedding browser */
      }
      const id = pad ? pad.id || 'Mando' : '';
      if (id !== last) {
        if (last && store.getState().screen === 'playing') store.getState().setScreen('paused');
        last = id;
        old.clear();
        padState.clear();
        store.setState({ connected: id, activePad: !!id, binding: null });
      }
      if (!pad || document.hidden) return;
      const st = store.getState(),
        o = st.options;
      const held = new Set<number>();
      pad.buttons.forEach((b, i) => {
        if (b?.pressed || b?.value > 0.52) held.add(i);
      });
      const fresh = [...held].filter((i) => !old.has(i));
      old = held;
      const move = gamepadVector(pad.axes, o.deadZone);
      const rx = pad.axes[2] ?? 0,
        ry = pad.axes[3] ?? 0;
      const aiming = Math.hypot(rx, ry) > o.deadZone;
      if (!st.activePad && (fresh.length || move.x || move.z || aiming)) store.setState({ activePad: true });
      padState.turn = st.screen === 'menu' && Math.abs(rx) > o.deadZone ? rx : 0;
      if (st.binding) {
        if (fresh.includes(9)) store.setState({ binding: null });
        else {
          const btn = fresh.find(canBind);
          if (btn !== undefined) {
            st.setOptions({ pad: rebind(o.pad, st.binding, btn) });
            store.setState({ binding: null });
          }
        }
        return;
      }
      if (fresh.includes(9)) {
        if (st.screen === 'playing') st.setScreen('paused');
        else if (st.screen === 'paused') st.setScreen('playing');
        else if (st.screen === 'menu') scope()?.querySelector<HTMLButtonElement>('[data-start]')?.click();
        return;
      }
      if (st.screen === 'playing') {
        padState.x = move.x;
        padState.z = move.z;
        padState.sprint = held.has(o.pad.sprint);
        padState.aim = aiming ? { x: -rx * 4.27, z: 5.14 - ry * 3.41 } : null;
        for (const action of actions)
          if (fresh.includes(o.pad[action])) {
            if (action === 'camera') st.setOptions({ wide: !o.wide });
            else if (action !== 'sprint') padState.queue.add(action);
          }
        return;
      }
      if (st.screen === 'menu' && (fresh.includes(4) || fresh.includes(5)) && document.querySelector('[data-modal]')) {
        const dir = fresh.includes(4) ? '-1' : '1';
        const b = scope()?.querySelector<HTMLButtonElement>('[data-page="' + dir + '"]');
        if (b) {
          b.click();
          focusButton(b);
        }
        return;
      }
      if (st.screen === 'menu' && (fresh.includes(4) || fresh.includes(5)) && !document.querySelector('[data-modal]')) {
        const tabs = [...document.querySelectorAll<HTMLButtonElement>('[data-lobby] nav button')];
        if (tabs.length) {
          const current = tabs.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
          const next = tabs[(current + tabs.length + (fresh.includes(4) ? -1 : 1)) % tabs.length];
          focusButton(next);
          next.click();
        }
        return;
      }
      if (fresh.includes(1)) {
        back();
        return;
      }
      if (fresh.includes(0)) {
        navigate(0, 0, true);
        return;
      }
      const x = Number(held.has(15) || move.x > 0.5) - Number(held.has(14) || move.x < -0.5);
      const y = Number(held.has(13) || move.z < -0.5) - Number(held.has(12) || move.z > 0.5);
      const dir = x ? 'x' + x : y ? 'y' + y : '';
      if (!dir) latched = false;
      if (dir && !latched && (dir !== prevDir || now >= repeat)) {
        navigate(x, x ? 0 : y);
        repeat = now + (dir === prevDir ? 155 : 350);
      }
      prevDir = dir;
    };
    frame = requestAnimationFrame(poll);
    const blur = () => {
      padState.clear();
      if (store.getState().screen === 'playing') store.getState().setScreen('paused');
    };
    window.addEventListener('keydown', keyboard, true);
    window.addEventListener('pointerdown', pointer, true);
    window.addEventListener('blur', blur);
    return () => {
      reset();
      cancelAnimationFrame(frame);
      padState.clear();
      window.removeEventListener('keydown', keyboard, true);
      window.removeEventListener('pointerdown', pointer, true);
      window.removeEventListener('blur', blur);
    };
  }, []);
}
