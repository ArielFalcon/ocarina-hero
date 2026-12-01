import type { Scene } from '../scene';
import { STANDARD_PLACEMENTS } from './layout';

export const scene: Scene = {
  cast: {
    lead: [{ frames: ['star-fox/otter-a', 'star-fox/otter-b'], who: 'otter' }],
    companion: [{ frames: ['star-fox/raccoon'], who: 'raccoon' }, { frames: ['star-fox/robot'], who: 'robot' }],
    runner: [{ frames: ['star-fox/starfighter'], who: 'starfighter', height: 44 }],
    ambient: [{ frames: ['star-fox/planet'], height: 36 }, { frames: ['star-fox/fuel-cell'], height: 36 }],
    effect: [{ frames: ['star-fox/comet'], height: 32 }],
  },
  placements: STANDARD_PLACEMENTS,
};
