import * as THREE from 'three';
import { attachTextureLamps, buildTextureLamps, updateTextureLampVisibility } from './glb-texture-lamps';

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

describe('lamp map zones', () => {
  it('excludes body panels sharing UVs with a lens only for bounded masks', () => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
      0, 0, 0.43, 0.03, 0, 0.43, 0, 0.03, 0.43,
      0, 0, 0, 0.03, 0, 0, 0, 0.03, 0,
    ], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 2));
    geo.setIndex([0, 1, 2, 3, 4, 5]);
    const mask = new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat);
    const lamps = buildTextureLamps(geo, new ImageData(2, 2), {}, { head: mask, tail: mask }, undefined, {
      head: [[0, 0, 0.43, 0.05]],
    });
    expect(Array.from(lamps.parts.head!.geometry.getIndex()!.array)).toEqual([0, 1, 2]);
    expect(lamps.parts.tail!.geometry.getIndex()!.count).toBe(6);
  });
});

describe('texture lamp lens selection', () => {
  it('keeps a lens edge but rejects nearby panels with identical UVs', () => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
      0, 0, 0.45, 0.06, 0, 0.45, 0, 0.06, 0.45,
      0, 0, 0.42, 0.06, 0, 0.42, 0, 0.06, 0.42,
    ], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([
      0, 0, 0.1, 0, 0, 0.1, 0, 0, 0.1, 0, 0, 0.1,
    ], 2));
    geo.setIndex([0, 1, 2, 3, 4, 5]);
    const lamps = buildTextureLamps(geo, new ImageData(2, 2), { head: [[0, 0, 0.45, 0.02]] });
    expect(Array.from(lamps.parts.head!.geometry.getIndex()!.array)).toEqual([0, 1, 2]);
  });
});
