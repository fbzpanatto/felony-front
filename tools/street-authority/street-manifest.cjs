function streetManifest({ credits, ...manifest }) {
  if (manifest.tiles) {
    manifest.tiles = manifest.tiles.map(({ gzipBytes, gz, bytes, ...tile }) => tile);
  }
  if (manifest.kmMarks) {
    manifest.kmMarks = Object.fromEntries(Object.entries(manifest.kmMarks).map(([side, marks]) =>
      [side, marks.map(([meters, km]) => [meters, km])]));
  }
  if (manifest.place === 'campos-town') {
    if (manifest.sources) {
      const { osmDate, overpassSha256, ...sources } = manifest.sources;
      manifest.sources = sources;
    }
    manifest.features = manifest.features
      .filter(({ kind }) => kind !== 'park' && kind !== 'square')
      .map(({ name, ...feature }) => feature);
    manifest.roads = Object.fromEntries(Object.entries(manifest.roads).map(([id, { name, surface, ...road }]) => [id, road]));
  }
  // The survey file digests also change on attribution-only edits.
  if (manifest.place === 'sp123') delete manifest.sources;
  return manifest;
}

function streetPack(folder, name, data) {
  if (name === 'manifest.json') return streetManifest(data);
  if (folder === 'sp123/v1' && name.endsWith('.geojson.json')) {
    const { sources, ...properties } = data.properties;
    return { ...data, properties };
  }
  // Kerbs are drawn and collided with in the client only.
  if (data.outline) {
    const { outline, ...tile } = data;
    return tile;
  }
  return data;
}

module.exports = { streetManifest, streetPack };
