import type { Scene } from '../scene';
import { STANDARD_PLACEMENTS } from './layout';

const hero = (colour: string) => ({ frames: [`power-rangers/hero-${colour}`], who: colour });

export const scene: Scene = {
  cast: {
    lead: [{ frames: ['power-rangers/hero-red-a', 'power-rangers/hero-red-b'], who: 'red' }],
    companion: [hero('blue'), hero('yellow'), hero('pink')],
    runner: [{ frames: ['power-rangers/robo-dino'], who: 'robo-dino', height: 52 }],
    ambient: [{ frames: ['power-rangers/badge'], height: 32 }, { frames: ['power-rangers/walkie'], height: 40 }, { frames: ['power-rangers/robot'], height: 48 }],
    effect: [{ frames: ['power-rangers/burst'], height: 40 }],
  },
  placements: STANDARD_PLACEMENTS,
};
