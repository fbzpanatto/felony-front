import * as T from 'three';
import { Vehicle } from '../../models/vehicle';
import { VehicleContact } from './vehicle-contact';
import { TrafficShadows } from './traffic-shadows';
import { PlayerMarker } from './player-marker';
import { ThirdPersonCamera } from './third-person-camera';
import { GraphicsService } from '../graphics.service';
import { GameStateService } from '../game-state.service';

describe('Driving view', () => {
  it('hides the third-person marker by default and keeps other views independent', () => {
    const scene = new T.Scene(), gameState = new GameStateService();
    const third = new ThirdPersonCamera(16 / 9);
    const graphics = Object.assign(Object.create(GraphicsService.prototype), {
      gameState, scene, playerMarker: new PlayerMarker(), camThirdPerson: third,
      activeCamera: third, camD: 27, userZoomMult: 1,
    }) as GraphicsService;
    const update = (visible = true) => graphics.updatePlayerMarker(.016, visible, 0, 1, 0);
    update();
    const marker = scene.children[0];
    expect(marker.visible).toBeFalse();
    gameState.thirdPersonMarker.set(true);
    update();
    expect(marker.visible).toBeTrue();
    const closeScale = marker.scale.x;
    update(false);
    expect(marker.visible).toBeFalse();
    gameState.thirdPersonMarker.set(false);
    for (const camera of [new T.OrthographicCamera(), new T.PerspectiveCamera()]) {
      graphics.activeCamera = camera;
      update();
      expect(marker.visible).toBeTrue();
      expect(marker.scale.x).toBeGreaterThan(closeScale);
    }
  });

  it('changes the cached silhouette when another vehicle takes the same spot', () => {
    const scene = new T.Scene(), pass = new T.Scene(), shadows = new TrafficShadows();
    const sedan = new Vehicle('traffic', 'sedan', 0), van = new Vehicle('traffic', 'van', 0);
    sedan.mesh = van.mesh = new T.Group();
    scene.add(sedan.mesh);
    const frustum = new T.Frustum();
    const update = (vehicle: Vehicle) => {
      vehicle.mesh.matrixWorld.makeScale(1 / vehicle.spec.wid, 1 / vehicle.spec.hgt, 1 / vehicle.spec.len);
      shadows.setSources([vehicle]);
      return shadows.update(scene, null, frustum);
    };
    expect(update(sedan)).toBeTrue();
    shadows.appendTo(pass);
    const proxy = pass.children[0] as T.Mesh;
    const hull = proxy.geometry;
    const points = hull.getAttribute('position');
    const heights = new Set(Array.from({ length: points.count }, (_, i) => points.getY(i)));
    expect(heights.size).toBeGreaterThan(2);
    expect(update(van)).toBeTrue();
    expect(proxy.geometry).not.toBe(hull);
    expect(update(van)).toBeFalse();
    expect(update(sedan)).toBeTrue();
    expect(proxy.geometry).toBe(hull);
  });

  it('shares one contact batch and follows the displayed road pitch', () => {
    const scene = new T.Scene(), contacts = new VehicleContact();
    const car = new Vehicle('player','sedan',0);
    car.mesh = new T.Group();
    scene.add(car.mesh);
    car.mesh.position.set(31, 8, -70);
    car.mesh.rotation.x = -.11;
    spyOnProperty(car, 'wheelContacts').and.returnValue([
      { x: -.9, z: -1.4, r: .32 }, { x: .9, z: 1.5, r: .32 },
    ]);
    contacts.begin(scene);
    contacts.add(car);
    contacts.add(car, 43**2);
    contacts.submit();
    const batch = scene.getObjectByName('Vehicle contact') as T.InstancedMesh;
    expect(batch.count).toBe(1);
    expect(batch.castShadow).toBeFalse();
    const matrix = new T.Matrix4();
    batch.getMatrixAt(0, matrix);
    expect(matrix.elements[13]).toBeCloseTo(8.055);
    expect(matrix.elements[7]).toBeCloseTo(1.8 / matrix.elements[0]);
    expect(matrix.elements[11]).toBeCloseTo(3 / (car.spec.len * 1.12));
    expect(matrix.elements[15]).toBeCloseTo(-2.8 / (car.spec.len * 1.12));
    expect(matrix.elements[9]/matrix.elements[10]).toBeCloseTo(Math.tan(.11));
    car.mesh.visible = false;
    contacts.begin(scene);
    contacts.add(car);
    contacts.submit();
    expect(batch.visible).toBeFalse();
    contacts.dispose();
    expect(batch.parent).toBeNull();
  });
});
