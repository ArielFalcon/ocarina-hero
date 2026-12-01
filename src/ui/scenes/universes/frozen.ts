import type { Scene } from '../scene';
import { STANDARD_PLACEMENTS } from './layout';

export const scene: Scene = {
  cast: {
    lead: [{ frames: ['frozen/mage-a', 'frozen/mage-b'], who: 'mage' }],
    companion: [{ frames: ['frozen/elk'], who: 'elk' }, { frames: ['frozen/penguin'], who: 'penguin' }],
    runner: [{ frames: ['frozen/sled'], who: 'sled', height: 44 }],
    ambient: [{ frames: ['frozen/crystal'], height: 36 }, { frames: ['frozen/lantern'], height: 40 }, { frames: ['frozen/fir'], height: 48 }],
    effect: [{ frames: ['frozen/snowflake'], height: 40 }],
  },
  placements: STANDARD_PLACEMENTS,
};
