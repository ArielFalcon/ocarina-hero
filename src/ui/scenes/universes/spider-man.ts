import type { Scene } from '../scene';
import { standardPlacementsFor } from './layout';
import { star } from './shared';

const cast: Scene['cast'] = {
  lead: [{ frames: ['spider-man/acrobat-a', 'spider-man/acrobat-b'], who: 'acrobat' }],
  companion: [{ frames: ['spider-man/photographer'], who: 'photographer' }, { frames: ['spider-man/pigeon'], who: 'pigeon' }],
  runner: [{ frames: ['spider-man/taxi'], who: 'taxi', height: 44 }],
  ambient: [{ frames: ['spider-man/hydrant'], height: 40 }, { frames: ['spider-man/pizza'], height: 36 }, { frames: ['spider-man/water-tower'], height: 48 }],
  effect: [star, { frames: ['spider-man/burst'], height: 40 }, { frames: ['spider-man/web'], height: 40 }],
};

export const scene: Scene = { cast, placements: standardPlacementsFor(cast) };
