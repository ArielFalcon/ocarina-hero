import type { Scene } from '../scene';
import { standardPlacementsFor } from './layout';
import { star } from './shared';

const cast: Scene['cast'] = {
  lead: [{ frames: ['lord-of-the-rings/traveller-a', 'lord-of-the-rings/traveller-b'], who: 'traveller' }],
  companion: [{ frames: ['lord-of-the-rings/wizard'], who: 'wizard' }, { frames: ['lord-of-the-rings/miner'], who: 'miner' }],
  ambient: [{ frames: ['lord-of-the-rings/scroll'], height: 28 }, { frames: ['lord-of-the-rings/ring'], height: 28 }, { frames: ['lord-of-the-rings/hill-door'], height: 32 }],
  runner: [{ frames: ['lord-of-the-rings/eagle'], who: 'eagle', height: 44 }],
  effect: [star, { frames: ['lord-of-the-rings/leaf'], height: 32 }],
};

export const scene: Scene = { cast, placements: standardPlacementsFor(cast) };
