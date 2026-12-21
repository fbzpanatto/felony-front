import * as T from 'three';
import { pavement } from './road-mesh';
import { RAIL_OFFSET, type RoadSection } from './real-road';

function section(x: number, y: number, z: number, angle: number, structure = 'road'): RoadSection {
  return {
    p: new T.Vector3(x,y,z), tx: Math.sin(angle), tz: Math.cos(angle), radius: 4,
    leftCut: 0, rightCut: 0, divider: 0, meters: z,
    layout: { lanes: 2, travelLanes: 1, radius: 4, divider: 0, structure },
  };
}

describe('roadside profiles', () => {
  const road = { sections: [section(0,0,0,0), section(.04,.12,1,.08), section(.16,.2,2,.16)] };

  it('aligns patina with rail joints while varying consecutive panels', () => {
    const beam = pavement(road,[0]).children[0] as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
    const { map, normalMap } = beam.material;
    expect(map?.wrapS).toBe(T.RepeatWrapping);
    expect(map?.repeat.x).toBe(normalMap!.repeat.x / 4);
    const { data, width } = (map as T.DataTexture).image;
    const panel = width * map!.repeat.x * 4;
    expect(data!.slice(0, panel)).not.toEqual(data!.slice(panel, 2 * panel));
  });

  it('shares the same folded edge and UV station across independently streamed bends', () => {
    const first = pavement(road,[0]).children[0] as T.Mesh;
    const next = pavement(road,[1]).children[0] as T.Mesh;
    expect(first.material).toBe(next.material);
    for (const attr of ['position','uv']) {
      const a = first.geometry.getAttribute(attr), b = next.geometry.getAttribute(attr);
      const size = a.count*a.itemSize/4;
      for (const start of [0,2*size]) {
        expect(Array.from(a.array.slice(start+size,start+2*size))).toEqual(Array.from(b.array.slice(start,start+size)));
      }
    }
    const points = first.geometry.getAttribute('position');
    const offsets = Array.from({length: points.count/4}, (_,i) => Math.abs(points.getX(i)));
    expect(Math.min(...offsets)).toBeCloseTo(4 + RAIL_OFFSET, 5);
    expect(offsets.filter(x => x === Math.min(...offsets)).length).toBe(2);
  });

  it('blocks grazing light below hillside streets but keeps bridge clearance', () => {
    const sectionPair = (type: string) => [section(0, 10, 0, 0, type), section(0, 10, 10, 0, type)];
    const streets = {
      laneWidth: () => 4, walkWidth: () => 1.2, parapet: () => 0,
      access: { weight: () => 0, floor: (x: number) => x > 10 ? 7 : 10 },
    };
    for (const structure of ['road', 'bridge']) {
      const mesh = pavement({ sections: sectionPair(structure) }, [0], undefined, streets);
      const depth = new T.Mesh(mesh.geometry, new T.MeshBasicMaterial({ side: T.BackSide }));
      const ray = new T.Raycaster(new T.Vector3(0, 6, 5), new T.Vector3(1, 0, 0));
      expect(ray.intersectObject(depth, false).length).toBe(structure === 'road' ? 1 : 0);
      ray.ray.direction.x = -1;
      expect(ray.intersectObject(depth, false).length).toBe(0);
      depth.material.dispose();
      mesh.geometry.dispose();
    }
  });

  it('respects road openings and keeps folded steel off bridges, tunnels and sidewalks', () => {
    expect(pavement(road,[0],() => true).children.length).toBe(0);
    expect(pavement(road,[0],undefined,{ laneWidth: () => 3.5, walkWidth: () => 1.4 }).children.length).toBe(0);
    for (const structure of ['bridge','tunnel']) {
      const deck = pavement({sections:[section(0,0,0,0,structure),section(0,0,1,0,structure)]},[0]);
      expect(deck.children.length).toBe(0);
      expect(deck.geometry.getAttribute('position').array.every(Number.isFinite)).toBeTrue();
    }
  });
});
