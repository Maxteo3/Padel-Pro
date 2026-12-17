import { useEffect } from 'react';
import { useGameStore } from '../../stores/gameStore';
import { LAUNCH_PRESETS, PRESET_ORDER, type LaunchPresetName } from '../../game/ball/ballConfig';
import { DebugPanel } from './DebugPanel';
import { DEBUG_KEY } from '../../game/input/bindings';

const KEY_TO_PRESET: Record<string, LaunchPresetName> = {
  Digit1: PRESET_ORDER[0],
  Digit2: PRESET_ORDER[1],
  Digit3: PRESET_ORDER[2],
  Digit4: PRESET_ORDER[3],
  Digit5: PRESET_ORDER[4],
  Digit6: PRESET_ORDER[5],
};

function isTextEntry(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) {
    return !['range', 'button', 'checkbox', 'radio', 'submit', 'reset'].includes(target.type);
  }
  return false;
}

export function Hud() {
  const floorBounces = useGameStore((s) => s.floorBounces);
  const activePreset = useGameStore((s) => s.activePreset);
  const lastEvent = useGameStore((s) => s.lastEvent);
  const telemetry = useGameStore((s) => s.telemetry);
  const playerTelemetry = useGameStore((s) => s.playerTelemetry);
  const lastShot = useGameStore((s) => s.lastShot);
  const shotCount = useGameStore((s) => s.shotCount);
  const debugVisible = useGameStore((s) => s.debugVisible);
  const spawnBall = useGameStore((s) => s.spawnBall);
  const resetBall = useGameStore((s) => s.resetBall);
  const toggleDebug = useGameStore((s) => s.toggleDebug);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Ignore typing in text fields only. Sliders and buttons keep the shortcuts working.
      if (isTextEntry(e.target)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        spawnBall('flat');
      } else if (e.code === 'KeyG') {
        spawnBall('drop');
      } else if (e.code === 'KeyR') {
        resetBall();
      } else if (e.code === DEBUG_KEY) {
        toggleDebug();
      } else if (KEY_TO_PRESET[e.code]) {
        spawnBall(KEY_TO_PRESET[e.code]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [spawnBall, resetBall, toggleDebug]);

  return (
    <>
      <header className="hud-title">
        <h1>PADEL PRO</h1>
        <span className="hud-badge">Alpha 0.3 · Etapa 3</span>
      </header>

      <section className="hud-panel" aria-label="Controles de prueba">
        <div className="hud-row">
          {PRESET_ORDER.map((name, i) => (
            <button key={name} type="button" onClick={() => spawnBall(name)}>
              {LAUNCH_PRESETS[name].label} <kbd>{i + 1}</kbd>
            </button>
          ))}
        </div>
        <div className="hud-row hud-row-secondary">
          <button type="button" onClick={() => resetBall()}>
            Reiniciar <kbd>R</kbd>
          </button>
          <button type="button" onClick={() => toggleDebug()} aria-pressed={debugVisible}>
            Depuración <kbd>F3</kbd>
          </button>
        </div>

        <div className="hud-stats">
          <span>
            Pelota: <strong>{activePreset ? LAUNCH_PRESETS[activePreset].label : 'sin lanzar'}</strong>
          </span>
          <span>
            Impactos en suelo: <strong data-testid="floor-bounces">{floorBounces}</strong>
          </span>
          {lastEvent && <span className="hud-event">{lastEvent}</span>}
        </div>

        <div className="hud-stats hud-telemetry" data-testid="ball-telemetry">
          {telemetry ? (
            <>
              <span>
                Posición (m): <strong>{telemetry.x.toFixed(2)}, {telemetry.y.toFixed(2)}, {telemetry.z.toFixed(2)}</strong>
              </span>
              <span>
                Velocidad: <strong>{telemetry.speed.toFixed(1)} m/s</strong>
              </span>
              <span>
                Giro: <strong>{Math.round(telemetry.spinRpm)} rpm</strong>
              </span>
            </>
          ) : (
            <span>Telemetría: sin pelota</span>
          )}
        </div>

        <div className="hud-stats hud-telemetry" data-testid="player-telemetry">
          {playerTelemetry ? (
            <>
              <span>
                Jugador (m): <strong>{playerTelemetry.x.toFixed(2)}, {playerTelemetry.z.toFixed(2)}</strong>
              </span>
              <span>
                Velocidad: <strong>{playerTelemetry.speed.toFixed(1)} m/s</strong>
              </span>
              <span>
                Estado: <strong data-testid="player-state">{playerTelemetry.stateLabel}</strong>
              </span>
              <span>
                Entrada: <strong>{playerTelemetry.inputSource === 'none' ? 'ninguna' : playerTelemetry.inputSource}</strong>
              </span>
            </>
          ) : (
            <span>Jugador: sin datos</span>
          )}
        </div>

        <div className="hud-stats" data-testid="last-shot">
          {lastShot ? (
            lastShot.outcome === 'hit' ? (
              <span>
                Último golpe #{shotCount}: <strong>{lastShot.label}</strong> · {lastShot.timing} · sweet {lastShot.sweetPct}% ·{' '}
                <strong>{lastShot.outgoingSpeed?.toFixed(1)} m/s</strong> · {Math.round(lastShot.spinRpm ?? 0)} rpm
              </span>
            ) : (
              <span>
                Último golpe #{shotCount}: <strong>{lastShot.label}</strong> · al aire
              </span>
            )
          ) : (
            <span>Golpes: J drive · K revés · L volea · H volea de revés · I globo · O bandeja · P víbora · U remate</span>
          )}
        </div>

        <p className="hud-hint">
          Jugador: WASD o stick izquierdo · Shift o RB para sprint · F o botón A para saltar · Rueda y arrastre para la cámara
        </p>
      </section>

      {debugVisible && <DebugPanel />}
    </>
  );
}
