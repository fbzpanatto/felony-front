import { Mesh, PerspectiveCamera, Scene } from 'three';
import { CAMPOS_TOP, TAUBATE } from '../../models/world-descriptor';
import '../challenges/mountain/campos-fixture';
import { localAxis, roadMeters } from '../challenges/mountain/campos-data';
import { animeCoat } from './anime-coat';
import { camposAnime } from './campos-anime';
import { SerraSky, serraSkyWeight } from './serra-sky';

describe('SP-123 Anime sky', () => {
  it('covers the surveyed axis and the approach, with a soft entry north of Taubaté', () => {
    const axis = localAxis(roadMeters);
    expect(axis.every(([x,z]) => serraSkyWeight(CAMPOS_TOP.x+x, CAMPOS_TOP.z+z) === 1)).toBeTrue();
    expect(serraSkyWeight(4287,-27800)).toBe(1);
    expect(serraSkyWeight(4930,-32220)).toBe(1);
    expect(serraSkyWeight(TAUBATE.x,TAUBATE.z-48)).toBeCloseTo(.5);
    expect(serraSkyWeight(TAUBATE.x,TAUBATE.z)).toBe(0);
    expect(serraSkyWeight(3952,-24800)).toBe(0);
    expect(serraSkyWeight(0,-42000)).toBe(0);
  });

  it('keeps the road sky separate from town shading across origin and style changes', () => {
    const sky = new SerraSky(), scene = new Scene(), camera = new PerspectiveCamera(), dome = new Mesh();
    const previous = animeCoat.value, town = camposAnime.value;
    try {
      scene.add(dome);
      scene.position.set(-4800,0,38400);
      camera.position.set(1885,100,-37140).add(scene.position);
      camposAnime.value = 0;
      sky.prepare(camera,dome,false);
      animeCoat.value = true;
      expect(sky.value).toBe(1);
      expect(sky.ridges.value).toBe(1);
      expect(camposAnime.value).toBe(0);
      const clouds = sky.clouds.value;
      expect(clouds).not.toBeNull();
      animeCoat.value = false;
      expect(sky.value).toBe(0);
      expect(sky.ridges.value).toBe(0);
      expect(sky.clouds.value).toBeNull();
      camera.position.copy(scene.position);
      animeCoat.value = true;
      sky.prepare(camera,dome,false);
      expect(sky.value).toBe(0);
      camposAnime.value = .4;
      expect(sky.value).toBe(.4);
      expect(sky.ridges.value).toBe(0);
      sky.prepare(camera,dome,true);
      expect(sky.value).toBe(1);
      expect(sky.ridges.value).toBe(1);
      expect(sky.clouds.value).toBe(clouds);
    } finally {
      camposAnime.value = town;
      animeCoat.value = previous;
    }
  });
});
