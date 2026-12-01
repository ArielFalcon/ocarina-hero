import type { Scene } from '../scene';
import { standardPlacementsFor } from './layout';
import { star } from './shared';

const cast: Scene['cast'] = {
  lead: [{ frames: ['super-mario/badger'], who: 'badger' }],
  companion: [{ frames: ['super-mario/toadstool'], who: 'toadstool' }, { frames: ['super-mario/turtle'], who: 'turtle' }],
  ambient: [{ frames: ['super-mario/coin'], height: 32 }],
  effect: [star],
};

export const scene: Scene = { cast, placements: standardPlacementsFor(cast) };
