import type { Scene } from '../scene';
import { standardPlacementsFor } from './layout';
import { star } from './shared';

const cast: Scene['cast'] = {
  lead: [{ frames: ['star-wars/tie'], who: 'tie' }],
  runner: [{ frames: ['star-wars/tie-run'], who: 'tie', height: 44 }],
  ambient: [{ frames: ['star-wars/planet'], height: 34 }],
  effect: [star],
};

export const scene: Scene = { cast, placements: standardPlacementsFor(cast) };
