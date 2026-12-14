import * as THREE from 'three';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import { roadGroundMaterial, roadTerrain } from '../real-road/road-mesh';
import type { TownTile } from './town-pack';
import type { TownWorld } from './town-world';

export function townGroundMaterial(materials: Record<string, THREE.Material>, overlay: THREE.Texture, tile: TownTile) {
  const base = roadGroundMaterial(materials);
  const material = base.clone();
  material.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer);
    shader.uniforms['townFeatures'] = { value: overlay };
    shader.uniforms['townCenter'] = { value: new THREE.Vector2(tile.i * W, tile.j * D) };
    shader.fragmentShader = 'uniform sampler2D townFeatures; uniform vec2 townCenter;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 tileUv = (vGround.xz - townCenter) * vec2(1., -1.) / vec2(textureSize(townFeatures, 0)) + 0.5;
        vec4 feature = texture2D(townFeatures, tileUv);
        diffuseColor.rgb = mix(diffuseColor.rgb, feature.rgb, feature.a);
      `);
  };
  return material;
}

export function townGround(world: TownWorld, tile: TownTile, material: THREE.MeshStandardMaterial) {
  const { pack, route, blend } = world;
  const heightAt = (x: number, z: number) => {
    const weight = blend.weight(x,z);
    const owner = pack.tile(Math.round(x/W), Math.round(z/D));
    if (weight === 1) return route.heightAt(x,z);
    const urban = owner ? pack.naturalHeight(owner,x,z) : pack.naturalHeight(tile,
      THREE.MathUtils.clamp(x,tile.minX,tile.minX+W), THREE.MathUtils.clamp(z,tile.minZ,tile.minZ+D));
    return weight ? THREE.MathUtils.lerp(urban, route.heightAt(x,z), weight) : urban;
  };
  const sample = (x: number, z: number) => {
    const near = route.sample(x,z);
    if ((z >= 0 && near.offset - near.radius < 32) || blend.weight(x,z) === 1) return near;
    const clearance = pack.clearance(x,z);
    return { ...near, cut: 0, offset: clearance, radius: 0, structure: 'road' };
  };
  const terrainHeight = (x: number, z: number) => {
    if (x >= tile.minX && x <= tile.minX + W && z >= tile.minZ && z <= tile.minZ + D) return world.terrain(tile,x,z);
    // Tree contact shadows can extend beyond their source tile.
    const owner = pack.tile(Math.round(x/W), Math.round(z/D));
    if (owner) return world.terrain(owner,x,z);
    if (blend.weight(x,z) === 1) return route.terrainHeight(x,z);
    return world.terrain(tile, THREE.MathUtils.clamp(x,tile.minX,tile.minX+W), THREE.MathUtils.clamp(z,tile.minZ,tile.minZ+D));
  };
  const rect = { ix: tile.i - .5, iz: tile.j - .5, sizeX: W, sizeZ: D };
  return roadTerrain({ sample, heightAt, terrainHeight }, rect, material);
}
