import { RepeatWrapping } from 'three';
import { camposClouds } from './campos-clouds';

describe('Campos Anime cumulus', () => {
  it('reuses a seamless sky with varied lower edges and clear space above the clouds', () => {
    const sky = camposClouds();
    expect(camposClouds()).toBe(sky);
    expect(sky.wrapS).toBe(RepeatWrapping);
    const { data, width, height } = sky.image;
    if (!data) throw Error('Missing cloud map');
    const base = new Set<number>();
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        if (data[4*(y*width+x)+3] === 0) continue;
        base.add(y);
        break;
      }
    }
    expect(base.size).toBeGreaterThan(40);
    expect(data.slice(-4*width).some(Boolean)).toBeFalse();
  });
});
