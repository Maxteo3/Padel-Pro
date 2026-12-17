import { useEffect, useState } from 'react';
import { create } from 'zustand';

/**
 * A short guide to the things players do not discover alone: the ring, choosing a stroke, the wall,
 * playing as a pair and the serve. Six cards, about 90 seconds. It opens before the first match, and
 * again from Controls. Remembered in this browser once finished or skipped.
 */
const SEEN_KEY = 'padel-pro-tutorial-visto';

export function tutorialSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}
function markSeen() {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* No storage: the guide simply opens again next time. */
  }
}

export const useTutorial = create<{ open: boolean; then: (() => void) | null; show: (then?: () => void) => void; close: () => void }>(
  (set) => ({
    open: false,
    then: null,
    show: (then) => set({ open: true, then: then ?? null }),
    close: () => set({ open: false, then: null }),
  }),
);

/** Starts the match, showing the guide first if this browser has never seen it. */
export function startWithGuide(start: () => void) {
  const t = useTutorial.getState();
  // Start pressed again with the guide open (gamepad Start, or a second click): skip it and play.
  if (t.open) {
    markSeen();
    t.close();
    start();
  } else if (tutorialSeen()) start();
  else t.show(start);
}

/** The ring as it looks on court: wide when the ball is far, closing to the stance as it arrives. */
function Ring({ stage }: { stage: 0 | 1 | 2 }) {
  const color = ['#5fd4ff', '#ff9d3c', '#a6ff4d'][stage];
  const r = [40, 28, 19][stage];
  return (
    <svg viewBox="0 0 100 100" width="84" height="84" aria-hidden="true">
      <circle cx="50" cy="50" r="19" fill="none" stroke="#ffffff55" strokeWidth="2" strokeDasharray="4 4" />
      <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="5" />
      <circle cx="50" cy="50" r="3" fill="#fff" />
    </svg>
  );
}

const steps: { title: string; body: string; art?: JSX.Element }[] = [
  {
    title: 'Tu jugador se coloca solo',
    body: 'Soltá la dirección y tu personaje corre al aro celeste, que marca dónde pararte para la próxima pelota. Si preferís, movete vos con WASD, las flechas o el stick izquierdo.',
    art: <Ring stage={0} />,
  },
  {
    title: 'Pegá cuando el aro se cierra',
    body: 'El aro se achica a medida que llega la pelota. Naranja es un golpe bueno; verde y cerrado del todo, un golpe perfecto: más rápido y con más efecto. Pulsá una sola vez Espacio, A o ✕. Si te apurás o te atrasás, el golpe sale flojo y puede irse a la red o afuera.',
    art: (
      <div className="tutorial-rings">
        <Ring stage={0} />
        <Ring stage={1} />
        <Ring stage={2} />
      </div>
    ),
  },
  {
    title: 'Elegí el golpe',
    body: 'Espacio es el golpe normal. C hace una chiquita a los pies del rival que está en la red. G tira un globo por encima. Cuando aparece un rayo con «Pelota alta» o «En subida», R hace el golpe potente: en una pelota alta, remate con salto. Las teclas son las de fábrica; se cambian en Controles.',
  },
  {
    title: 'La pared juega a tu favor',
    body: 'La pelota puede botar en tu campo y rebotar en el cristal: todavía la podés devolver, y muchas veces es más fácil que pegarle antes. Lo que no vale es que tu golpe toque la pared rival sin botar antes: ese punto lo perdés.',
  },
  {
    title: 'Jugás en pareja',
    body: 'Si aparece «Va» junto al nombre de tu compañero, esa pelota es suya: cubrí el lado libre. Si llegás mejor que él, igual podés interceptarla. Q le pide que suba a la red y E que vuelva al fondo.',
  },
  {
    title: 'El saque',
    body: 'Se saca en diagonal, al recuadro contrario, después de dejar picar la pelota. Tenés dos intentos: si fallás los dos es doble falta y el punto es del rival. El que recibe tiene que esperar el bote antes de devolver.',
  },
];

export function Tutorial() {
  const { open, then, close } = useTutorial();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (open) setI(0);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setI((n) => Math.min(steps.length - 1, n + 1));
      if (e.key === 'ArrowLeft') setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!open) return null;
  const step = steps[i];
  const last = i === steps.length - 1;
  const finish = () => {
    markSeen();
    close();
    then?.();
  };
  return (
    <div className="tutorial" role="dialog" aria-modal="true" aria-labelledby="tutorial-title">
      <div className="tutorial-card">
        <small>
          Cómo se juega · {i + 1} de {steps.length}
        </small>
        <h2 id="tutorial-title">{step.title}</h2>
        {step.art && <div className="tutorial-art">{step.art}</div>}
        <p>{step.body}</p>
        <div className="tutorial-dots" aria-hidden="true">
          {steps.map((_, k) => (
            <span key={k} className={k === i ? 'on' : ''} />
          ))}
        </div>
        <footer>
          <button className="mix" onClick={finish}>
            {then ? 'Saltar y jugar' : 'Cerrar'}
          </button>
          <span>
            <button className="mix" disabled={i === 0} onClick={() => setI(i - 1)}>
              Anterior
            </button>
            <button className="go" data-first onClick={() => (last ? finish() : setI(i + 1))}>
              {last ? (then ? 'Empezar partido' : 'Listo') : 'Siguiente'}
            </button>
          </span>
        </footer>
      </div>
    </div>
  );
}
