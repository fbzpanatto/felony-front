import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { pilotNightUniforms } from '../../graphics/pilot-night';

export type GuardPost = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
let pending: Promise<GuardPost | undefined> | undefined;

export function loadGuardPost() {
  return pending ??= new GLTFLoader().loadAsync('/assets/places/real-road/guard-post.glb').then(({ scene }) => {
    const post = scene.getObjectByProperty('isMesh', true);
    if (!(post instanceof T.Mesh) || !(post.material instanceof T.MeshStandardMaterial) || !post.geometry.hasAttribute('color')) {
      throw new Error('Invalid guardrail post');
    }
    post.material.onBeforeCompile = shader => {
      shader.uniforms['uStreet'] = pilotNightUniforms.uStreet;
      shader.fragmentShader = 'uniform float uStreet;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        float marker = step(.45, vColor.r - vColor.b);
        float proximity = 1. - smoothstep(35., 100., length(vViewPosition));
        totalEmissiveRadiance += vec3(1.,.43,.065) * marker * uStreet * (.22 + 1.12 * proximity);
      `);
    };
    return post as GuardPost;
  }).catch((error: unknown) => {
    pending = undefined;
    console.warn('Guardrail post unavailable, using plain supports', error);
    return undefined;
  });
}
