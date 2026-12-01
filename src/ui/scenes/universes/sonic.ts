import type { Scene } from '../scene';
import { STANDARD_PLACEMENTS } from './layout';

export const scene: Scene = {
  cast: {
    lead: [{ frames: ['sonic/hedgehog-a', 'sonic/hedgehog-b'], who: 'hedgehog' }],
    companion: [{ frames: ['sonic/squirrel'], who: 'squirrel' }, { frames: ['sonic/mole'], who: 'mole' }],
    runner: [{ frames: ['sonic/roll'], who: 'hedgehog', height: 48 }],
    ambient: [{ frames: ['sonic/ring'], height: 36 }, { frames: ['sonic/spring'], height: 40 }, { frames: ['sonic/sunflower'], height: 44 }, { frames: ['sonic/loop'], height: 44 }],
    effect: [{ frames: ['sonic/sparkle'], height: 40 }],
  },
  placements: STANDARD_PLACEMENTS,
};
