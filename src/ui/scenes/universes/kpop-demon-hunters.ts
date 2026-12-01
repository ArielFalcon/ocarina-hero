import type { Scene } from '../scene';
import { STANDARD_PLACEMENTS } from './layout';

export const scene: Scene = {
  cast: {
    lead: [{ frames: ['kpop-demon-hunters/idol', 'kpop-demon-hunters/idol-b'], who: 'idol' }],
    companion: [{ frames: ['kpop-demon-hunters/dancer'], who: 'dancer' }, { frames: ['kpop-demon-hunters/fox'], who: 'fox' }],
    runner: [{ frames: ['kpop-demon-hunters/fox-leap'], who: 'fox', height: 48 }],
    ambient: [{ frames: ['kpop-demon-hunters/lightstick'], height: 40 }, { frames: ['kpop-demon-hunters/speaker'], height: 36 }, { frames: ['kpop-demon-hunters/lightsticks'], height: 44 }],
    effect: [{ frames: ['kpop-demon-hunters/spark'], height: 40 }],
  },
  placements: STANDARD_PLACEMENTS,
};
