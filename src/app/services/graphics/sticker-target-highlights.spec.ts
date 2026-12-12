import { BatchedMesh, BufferGeometry, Group, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Scene, Vector3 } from 'three';
import { type VehicleType } from '../../models/types';
import { Vehicle } from '../../models/vehicle';
import { SEMI_LIVERIES, TRUCK_BRANDS } from '../../models/vehicle-liveries';
import { StickerTargetHighlights } from './sticker-target-highlights';

describe('StickerTargetHighlights', () => {
  let scene: Scene;
  let highlights: StickerTargetHighlights;
  let player: Vehicle;

  function vehicle(type: VehicleType, liveryId: number, x = 0): Vehicle {
    const target = new Vehicle('traffic', type, 0, { liveryId });
    target.mesh = new Group();
    target.mesh.position.set(x, 3, 5);
    scene.add(target.mesh);
    return target;
  }

  function marker(): InstancedMesh<BufferGeometry, MeshBasicMaterial> {
    return scene.getObjectByName('Sticker target highlights') as InstancedMesh<BufferGeometry, MeshBasicMaterial>;
  }

  function markerPosition(): Vector3 {
    const matrix = new Matrix4();
    marker().getMatrixAt(0, matrix);
    return new Vector3().setFromMatrixPosition(matrix);
  }

  beforeEach(() => {
    scene = new Scene();
    highlights = new StickerTargetHighlights();
    player = vehicle('sedan', 0);
  });

  it('marks only visible trucks with a missing brand', () => {
    const recorded = vehicle('truck', 0);
    const missing = vehicle('semi', 1, 24);
    const hidden = vehicle('truck', 1);
    hidden.mesh.visible = false;
    const removed = vehicle('truck', 1);
    removed.mesh.removeFromParent();
    const traffic = [recorded, missing, hidden, removed, vehicle('van', 0)];
    const collected = new Set([SEMI_LIVERIES[TRUCK_BRANDS[0]].id]);

    highlights.update(scene, traffic, player, collected);

    expect(marker().count).toBe(1);
    expect(markerPosition().x).toBeCloseTo(24);
    expect(markerPosition().y).toBeCloseTo(3.12);
    expect(marker().material.depthTest).toBeTrue();
    expect(marker().castShadow).toBeFalse();
  });

  it('highlights the trailer instead of marking the same coupled brand twice', () => {
    const tractor = vehicle('semi', 1, 12);
    const trailer = vehicle('semi', 1, 24);
    tractor.trailer = trailer;
    trailer.tractor = tractor;
    trailer.isTrailer = true;

    highlights.update(scene, [tractor, trailer], player, new Set());
    expect(marker().count).toBe(1);
    expect(markerPosition().x).toBeCloseTo(24);

    trailer.mesh.visible = false;
    highlights.update(scene, [tractor, trailer], player, new Set());
    expect(marker().count).toBe(1);
    expect(markerPosition().x).toBeCloseTo(12);
  });

  it('hides on exit and reuses the mesh when a brand is collected', () => {
    const truck = vehicle('truck', 0);
    highlights.update(scene, [truck], player, new Set());
    const mesh = marker();

    highlights.hide();
    expect(mesh.visible).toBeFalse();

    highlights.update(scene, [truck], player, new Set([SEMI_LIVERIES[TRUCK_BRANDS[0]].id]));
    expect(marker()).toBe(mesh);
    expect(mesh.count).toBe(0);
    expect(mesh.visible).toBeFalse();
  });

  it('marks missing facade art in world space and skips entrance posters', () => {
    const cinema = new MeshBasicMaterial();
    const mural = new MeshBasicMaterial();
    const cinemaBatch = new BatchedMesh(2, 8, 12, cinema);
    const muralBatch = new BatchedMesh(1, 4, 6, mural);
    const group = new Group();
    group.position.x = 40;
    group.add(cinemaBatch, muralBatch);
    scene.position.set(-160, 0, 80);
    scene.add(group);
    scene.updateMatrixWorld(true);
    const chunk = { group, ownedBatches: [cinemaBatch, muralBatch] };

    function addArt(batch: BatchedMesh, v: number, matrix: Matrix4): number {
      const plane = new PlaneGeometry();
      const uv = plane.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.35, v);
      const instance = batch.addInstance(batch.addGeometry(plane));
      batch.setMatrixAt(instance, matrix);
      return instance;
    }

    addArt(cinemaBatch, 0.08, new Matrix4());
    const billboard = addArt(cinemaBatch, 1 - 260 / 1232, new Matrix4().makeScale(4, 2, 1).setPosition(0, 7, 3));
    addArt(muralBatch, 0.75, new Matrix4().makeRotationY(Math.PI / 2).setPosition(2, 5, 0));
    const collected = { cinema: new Set<string>(), mural: new Set<string>() };
    const update = () => highlights.updateArtwork(scene, [chunk], cinema, mural, collected);

    update();
    const mesh = scene.getObjectByName('Artwork target highlights') as InstancedMesh;
    expect(mesh.count).toBe(2);
    const matrix = new Matrix4();
    mesh.getMatrixAt(0, matrix);
    expect(new Vector3().setFromMatrixScale(matrix).x).toBeCloseTo(4.32);
    expect(new Vector3().setFromMatrixPosition(matrix).z).toBeCloseTo(3.06);

    collected.cinema.add('23');
    update();
    expect(mesh.count).toBe(1);
    mesh.getMatrixAt(0, matrix);
    expect(new Vector3().setFromMatrixPosition(matrix).x).toBeCloseTo(42.06);
    expect(new Vector3(0, 0, 1).transformDirection(matrix).x).toBeCloseTo(1);

    highlights.hide();
    expect(mesh.visible).toBeFalse();
    collected.cinema.clear();
    collected.mural.add('23');
    update();
    expect(mesh.count).toBe(1);
    cinemaBatch.setVisibleAt(billboard, false);
    update();
    expect(mesh.visible).toBeFalse();
    cinemaBatch.setVisibleAt(billboard, true);
    group.visible = false;
    update();
    expect(mesh.visible).toBeFalse();
  });
});
