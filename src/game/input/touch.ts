import type { Action } from './controls';
import { radialDeadZone } from './inputMath';
export const touchState = {
  x: 0,
  z: 0,
  sprint: false,
  queue: new Set<Action>(),
  tilt(x: number, up: number) {
    const v = radialDeadZone(x, up, 0.1);
    this.x = v.x;
    this.z = v.z;
    this.sprint = Math.hypot(v.x, v.z) > 0.84;
  },
  clear() {
    this.tilt(0, 0);
    this.queue.clear();
  },
};
