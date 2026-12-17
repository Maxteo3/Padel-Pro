import { useEffect, useRef, useState } from 'react';
import { stadium } from '../../game/audio/stadium';

/**
 * Opening presentation, shown when the game starts. Three shots: the studio card, the stadium
 * lighting up with the crowd and a ball rally, and the title. Any key, click, tap or gamepad
 * button skips to the title; one more continues to the menu.
 */
const TITLE_AT = 5600;

export function Intro({ done }: { done: () => void }) {
  const [phase, setPhase] = useState<'play' | 'title' | 'leaving'>('play');
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const sting = useRef(false);

  useEffect(() => {
    const toTitle = setTimeout(() => setPhase((p) => (p === 'play' ? 'title' : p)), TITLE_AT);
    const leave = () => {
      setPhase('leaving');
      setTimeout(done, 650);
    };
    const press = (e?: Event) => {
      e?.preventDefault();
      stadium.unlock();
      if (!sting.current) {
        sting.current = true;
        setTimeout(() => stadium.introSting(), 60);
      }
      if (phaseRef.current === 'play') setPhase('title');
      else if (phaseRef.current === 'title') leave();
    };
    const key = (e: KeyboardEvent) => {
      if (e.repeat) return;
      e.stopImmediatePropagation();
      press(e);
    };
    let frame = 0;
    let old = 0;
    const poll = () => {
      frame = requestAnimationFrame(poll);
      try {
        const pads = Array.from(navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p);
        const down = pads.reduce((n, p) => n + p.buttons.filter((b) => b.pressed).length, 0);
        if (down > old) press();
        old = down;
      } catch {
        /* gamepads blocked */
      }
    };
    frame = requestAnimationFrame(poll);
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', press);
    return () => {
      clearTimeout(toTitle);
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', press);
    };
  }, [done]);

  return (
    <div className={'intro intro-' + phase} role="dialog" aria-label="Presentación de Pádel Pro Tour">
      <div className="intro-studio">
        <span>PÁDEL PRO STUDIOS</span>
        <small>presenta</small>
      </div>
      <div className="intro-stage" aria-hidden="true">
        <div className="intro-sky" />
        <div className="intro-lights">
          {[0, 1, 2, 3].map((i) => (
            <i key={i} style={{ '--i': i } as React.CSSProperties} />
          ))}
        </div>
        <div className="intro-crowd">
          {Array.from({ length: 3 }, (_, row) => (
            <div key={row} className={'row row-' + row}>
              {Array.from({ length: 34 }, (_, k) => (
                <b
                  key={k}
                  style={
                    {
                      '--d': ((k * 37 + row * 11) % 17) / 17,
                      '--h': 0.8 + (((k * 13 + row * 7) % 9) / 9) * 0.4,
                      '--c': ['#3fb4ff', '#d5fc4c', '#ff5a4f', '#f2f5f8', '#67e2ff', '#ffb62e'][(k + row) % 6],
                    } as React.CSSProperties
                  }
                >
                  {(k + row * 5) % 7 === 0 && <em />}
                </b>
              ))}
            </div>
          ))}
        </div>
        <div className="intro-court">
          <div className="court-floor">
            <span className="l-net" />
            <span className="l-serve a" />
            <span className="l-serve b" />
            <span className="l-center" />
          </div>
        </div>
        <div className="intro-ball">
          <i />
        </div>
      </div>
      {phase !== 'play' && (
      <div className="intro-title">
        <div className="intro-flash" />
        <div className="intro-logo">
          <svg viewBox="0 0 60 38" aria-hidden="true">
            <path d="M10 8h16l-5 5H7zM3 17h16l-2 5H0zM6 26h13l2 5H3z" />
            <circle cx="39" cy="19" r="18" />
            <path d="M22 15q12 6 14-13M56 23q-13-5-14 13" stroke="#0a101c" strokeWidth="2.7" fill="none" />
          </svg>
          <h1>
            PÁDEL<span>PRO</span>
          </h1>
        </div>
        <h2>TOUR</h2>
        <p className="intro-sub">Del club de barrio al Élite Masters</p>
        <ul className="intro-modes">
          <li>Partido rápido</li>
          <li>Cooperativo</li>
          <li>Torneo</li>
          <li>Trayectoria</li>
          <li>Hasta 4 jugadores</li>
        </ul>
        <p className="intro-press">Pulsa cualquier tecla para empezar</p>
      </div>
      )}
      <button className="intro-skip" onClick={(e) => e.currentTarget.blur()}>
        {phase === 'play' ? 'Saltar' : 'Continuar'}
      </button>
    </div>
  );
}
