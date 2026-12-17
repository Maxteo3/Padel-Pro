import { Floor } from './Floor';
import { Walls } from './Walls';
import { Net } from './Net';

/** Complete padel court: playing surface, glass and mesh enclosure, and net. */
export function Court({ openView = false, split = false }: { openView?: boolean; split?: boolean }) {
  return (
    <group>
      <Floor />
      <Walls openView={openView} split={split} />
      <Net />
    </group>
  );
}
