import { bindCampos } from '../../graphics/campos-anime';
import { hillsidePaint } from './anime-meadow';
import { reliefHandoff } from './relief-handoff';
import { pixelGround } from '../../graphics/pixel-ground';
import { domingosPaving, domingosTile, chavesPaving, chavesTile, gazeboTile, capivariTile, gazeboPaving, lakePaving } from './park-surfaces';
import { stoneFinish, stoneMaps } from './town-stone';
import { townGrass } from './town-habitat';
import { townBank } from './town-bank';
import { BANK_REACH } from './town-earthworks';
import * as THREE from 'three';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import { roadGroundMaterial, roadTerrain } from '../real-road/road-mesh';
import type { TownTile } from './town-pack';
import type { TownWorld } from './town-world';

const features = `
      vec2 tileUv = (vGround.xz - townCenter) * vec2(1., -1.) / vec2(textureSize(townFeatures, 0)) + 0.5;
      vec4 feature = texture2D(townFeatures, tileUv);
`;

export function townGroundMaterial(materials: Record<string, THREE.Material>, overlay: THREE.Texture, tile: TownTile, trial = false) {
  const base = roadGroundMaterial(materials,true);
  const material = base.clone();
  material.defines = { ...base.defines };
  if (trial) material.defines['MEADOW_TRIAL'] = 1;
  const paving = materials['apron'] as THREE.MeshStandardMaterial | undefined;
  const pavingCode = domingosTile(tile) ? domingosPaving : chavesTile(tile) ? chavesPaving : gazeboTile(tile) ? gazeboPaving : capivariTile(tile) ? lakePaving : '';
  material.customProgramCacheKey = () => 'town-ground-' + pavingCode;
  material.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer);
    bindCampos(shader);
    shader.fragmentShader = shader.fragmentShader.replace(pixelGround, hillsidePaint + pixelGround);
    shader.uniforms['townFeatures'] = { value: overlay };
    shader.uniforms['townCenter'] = { value: new THREE.Vector2(tile.i * W, tile.j * D) };
    stoneMaps(shader, paving);
    shader.fragmentShader = 'uniform sampler2D townFeatures; uniform vec2 townCenter;\n' + shader.fragmentShader;
    if (trial) {
      shader.fragmentShader = shader.fragmentShader.replace(pixelGround, features + pixelGround);
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      ${trial ? '' : features}
      vec2 pavingPosition = vGround.xz;
      vec3 accessMask = feature.rgb;
      ${stoneFinish}
      if (feature.b <= min(feature.r, feature.g)) {
        diffuseColor.rgb = mix(diffuseColor.rgb, feature.rgb, feature.a);
      }
      ${pavingCode}
    `);
    reliefHandoff(shader);
  };
  return material;
}

export function* townGround(world: TownWorld, tile: TownTile, material: THREE.MeshStandardMaterial) {
  const { pack, route, blend } = world;
  const heightAt = (x: number, z: number) => {
    const weight = blend.weight(x,z);
    const owner = pack.tile(Math.round(x/W), Math.round(z/D));
    if (route && weight === 1) return route.heightAt(x,z);
    const urban = owner ? pack.naturalHeight(owner,x,z) : pack.naturalHeight(tile,
      THREE.MathUtils.clamp(x,tile.minX,tile.minX+W), THREE.MathUtils.clamp(z,tile.minZ,tile.minZ+D));
    return route && weight ? THREE.MathUtils.lerp(urban, route.heightAt(x,z), weight) : urban;
  };
  const sample = (x: number, z: number) => {
    if (route && z >= 0) {
      const near = route.sample(x,z);
      if (near.offset - near.radius < 32 || blend.weight(x,z) === 1) return near;
    }
    const clearance = pack.clearance(x,z,BANK_REACH);
    return { cut: 0, along: 0, grade: 0, gate: 0, height: 0, offset: clearance, radius: 0, structure: 'road' };
  };
  const terrainHeight = (x: number, z: number) => {
    if (x >= tile.minX && x <= tile.minX + W && z >= tile.minZ && z <= tile.minZ + D) return world.terrain(tile,x,z);
    // Tree contact shadows can extend beyond their source tile.
    const owner = pack.tile(Math.round(x/W), Math.round(z/D));
    if (owner) return world.terrain(owner,x,z);
    if (route && blend.weight(x,z) === 1) return route.terrainHeight(x,z);
    return world.terrain(tile, THREE.MathUtils.clamp(x,tile.minX,tile.minX+W), THREE.MathUtils.clamp(z,tile.minZ,tile.minZ+D));
  };
  const rect = { ix: tile.i - .5, iz: tile.j - .5, sizeX: W, sizeZ: D };
  const bank = townBank(world, tile, terrainHeight);
  const road = { sample, heightAt, terrainHeight: (x: number, z: number, near?: ReturnType<typeof sample>) =>
    world.water.shape(x,z,bank(x,z,near)) };
  const refine = world.water.near(tile.minX,tile.minZ,true) ? world.water.refineStream.bind(world.water) : undefined;
  const ground = yield* roadTerrain(road, rect, material, townGrass, refine);
  // Only out-of-tile floor queries remain. Release the working rows after upload.
  road.terrainHeight = (x,z) => world.water.shape(x,z,terrainHeight(x,z));
  return ground;
}
