import type { Scene } from '../scene';
import { STANDARD_PLACEMENTS } from './layout';

export const scene: Scene = {
  cast: {
    lead: [{ frames: ['final-fantasy-vii/engineer-a', 'final-fantasy-vii/engineer-b'], who: 'engineer' }],
    companion: [{ frames: ['final-fantasy-vii/lamplighter'], who: 'lamplighter' }, { frames: ['final-fantasy-vii/owl'], who: 'owl' }],
    runner: [{ frames: ['final-fantasy-vii/airship'], who: 'airship', height: 48 }],
    ambient: [{ frames: ['final-fantasy-vii/flowers'], height: 40 }, { frames: ['final-fantasy-vii/crystal'], height: 36 }],
    effect: [{ frames: ['final-fantasy-vii/meteor'], height: 32 }],
  },
  placements: STANDARD_PLACEMENTS,
};
