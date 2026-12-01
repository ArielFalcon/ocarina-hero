import type { Scene } from '../scene';
import { STANDARD_PLACEMENTS } from './layout';

export const scene: Scene = {
  cast: {
    lead: [{ frames: ['minecraft/miner', 'minecraft/miner-b'], who: 'miner' }],
    companion: [{ frames: ['minecraft/sheep'], who: 'sheep' }, { frames: ['minecraft/frog'], who: 'frog' }],
    runner: [{ frames: ['minecraft/bunny'], who: 'bunny', height: 48 }],
    ambient: [{ frames: ['minecraft/grass-block'], height: 36 }, { frames: ['minecraft/crate'], height: 36 }],
    effect: [{ frames: ['minecraft/gem'], height: 40 }],
  },
  placements: STANDARD_PLACEMENTS,
};
