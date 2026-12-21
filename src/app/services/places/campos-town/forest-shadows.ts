import * as T from 'three';
import { canopyShadowMaterial } from '../../graphics/canopy-shadow';
import { animeCoat } from '../../graphics/anime-coat';
import { TREE_PITCHES, TREE_VIEWS, townTreeAtlas } from './anime-tree-atlas';
import type { Tree } from './forest-planting';

export function forestDepth(atlas: T.Texture, rows: number) {
  const depth = new T.MeshDepthMaterial();
  depth.onBeforeCompile = (shader) => {
    shader.uniforms['silhouette'] = { value: atlas };
    shader.uniforms['illustratedTrees'] = animeCoat;
    shader.uniforms['inkSilhouette'] = { get value() { return animeCoat.value ? townTreeAtlas() : null; } };
    shader.vertexShader =
      'attribute vec4 crown; uniform bool illustratedTrees; varying vec2 foliageUv; varying vec3 inkFrame;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        vec3 sun = vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
        float direction = atan(sun.x,sun.z);
        vec3 right = vec3(cos(direction),0.,-sin(direction));
        vec3 up = cross(sun,right);
        float az = mod(floor((direction-crown.x)*2.54647909+.5),16.);
        float el = clamp(floor((degrees(asin(clamp(sun.y,-1.,1.)))-15.)/25.+.5),0.,2.);
        float row = crown.z < 0. ? -1.-crown.z : crown.z;
        foliageUv = (vec2(az,row+el)+uv*.992+.004)/vec2(16.,${rows}.);
        inkFrame = vec3(0.,0.,-1.);
        if (illustratedTrees && crown.z < 0.) {
          float view = (direction-crown.x) * ${TREE_VIEWS / (2 * Math.PI)};
          float pitch = degrees(asin(clamp(sun.y,0.,1.)));
          float frame = row * ${TREE_PITCHES.length / 3} + 1. + clamp(floor(pitch/35.+.5),0.,2.);
          inkFrame.xy = (vec2(floor(view),frame)+vec2(uv.x,1.-uv.y)*.992+.004)
            /vec2(${TREE_VIEWS}.,${TREE_PITCHES.length * 3}.);
          inkFrame.z = smoothstep(.08,.92,fract(view));
        }
        vec3 transformed = position + (right*(uv.x-.5)*crown.w+up*(uv.y-.5))*crown.y*1.44;
      `
      );
    shader.fragmentShader =
      'uniform sampler2D silhouette, inkSilhouette; varying vec2 foliageUv; varying vec3 inkFrame;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `if (inkFrame.z < 0.) {
          if (texture2D(silhouette,foliageUv).a < .42) discard;
        } else {
          float alpha = texture2D(inkSilhouette, inkFrame.xy).a;
          float nextAlpha = texture2D(inkSilhouette, inkFrame.xy + vec2(${1 / TREE_VIEWS},0.)).a;
          if (mix(alpha,nextAlpha,inkFrame.z) < .32) discard;
        }`
      );
  };
  return depth;
}

export function attachForestShadows(group: T.Group, trees: Tree[], depth: T.MeshDepthMaterial, bounds: T.Box3, illustrated = false) {
  const positions: number[] = [],
    uv: number[] = [],
    crowns: number[] = [],
    indices: number[] = [];
  for (const { base, height, model, yaw, girth } of trees) {
    // Negative rows flag illustrated trees without adding another vertex attribute.
    const row = illustrated && model < 3 ? -1 - model * 3 : model * 3;
    const i = positions.length / 3;
    for (let j = 0; j < 4; j++) {
      positions.push(base.x, base.y + height / 2, base.z);
      crowns.push(yaw, height, row, girth ?? 1);
      uv.push(j & 1, j >> 1);
    }
    indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute('crown', new T.Float32BufferAttribute(crowns, 4));
  geo.setIndex(indices);
  geo.boundingBox = bounds;
  geo.boundingSphere = bounds.getBoundingSphere(new T.Sphere());
  const mesh = new T.Mesh(geo, canopyShadowMaterial);
  mesh.customDepthMaterial = depth;
  mesh.castShadow = true;
  group.add(mesh);
}
