import { BufferGeometry, Group, InstancedMesh, Matrix4, MeshBasicMaterial, Scene, Vector3 } from 'three';
import { type VehicleType } from '../../models/types';
import { Vehicle } from '../../models/vehicle';
import { SEMI_LIVERIES, TRUCK_BRANDS } from '../../models/vehicle-liveries';
import { StickerTargetHighlights } from './sticker-target-highlights';

describe('StickerTargetHighlights', () => {
  let scene: Scene;
  let highlights: StickerTargetHighlights;
  const eligible = () => true;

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
  });

  it('never marks an ineligible vehicle', () => {
    highlights.update(scene, [vehicle('truck', 0)], () => false, new Set());
    expect(marker()).toBeUndefined();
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

    highlights.update(scene, traffic, eligible, collected);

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

    highlights.update(scene, [tractor, trailer], eligible, new Set());
    expect(marker().count).toBe(1);
    expect(markerPosition().x).toBeCloseTo(24);

    trailer.mesh.visible = false;
    highlights.update(scene, [tractor, trailer], eligible, new Set());
    expect(marker().count).toBe(1);
    expect(markerPosition().x).toBeCloseTo(12);
  });

  it('hides on exit and reuses the mesh when a brand is collected', () => {
    const truck = vehicle('truck', 0);
    highlights.update(scene, [truck], eligible, new Set());
    const mesh = marker();

    highlights.hide();
    expect(mesh.visible).toBeFalse();

    highlights.update(scene, [truck], eligible, new Set([SEMI_LIVERIES[TRUCK_BRANDS[0]].id]));
    expect(marker()).toBe(mesh);
    expect(mesh.count).toBe(0);
    expect(mesh.visible).toBeFalse();
  });
});
