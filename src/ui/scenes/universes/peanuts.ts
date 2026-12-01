import type { Scene } from '../scene';
import { STANDARD_PLACEMENTS } from './layout';

export const scene: Scene = {
  cast: {
    lead: [{ frames: ['peanuts/boy-a', 'peanuts/boy-b'], who: 'boy' }],
    companion: [{ frames: ['peanuts/dog'], who: 'dog' }, { frames: ['peanuts/girl'], who: 'girl' }],
    runner: [{ frames: ['peanuts/robin'], who: 'robin', height: 44 }],
    ambient: [{ frames: ['peanuts/tree'], height: 40 }, { frames: ['peanuts/piano'], height: 36 }, { frames: ['peanuts/doghouse'], height: 44 }],
    effect: [{ frames: ['peanuts/note'], height: 36 }],
  },
  placements: STANDARD_PLACEMENTS,
};
