import * as THREE from 'three';
import { attachTextureLamps } from '../vehicles/stylized/kaido/glb-texture-lamps';
import { LampHalo } from './lamp-halo';
import { realRears } from '../game/dev-trials';
import { CAR_REARS, MODEL_LENS, tailLenses } from '../vehicles/car-rears';
import { renderOrigin } from './render-origin';

describe('vehicle lamp halos', () => {
  beforeEach(() => realRears.set(false));
  afterAll(() => realRears.set(true));

  const makeCar = (scene: THREE.Scene, rear: boolean) => {
    const mesh = new THREE.Group();
    const geometry = new THREE.PlaneGeometry().translate(0, 0, 1);
    const body = new THREE.Mesh(geometry);
    mesh.add(body);
    scene.add(mesh);
    mesh.rotation.y = rear ? Math.PI : 0;
    const headLamp = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ emissiveIntensity: 2.5 }));
    const tailLamp = new THREE.Mesh();
    attachTextureLamps(body, body, {
      source: geometry, parts: {
        head: { geometry, mask: new THREE.Texture() },
        tail: { geometry: geometry.clone().translate(0, 0, -2), mask: new THREE.Texture() },
      },
    }, { head: headLamp, tail: tailLamp });
    return { type: 'van' as const, mesh, body, headLamp, tailLamp, braking: false, tractor: null, trailer: null };
  };

  it('batches opposing cars, follows the moving lenses and only boosts the braking pair', () => {
    const scene = new THREE.Scene();
    scene.position.set(-renderOrigin.x, 0, -renderOrigin.z);
    const front = makeCar(scene, false), rear = makeCar(scene, true);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(-renderOrigin.x, 1, 10 - renderOrigin.z);
    const halo = new LampHalo();
    const draw = () => {
      halo.begin();
      halo.add(front, camera, false);
      halo.add(rear, camera, false);
      halo.submit(scene);
    };
    draw();
    const batch = scene.getObjectByName('vehicle-lamp-halos') as THREE.Mesh<THREE.InstancedBufferGeometry>;
    expect(batch.geometry.instanceCount).toBe(4);
    const colors = batch.geometry.getAttribute('lampColor');
    const positions = batch.geometry.getAttribute('lampCenter');
    expect(colors.getY(0)).toBeGreaterThan(0.8);
    expect(colors.getY(2)).toBeLessThan(0.05);
    const normal = colors.getW(2), white = colors.getW(0), z = positions.getZ(2);
    expect(normal).toBeGreaterThan(0);
    rear.braking = true;
    rear.mesh.position.z += 2;
    draw();
    expect(colors.getW(2)).toBeGreaterThan(normal);
    expect(colors.getW(0)).toBe(white);
    expect(positions.getZ(2)).toBeCloseTo(z + 2);
    rear.braking = false;
    front.headLamp.material.emissiveIntensity = 0;
    draw();
    expect(batch.geometry.instanceCount).toBe(2);
    expect(colors.getW(0)).toBe(normal);
    rear.tailLamp.visible = false;
    draw();
    expect(batch.visible).toBeFalse();
    expect(batch.geometry.instanceCount).toBe(0);
    front.headLamp.material.emissiveIntensity = 2.5;
    front.mesh.visible = false;
    draw();
    expect(batch.visible).toBeFalse();
    front.mesh.visible = true;
    draw();
    expect(batch.visible).toBeTrue();
    expect(scene.children).toHaveSize(3);
    halo.dispose();
    expect(batch.parent).toBeNull();
  });

  it('gives every car the glow of its own red lamps in the trial', () => {
    realRears.set(true);
    const scene = new THREE.Scene();
    scene.position.set(-renderOrigin.x, 0, -renderOrigin.z);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(-renderOrigin.x, 1, -10 - renderOrigin.z);
    const car = makeCar(scene, false);
    const halo = new LampHalo();
    const draw = (rear: object) => {
      halo.begin();
      halo.add({ ...car, ...rear } as never, camera, false);
      halo.submit(scene);
      return scene.getObjectByName('vehicle-lamp-halos') as THREE.Mesh<THREE.InstancedBufferGeometry>;
    };
    const { geometry } = draw({ type: 'van' });
    const size = geometry.getAttribute('lampSize'), at = geometry.getAttribute('lampCenter'), tall = size.getY(0);
    expect(geometry.instanceCount).toBe(2);
    expect(at.getX(0)).toBeCloseTo(CAR_REARS.van.tail[0].x - renderOrigin.x, 3);
    expect(tall).toBeGreaterThan(0.52);
    expect(size.getX(0)).toBeLessThan(0.82);
    draw({ type: 'countach' });
    expect(size.getX(0)).toBeGreaterThan(0.82);
    expect(size.getY(0)).toBeLessThan(tall);
    draw({ type: 'kaido' });
    expect(geometry.instanceCount).toBe(4);
    expect(draw({ type: 'semi', trailer: car }).visible).withContext('lamps under a trailer').toBeFalse();
    expect(tailLenses({ type: 'semi', tractor: car as never })[0].z).toBeLessThan(-5);
    expect(tailLenses({ type: 'bavarian', tractor: null })[0]).toBe(MODEL_LENS);
    halo.dispose();
  });

  it('trails lit tail lamps backwards, scaled by the speed blur level', () => {
    const scene = new THREE.Scene();
    const car = makeCar(scene, false);
    const halo = new LampHalo();
    const draw = (amount: number) => {
      halo.begin();
      halo.streak(car, amount);
      halo.submit(scene);
    };
    draw(0.5);
    const streaks = scene.getObjectByName('vehicle-tail-streaks') as THREE.Mesh<THREE.InstancedBufferGeometry>;
    expect(streaks.geometry.instanceCount).toBe(2);
    const start = streaks.geometry.getAttribute('streakStart'), end = streaks.geometry.getAttribute('streakEnd');
    const power = streaks.geometry.getAttribute('streakPower');
    const half = start.getZ(0) - end.getZ(0), dim = power.getX(0);
    expect(half).toBeGreaterThan(0);
    draw(1);
    expect(start.getZ(0) - end.getZ(0)).toBeCloseTo(half * 2);
    expect(power.getX(0)).toBeGreaterThan(dim);
    draw(0);
    expect(streaks.visible).toBeFalse();
    car.tailLamp.visible = false;
    draw(1);
    expect(streaks.visible).toBeFalse();
    halo.dispose();
    expect(streaks.parent).toBeNull();
  });
});
