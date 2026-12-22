import track from '../../public/assets/places/interlagos/v1/track.json';
import terrain from '../../public/assets/places/interlagos/v1/terrain.json';
import surface from '../../public/assets/places/interlagos/v1/surface.json';
import { decodeRuns, type CircuitPack } from '../../src/app/services/challenges/circuit/circuit-pack';

export const interlagos = {
  track, terrain, surface: { ...surface, classes: decodeRuns(surface.runs, surface.cols * surface.rows) },
} as unknown as CircuitPack;
