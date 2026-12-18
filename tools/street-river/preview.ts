import assert from 'node:assert/strict';
import { buildStreetCity } from '../../src/app/models/organic-street-city';
import { buildStreetRegion } from '../../src/app/models/organic-street-region';
import type { BufferGeometry } from 'three';
import { Vehicle } from '../../src/app/models/vehicle';
import { deckAt, type RiverSpan } from '../../src/app/models/world-bridges';
import { rideStreetDeck, setOrganicSurfaces } from '../../src/app/services/game/vehicle-support';
import { frameAt } from './deck-probe';
import { CONFIG } from '../../src/app/models/constants';
import { DEFAULT_STREET_SEED, measure, streetWorldFrom } from '../../src/app/services/city/street-world';
import { drain } from '../../src/app/services/city/street-pacer';
import { riverTile } from '../../src/app/services/city/street-river';
import { Audit, triangles } from '../places/surfaces/oracle';

export const DEFAULT_SEEDS = [DEFAULT_STREET_SEED];

function crossings(spans: readonly RiverSpan[]) {
  let poses = 0, gradeChange = 0, acceleration = 0, worst;
  for (const type of ['sedan','bus'] as const) {
    const car = new Vehicle('traffic',type,0);
    for (const span of spans) for (const speed of [30,60,100]) for (const heading of [0,90,180,270]) {
      const step = speed/3.6 * CONFIG.FIXED_DT;
      const reverse = heading === 180 || heading === 270;
      let previous = NaN, delta = NaN, grade = NaN;
      for (let d = 0; d <= span.s1-span.s0+6; d += step) {
        const {x,z,tx,tz} = frameAt(span,reverse ? span.s1+3-d : span.s0-3+d);
        car.pos.set(x,z);
        car.angle = Math.atan2(tx,tz)+heading*Math.PI/180;
        rideStreetDeck(car);
        assert(Number.isFinite(car.roadY+car.roadGrade));
        const next = car.roadY-previous;
        const a = Math.abs(next-delta)/CONFIG.FIXED_DT**2;
        if (a > acceleration) {
          acceleration = a;
          worst = {x,z,type,speed,heading};
        }
        if (Number.isFinite(grade)) gradeChange = Math.max(gradeChange,Math.abs(car.roadGrade-grade));
        grade = car.roadGrade;
        previous = car.roadY;
        delta = next;
        poses++;
      }
    }
  }
  return { poses,gradeChange,acceleration,worst };
}

export function probe(seeds: readonly string[]) {
  for (const seed of seeds) for (const region of [false,true]) {
    const result = region ? buildStreetRegion(seed,measure) : buildStreetCity(seed,measure);
    if ('status' in result) throw Error(result.reason);
    const city = 'city' in result ? result.city : result;
    const { source,extent } = streetWorldFrom({} as Parameters<typeof streetWorldFrom>[0],seed,city);
    const { spans } = riverTile(seed,extent,city.network,city.geometry);
    const deck = { y: 0, dy: 0, tx: 0, tz: 0 };
    const sample = (x: number,z: number) => source.riverDeckAt(x,z,deck) ? deck.y : 0;
    const audit = new Audit(region ? 'region' : 'single',sample,.001);
    let faces = 0;
    const collapsed: string[] = [];
    const loaded: BufferGeometry[] = [];
    let reload: (() => void) | undefined;
    for (const [key,{i,j}] of source.cells) {
      const cell = source.inspect(i,j)!;
      const origin = { x: i*CONFIG.CHUNK, z: j*CONFIG.CHUNK };
      const batches = drain(source.pavement(key,cell,origin));
      const mesh = batches.get('pilotAsphaltTile');
      if (mesh) for (const face of triangles(mesh)) {
        const id = key+'/'+faces++;
        for (const p of face) { p.x += origin.x; p.z += origin.z; }
        const [a,b,c] = face;
        if ((b.z-a.z)*(c.x-a.x) === (c.z-a.z)*(b.x-a.x)) {
          collapsed.push(id);
          continue;
        }
        audit.center(id,face);
        if (!reload && spans.length) {
          const x = (a.x+b.x+c.x)/3, z = (a.z+b.z+c.z)/3;
          const cold = deckAt(spans,x,z,deck) ? deck.y : 0;
          const warm = sample(x,z);
          if (Math.abs(cold-warm) > .001) reload = () => {
            assert.equal(sample(x,z),cold);
            const rebuilt = drain(source.pavement(key,cell,origin));
            assert.equal(sample(x,z),warm);
            for (const geometry of rebuilt.values()) geometry.dispose();
            assert.equal(sample(x,z),cold);
          };
        }
        audit.edge(id,face);
        audit.edge(id,[b,c,a]);
        audit.edge(id,[c,a,b]);
      }
      for (const geometry of batches.values()) {
        if (geometry === mesh && spans.length) loaded.push(geometry);
        else geometry.dispose();
      }
    }
    assert(faces);
    setOrganicSurfaces(source);
    let sweep;
    try {
      sweep = crossings(spans);
    } finally {
      setOrganicSurfaces(null);
      for (const mesh of loaded) mesh.dispose();
    }
    reload?.();
    const report = audit.report();
    console.log(JSON.stringify({seed, extent, spans: spans.length, cells: source.cells.size, faces, collapsed, report, sweep, reload: !!reload}));
    if (Object.keys(report.worst).length) process.exitCode = 1;
  }
}
