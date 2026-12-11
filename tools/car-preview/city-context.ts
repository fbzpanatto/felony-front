import * as THREE from 'three';
import { SHOP_SIGNS, SHOP_SOLIDS } from '../../src/app/models/palette';
import { ShopSink, shopRow } from '../../src/app/services/city/shophouse';
import { CITY_STYLES } from '../../src/app/services/city/styles/catalog';
import { ARCHITECTURAL_WALL_COLORS, TRIM_TONES } from '../../src/app/services/graphics/architectural-wall-colors';
import { loadFacadeSurface } from '../../src/app/services/graphics/facade-surface';
import { HAUSSMANN_COLORS } from '../../src/app/services/graphics/haussmann-surface';
import { WALL_SURFACES, wallSurfaceShader } from '../../src/app/services/graphics/wall-surface';

export const ROW_FRONT_Z = -10;
const ROW_DEPTH = 16;
const SIDEWALK = 3;

function cityMaterial(cache: Map<string, THREE.Material>, key: string): THREE.Material {
  const cached = cache.get(key);
  if (cached) return cached;
  const neon = SHOP_SIGNS[key];
  let material: THREE.Material;
  if (neon !== undefined) material = new THREE.MeshBasicMaterial({ color: neon, toneMapped: false });
  else {
    const color = ARCHITECTURAL_WALL_COLORS[key] ?? TRIM_TONES[key] ?? HAUSSMANN_COLORS[key] ?? SHOP_SOLIDS[key] ?? 0xff00ff;
    const solid = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.03, envMapIntensity: 0.10 });
    wallSurfaceShader(solid, WALL_SURFACES[key] ?? 0);
    material = solid;
  }
  cache.set(key, material);
  return material;
}

export function addCityContext(scene: THREE.Scene, styleKey: string, anisotropy: number): Promise<void> {
  const style = CITY_STYLES.find(s => s.key === styleKey);
  if (!style) throw new Error(`unknown style ${styleKey}`);
  const cache = new Map<string, THREE.Material>();
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const add = (key: string, geometry: THREE.BufferGeometry, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry: number): void => {
    if (key === 'windowGlow') return;
    const mesh = new THREE.Mesh(geometry, cityMaterial(cache, key));
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.y = ry;
    mesh.castShadow = mesh.receiveShadow = !(mesh.material instanceof THREE.MeshBasicMaterial);
    scene.add(mesh);
  };
  const sink: ShopSink = {
    box: (key, x, y, z, sx, sy, sz) => add(key, unitBox, x, y, z, sx, sy, sz, 0),
    geo: (key, geometry, x, y, z, sx, sy, sz, ry) => add(key, geometry, x, y, z, sx, sy, sz, ry),
  };
  shopRow(sink, { rect: { x: 0, z: ROW_FRONT_Z - ROW_DEPTH / 2, sx: 60, sz: ROW_DEPTH }, onZ: true, dir: 1, seed: 4, cap: 26, program: 'comercial', theme: 0.5, style });
  const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(60, 0.18, SIDEWALK), new THREE.MeshStandardMaterial({ color: 0x908a84, roughness: 0.92, envMapIntensity: 0.10 }));
  sidewalk.position.set(0, 0.09, ROW_FRONT_Z + SIDEWALK / 2);
  sidewalk.receiveShadow = true;
  scene.add(sidewalk);
  return loadFacadeSurface(anisotropy, '../../../public/assets/facades/');
}
