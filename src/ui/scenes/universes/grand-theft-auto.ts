import type { Scene } from '../scene';
import { STANDARD_PLACEMENTS } from './layout';

export const scene: Scene = {
  cast: {
    lead: [{ frames: ['grand-theft-auto/cj-a', 'grand-theft-auto/cj-b'], who: 'cj' }],
    companion: [
      { frames: ['grand-theft-auto/sweet-a', 'grand-theft-auto/sweet-b'], who: 'sweet' },
      { frames: ['grand-theft-auto/smoke-a', 'grand-theft-auto/smoke-b'], who: 'smoke' },
    ],
    runner: [{ frames: ['grand-theft-auto/lowrider'], who: 'lowrider', height: 52 }],
    ambient: [{ frames: ['grand-theft-auto/palm'], height: 44 }, { frames: ['grand-theft-auto/sprinkler'], height: 36 }],
    effect: [{ frames: ['grand-theft-auto/pigeon'], height: 40 }],
  },
  placements: STANDARD_PLACEMENTS,
};
