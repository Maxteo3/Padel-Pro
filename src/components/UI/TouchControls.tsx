import { useEffect, useRef, type PointerEvent } from 'react';
import { touchState as stick } from '../../game/input/touch';
import { ACTION_NAME, type Action } from '../../game/input/controls';

export function TouchControls({ serve }: { serve: boolean }) {
  const id = useRef<number | null>(null);
  const knob = useRef<HTMLSpanElement>(null);
  function reset() {
    id.current = null;
    stick.tilt(0, 0);
    if (knob.current) knob.current.style.transform = '';
  }
  useEffect(() => {
    const cancel = () => {
      reset();
      stick.clear();
    };
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', cancel);
    return () => {
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', cancel);
      cancel();
    };
  }, []);
  function move(e: PointerEvent<HTMLDivElement>) {
    if (id.current !== e.pointerId) return;
    const box = e.currentTarget.getBoundingClientRect();
    const r = box.width / 2;
    stick.tilt((e.clientX - box.left - r) / (0.72 * r), (box.top + r - e.clientY) / (0.72 * r));
    if (knob.current)
      knob.current.style.transform = 'translate(' + stick.x * r * 0.65 + 'px,' + -stick.z * r * 0.65 + 'px)';
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerId === id.current) reset();
  }
  function key(action: Action, text: string) {
    return (
      <button
        aria-label={ACTION_NAME[action]}
        className={'touch-' + action}
        onPointerDown={(e) => {
          e.preventDefault();
          stick.queue.add(action);
        }}
        onClick={(e) => {
          if (!e.detail) stick.queue.add(action);
        }}
      >
        {text}
      </button>
    );
  }
  return (
    <div className="touch-deck" onContextMenu={(e) => e.preventDefault()}>
      <div className="touch-left">
        <div className="partner-buttons">
          {key('net', 'Red')}
          {key('back', 'Fondo')}
        </div>
        <div
          className="touch-stick"
          aria-label="Mover y correr"
          onPointerDown={(e) => {
            if (id.current !== null) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            id.current = e.pointerId;
            move(e);
          }}
          onPointerMove={move}
          onPointerCancel={end}
          onPointerUp={end}
          onLostPointerCapture={end}
        >
          <span ref={knob} />
        </div>
      </div>
      <div className="touch-right">
        {key('jump', 'Salto')}
        {key('lob', 'Globo')}
        {key('chiquita', 'Corta')}
        {key('power', 'Potente')}
        {key('hit', serve ? 'Sacar' : 'Golpear')}
      </div>
    </div>
  );
}
