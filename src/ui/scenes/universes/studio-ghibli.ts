import type { Scene } from '../scene';
import { STANDARD_PLACEMENTS } from './layout';

export const scene: Scene = {
  cast: {
    lead: [{ frames: ['studio-ghibli/spirit', 'studio-ghibli/spirit-b'], who: 'spirit' }],
    companion: [{ frames: ['studio-ghibli/girl'], who: 'girl' }, { frames: ['studio-ghibli/fox'], who: 'fox' }],
    runner: [{ frames: ['studio-ghibli/crane'], who: 'crane', height: 48 }],
    ambient: [{ frames: ['studio-ghibli/acorn'], height: 34 }, { frames: ['studio-ghibli/lantern'], height: 40 }, { frames: ['studio-ghibli/bus-stop'], height: 44 }, { frames: ['studio-ghibli/camphor-tree'], height: 48 }],
    effect: [{ frames: ['studio-ghibli/leaf'], height: 36 }],
  },
  placements: STANDARD_PLACEMENTS,
};
