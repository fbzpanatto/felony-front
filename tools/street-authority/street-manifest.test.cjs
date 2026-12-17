const assert = require('node:assert/strict');
const { test } = require('node:test');
const { streetManifest, streetPack } = require('./street-manifest.cjs');

test('keeps physical map data and leaves labels and file sizes in the public pack', () => {
  const source = {
    place: 'campos-town', credits: ['Author'], tiles: [{ i: 1, j: -2, gzipBytes: 800 }],
    sources: { osmDate: '2026-12-01', overpassSha256: 'raw', demZoom: 14 },
    features: [
      { id: 7, name: 'Park', kind: 'park', p: [25, 30] },
      { id: 8, kind: 'square', p: [30, 40] },
      { id: 9, name: 'River', kind: 'river', p: [25, 30, 50, 60] },
    ],
    roads: { 8: { name: 'Avenue', surface: 'asphalt', lanes: 2, oneWay: true, layer: 1 } },
  };
  const original = structuredClone(source);
  assert.deepEqual(streetManifest(source), {
    place: 'campos-town', tiles: [{ i: 1, j: -2 }],
    sources: { demZoom: 14 },
    features: [{ id: 9, kind: 'river', p: [25, 30, 50, 60] }],
    roads: { 8: { lanes: 2, oneWay: true, layer: 1 } },
  });
  assert.deepEqual(source, original);
});

test('keeps both SP-123 axes while excluding attribution and source file digests', () => {
  const axis = { geometry: { coordinates: [[1, 2], [3, 4]] }, properties: { stepMeters: 10, sources: ['Author'] } };
  for (const name of ['sp123.geojson.json', 'sp123-up.geojson.json']) {
    assert.deepEqual(streetPack('sp123/v1', name, axis), {
      geometry: axis.geometry, properties: { stepMeters: 10 },
    });
    const manifest = { place: 'sp123', version: 1, sources: { [name]: 'digest' } };
    assert.deepEqual(streetPack('sp123/v1', 'manifest.json', manifest), { place: 'sp123', version: 1 });
  }
  assert.deepEqual(axis.properties.sources, ['Author']);
});

test('ignores highway packaging sizes but retains toll coordinates and tile indices', () => {
  const physical = { place: 'sp070', tiles: [{ i: 4, j: -5 }], pois: [{ kind: 'toll', x: 120, z: -90 }] };
  const packed = { ...physical, tiles: [{ ...physical.tiles[0], bytes: 9000, gz: 2000 }] };
  assert.deepEqual(streetManifest(packed), physical);
  assert.deepEqual(streetManifest({ place: 'sp123', credits: ['Author'] }), { place: 'sp123' });
});

test('retains kilometer calibration in both directions independently of survey quality', () => {
  const source = { place: 'taubate', kmMarks: { e: [[0, 69.9, 'approx']], w: [[11021.985, 130.4, 'verified']] } };
  const expected = { place: 'taubate', kmMarks: { e: [[0, 69.9]], w: [[11021.985, 130.4]] } };
  assert.deepEqual(streetManifest(source), expected);
  assert.deepEqual(streetManifest(expected), expected);
  assert.equal(source.kmMarks.e[0][2], 'approx');
});
