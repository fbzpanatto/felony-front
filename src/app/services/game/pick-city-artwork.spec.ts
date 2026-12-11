import { BatchedMesh, Group, Matrix4, MeshBasicMaterial, PlaneGeometry, Raycaster, Vector2, Vector3 } from 'three';
import { artworkAtUv, pickCityArtwork } from './pick-city-artwork';

describe('city artwork picking', () => {
  const cinema = new MeshBasicMaterial();
  const mural = new MeshBasicMaterial({ alphaTest: 0.45 });
  const wall = new MeshBasicMaterial();
  const ray = new Raycaster(new Vector3(0, 0, 10), new Vector3(0, 0, -1));

  function batch(material: MeshBasicMaterial, z: number, u: number, v: number): BatchedMesh {
    const plane = new PlaneGeometry();
    const uv = plane.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v);
    const mesh = new BatchedMesh(1, 4, 6, material);
    mesh.setMatrixAt(mesh.addInstance(mesh.addGeometry(plane)), new Matrix4().makeTranslation(0, 0, z));
    return mesh;
  }

  it('decodes both atlases and ignores entrance posters', () => {
    expect(artworkAtUv('mural', new Vector2(0.35, 0.75))).toEqual({ kind: 'mural', id: '23' });
    expect(artworkAtUv('cinema', new Vector2(0.35, 1 - 260 / 1232))).toEqual({ kind: 'cinema', id: '23' });
    expect(artworkAtUv('cinema', new Vector2(0.03, 0.08))).toBeNull();
  });

  it('finds the nearest artwork and respects opaque foreground geometry', () => {
    const chunk = { group: new Group(), ownedBatches: [
      batch(cinema, 3, 0.35, 1 - 260 / 1232),
      batch(mural, 5, 0.35, 0.75),
    ] };
    expect(pickCityArtwork(ray, () => [chunk], cinema, mural)?.item).toEqual({ kind: 'mural', id: '23' });
    chunk.ownedBatches.push(batch(wall, 7, 0.5, 0.5));
    expect(pickCityArtwork(ray, () => [chunk], cinema, mural)).toBeNull();
    expect(pickCityArtwork(ray, () => [chunk], cinema, mural)).toBeNull();
    expect(ray.far).toBe(Infinity);
  });
});
