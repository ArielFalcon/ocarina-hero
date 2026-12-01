import type { Scene } from '../scene';
import { STANDARD_PLACEMENTS } from './layout';

export const scene: Scene = {
  cast: {
    lead: [{ frames: ['aladdin/traveller-a', 'aladdin/traveller-b'], who: 'traveller' }],
    companion: [{ frames: ['aladdin/spirit'], who: 'spirit' }, { frames: ['aladdin/camel'], who: 'camel' }],
    runner: [{ frames: ['aladdin/carpet'], who: 'carpet', height: 48 }],
    ambient: [{ frames: ['aladdin/lamp'], height: 40 }, { frames: ['aladdin/pomegranate'], height: 36 }, { frames: ['aladdin/lantern'], height: 44 }, { frames: ['aladdin/planter'], height: 40 }],
    effect: [{ frames: ['aladdin/sparkle'], height: 40 }],
  },
  placements: STANDARD_PLACEMENTS,
};
