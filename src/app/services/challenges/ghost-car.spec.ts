import * as THREE from 'three';
import { createGhostCar } from './ghost-car';

describe('Rival of an online race', () => {
  const lamps = () => ({ head: new THREE.MeshStandardMaterial(), tail: new THREE.MeshStandardMaterial({ emissiveIntensity: 0 }), blinker: new THREE.MeshBasicMaterial() });
  const parts = (root: THREE.Object3D) => {
    const found: THREE.Material[] = [];
    root.traverse(node => { if (node instanceof THREE.Mesh) found.push(...[node.material].flat()); });
    return found;
  };
  const pose = { x: 0, y: 0, z: 0, angle: 0, steer: .2, grade: 0 };

  it('wears its own paint and dissolves next to the player without touching the materials of other cars', async () => {
    const shared = lamps(), look = { label: '#fff', lamps: shared };
    const [first, second] = await Promise.all([createGhostCar('bavarian', 'Ana', look), createGhostCar('bavarian', 'Bia', look)]);
    const own = new Set(parts(first.mesh)), other = parts(second.mesh);
    expect(own.size).toBeGreaterThan(2);
    expect(other.some(material => own.has(material))).toBeFalse();
    for (const lamp of Object.values(shared)) expect(own.has(lamp)).toBeFalse();
    second.place(pose, { x: 50, y: 0 });
    const solid = other.map(material => material.opacity);
    expect(solid).toContain(1);
    first.place(pose, { x: 2.5, y: 0 });
    expect(parts(first.mesh).map(material => material.opacity)).withContext('side by side').toEqual(solid);
    first.place(pose, { x: 1.5, y: 0 });
    const faded = [...own].filter(material => material.alphaHash);
    expect(faded.length).toBeGreaterThan(0);
    for (const material of faded) expect(material.opacity).toBeLessThan(1);
    expect(other.map(material => material.opacity)).toEqual(solid);
    first.place(pose, { x: 0, y: 0 });
    expect(first.mesh.visible).toBeFalse();
    first.mesh.traverse(node => expect(node.castShadow).toBeFalse());
    first.dispose();
    second.dispose();
  });

  it('seats a rider on the superbike, who leans into the bend', async () => {
    const bike = await createGhostCar('superbike', 'Ana', { label: '#fff', lamps: lamps() });
    let rider: THREE.SkinnedMesh | undefined;
    bike.mesh.traverse(node => { if (node instanceof THREE.SkinnedMesh) rider = node; });
    expect(rider).toBeDefined();
    const top = (side: number) => {
      bike.place({ ...pose, speed: 40, side, dt: .1 }, { x: 50, y: 0 });
      bike.mesh.updateMatrixWorld(true);
      return new THREE.Vector3(0, 1, 0).applyMatrix4(rider!.matrixWorld).x;
    };
    // Facing +z, the left of the bike is +x.
    expect(top(1)).toBeGreaterThan(.3);
    expect(top(-1)).toBeLessThan(-.3);
    bike.dispose();
  });

  it('keeps the ranking ghost in one translucent coat', async () => {
    const ghost = await createGhostCar('bavarian', 'Ana', { color: 0x63dcff, emissive: 0x10455e, label: '#99edff', opacity: .34 });
    ghost.place(pose, { x: 50, y: 0 });
    expect(new Set(parts(ghost.mesh)).size).toBe(1);
    expect(parts(ghost.mesh)[0].opacity).toBeCloseTo(.34);
    ghost.dispose();
  });
});
