import { bankCover } from './understory';
import { kilometerSigns } from './kilometer-signs';
import { pavement, pavementTones } from './road-mesh';
import { EDGE_INSET, LANE_WIDTH, RAIL_OFFSET, realRoad, roadBends, roadChunks, type RoadPoint } from './real-road';

function straightRoad() {
  const axis = [[0, 0], [50, 0], [100, 0], [150, 0], [200, 0]];
  const origin = { x: 0, z: 0 };
  const points: RoadPoint[] = axis.map(([x, z]) => [x, z]);
  return realRoad({
    points, heights: axis.map(() => 0), stations: axis.map(([x]) => x),
    sections: [{ fromIndex: 0, lanes: 2, travelLanes: 1, structure: 'road' }, { fromIndex: 2, lanes: 2, travelLanes: 2, structure: 'bridge' }],
    bendAxis: axis, origin, heightAt: () => 0, kilometerMarks: [[0, 9.5], [200, 11.5]], altitude: y => 1000 + y,
  });
}

describe('realRoad on a straight 200 m axis', () => {
  it('keeps deterministic grass outside rails, bridges and excluded ground', () => {
    const road = straightRoad();
    const spans = roadChunks(road, () => 'all').spans.get('all')!;
    const floor = (x: number,z: number) => .1*x+.2*z;
    function plant() {
      const cover = bankCover(road,spans,floor,(_x,z) => z > 0);
      return [...cover.patches.values()].flatMap(patch => patch.plants);
    }
    const plants = plant();
    expect(plants.length).toBeGreaterThan(0);
    expect(plants).toEqual(plant());
    for (const { base: { x,y,z }, height, model } of plants) {
      expect(model).toBe(6);
      const sample = road.sample(x,z);
      expect(z).toBeGreaterThan(0);
      expect(sample.structure).toBe('road');
      expect(sample.offset-sample.radius).toBeGreaterThan(RAIL_OFFSET+.8);
      expect(y+.22*height).toBeCloseTo(floor(x,z),4);
    }
  });

  it('keeps white and yellow paint above the same grade on highways and town streets', () => {
    const level = (x: number) => 982 + x * 0.08;
    const sections = straightRoad().sections.slice(0, 2);
    for (const { p } of sections) p.y = level(p.x);
    const streets = { level, laneWidth: () => LANE_WIDTH, walkWidth: () => 0 };
    for (const style of [undefined, streets]) {
      const { geometry } = pavement({ sections }, [0], undefined, style);
      const { position, color } = geometry.attributes;
      for (const tone of [pavementTones.white, pavementTones.yellow]) {
        const gaps: number[] = [];
        for (let i = 0; i < position.count; i++) {
          if (color.getX(i) === Math.fround(tone.r)) gaps.push(position.getY(i) - level(position.getX(i)));
        }
        expect(Math.min(...gaps)).toBeCloseTo(0.025, 3);
        expect(Math.max(...gaps)).toBeCloseTo(0.025, 3);
      }
      geometry.dispose();
    }
  });

  it('clips four-metre dashes across tiles in the same draw as the deck', () => {
    const road = straightRoad();
    const spans = road.sections.map((_, i) => i).filter(i => {
      const { meters } = road.sections[i];
      return meters >= 130 && meters < 149;
    });
    const first = pavement(road, spans.slice(0, 3)), next = pavement(road, spans.slice(3));
    expect(first.material).toBe(next.material);
    const runs: number[][] = [];
    for (const deck of [first, next]) {
      expect(deck.geometry.groups.length).toBe(0);
      const finish = deck.geometry.getAttribute('pavement');
      const positions = deck.geometry.getAttribute('position');
      expect(finish.count).toBe(positions.count);
      for (let i = 0; i < positions.count; i += 4) {
        if (positions.getY(i) < 0.02 || Math.abs(positions.getZ(i)) > 0.1) continue;
        const start = positions.getX(i), end = positions.getX(i + 2);
        const run = runs.at(-1);
        if (run && run[1] === start) run[1] = end;
        else runs.push([start, end]);
      }
    }
    expect(runs).toEqual([[132, 136], [144, 148]]);
  });

  it('ends the double yellow line before it reaches either solid edge', () => {
    const [a, b] = straightRoad().sections;
    const count = (divider: number) => pavement({ sections: [
      { ...a, radius: 4, divider: 0 }, { ...b, radius: 4, divider },
    ] }, [0]).geometry.index!.count;
    for (const side of [-1, 1]) expect(count(side * 3.7)).toBe(count(0) - 12);
  });

  it('measures a straight bend length of 200 m', () => {
    expect(roadBends([[0, 0], [200, 0]], { x: 0, z: 0 }).length).toBeCloseTo(200, 3);
  });

  it('sizes each section from its lanes and keeps the divider by travel lanes', () => {
    const road = straightRoad();
    expect(road.layout.length).toBe(5);
    expect(road.layout[0].radius).toBeCloseTo(LANE_WIDTH + EDGE_INSET, 6);
    expect(road.layout[4].radius).toBeCloseTo(LANE_WIDTH + EDGE_INSET, 6);
    expect(road.layout[0].divider).toBeCloseTo(0, 6);
    expect(road.layout[4].divider).toBeCloseTo(LANE_WIDTH, 6);
    expect(road.layout.map(l => l.structure)).toEqual(['road', 'road', 'bridge', 'bridge', 'bridge']);
    expect(road.points[1][0]).toBeCloseTo(50, 3);
  });

  it('puts a rail on both sides at the radius plus the rail offset', () => {
    const road = straightRoad(), i = 10, a = road.sections[i];
    expect(road.rails.length).toBe(road.sections.length - 1);
    for (const [k, side] of [-1, 1].entries()) {
      const rail = road.rails[i][k];
      expect(rail.x).toBeCloseTo(a.p.x + side * a.tz * (a.radius + RAIL_OFFSET), 6);
      expect(rail.z).toBeCloseTo(a.p.z - side * a.tx * (a.radius + RAIL_OFFSET), 6);
      expect(Math.abs(rail.z)).toBeCloseTo(LANE_WIDTH + EDGE_INSET + RAIL_OFFSET, 3);
    }
  });

  it('samples offset, height and structure along the road', () => {
    const road = straightRoad();
    const onRoad = road.sample(50, 3), onBridge = road.sample(150, 0);
    expect(onRoad.offset).toBeCloseTo(3, 3);
    expect(onRoad.height).toBeCloseTo(0, 6);
    expect(onRoad.structure).toBe('road');
    expect(onBridge.structure).toBe('bridge');
    expect(road.sample(50, 500).offset).toBe(Infinity);
  });

  it('lays the terrain on the bed near the road', () => {
    const road = straightRoad();
    expect(road.terrainHeight(50, 0)).toBeCloseTo(-0.32, 3);
    expect(road.terrainHeight(150, 0)).toBeCloseTo(-1.8, 3);
  });

  it('reports km, altitude and grade from the marks', () => {
    const t = straightRoad().telemetry(50, 0)!;
    expect(t.km!).toBeCloseTo(10, 2);
    expect(t.altitude).toBeCloseTo(1000, 3);
    expect(t.grade).toBeCloseTo(0, 3);
  });

  it('buckets spans by chunk key and signs only on plain road', () => {
    const road = straightRoad();
    const chunks = roadChunks(road, x => String(Math.floor(x / 100)));
    const total = [...chunks.spans.values()].reduce((sum, list) => sum + list.length, 0);
    expect(total).toBe(road.sections.length - 1);
    const first = chunks.spans.get('0')!;
    expect(first.every((value, i) => !i || value === first[i - 1] + 1)).toBeTrue();
    const kms = [...kilometerSigns(chunks).values()].flat();
    expect(kms.map(sign => sign.km)).toEqual([10]);
    expect(kms[0].section.layout.structure).toBe('road');
    expect(kilometerSigns(chunks).get('0')!.length).toBe(1);
  });
});
