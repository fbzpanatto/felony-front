import * as THREE from 'three';
import { attachPopups, buildPopups } from './glb-popups';

describe('glb pop-up lids', () => {
  const hood = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 4, 4).rotateX(-Math.PI / 2).translate(0, 0.17, 0.4), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  hood.updateMatrixWorld(true);
  const lids = buildPopups(hood, [[0.086, 0.4025], [0.1565, 0.39], [0.1545, 0.4525], [0.0865, 0.4675]]);

  for (const [i, side] of ['left', 'right'].entries()) {
    it(`raises the ${side} front edge and turns its lens forward`, () => {
      const l = lids[i];
      const open = new THREE.Quaternion().setFromAxisAngle(l.axis, THREE.MathUtils.degToRad(38));
      const lid = l.lid.getAttribute('position');
      expect(new THREE.Vector3().fromBufferAttribute(lid, lid.count - 1).applyQuaternion(open).y).toBeGreaterThan(0.02);
      const lens = l.lens.getAttribute('position');
      const [a, b, c] = [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(lens, k).applyQuaternion(open));
      expect(b.sub(a).cross(c.sub(a)).normalize().z).toBeGreaterThan(0.9);
    });
  }

  it('keeps painted lids in sync when the hood is repainted and restored', () => {
    const original = new THREE.MeshStandardMaterial({ color: 0xffffff, map: new THREE.Texture() });
    const variant = new THREE.MeshStandardMaterial({ color: 0x1f5fbf });
    variant.customProgramCacheKey = () => 'variant';
    const body = new THREE.Mesh(hood.geometry, original);
    const head = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
    const sync = attachPopups(body, lids, head);
    const lid = body.getObjectByName('glb_popup_lid') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

    body.material = variant;
    sync();
    expect(lid.material.color.getHex()).toBe(0x1f5fbf);
    expect(lid.material.customProgramCacheKey()).toBe('variant');
    const panda = original.clone();
    panda.userData['popupLidColor'] = '#17181c';
    body.material = panda;
    sync();
    expect(lid.material.color.getHex()).toBe(0x17181c);
    expect(lid.material.map).toBeNull();
    expect(body.material.map).toBe(original.map);
    body.material = original;
    sync();
    expect(lid.material.color.getHex()).toBe(0xffffff);
    expect(lid.material.map).toBe(original.map);
  });

  it('reinforces the distant lens in place and follows the headlight switch', () => {
    const body = new THREE.Mesh(hood.geometry, hood.material);
    const head = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ emissiveIntensity: 2.5 }));
    attachPopups(body, lids, head, true);
    body.updateMatrixWorld(true);
    const lens = body.getObjectByProperty('geometry', lids[0].lens) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const camera = new THREE.PerspectiveCamera();
    const renderer = {} as THREE.WebGLRenderer;
    const scene = new THREE.Scene();
    const group = new THREE.Group();
    const center = lens.geometry.boundingBox!.getCenter(new THREE.Vector3());
    const renderAt = (z: number): void => {
      camera.position.z = z;
      camera.updateMatrixWorld();
      lens.onBeforeRender(renderer, scene, camera, lens.geometry, lens.material, group);
      lens.material.onBeforeRender(renderer, scene, camera, lens.geometry, lens, group);
    };

    renderAt(12);
    const near = lens.localToWorld(center.clone());
    expect(lens.scale.x).toBe(1);
    expect(lens.material.emissiveIntensity).toBe(2.5);
    renderAt(50);
    expect(lens.scale.x).toBeGreaterThan(1);
    expect(lens.localToWorld(center.clone()).distanceTo(near)).toBeLessThan(1e-9);
    expect(lens.material.emissiveIntensity).toBe(2.5);
    head.material.emissive.setHex(0xffffff);
    renderAt(50);
    expect(lens.material.emissive.getHex()).toBe(0xffffff);
    head.material.emissiveIntensity = 0;
    renderAt(50);
    expect(lens.material.emissiveIntensity).toBe(0);
  });
});
