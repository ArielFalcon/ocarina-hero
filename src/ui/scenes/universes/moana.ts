import type { Scene } from '../scene';
import { STANDARD_PLACEMENTS } from './layout';

export const scene: Scene = {
  cast: {
    lead: [{ frames: ['moana/voyager-a', 'moana/voyager-b'], who: 'voyager' }],
    companion: [{ frames: ['moana/turtle'], who: 'turtle' }, { frames: ['moana/crab'], who: 'crab' }],
    runner: [{ frames: ['moana/canoe'], who: 'canoe', height: 44 }],
    ambient: [{ frames: ['moana/coconut'], height: 34 }, { frames: ['moana/shell'], height: 34 }],
    effect: [{ frames: ['moana/star'], height: 36 }],
  },
  placements: STANDARD_PLACEMENTS,
};
