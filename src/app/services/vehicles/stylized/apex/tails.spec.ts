import * as THREE from 'three';
import { apexPanel, prepareApexRecess } from './recess';
import { attachApexTails } from './tails';

describe('Apex tail panel', () => {
  it('reuses the recessed shell and resets lamp state per car', () => {
    const shell = new THREE.PlaneGeometry(0.04, 0.05, 2, 2).translate(0.16, 0.185, -0.47);
    prepareApexRecess(shell);
    const panel = apexPanel(shell)!;
    expect(shell.getAttribute('position').getZ(4)).toBeCloseTo(-0.4645, 5);
    expect(panel.getAttribute('position')).toBe(shell.getAttribute('position'));
    expect(panel.getAttribute('normal')).toBe(shell.getAttribute('normal'));
    prepareApexRecess(shell);
    expect(apexPanel(shell)).toBe(panel);

    const body = new THREE.Mesh(shell);
    body.name = 'body';
    const second = body.clone();
    attachApexTails(body, { tail: new THREE.Mesh(), blinkL: new THREE.Group() });
    attachApexTails(second, { reverse: new THREE.Group(), blinkR: new THREE.Group() });
    const render = (parent: THREE.Mesh): boolean[] => {
      const mesh = parent.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
      mesh.onBeforeRender({} as THREE.WebGLRenderer, new THREE.Scene(), new THREE.Camera(), panel, mesh.material, new THREE.Group());
      return ['braking', 'blinkL', 'blinkR', 'reversing'].map(k => mesh.material.uniforms[k].value);
    };
    expect(render(body)).toEqual([true, true, false, false]);
    expect(render(second)).toEqual([false, false, true, true]);
  });
});
