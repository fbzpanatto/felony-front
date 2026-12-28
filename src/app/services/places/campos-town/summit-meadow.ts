import { BufferAttribute, MathUtils, type BufferGeometry, type Mesh, type MeshStandardMaterial } from 'three';
import { animeCoat } from '../../graphics/anime-coat';
import { bindPlace } from '../../graphics/serra-place';
import { bindSerraBrushes } from '../real-road/serra-brushes';
import { serraMeadow } from '../real-road/serra-meadow';
import type { TownWorld } from './town-world';

export function* summitMeadow(world: TownWorld, ground: Mesh<BufferGeometry, MeshStandardMaterial>) {
  if (!world.route) return;
  const { geometry, material } = ground;
  const vertices = geometry.getAttribute('position');
  let weights: Uint8Array | undefined;
  for (let i = 0; i < vertices.count; i++) {
    if (i && i % 2048 === 0) yield;
    const x = vertices.getX(i), z = vertices.getZ(i);
    if (z <= 0) continue;
    const road = world.route.sample(x, z);
    const verge = 1 - MathUtils.smoothstep(road.offset - road.radius, 10, 23);
    const coverage = Math.max(world.blend.weight(x, z), verge * MathUtils.smoothstep(z, 0, 20));
    if (!coverage || world.water.sample(x, z)) continue;
    weights ??= new Uint8Array(vertices.count);
    weights[i] = Math.round(255 * coverage);
  }
  if (!weights) return;

  geometry.setAttribute('serraWeight', new BufferAttribute(weights, 1, true));
  const prepare = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + '-serra';
  material.onBeforeCompile = (shader, renderer) => {
    prepare.call(material, shader, renderer);
    bindSerraBrushes(shader);
    bindPlace(shader);
    shader.uniforms['serraStyle'] = animeCoat;
    shader.vertexShader = 'attribute float serraWeight; varying float vSerraWeight;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSerraWeight = serraWeight;');
    shader.fragmentShader = 'uniform bool serraStyle; varying float vSerraWeight;\n' +
      shader.fragmentShader.replace('diffuseColor.rgb *= surfaceColor;', `
        if (serraStyle) {
          vec3 townColor = surfaceColor;
          float townRelief = reliefHeight;
          ${serraMeadow}
          surfaceColor = mix(townColor, surfaceColor, vSerraWeight);
          reliefHeight = mix(townRelief, reliefHeight, vSerraWeight);
        }
        diffuseColor.rgb *= surfaceColor;
      `);
  };
}
