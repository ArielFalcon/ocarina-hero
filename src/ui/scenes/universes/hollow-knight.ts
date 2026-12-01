import type { Scene } from '../scene';
import { STANDARD_PLACEMENTS } from './layout';

export const scene: Scene = {
  cast: {
    lead: [{ frames: ['hollow-knight/ladybug-a', 'hollow-knight/ladybug-b'], who: 'ladybug' }],
    companion: [{ frames: ['hollow-knight/snail'], who: 'snail' }, { frames: ['hollow-knight/moth'], who: 'moth' }],
    runner: [{ frames: ['hollow-knight/pill-bug'], who: 'pill-bug', height: 44 }],
    ambient: [{ frames: ['hollow-knight/lantern'], height: 40 }, { frames: ['hollow-knight/mushroom'], height: 32 }, { frames: ['hollow-knight/bench'], height: 32 }],
    effect: [{ frames: ['hollow-knight/spark'], height: 40 }],
  },
  placements: STANDARD_PLACEMENTS,
};
