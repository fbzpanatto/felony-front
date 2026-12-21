import * as THREE from 'three';
import { SEMI_LIVERIES, VAN_BRANDS, VAN_BRAND_PAINTS } from '../../../models/vehicle-liveries';
import { trafficOverlayMaps } from '../../graphics/traffic-texture-prewarm';
import { FAMILY, SEMI_LOGOS } from '../liveries/semi-logos';

const size = 1024;
const cell = 336;
let atlas: THREE.CanvasTexture | undefined;

const radius = { mercadosolto: 175, aliexpresso: 148, loguei: 130, amazoff: 127, corroios: 130, gopostal: 118, jamaicanas: 148 };

// Seven square emblems leave two cells for eight quarter-height wordmarks.
function tile(index: number): THREE.Vector4 {
  return new THREE.Vector4(index % 3 + 0.5, Math.floor(index / 3) + 0.5,
    1.5 + index % 2, 2 + (Math.floor(index / 2) + 0.5) / 4);
}

function logoAtlas(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  VAN_BRANDS.forEach((id, index) => {
    const brand = SEMI_LIVERIES.find(brand => brand.id === id)!;
    const { x, y, z, w } = tile(index);
    ctx.save();
    SEMI_LOGOS[id](ctx, brand, x * cell, y * cell, radius[id]);
    ctx.restore();
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = brand.fg;
    ctx.font = `${brand.italic || id === 'gopostal' ? 'italic ' : ''}900 52px ${FAMILY[brand.font ?? 'sans']}`;
    ctx.fillText(brand.name, z * cell, w * cell + 3, cell - 36);
    ctx.restore();
  });
  atlas = new THREE.CanvasTexture(canvas);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.flipY = false;
  return atlas;
}

export function applyVanLogo(material: THREE.MeshStandardMaterial, hex: number): void {
  const index = VAN_BRAND_PAINTS.indexOf(hex);
  if (index < 0) return;
  const logos = logoAtlas();
  trafficOverlayMaps.set(material, logos);
  const origin = tile(index);
  const paint = material.onBeforeCompile;
  material.customProgramCacheKey = () => 'glbPaint:vanLogo';
  material.onBeforeCompile = (shader, renderer) => {
    paint.call(material, shader, renderer);
    shader.uniforms['vanLogos'] = { value: logos };
    shader.uniforms['vanCell'] = { value: origin };
    shader.vertexShader = 'varying vec3 vanPoint;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvanPoint = position;');
    shader.fragmentShader = `
      varying vec3 vanPoint;
      uniform sampler2D vanLogos;
      uniform vec4 vanCell;
      vec3 vanTint(vec3 base) {
        vec3 p = vanPoint;
        bool panel = p.y > 0.32 && p.z >= -0.46;
        vec2 uv = panel
          ? vec2(-sign(p.x) * (p.z + 0.322), 0.406 - p.y) / vec2(0.194, 0.078)
          : p.z < -0.46
          ? vec2(-p.x - 0.097, 0.224 - p.y) / vec2(0.125, 0.125)
          : vec2(-sign(p.x) * (p.z + 0.024), 0.218 - p.y) / vec2(0.17, 0.18);
        float edge = max(abs(uv.x), abs(uv.y));
        if (edge >= 0.5) return base;
        vec2 tile = panel ? vanCell.zw + uv * vec2(1.0, 0.25) : vanCell.xy + uv;
        vec4 logo = texture2D(vanLogos, tile * ${cell / size});
        return mix(base, logo.rgb, logo.a * (1.0 - smoothstep(0.45, 0.5, edge)));
      }
    ` + shader.fragmentShader.replace('paintColor * paintSample.a', 'vanTint(paintColor) * paintSample.a');
  };
}
