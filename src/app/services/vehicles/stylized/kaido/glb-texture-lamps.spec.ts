import * as THREE from 'three';
import { attachTextureLamps, updateTextureLampVisibility } from './glb-texture-lamps';

describe('distant traffic texture lamps', () => {
  it('hides unlit overlays and restores each active light before rendering', () => {
    const root = new THREE.Group();
    const skin = new THREE.Group();
    const geometry = new THREE.PlaneGeometry();
    const body = new THREE.Mesh(geometry);
    root.add(skin);
    skin.add(body);
    const lamp = { geometry, mask: new THREE.Texture() };
    const head = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ emissiveIntensity: 0 }));
    const tail = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    const reverse = new THREE.Group();
    const blinkL = new THREE.Group();
    const blinkR = new THREE.Group();
    for (const driver of [tail, reverse, blinkL, blinkR]) driver.visible = false;
    attachTextureLamps(root, skin, {
      source: geometry,
      parts: { head: { ...lamp, aperture: true }, tail: lamp, reverse: lamp, blinkL: lamp, blinkR: lamp },
    }, { head, tail, reverse, blinkL, blinkR });

    const visible = () => body.children.filter(child => child.visible).map(child => child.name);
    updateTextureLampVisibility(root, true);
    expect(visible()).toEqual([]);
    expect(body.visible).toBeTrue();

    head.material.emissiveIntensity = 1;
    tail.visible = true;
    blinkL.visible = true;
    updateTextureLampVisibility(root, true);
    expect(visible()).toEqual(['glb_lamp_head', 'glb_lamp_tail', 'glb_lamp_blinkL']);

    blinkL.visible = false;
    blinkR.visible = true;
    reverse.visible = true;
    updateTextureLampVisibility(root, true);
    expect(visible()).toEqual(['glb_lamp_head', 'glb_lamp_tail', 'glb_lamp_reverse', 'glb_lamp_blinkR']);

    updateTextureLampVisibility(root, false);
    expect(visible()).toHaveSize(5);
  });
});
