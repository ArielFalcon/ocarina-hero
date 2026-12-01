import type { Scene } from '../scene';
import { STANDARD_PLACEMENTS } from './layout';
import { star } from './shared';

export const scene: Scene = {
  cast: {
    lead: [{ frames: ['stranger-things/kid-a', 'stranger-things/kid-b'], who: 'kid' }],
    companion: [{ frames: ['stranger-things/walkie-kid'], who: 'walkie-kid' }, { frames: ['stranger-things/cat'], who: 'cat' }],
    runner: [{ frames: ['stranger-things/bike'], who: 'bike', height: 48 }],
    ambient: [{ frames: ['stranger-things/lights'], height: 24 }, { frames: ['stranger-things/waffles'], height: 36 }, { frames: ['stranger-things/phone-booth'], height: 48 }],
    effect: [star, { frames: ['stranger-things/glow'], height: 36 }],
  },
  placements: STANDARD_PLACEMENTS,
};
