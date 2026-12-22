import * as T from 'three';
import { SerraFog } from '../../graphics/campos-atmosphere';
import { animeCoat } from '../../graphics/anime-coat';
import { buildSky } from '../../graphics/base-resources';
import { DriveSky } from '../../graphics/drive-sky';
import { footbridge } from './circuit-bridge';
import { eventMaterials } from './circuit-event';
import { circuitGround } from './circuit-ground';
import { loadCircuit } from './circuit-pack';
import { paddock } from './circuit-paddock';
import { grandstands } from './circuit-stands';
import { circuitRoute } from './circuit-track';

describe('Interlagos scenery', () => {
  it('retains the illustrated clouds without drawing ridges and restores them in the drift challenge', () => {
    const sky = new DriveSky(), scene = new T.Scene(), camera = new T.PerspectiveCamera();
    const { skyDome, skyMat } = buildSky();
    const previous = animeCoat.value;
    try {
      animeCoat.value = true;
      scene.add(skyDome);
      scene.fog = new SerraFog('city');
      sky.prepare(camera,skyDome,skyMat,0,1,true);
      expect(skyMat.uniforms['serraAnime'].value).toBe(0);
      expect(skyMat.uniforms['ridgeStrength'].value).toBe(0);
      expect(skyMat.uniforms['camposAnime'].value).toBe(1);
      scene.fog = new SerraFog();
      sky.prepare(camera,skyDome,skyMat,0,1,true);
      expect(skyMat.uniforms['serraAnime'].value).toBe(1);
      expect(skyMat.uniforms['ridgeStrength'].value).toBe(1);
    } finally {
      animeCoat.value = previous;
      skyMat.dispose();
      skyDome.geometry.dispose();
    }
  });

  it('keeps the surveyed skyline, street canopy and both pit buildings in the pack', async () => {
    const pack = await loadCircuit();
    const { buildings, city, trees, footbridge } = pack.scenery;
    expect(buildings.some(b => b.osm===33779114)).toBeTrue();
    expect(buildings.some(b => b.osm===1262374301)).toBeTrue();
    expect(city.towers.some(([x,z,,h]) => x<0 && z>1000 && h>70)).toBeTrue();
    expect(city.relief.dm.length).toBe(city.relief.rows*city.relief.cols);
    expect(trees.length).toBeGreaterThan(500);
    expect(footbridge.length).toBe(4);
  });

  it('leaves both decks clear beneath the gantry, footbridge and trackside structures', async () => {
    const route = circuitRoute(await loadCircuit()), grass = new T.MeshStandardMaterial();
    const ground = circuitGround(route,{pilotGrass: grass}), mats = eventMaterials();
    const root = new T.Group();
    root.add(grandstands(route,ground,mats),paddock(route,mats),footbridge(route,mats));
    root.updateMatrixWorld();
    const ray = new T.Raycaster(new T.Vector3(),new T.Vector3(0,1,0),0,4.5);
    const hits = new Set<string>();
    for (const strip of [route.track,route.pit]) {
      for (let i=0; i<strip.segments; i++) {
        for (const side of [-strip.right[i]+.1,0,strip.left[i]-.1]) {
          const [x,z] = strip.point(i,side);
          ray.ray.origin.set(x,strip.height(i,side)+.035,z);
          const first = ray.intersectObject(root,true)[0];
          if (first) hits.add(first.object.parent!.name+' '+Math.floor(i/10)*10);
        }
      }
    }
    expect([...hits]).toEqual([]);
    const garage = root.getObjectByName('Boxes')!;
    ray.ray.direction.set(0,-1,0);
    const probe = new T.Vector3();
    let cover = 0;
    for (let i=0; i<route.pit.segments; i++) {
      const lane = route.pit;
      const [x,z] = lane.point(i,lane.left[i]+.75);
      garage.worldToLocal(probe.set(x,0,z));
      if (Math.abs(probe.x) > 130 || probe.z < 0 || probe.z > 4) continue;
      ray.ray.origin.set(x,lane.height(i,lane.left[i])+1,z);
      const hit = ray.intersectObject(garage,true)[0];
      expect(hit?.point.y ?? -Infinity).toBeGreaterThan(ground.height(x,z));
      cover++;
    }
    expect(cover).toBeGreaterThan(100);
    root.traverse(child => { if (child instanceof T.Mesh) child.geometry.dispose(); });
    for (const mesh of ground.meshes) mesh.geometry.dispose();
    for (const mat of Object.values(mats)) {
      mat.map?.dispose();
      mat.dispose();
    }
    grass.dispose();
  }, 30000);
});
