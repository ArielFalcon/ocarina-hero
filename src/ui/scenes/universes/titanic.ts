import type { Scene } from '../scene';
import { standardPlacementsFor } from './layout';

const cast: Scene['cast'] = {
  lead: [{ frames: ['titanic/traveller-a', 'titanic/traveller-b'], who: 'traveller' }],
  companion: [{ frames: ['titanic/sailor'], who: 'sailor' }],
  runner: [{ frames: ['titanic/liner'], who: 'liner', height: 48 }],
  ambient: [{ frames: ['titanic/lifebuoy'], height: 36 }],
  effect: [{ frames: ['titanic/heart'], height: 36 }],
};

export const scene: Scene = { cast, placements: standardPlacementsFor(cast) };
