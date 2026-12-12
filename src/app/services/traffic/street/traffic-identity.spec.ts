import { DEFAULT_STREET_SEED } from '../../city/street-world';
import { buildStreetStreamTile, type StreetTile } from '../../../models/organic-street-region';
import { buildStreetTileCity, newStreetTileCityMemo, tileOwnsNode } from '../../../models/organic-street-tile-city';
import { measure } from '../../city/street-measure';
import { buildStreetTileLanes, type StreetTileLanes } from './lane-graph';
import { populationSpacing } from './traffic-identity';

const TIMEOUT = 300000;
const MAX_BIN = 999;

const bases = new Map<string, StreetTile>();
const memo = newStreetTileCityMemo();
const lanes = new Map<string, StreetTileLanes>();

function nets(i: number, j: number): StreetTile {
  const key = `${i},${j}`;
  if (!bases.has(key)) bases.set(key, buildStreetStreamTile(DEFAULT_STREET_SEED, i, j) as StreetTile);
  return bases.get(key)!;
}

function lanesOf(i: number, j: number): StreetTileLanes {
  const key = `${i},${j}`;
  if (!lanes.has(key)) {
    const city = buildStreetTileCity(DEFAULT_STREET_SEED, i, j, nets, measure, memo);
    if ('status' in city) throw new Error(`city ${key}: ${city.reason}`);
    lanes.set(key, buildStreetTileLanes(city.network, city.geometry, { seam: city.seam, border: city.borderJunctions, owns: node => tileOwnsNode(i, j, node) }));
  }
  return lanes.get(key)!;
}

describe('traffic identity spacing', () => {
  it('never spaces ids closer than the densest class', () => {
    for (let rank = 0; rank <= 5; rank++) expect(populationSpacing(rank)).toBeGreaterThanOrEqual(20);
  });

  it('keeps every lane bin inside the three digits the backend accepts', () => {
    let checked = 0;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const path of lanesOf(i, j).graph.paths) {
          if (path.kind !== 'lane') continue;
          expect(Math.floor(path.length / populationSpacing(path.rank))).toBeLessThanOrEqual(MAX_BIN);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  }, TIMEOUT);
});
