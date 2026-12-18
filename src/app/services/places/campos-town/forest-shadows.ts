import * as T from 'three';
import { canopyShadowMaterial } from '../../graphics/canopy-shadow';
import type { Tree } from './forest-planting';

export function forestDepth(atlas: T.Texture, rows: number) {
  const depth = new T.MeshDepthMaterial();
  depth.onBeforeCompile = (shader) => {
    shader.uniforms['silhouette'] = { value: atlas };
    shader.vertexShader =
      'attribute vec4 crown; varying vec2 foliageUv;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        vec3 sun = vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
        float direction = atan(sun.x,sun.z);
        vec3 right = vec3(cos(direction),0.,-sin(direction));
        vec3 up = cross(sun,right);
        float az = mod(floor((direction-crown.x)*2.54647909+.5),16.);
        float el = clamp(floor((degrees(asin(clamp(sun.y,-1.,1.)))-15.)/25.+.5),0.,2.);
        foliageUv = (vec2(az,crown.z+el)+uv*.992+.004)/vec2(16.,${rows}.);
        vec3 transformed = position + (right*(uv.x-.5)*crown.w+up*(uv.y-.5))*crown.y*1.44;
      `
      );
    shader.fragmentShader =
      'uniform sampler2D silhouette; varying vec2 foliageUv;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        'if(texture2D(silhouette,foliageUv).a < .42) discard;'
      );
  };
  return depth;
}

export function attachForestShadows(group: T.Group, trees: Tree[], depth: T.MeshDepthMaterial, bounds: T.Box3) {
  const positions: number[] = [],
    uv: number[] = [],
    crowns: number[] = [],
    indices: number[] = [];
  for (const { base, height, model, yaw, girth } of trees) {
    const i = positions.length / 3;
    for (let j = 0; j < 4; j++) {
      positions.push(base.x, base.y + height / 2, base.z);
      crowns.push(yaw, height, model * 3, girth ?? 1);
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
