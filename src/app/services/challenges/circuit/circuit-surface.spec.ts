import * as THREE from 'three';
import { circuitGround } from './circuit-ground';
import { loadCircuit } from './circuit-pack';
import { circuitRoute } from './circuit-track';

describe('Interlagos ground', () => {
  it('keeps the venue triangles below both decks, including their banked edges and pit joins', async () => {
    const route = circuitRoute(await loadCircuit());
    const grass = new THREE.MeshStandardMaterial();
    const floor = circuitGround(route, { pilotGrass: grass });
    for (const strip of [route.track, route.pit]) {
      let intrusion = -Infinity;
      for (let i = 0; i < strip.segments; i++) {
        for (const offset of [-strip.right[i], 0, strip.left[i]]) {
          const [x, z] = strip.point(i, offset);
          const deck = route.surfaceSample(x, z).height;
          intrusion = Math.max(intrusion, floor.height(x, z) - deck);
        }
      }
      expect(intrusion).withContext(strip.closed ? 'Circuit' : 'Pit').toBeLessThan(0);
    }
    for (const mesh of floor.meshes) mesh.geometry.dispose();
    grass.dispose();
  });
});
