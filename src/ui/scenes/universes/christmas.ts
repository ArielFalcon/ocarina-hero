import type { Scene } from '../scene';
import { standardPlacementsFor } from './layout';
import { star } from './shared';

const cast: Scene['cast'] = {
  lead: [{ frames: ['christmas/tree'], who: 'tree' }],
  companion: [{ frames: ['christmas/fireplace'], who: 'fireplace' }],
  ambient: [{ frames: ['christmas/gifts'], height: 36 }, { frames: ['christmas/fire'], height: 34 }],
  effect: [star],
};

export const scene: Scene = { cast, placements: standardPlacementsFor(cast) };
