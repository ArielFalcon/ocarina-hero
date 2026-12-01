import type { Scene } from '../scene';
import { standardPlacementsFor } from './layout';
import { star } from './shared';

const cast: Scene['cast'] = {
  lead: [{ frames: ['super-mario/badger-a', 'super-mario/badger'], who: 'badger' }],
  companion: [{ frames: ['super-mario/toadstool'], who: 'toadstool' }, { frames: ['super-mario/turtle'], who: 'turtle' }],
  ambient: [{ frames: ['super-mario/coin'], height: 32 }, { frames: ['super-mario/pipe'], height: 40 }, { frames: ['super-mario/brick'], height: 32 }, { frames: ['super-mario/gold-block'], height: 32 }, { frames: ['super-mario/mushroom'], height: 36 }],
  runner: [{ frames: ['super-mario/critter'], who: 'critter', height: 44 }],
  effect: [star],
};

export const scene: Scene = { cast, placements: standardPlacementsFor(cast) };
