import { strict as assert } from 'node:assert';
import { writeFileSync } from 'node:fs';
import { BoxGeometry, type BufferGeometry } from 'three';
import { buildStreetRegion } from '../../src/app/models/organic-street-region';
import { cityBatch } from '../../src/app/services/graphics/facade-lookup';
import { commercialReworkMeshes } from '../../src/app/services/city/commercial-reworks';
import { CENTRAL_OFFICE_FLOORS, CENTRAL_OFFICE_RECT } from '../../src/app/services/city/central-office';
import { houseBody } from '../../src/app/services/city/house-body';
import { inspectOrganicArchitecture } from '../../src/app/services/city/organic-district-native';
import { buildUnit, floorsOf, sizeOf, type ShopSink } from '../../src/app/services/city/shophouse';
import { streetArchitecture, streetArchitecturePart, type StreetArchitecture } from '../../src/app/services/city/street-architecture';
import { DEFAULT_STREET_SEED, measure, streetWorldFrom } from '../../src/app/services/city/street-world';
import { CITY_STYLES } from '../../src/app/services/city/styles/catalog';
import { LATIN } from '../../src/app/services/city/styles/latin';
import type { BuildingType, Zone } from '../../src/app/services/city/styles/style';
import type { GraphicsService } from '../../src/app/services/graphics.service';

type Part = { readonly key: string; readonly geo: BufferGeometry; readonly color?: number };
const atlas = { atlas: {} };
const batch = (key: string) => cityBatch(atlas, key).key;
const triangles = (part: Part) => (part.geo.getIndex()?.count ?? part.geo.getAttribute('position').count) / 3;
const cost = (parts: readonly Part[]) => ({ instances: parts.length, triangles: parts.reduce((sum, part) => sum + triangles(part), 0) });
const geometry = new BoxGeometry();

function summarize(original: readonly Part[], finished: readonly Part[], replacement = false) {
  const before = cost(original), after = cost(finished);
  assert(after.instances <= before.instances && after.triangles <= before.triangles, JSON.stringify({ before, after }));
  const rows = new Map<string, { from: string | null; to: string; batch: string; tint?: number; geometryChanged: boolean; pieces: number; triangles: number }>();
  let changedPieces = 0;
  finished.forEach((part, i) => {
    const old = replacement ? undefined : original[i];
    const from = old?.key ?? null, to = part.key, geometryChanged = old?.geo !== part.geo;
    if (geometryChanged || from !== to || old?.color !== part.color) changedPieces++;
    const id = `${from}/${to}/${geometryChanged}/${part.color}`;
    let entry = rows.get(id);
    if (!entry) {
      entry = { from, to, batch: batch(to), tint: part.color, geometryChanged, pieces: 0, triangles: 0 };
      rows.set(id, entry);
    }
    entry.pieces++;
    entry.triangles += triangles(part);
  });
  return { before, after, changedPieces, materials: [...rows.values()] };
}

function collectParts(draw: (sink: ShopSink) => void) {
  const parts: Part[] = [];
  const part = (key: string, geo: BufferGeometry) => { parts.push({ key, geo }); };
  draw({ proceduralOnly: true, box: key => part(key, geometry), geo: part });
  return parts;
}

function collect(draw: (sink: ShopSink) => void, look: StreetArchitecture) {
  const original = collectParts(draw);
  return summarize(original, original.map(piece => streetArchitecturePart(piece, look)));
}

const catalogue = CITY_STYLES.flatMap(style => {
  const programs = new Map<BuildingType, Zone>();
  for (const [zone, mix] of Object.entries(style.mixes)) {
    for (const [type] of mix) if (!programs.has(type)) programs.set(type, zone as Zone);
  }
  for (const type of Object.keys(style.recipes) as BuildingType[]) if (!programs.has(type)) programs.set(type, 'civic');
  const buildings = [...programs].flatMap(([type, zone]) => [1, 9, 18].map((seed, i) => {
    const sx = sizeOf(type)[i % 2];
    const floors = floorsOf(type)[i % 2];
    const rect = { x: 0, z: 0, sx, sz: 17 };
    return { style: style.key, type, zone, seed, floors, ...collect(
      sink => buildUnit(sink, { type, zone, rect, floors, streetFrontage: true, streetLobby: true }, true, 1, seed, true, true, true, style),
      streetArchitecture(type, zone, false, seed, style.key),
    ) };
  }));
  return [...buildings, ...style.houseTypes.flatMap(type => [1, 9, 18].map((seed, i) => {
    const floors = i % 2 + 1;
    return { style: style.key, type: `house/${type}`, zone: 'residential', seed, floors, ...collect(
      sink => houseBody(sink, { rect: { x: 0, z: 0, sx: 12, sz: 14 }, type, floors, onZ: true, dir: 1, seed, style }),
      streetArchitecture('gardenVilla', 'residential', true, seed, style.key),
    ) };
  }))];
});

const seed = process.argv[3] ?? DEFAULT_STREET_SEED;
const region = buildStreetRegion(seed, measure);
if ('status' in region) throw new Error(region.reason);
const world = streetWorldFrom({} as GraphicsService, seed, region.city);
const reworks = new Map(world.commercialReworks?.map(entry => [entry.placementId, entry]));
const lots = world.buildings.map(({ id, recipeId, use, seed, xCm, zCm }) => {
  const pieces = inspectOrganicArchitecture(use, seed);
  assert(pieces && pieces.recipeId === recipeId, id);
  const rework = reworks.get(id);
  const central = id === world.centralOffice?.placementId;
  const finished = central ? collectParts(sink => buildUnit(sink, {
    type: 'office', rect: CENTRAL_OFFICE_RECT, floors: CENTRAL_OFFICE_FLOORS, centralOfficePilot: true,
  }, true, 1, seed, true, true, true, LATIN)) : rework ? [...commercialReworkMeshes(rework.model, rework.architectural)]
    .map(([key, geo]) => ({ key, geo })) : pieces.finished;
  return { id, recipeId, x: xCm / 100, z: zCm / 100, replacement: central ? 'Edifício Central' : rework?.name,
    ...summarize(pieces.original, finished, central || rework !== undefined) };
});
const summary = {
  seed, regionalStyles: CITY_STYLES.length, catalogueCases: catalogue.length, lots: lots.length,
  catalogueUnchanged: catalogue.filter(item => item.changedPieces === 0).map(({ style, type, seed }) => ({ style, type, seed })),
  lotsUnchanged: lots.filter(item => item.changedPieces === 0).map(({ id, recipeId }) => ({ id, recipeId })),
  replacementLots: lots.filter(item => item.replacement).length,
};
const output = process.argv[2];
if (!output) throw new Error('Pass the output JSON path');
writeFileSync(output, JSON.stringify({ summary, catalogue, lots }));
console.log(JSON.stringify(summary));
