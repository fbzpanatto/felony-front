import * as THREE from 'three';
import { bindSceneInk } from '../../graphics/anime-light';

function panel(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d')!;
}

function laminate(ctx: CanvasRenderingContext2D) {
  const map = new THREE.CanvasTexture(ctx.canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({ map, roughness: .72, side: THREE.DoubleSide });
  material.onBeforeCompile = shader => bindSceneInk(shader);
  return material;
}

function stroke(ctx: CanvasRenderingContext2D, x: number, width: number, slant: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x + width, 0);
  ctx.lineTo(x + width - slant, ctx.canvas.height);
  ctx.lineTo(x - slant, ctx.canvas.height);
  ctx.fill();
}

export function circuitBanners() {
  const ctx = panel(4096, 128);
  ctx.fillStyle = '#102b52';
  ctx.fillRect(0, 0, 4096, 128);
  ctx.fillStyle = '#07856a';
  ctx.fillRect(2048, 0, 2048, 128);
  for (const x of [0, 2048]) {
    const gold = '#ffe035', white = '#fffdf2';
    for (let i = 0; i < 7; i++) stroke(ctx, x + 181 + i * 53, 16 + i * 3, 146, i < 3 ? '#19d8ac' : gold);
    ctx.save();
    ctx.translate(x + 1024, 101);
    ctx.transform(1, 0, -.22, 1, 0, 0);
    ctx.textAlign = 'center';
    ctx.fillStyle = white;
    ctx.font = '900 106px sans-serif';
    ctx.scale(1.52, 1);
    ctx.fillText(x ? 'SÃO PAULO' : 'INTERLAGOS', 0, 0, 652);
    ctx.restore();
    stroke(ctx, x + 1720, 207, 116, x ? '#0ca47a' : '#164a72');
    stroke(ctx, x + 1710, 46, 116, white);
    stroke(ctx, x + 1770, 110, 116, gold);
    stroke(ctx, x + 1894, 18, 116, white);
    stroke(ctx, x + 2048, 116, 116, x ? '#102b52' : '#07856a');
  }
  return laminate(ctx);
}

export function brakeBoards() {
  const ctx = panel(768, 192);
  for (const [i, value] of [150, 100, 50].entries()) {
    const x = i * 256;
    ctx.fillStyle = '#102039';
    ctx.fillRect(x, 0, 256, 192);
    ctx.fillStyle = '#fffff2';
    ctx.fillRect(x + 6, 6, 244, 180);
    ctx.fillStyle = '#092044';
    ctx.font = '900 123px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(value), x + 128, 138, 230);
    ctx.fillStyle = i === 2 ? '#f45432' : '#ffd923';
    ctx.fillRect(x + 6, 162, 244, 24);
  }
  return laminate(ctx);
}

export function catchMesh() {
  const material = new THREE.MeshBasicMaterial({
    color: 0x132d41, side: THREE.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true,
  });
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 vWire;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vWire = uv;');
    shader.fragmentShader = 'varying vec2 vWire;\n' + shader.fragmentShader
      .replace('#include <opaque_fragment>', `
        vec2 wire = vec2(vWire.x + vWire.y, vWire.x - vWire.y) * 5.4;
        vec2 pixel = max(fwidth(wire), vec2(.01));
        vec2 dist = abs(fract(wire) - .5);
        vec2 line = 1. - smoothstep(vec2(.023), vec2(.023) + pixel*.65, dist);
        float mesh = max(line.x, line.y) * clamp(.083/min(pixel.x,pixel.y), 0., .86);
        float cable = 1.-smoothstep(.008, .008+fwidth(vWire.y), abs(fract(vWire.y*1.45+.5)-.5));
        diffuseColor.a = .055 + mesh * .55 + cable * .42;
        #include <opaque_fragment>
      `);
  };
  return material;
}
