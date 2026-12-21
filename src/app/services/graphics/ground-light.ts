import { DepthStencilFormat, DepthTexture, EqualStencilFunc, Material, Mesh, ReplaceStencilOp, UnsignedInt248Type } from 'three';

export function sceneDepth(width: number, height: number): DepthTexture {
  const depth = new DepthTexture(width, height, UnsignedInt248Type);
  depth.format = DepthStencilFormat;
  return depth;
}

export const groundLightMask = {
  stencilWrite: true,
  stencilFunc: EqualStencilFunc,
  stencilRef: 0,
} as const;

function mark(material: Material): void {
  if (material.stencilWrite) return;
  material.stencilWrite = true;
  material.stencilRef = 1;
  material.stencilZPass = ReplaceStencilOp;
}

export function maskWheels(wheels: readonly Mesh[]): void {
  for (const wheel of wheels) {
    if (Array.isArray(wheel.material)) wheel.material.forEach(mark);
    else mark(wheel.material);
  }
}
