import { Group, OrthographicCamera, PerspectiveCamera, Scene, Vector3 } from 'three';
import { Crowd } from './crowd';
import { Sidewalks, WalkTile, type WalkSite } from './sidewalks';
import { Walker } from './walker';

const x = 6000, z = -48000, y = 980;
const offset = new Vector3(-x, 0, -z);

function street() {
  const paths = new Sidewalks(), tile = new WalkTile();
  for (const side of [-6, 6]) {
    tile.add([{ x: x + side, y, z: z - 180 }, { x: x + side, y, z: z + 180 }]);
  }
  paths.add(tile);
  return { paths, tile };
}

function overhead() {
  const camera = new OrthographicCamera(-20, 20, 16, -16, .1, 100);
  camera.position.set(0, y + 20, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, y, 0);
  camera.updateMatrixWorld();
  return camera;
}

describe('Sidewalk population', () => {
  it('only seeds in sight behind the initial loading screen and retains visible walkers leaving a shopping area', () => {
    const { paths, tile } = street(), crowd = new Crowd(), camera = overhead();
    crowd.update(paths, camera, offset, x, z, 0, true);
    const first = [...crowd.walkers];
    expect(first.length).toBe(3);
    expect(first.every(p => crowd.visible(p))).toBeTrue();
    tile.shops.push({ x, z }, { x, z: z + 12 });
    crowd.update(paths, camera, offset, x, z, .21);
    expect(crowd.walkers.length).toBe(6);
    expect(crowd.walkers.slice(3).every(p => !crowd.visible(p))).toBeTrue();
    expect(new Set(crowd.walkers.map(p => p.id)).size).toBe(6);
    tile.shops.length = 0;
    crowd.update(paths, camera, offset, x, z, .21);
    expect(crowd.walkers).toEqual(first);
  });

  it('never recycles on screen when driving, reversing the camera or shifting world origin', () => {
    const { paths } = street(), crowd = new Crowd();
    const camera = new PerspectiveCamera(58, 1.6, .1, 260);
    const known = new Set<Walker>();
    let visibleBirths = 0;
    for (let frame = 0; frame < 320; frame++) {
      const step = frame * .4 - 60;
      const sign = frame < 160 ? 1 : -1;
      const shift = new Vector3(-x, 0, -z + (frame < 220 ? 0 : 100));
      camera.position.set(0, y + 4, z + shift.z + step - sign * 8);
      camera.lookAt(0, y + 1, z + shift.z + step + sign * 8);
      camera.updateMatrixWorld();
      crowd.update(paths, camera, shift, x, z + step, .02, frame === 0);
      for (const p of crowd.walkers) {
        if (!known.has(p) && frame) {
          const ndc = new Vector3(p.x, p.y + .94, p.z).add(shift).project(camera);
          if (Math.max(Math.abs(ndc.x), Math.abs(ndc.y), Math.abs(ndc.z)) <= 1) visibleBirths++;
        }
        known.add(p);
      }
    }
    expect(known.size).toBeGreaterThan(3);
    expect(visibleBirths).toBe(0);
  });

  it('waits for a hidden site, follows mount lifetime and leaves no stale walkers', () => {
    const paths = new Sidewalks(), group = new Group(), tile = new WalkTile();
    const crowd = new Crowd(), camera = overhead();
    tile.add([{ x: x + 6, y, z: z - 14 }, { x: x + 6, y, z: z + 14 }]);
    paths.mount(group, tile);
    crowd.update(paths, camera, offset, x, z, 0, true);
    expect(crowd.walkers.length).toBe(0);
    new Scene().add(group);
    crowd.update(paths, camera, offset, x, z, .25);
    expect(crowd.walkers.length).toBe(0);
    crowd.update(paths, camera, offset, x, z, 0, true);
    expect(crowd.walkers.length).toBeGreaterThan(0);
    group.removeFromParent();
    crowd.update(paths, camera, offset, x, z, .01);
    expect(crowd.walkers.length).toBe(0);
  });

  it('turns at both ends of a sloped sidewalk without ever cutting the corner', () => {
    const paths = new Sidewalks(), tile = new WalkTile(), sites: WalkSite[] = [];
    tile.add([{ x: 0, y: 0, z: 0 }, { x: 10, y: 1, z: 0 }, { x: 10, y: 2, z: 10 }]);
    paths.add(tile);
    paths.nearby(0, 0, 20, sites);
    const p = new Walker(sites[0], 1, 1);
    let min = Infinity, max = 0, error = 0;
    for (let i = 0; i < 600; i++) {
      p.advance(.1, []);
      min = Math.min(min, p.distance);
      max = Math.max(max, p.distance);
      error = Math.max(error, Math.abs(p.y - p.distance / 10), Math.min(Math.abs(p.x - 10), Math.abs(p.z)));
    }
    expect(min).toBeCloseTo(0, 6);
    expect(max).toBeCloseTo(20, 6);
    expect(error).toBeLessThan(1e-6);
  });

  it('keeps a gap when walkers meet on a narrow path', () => {
    const paths = new Sidewalks(), tile = new WalkTile(), sites: WalkSite[] = [];
    tile.add([{ x: 0, y: 0, z: 0 }, { x: 25, y: 0, z: 0 }]);
    paths.add(tile);
    paths.nearby(0, 0, 25, sites);
    const pair = [new Walker(sites[0], 2, 1), new Walker(sites[4], 3, -1)];
    let gap = Infinity;
    for (let i = 0; i < 500; i++) {
      for (const p of pair) p.advance(.1, pair);
      gap = Math.min(gap, pair[1].x - pair[0].x);
    }
    expect(gap).toBeGreaterThan(1.29);
    expect(gap).toBeLessThan(1.4);
  });
});
