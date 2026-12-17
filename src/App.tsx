import { useCallback, useEffect, useMemo, useState } from 'react';
import { inputManager } from './game/input/InputManager';
import { GameScene } from './game/Scene';
import { Hud } from './components/UI/Hud';
import { MatchView } from './game/match/MatchView';
import { MatchUi } from './components/UI/MatchUi';
import { Intro } from './components/UI/Intro';
import { useMatchStore } from './stores/matchStore';

/** Graceful handling of hardware without WebGL: explain instead of rendering a blank page. */
function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export default function App() {
  const webgl = useMemo(() => hasWebGL(), []);

  useEffect(() => inputManager.attach(window), []);

  if (!webgl) {
    return (
      <div className="unsupported">
        <h1>PADEL PRO</h1>
        <p>Este navegador o dispositivo no tiene WebGL disponible, que es necesario para la vista 3D.</p>
        <p>Probá con una versión reciente de Chrome, Edge, Firefox o Safari, y verificá que la aceleración por hardware esté activada.</p>
      </div>
    );
  }

  // ?modo=pruebas keeps the physics test bench (presets, debug panel) as it was.
  if (new URLSearchParams(window.location.search).get('modo') === 'pruebas') {
    return (
      <div className="app">
        <GameScene />
        <Hud />
      </div>
    );
  }

  return <MatchApp />;
}

function MatchApp() {
  const engine = useMatchStore((s) => s.engine);
  const screen = useMatchStore((s) => s.screen);
  const matchId = useMatchStore((s) => s.matchId);
  // The intro plays once per visit when the option is on (Ajustes > Intro al entrar).
  const [intro, setIntro] = useState(() => useMatchStore.getState().options.intro && !navigator.webdriver);
  const done = useCallback(() => setIntro(false), []);
  return (
    <div className="app match-root">
      {engine && screen !== 'menu' && <MatchView key={matchId} engine={engine} />}
      <MatchUi />
      {intro && <Intro done={done} />}
    </div>
  );
}
