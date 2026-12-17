import { create } from 'zustand';
import {
  DEFAULT_SETTINGS,
  type BallPhysicsParams,
  type PhysicsSettings,
  type SurfaceId,
  type SurfaceMaterial,
} from '../game/physics/ballParams';

/**
 * Editable physics settings. The simulation reads them once per outer step through
 * a getter, so changes apply on the next step without re-creating the ball.
 * Writes replace the settings object, which keeps the getter cheap and the state immutable.
 */
interface PhysicsStoreState {
  settings: PhysicsSettings;
  patchBall: (patch: Partial<BallPhysicsParams>) => void;
  patchSurface: (id: SurfaceId, patch: Partial<SurfaceMaterial>) => void;
  resetDefaults: () => void;
}

export const usePhysicsStore = create<PhysicsStoreState>((set) => ({
  settings: DEFAULT_SETTINGS,
  patchBall: (patch) =>
    set((s) => ({ settings: { ...s.settings, ball: { ...s.settings.ball, ...patch } } })),
  patchSurface: (id, patch) =>
    set((s) => ({
      settings: {
        ...s.settings,
        surfaces: { ...s.settings.surfaces, [id]: { ...s.settings.surfaces[id], ...patch } },
      },
    })),
  resetDefaults: () => set({ settings: DEFAULT_SETTINGS }),
}));
