import { useGameStore } from '../../stores/gameStore';
import { usePhysicsStore } from '../../stores/physicsStore';
import type { BallPhysicsParams, SurfaceId, SurfaceMaterial } from '../../game/physics/ballParams';
import { DEFAULT_SETTINGS } from '../../game/physics/ballParams';

interface SliderSpec {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  unit?: string;
  onChange: (v: number) => void;
}

function Slider({ label, min, max, step, value, unit, onChange }: SliderSpec) {
  return (
    <label className="dbg-slider">
      <span className="dbg-label">
        {label}
        <strong>
          {value.toFixed(step < 0.01 ? 3 : 2)}
          {unit ?? ''}
        </strong>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

export function DebugPanel() {
  const telemetry = useGameStore((s) => s.telemetry);
  const settings = usePhysicsStore((s) => s.settings);
  const patchBall = usePhysicsStore((s) => s.patchBall);
  const patchSurface = usePhysicsStore((s) => s.patchSurface);
  const resetDefaults = usePhysicsStore((s) => s.resetDefaults);

  const ballSlider = (
    key: keyof BallPhysicsParams,
    label: string,
    min: number,
    max: number,
    step: number,
    unit?: string,
  ): SliderSpec => ({
    label,
    min,
    max,
    step,
    unit,
    value: settings.ball[key],
    onChange: (v) => patchBall({ [key]: v } as Partial<BallPhysicsParams>),
  });

  const surfaceSlider = (
    id: SurfaceId,
    key: keyof SurfaceMaterial,
    label: string,
  ): SliderSpec => ({
    label,
    min: 0,
    max: 1,
    step: 0.01,
    value: settings.surfaces[id][key],
    onChange: (v) => patchSurface(id, { [key]: v } as Partial<SurfaceMaterial>),
  });

  const sameAsDefault = JSON.stringify(settings) === JSON.stringify(DEFAULT_SETTINGS);

  return (
    <aside className="dbg-panel" aria-label="Panel de depuración de física" data-testid="debug-panel">
      <h2>Depuración de física</h2>

      <div className="dbg-readout" data-testid="debug-readout">
        {telemetry ? (
          <>
            <div>
              Velocidad: <strong>{telemetry.vx.toFixed(2)}, {telemetry.vy.toFixed(2)}, {telemetry.vz.toFixed(2)}</strong> m/s
            </div>
            <div>
              Rapidez: <strong>{telemetry.speed.toFixed(2)} m/s</strong> · Giro: <strong>{Math.round(telemetry.spinRpm)} rpm</strong>
            </div>
            <div>
              Parámetro de giro S: <strong>{telemetry.spinParam.toFixed(3)}</strong> · Tiempo sim: <strong>{telemetry.simTime.toFixed(2)} s</strong>
            </div>
            <div>
              Último contacto: <strong>{telemetry.lastSurface ?? '—'}</strong>
              {telemetry.lastSliding !== null && (
                <> · {telemetry.lastSliding ? 'deslizando' : 'agarre'}</>
              )}
            </div>
            <div className="dbg-meta">
              Paso fijo 1/60 s · 20 subpasos (1/1200 s) · Estado: {telemetry.outReason ? `fuera (${telemetry.outReason})` : 'en juego'}
            </div>
          </>
        ) : (
          <div>Sin pelota. Lanzá una para ver la telemetría.</div>
        )}
      </div>

      <h3>Pelota</h3>
      <Slider {...ballSlider('mass', 'Masa', 0.04, 0.07, 0.001, ' kg')} />
      <Slider {...ballSlider('airDensity', 'Densidad del aire', 0.8, 1.4, 0.01, ' kg/m³')} />
      <Slider {...ballSlider('restitution', 'Restitución propia', 0, 1, 0.01)} />
      <Slider {...ballSlider('friction', 'Fricción propia', 0, 1.5, 0.01)} />
      <Slider {...ballSlider('dragCoefficient', 'Cd (arrastre)', 0, 1.2, 0.01)} />
      <Slider {...ballSlider('magnusLiftSlope', 'Pendiente de sustentación Magnus', 0, 0.5, 0.01)} />
      <Slider {...ballSlider('spinDecayRate', 'Decaimiento del giro', 0, 2, 0.01, ' 1/s')} />
      <Slider {...ballSlider('rollingResistance', 'Resistencia a la rodadura', 0, 0.2, 0.001)} />

      <h3>Superficies</h3>
      <Slider {...surfaceSlider('turf', 'restitution', 'Suelo · restitución')} />
      <Slider {...surfaceSlider('turf', 'friction', 'Suelo · fricción')} />
      <Slider {...surfaceSlider('glass', 'restitution', 'Cristal · restitución')} />
      <Slider {...surfaceSlider('mesh', 'restitution', 'Malla · restitución')} />
      <Slider {...surfaceSlider('net', 'restitution', 'Red · restitución')} />

      <button type="button" className="dbg-reset" onClick={() => resetDefaults()} disabled={sameAsDefault}>
        Restaurar valores por defecto
      </button>
    </aside>
  );
}
