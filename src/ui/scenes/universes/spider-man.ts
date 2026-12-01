import type { Scene } from '../scene';
import { standardPlacementsFor } from './layout';
import { star } from './shared';

const cast: Scene['cast'] = {
  lead: [{ frames: ['spider-man/photographer'], who: 'photographer' }],
  companion: [{ frames: ['spider-man/pigeon'], who: 'pigeon' }],
  runner: [{ frames: ['spider-man/taxi'], who: 'taxi', height: 44 }],
  ambient: [{ frames: ['spider-man/hydrant'], height: 40 }, { frames: ['spider-man/pizza'], height: 36 }, { frames: ['spider-man/water-tower'], height: 48 }],
  effect: [star, { frames: ['spider-man/web'], height: 40 }],
};

export const scene: Scene = { cast, placements: standardPlacementsFor(cast) };
