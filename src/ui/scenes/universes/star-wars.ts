import type { Scene } from '../scene';
import { STANDARD_PLACEMENTS } from './layout';
import { star } from './shared';

export const scene: Scene = {
  cast: {
    lead: [{ frames: ['star-wars/pilot-a', 'star-wars/pilot-b'], who: 'pilot' }],
    companion: [{ frames: ['star-wars/robot'], who: 'robot' }, { frames: ['star-wars/alien'], who: 'alien' }, { frames: ['star-wars/tie'], who: 'tie' }],
    runner: [{ frames: ['star-wars/tie-run'], who: 'tie', height: 44 }],
    ambient: [{ frames: ['star-wars/planet'], height: 34 }],
    effect: [star],
  },
  placements: STANDARD_PLACEMENTS,
};
