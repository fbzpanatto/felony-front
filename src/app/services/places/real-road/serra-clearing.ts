import * as T from 'three';
import { onChunkView } from '../../graphics/chunk-view-cull';
import { terrainCover } from '../../graphics/land-cover';
import { bindPlace } from '../../graphics/serra-place';
import { bindSerraBrushes } from './serra-brushes';
import { serraMeadow } from './serra-meadow';
import type { SerraOrigin } from './serra-spot';

type MeadowCache = WeakMap<T.MeshStandardMaterial, T.MeshStandardMaterial>;
const meadows = new WeakMap<SerraOrigin, MeadowCache>();
const pilotMeadows = new WeakMap<SerraOrigin, MeadowCache>();
const freeOrigin = { x: 0, y: 0, z: 0 };

export function clearingMaterial(original: T.MeshStandardMaterial, pilot: boolean, origin: SerraOrigin = freeOrigin) {
  const variants = pilot ? pilotMeadows : meadows;
  let cache = variants.get(origin);
  if (!cache) variants.set(origin, cache = new WeakMap());
  const cached = cache.get(original);
  if (cached) return cached;
  const material = original.clone();
  material.defines = { ...original.defines };
  terrainCover(material);
  const finish = material.onBeforeCompile;
  material.customProgramCacheKey = () => pilot ? 'serraClearing' : 'serraMeadow';
  material.onBeforeCompile = (shader, r) => {
    finish.call(material, shader, r);
    bindSerraBrushes(shader);
    bindPlace(shader);
    shader.uniforms['serraOrigin'] = { value: new T.Vector3(origin.x, origin.y ?? 0, origin.z) };
    shader.vertexShader = 'uniform vec3 serraOrigin;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      vGround = position - serraOrigin;
      #ifdef USE_MAP
        vMapUv = vGround.xz / 10.;
      #endif
      #include <project_vertex>
    `);
    if (pilot) {
      shader.vertexShader = 'attribute float groveShade; varying float canopyShade;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncanopyShade = groveShade;');
      shader.fragmentShader = '#define SERRA_PILOT\nvarying float canopyShade;\n' + shader.fragmentShader;
    }
    shader.fragmentShader = shader.fragmentShader.replace('diffuseColor.rgb *= surfaceColor;', serraMeadow + 'diffuseColor.rgb *= surfaceColor;');
  };
  cache.set(original, material);
  return material;
}

export function mountSerraMeadow(root: T.Group, ground: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>, origin?: SerraOrigin): void {
  const original = ground.material;
  const shaded = ground.geometry.hasAttribute('groveShade');
  onChunkView(root, (_, __, ___, ____, _____, ______, view) => {
    ground.material = view.anime ? clearingMaterial(original, shaded, origin) : original;
  });
}
