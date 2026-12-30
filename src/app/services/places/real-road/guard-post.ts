import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { pilotNightUniforms } from '../../graphics/pilot-night';
import { bindSceneInk } from '../../graphics/anime-light';
import { rainMark } from '../../graphics/anime-output';
import { onChunkView } from '../../graphics/chunk-view-cull';
import { applyRailLights } from '../../graphics/rail-headlights';
import { bindPlace } from '../../graphics/serra-place';

export type GuardPost = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
let pending: Promise<GuardPost | undefined> | undefined;
const finishes = new WeakMap<T.MeshStandardMaterial, T.MeshStandardMaterial>();

export function serraPost(root: T.Group, mesh: T.InstancedMesh, base: T.MeshStandardMaterial): void {
  let finish = finishes.get(base);
  if (!finish) {
    finish = base.clone();
    finish.customProgramCacheKey = () => 'serra-post-' + base.customProgramCacheKey();
    finish.onBeforeCompile = (shader, renderer) => {
      base.onBeforeCompile(shader, renderer);
      bindSceneInk(shader);
      applyRailLights(shader);
      bindPlace(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight *= placeRail;\n#include <opaque_fragment>');
    };
    finishes.set(base, finish);
  }
  const painted = finish;
  onChunkView(root, (_, __, ___, ____, _____, ______, view) => {
    mesh.material = view.anime ? painted : base;
  });
}

export function loadGuardPost() {
  return pending ??= new GLTFLoader().loadAsync('/assets/places/real-road/guard-post.glb').then(({ scene }) => {
    const post = scene.getObjectByProperty('isMesh', true);
    if (!(post instanceof T.Mesh) || !(post.material instanceof T.MeshStandardMaterial) || !post.geometry.hasAttribute('color')) {
      throw new Error('Invalid guardrail post');
    }
    post.material.onBeforeCompile = shader => {
      shader.uniforms['uStreet'] = pilotNightUniforms.uStreet;
      shader.uniforms['reflectorRain'] = rainMark;
      // Rain greys the picture, and a marker that glows by itself then flies past as a white square. It waits for the headlights there.
      shader.fragmentShader = 'uniform float uStreet, reflectorRain;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        float marker = step(.45, vColor.r - vColor.b);
        float proximity = 1. - smoothstep(35., 100., length(vViewPosition));
        totalEmissiveRadiance += vec3(1.,.43,.065) * marker * uStreet * (.22 + 1.12 * proximity) * (1. - .94 * min(1., reflectorRain));
      `);
    };
    return post as GuardPost;
  }).catch((error: unknown) => {
    pending = undefined;
    console.warn('Guardrail post unavailable, using plain supports', error);
    return undefined;
  });
}
