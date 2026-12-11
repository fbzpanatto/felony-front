import * as THREE from 'three';
import type { QualityLevel } from '../../models/types';

export interface TelemetryDeps {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  tier: QualityLevel;
  pixelScale: number;
}

export function envInfo(deps: Pick<TelemetryDeps, 'renderer' | 'tier'>): Record<string, unknown> {
  return {
    tier: deps.tier,
    shadows: deps.renderer.shadowMap.enabled,
    pixelRatio: Math.round(deps.renderer.getPixelRatio() * 100) / 100,
    buffer: `${deps.renderer.domElement.width}x${deps.renderer.domElement.height}`,
    programs: deps.renderer.info.programs?.length ?? 0,
  };
}

export function sceneInfo(deps: TelemetryDeps): Record<string, unknown> {
  let objects = 0;
  let visible = 0;
  let lights = 0;
  let castShadow = 0;
  let instanced = 0;
  let batched = 0;
  let frozen = 0;
  const byType: Record<string, number> = {};
  const bigGroups: { name: string; children: number }[] = [];
  deps.scene.traverse((o) => {
    objects++;
    if (!o.matrixAutoUpdate) frozen++;
    if (o.visible) visible++;
    if ((o as THREE.Light).isLight) lights++;
    if (o.castShadow) castShadow++;
    if ((o as THREE.InstancedMesh).isInstancedMesh) instanced++;
    if ((o as { isBatchedMesh?: boolean }).isBatchedMesh) batched++;
    byType[o.type] = (byType[o.type] ?? 0) + 1;
    if (o.children.length > 4) bigGroups.push({ name: o.name || o.type, children: o.children.length });
  });
  bigGroups.sort((a, b) => b.children - a.children);
  const pr = deps.renderer.getPixelRatio();
  return {
    objects,
    visible,
    lights,
    castShadow,
    instanced,
    batched,
    frozen,
    byType,
    bigGroups: bigGroups.slice(0, 8),
    shadowsEnabled: deps.renderer.shadowMap.enabled,
    programs: deps.renderer.info.programs?.length ?? 0,
    pixelRatio: Math.round(pr * 100) / 100,
    pixelScale: deps.pixelScale,
    qualityTier: deps.tier,
    drawingBuffer: `${deps.renderer.domElement.width}x${deps.renderer.domElement.height}`,
    gl: glInfo(deps.renderer),
  };
}

export function glInfo(renderer: THREE.WebGLRenderer): Record<string, unknown> {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const isGl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    return {
      webgl: isGl2 ? 2 : 1,
      vendor: dbg ? String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL)) : String(gl.getParameter(gl.VENDOR)),
      renderer: dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER)),
      version: String(gl.getParameter(gl.VERSION)),
      maxTextureSize: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)),
    };
  } catch {
    return { error: 'glInfo falhou' };
  }
}
