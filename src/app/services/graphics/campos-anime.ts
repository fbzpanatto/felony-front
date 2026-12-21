import { MathUtils, type Camera, type Scene, type WebGLProgramParametersWithUniforms } from 'three';
import { CAMPOS_TOP, TILE_DEPTH_M, TILE_WIDTH_M } from '../../models/world-descriptor';

export const camposAnime = { value: 0 };
type Coverage = (i: number, j: number) => boolean;
const towns = new WeakMap<Scene, Coverage>();

export function registerCampos(scene: Scene, contains: Coverage): void {
  towns.set(scene, contains);
}

export function camposWeight(scene: Scene, camera: Camera): number {
  const contains = towns.get(scene);
  if (!contains) return 0;
  const x = camera.position.x - scene.position.x - CAMPOS_TOP.x;
  const z = camera.position.z - scene.position.z - CAMPOS_TOP.z;
  const i = Math.round(x / TILE_WIDTH_M), j = Math.round(z / TILE_DEPTH_M);
  if (!contains(i, j)) return 0;
  const dx = x - i * TILE_WIDTH_M, dz = z - j * TILE_DEPTH_M;
  const edgeX = TILE_WIDTH_M / 2 - Math.abs(dx), edgeZ = TILE_DEPTH_M / 2 - Math.abs(dz);
  const fade = 96;
  const a = i + Math.sign(dx), b = j + Math.sign(dz);
  let distance = fade;
  if (edgeX < fade && !contains(a, j)) distance = edgeX;
  if (edgeZ < fade && !contains(i, b)) distance = Math.min(distance, edgeZ);
  if (edgeX < fade && edgeZ < fade && !contains(a, b)) distance = Math.min(distance, Math.hypot(edgeX, edgeZ));
  return MathUtils.smoothstep(distance, 0, fade);
}

export function bindCampos(shader: WebGLProgramParametersWithUniforms): void {
  shader.uniforms['camposAnime'] = camposAnime;
  shader.fragmentShader = 'uniform float camposAnime;\n' + shader.fragmentShader;
}
