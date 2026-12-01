import type { Scene } from '../scene';
import { STANDARD_PLACEMENTS } from './layout';

export const scene: Scene = {
  cast: {
    lead: [{ frames: ['elder-scrolls/adventurer-a', 'elder-scrolls/adventurer-b'], who: 'adventurer' }],
    companion: [{ frames: ['elder-scrolls/dragon'], who: 'dragon' }, { frames: ['elder-scrolls/elder'], who: 'elder' }],
    runner: [{ frames: ['elder-scrolls/dragon-flight'], who: 'dragon', height: 48 }],
    ambient: [{ frames: ['elder-scrolls/tankard'], height: 36 }, { frames: ['elder-scrolls/sweetroll'], height: 32 }, { frames: ['elder-scrolls/standing-stone'], height: 40 }],
    effect: [{ frames: ['elder-scrolls/rune'], height: 36 }],
  },
  placements: STANDARD_PLACEMENTS,
};
