import * as THREE from 'three';
import { Vehicle } from '../../models/vehicle';
import { attachShadowProxy, setShadowProxiesVisible, SHADOW_PROXY } from './shadow-proxy';

describe('Vehicle shadow proxy', () => {
  async function settle(): Promise<void> {
    for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r, 25));
  }

  function fakeVehicle(): { v: Vehicle; shell: THREE.Mesh; lamp: THREE.Mesh; wheel: THREE.Mesh } {
    const body = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), new THREE.MeshStandardMaterial());
    shell.scale.set(2.2, 0.7, 1);
    shell.castShadow = true;
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.05), new THREE.MeshBasicMaterial());
    lamp.castShadow = true;
    body.add(shell, lamp);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 48).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial());
    wheel.castShadow = true;
    const mesh = new THREE.Group();
    mesh.add(body, wheel);
    const v = { mesh, body, wheels: [wheel], headLamp: lamp } as unknown as Vehicle;
    return { v, shell, lamp, wheel };
  }

  it('casts through a far lighter hull that keeps the outline within a few centimetres', async () => {
    const { v, shell, lamp, wheel } = fakeVehicle();
    attachShadowProxy(v);
    await settle();

    const proxy = v.body.children.find(c => c.name === SHADOW_PROXY) as THREE.Mesh | undefined;
    expect(proxy).toBeDefined();
    const tris = (g: THREE.BufferGeometry): number => g.index!.count / 3;
    expect(tris(proxy!.geometry)).toBeLessThan(tris(shell.geometry) * 0.5);
    expect(shell.castShadow).toBeFalse();
    expect(lamp.castShadow).toBeFalse();
    expect(proxy!.castShadow).toBeTrue();
    expect(proxy!.visible).toBeFalse();

    const want = new THREE.Box3().setFromObject(shell);
    const got = proxy!.geometry.boundingBox!;
    expect(got.min.distanceTo(want.min)).toBeLessThan(0.05);
    expect(got.max.distanceTo(want.max)).toBeLessThan(0.05);

    const wheelProxy = wheel.children.find(c => c.name === SHADOW_PROXY) as THREE.Mesh | undefined;
    expect(wheelProxy).toBeDefined();
    expect(wheel.castShadow).toBeFalse();
    const visit = spyOn(v.mesh, 'traverse').and.callThrough();
    setShadowProxiesVisible(v.mesh, true);
    expect(proxy!.visible).toBeTrue();
    expect(wheelProxy!.visible).toBeTrue();
    setShadowProxiesVisible(v.mesh, false);
    expect(proxy!.visible).toBeFalse();
    expect(wheelProxy!.visible).toBeFalse();
    expect(visit).not.toHaveBeenCalled();
    wheelProxy!.geometry.computeBoundingBox();
    const ws = wheelProxy!.geometry.boundingBox!.getSize(new THREE.Vector3());
    expect(ws.x).toBeCloseTo(0.22, 2);
    expect(ws.y).toBeCloseTo(0.66, 2);
  });

  it('rebuilds when a GLB skin attaches later', async () => {
    const { v } = fakeVehicle();
    attachShadowProxy(v);
    await settle();
    const first = v.body.children.find(c => c.name === SHADOW_PROXY) as THREE.Mesh;
    const skin = new THREE.Group();
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1, 0.2, 1).translate(0, 1.2, 0), new THREE.MeshStandardMaterial());
    roof.castShadow = true;
    skin.add(roof);
    v.body.add(skin);
    await settle();
    const proxies = v.body.children.filter(c => c.name === SHADOW_PROXY) as THREE.Mesh[];
    expect(proxies.length).toBe(1);
    expect(proxies[0]).not.toBe(first);
    expect(proxies[0].geometry.boundingBox!.max.y).toBeGreaterThan(1.25);
    expect(roof.castShadow).toBeFalse();
    setShadowProxiesVisible(v.mesh, true);
    expect(first.visible).toBeFalse();
    expect(proxies[0].visible).toBeTrue();
    setShadowProxiesVisible(v.mesh, false);
    expect(proxies[0].visible).toBeFalse();
  });
});
