import * as T from 'three';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';

export const branchHeights = [.46, .08, .22];

export async function treeLevels(models: T.Mesh[]) {
  await MeshoptSimplifier.ready;
  return models.slice(0, 3).map(({ geometry }, i) => {
    const positions = geometry.getAttribute('position');
    const branchHeight = branchHeights[i];
    const lock = Uint8Array.from({ length: positions.count }, (_, k) => positions.getY(k) < branchHeight ? 1 : 0);
    const [reduced] = MeshoptSimplifier.simplifyWithAttributes(
      new Uint32Array(geometry.index!.array),
      positions.array as Float32Array, 3, geometry.getAttribute('uv').array as Float32Array, 2, [.04, .04], lock,
      [640, 380, 1100][i] * 3, .037, ['Permissive']
    );
    const mid = new T.BufferGeometry();
    for (const attr of ['position', 'normal', 'uv']) mid.setAttribute(attr, geometry.getAttribute(attr));
    if (geometry.hasAttribute('color')) mid.setAttribute('color', geometry.getAttribute('color'));
    mid.setIndex(new T.BufferAttribute(reduced, 1));
    if (!reduced.length || reduced.length >= geometry.index!.count) throw Error('Invalid middle LOD');
    return [geometry, mid];
  });
}
