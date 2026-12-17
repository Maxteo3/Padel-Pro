import { useMemo } from 'react';
import { buildRig } from './rig';
import type { PlayerProfile } from './roster';

export function usePlayerRig(profile: PlayerProfile) {
  return useMemo(() => buildRig(profile), [profile]);
}
