import * as THREE from 'three';
import { makeCanvas, canvasTexture } from './canvas-texture';
import { pixelFoliageSurface } from './pixel-surface';
import { pixelCoat } from './pixel-coat';

export interface FoliageTime {
  value: number;
}

export class Foliage {
  private steelCache: { color: HTMLCanvasElement; rough: HTMLCanvasElement } | null = null;

  constructor(private readonly foliageTime: FoliageTime) {}

  private bushRng(seed: number): () => number {
    let st = (seed + 1) * 2654435761 >>> 0;
    return (): number => {
      st = (Math.imul(st ^ (st >>> 15), 2246822519) + 0x9e3779b9) >>> 0;
      return st / 4294967296;
    };
  }

  buildBush(seed: number, geo: Record<string, THREE.BufferGeometry>): void {
    const rnd = this.bushRng(seed);
    const lobes: { x: number; y: number; z: number; r: number }[] = [];
    for (let k = 0; k < 3; k++) {
      const r = 0.36 + rnd() * 0.12;
      lobes.push({ x: (k - 1) * 0.42 + (rnd() - 0.5) * 0.14, y: r * 0.78 + rnd() * 0.1, z: (rnd() - 0.5) * 0.1, r });
    }
    const phase = seed * 1.913;
    const noise = (x: number, y: number, z: number): number =>
      0.55 * Math.sin(x * 11.3 + y * 7.1 + z * 5.7 + phase) + 0.45 * Math.sin(x * 4.3 - z * 9.1 + y * 6.2 - phase);
    const pos: number[] = [], uvs: number[] = [], idx: number[] = [];
    let top = 0;
    for (const l of lobes) {
      const sph = new THREE.SphereGeometry(l.r, 6, 4);
      const sp = sph.attributes['position'], su = sph.attributes['uv'];
      const base = pos.length / 3;
      for (let i = 0; i < sp.count; i++) {
        const nx = sp.getX(i) / l.r, ny = sp.getY(i) / l.r, nz = sp.getZ(i) / l.r;
        const d = 1 + 0.16 * noise(sp.getX(i) + l.x, sp.getY(i) + l.y, sp.getZ(i) + l.z);
        const y = Math.max(0, l.y + ny * l.r * d * (ny < 0 ? 0.55 : 1));
        pos.push(l.x + nx * l.r * d, y, l.z + nz * l.r * d);
        uvs.push(su.getX(i) * 3, su.getY(i) * 2);
        top = Math.max(top, y);
      }
      const si = sph.index!;
      for (let i = 0; i < si.count; i += 3) {
        const a = base + si.getX(i), b = base + si.getX(i + 1), c = base + si.getX(i + 2);
        const same = (p: number, q: number): boolean =>
          pos[p * 3] === pos[q * 3] && pos[p * 3 + 1] === pos[q * 3 + 1] && pos[p * 3 + 2] === pos[q * 3 + 2];
        if (same(a, b) || same(b, c) || same(a, c)) continue;
        idx.push(a, b, c);
      }
      sph.dispose();
    }
    const blob = new THREE.BufferGeometry();
    blob.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    blob.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    blob.setIndex(idx);
    blob.computeVertexNormals();
    this.smoothSeams(blob);
    const low = new THREE.Color(0x4a5a40), high = new THREE.Color(0xf2f7e6);
    const col: number[] = [];
    const c = new THREE.Color();
    for (let i = 0; i < pos.length; i += 3) {
      const t = top > 0 ? pos[i + 1] / top : 0;
      const n = noise(pos[i] * 1.7, pos[i + 1] * 1.7, pos[i + 2] * 1.7);
      c.copy(low).lerp(high, Math.pow(t, 0.7)).multiplyScalar(0.9 + 0.12 * n);
      col.push(c.r, c.g, c.b);
    }
    blob.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo['bush' + seed] = blob;

    const cp: number[] = [], cn: number[] = [], cu: number[] = [], cc: number[] = [], ci: number[] = [];
    const dir = new THREE.Vector3(), tan = new THREE.Vector3(), tmp = new THREE.Vector3();
    for (const l of lobes) {
      for (let k = 0; k < 9; k++) {
        const th = rnd() * Math.PI * 2, cy = -0.15 + rnd() * 1.15;
        const rr = Math.sqrt(Math.max(0, 1 - Math.min(1, cy) * Math.min(1, cy)));
        dir.set(Math.cos(th) * rr, Math.min(1, cy), Math.sin(th) * rr).normalize();
        tmp.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5);
        tan.crossVectors(dir, tmp).normalize();
        const w = 0.3 + rnd() * 0.16, h = 0.34 + rnd() * 0.18;
        const ox = l.x + dir.x * l.r * 0.9, oy = Math.max(0.05, l.y + dir.y * l.r * 0.9), oz = l.z + dir.z * l.r * 0.9;
        const b0 = cp.length / 3;
        const corners: ReadonlyArray<readonly [number, number, number, number]> = [[-0.5, -0.3, 0, 0], [0.5, -0.3, 1, 0], [-0.5, 0.7, 0, 1], [0.5, 0.7, 1, 1]];
        const shade = 0.8 + rnd() * 0.35;
        for (const [sw, sh, u, v] of corners) {
          cp.push(ox + tan.x * sw * w + dir.x * sh * h, oy + tan.y * sw * w + dir.y * sh * h, (oz + tan.z * sw * w + dir.z * sh * h) * 0.8);
          cn.push(dir.x, dir.y, dir.z);
          cu.push(u, v);
          const t = top > 0 ? Math.min(1, Math.max(0, (oy + dir.y * sh * h) / top)) : 1;
          c.copy(low).lerp(high, Math.pow(t, 0.7)).multiplyScalar(shade);
          cc.push(c.r, c.g, c.b);
        }
        ci.push(b0, b0 + 1, b0 + 2, b0 + 2, b0 + 1, b0 + 3);
      }
    }
    const cards = new THREE.BufferGeometry();
    cards.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
    cards.setAttribute('normal', new THREE.Float32BufferAttribute(cn, 3));
    cards.setAttribute('uv', new THREE.Float32BufferAttribute(cu, 2));
    cards.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
    cards.setIndex(ci);
    geo['bushCards' + seed] = cards;
  }

  private smoothSeams(target: THREE.BufferGeometry): void {
    const p = target.attributes['position'], n = target.attributes['normal'];
    const groups = new Map<string, number[]>();
    for (let i = 0; i < p.count; i++) {
      const key = `${p.getX(i).toFixed(4)}|${p.getY(i).toFixed(4)}|${p.getZ(i).toFixed(4)}`;
      const g = groups.get(key);
      if (g) g.push(i); else groups.set(key, [i]);
    }
    const v = new THREE.Vector3();
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      v.set(0, 0, 0);
      for (const i of g) v.add(new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i)));
      v.normalize();
      for (const i of g) n.setXYZ(i, v.x, v.y, v.z);
    }
    n.needsUpdate = true;
  }

  private leafCanvases(size: number, sprig: boolean, seed: number): { color: HTMLCanvasElement; height: HTMLCanvasElement } {
    const rnd = this.bushRng(seed);
    const color = makeCanvas(size, size), height = makeCanvas(size, size);
    const cx = color.getContext('2d')!, hx = height.getContext('2d')!;
    if (!sprig) {
      cx.fillStyle = '#14200f'; cx.fillRect(0, 0, size, size);
      hx.fillStyle = '#000000'; hx.fillRect(0, 0, size, size);
    }
    const count = sprig ? 46 : Math.round(size * size / 260);
    const leaf = (ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, len: number, wid: number, fill: string, rib: string | null): void => {
      ctx.save();
      ctx.translate(x, y); ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(-len / 2, 0);
      ctx.quadraticCurveTo(-len * 0.1, -wid, len / 2, 0);
      ctx.quadraticCurveTo(-len * 0.1, wid, -len / 2, 0);
      ctx.fillStyle = fill; ctx.fill();
      if (rib) {
        ctx.strokeStyle = rib; ctx.lineWidth = Math.max(1, wid * 0.14);
        ctx.beginPath(); ctx.moveTo(-len / 2, 0); ctx.lineTo(len * 0.42, 0); ctx.stroke();
      }
      ctx.restore();
    };
    for (let i = 0; i < count; i++) {
      const k = i / count;
      let x: number, y: number, ang: number;
      if (sprig) {
        const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * size * 0.36;
        x = size / 2 + Math.cos(a) * r; y = size * 0.55 + Math.sin(a) * r * 0.9;
        ang = a + (rnd() - 0.5) * 0.9;
      } else {
        x = rnd() * size; y = rnd() * size; ang = rnd() * Math.PI * 2;
      }
      const len = (sprig ? 0.2 : 0.045) * size * (0.7 + rnd() * 0.6);
      const wid = len * (0.22 + rnd() * 0.12);
      const hue = 78 + rnd() * 34, sat = 30 + rnd() * 28, lit = 16 + k * 22 + rnd() * 12;
      const fill = `hsl(${hue.toFixed(0)},${sat.toFixed(0)}%,${lit.toFixed(0)}%)`;
      const rib = `hsla(${(hue + 8).toFixed(0)},${(sat * 0.7).toFixed(0)}%,${Math.min(70, lit + 16).toFixed(0)}%,0.55)`;
      const hv = Math.round(60 + k * 170 + rnd() * 25);
      const hfill = `rgb(${hv},${hv},${hv})`;
      const offs: [number, number][] = [[0, 0]];
      if (!sprig) {
        const m = len;
        for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
          if (ox === 0 && oy === 0) continue;
          if (x + ox > -m && x + ox < size + m && y + oy > -m && y + oy < size + m) offs.push([ox, oy]);
        }
      }
      for (const [ox, oy] of offs) {
        leaf(cx, x + ox, y + oy, ang, len, wid, fill, rib);
        leaf(hx, x + ox, y + oy, ang, len, wid, hfill, null);
      }
    }
    return { color, height };
  }

  private steelCanvases(): { color: HTMLCanvasElement; rough: HTMLCanvasElement } {
    const W = 128, H = 512;
    const rnd = this.bushRng(41);
    const color = makeCanvas(W, H), rough = makeCanvas(W, H);
    const c = color.getContext('2d')!, r = rough.getContext('2d')!;
    c.fillStyle = '#dcdee1'; c.fillRect(0, 0, W, H);
    r.fillStyle = '#8a8a8a'; r.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) {
      const x = rnd() * W, w = 0.6 + rnd() * 1.6, y0 = rnd() * H, len = 40 + rnd() * 380;
      const light = rnd() > 0.5;
      c.fillStyle = light ? `rgba(255,255,255,${(0.05 + rnd() * 0.12).toFixed(3)})` : `rgba(70,74,80,${(0.05 + rnd() * 0.12).toFixed(3)})`;
      c.fillRect(x, y0, w, len);
      const g = Math.round(light ? 95 + rnd() * 40 : 150 + rnd() * 50);
      r.fillStyle = `rgba(${g},${g},${g},0.35)`;
      r.fillRect(x, y0, w, len);
    }
    for (let i = 0; i < 160; i++) {
      const x = rnd() * W, y = rnd() * H, rx = 2 + rnd() * 7, ry = 2 + rnd() * 5;
      c.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '90,96,104'},${(0.04 + rnd() * 0.07).toFixed(3)})`;
      c.beginPath(); c.ellipse(x, y, rx, ry, rnd() * Math.PI, 0, Math.PI * 2); c.fill();
    }
    const grime = c.createLinearGradient(0, H, 0, H * 0.8);
    grime.addColorStop(0, 'rgba(58,48,38,0.55)'); grime.addColorStop(1, 'rgba(58,48,38,0)');
    c.fillStyle = grime; c.fillRect(0, H * 0.8, W, H * 0.2);
    const rg = r.createLinearGradient(0, H, 0, H * 0.8);
    rg.addColorStop(0, 'rgba(230,230,230,0.8)'); rg.addColorStop(1, 'rgba(230,230,230,0)');
    r.fillStyle = rg; r.fillRect(0, H * 0.8, W, H * 0.2);
    for (let i = 0; i < 40; i++) {
      const x = rnd() * W, y = H - rnd() * H * 0.16, rr = 0.8 + rnd() * 2.6;
      c.fillStyle = `rgba(${Math.round(120 + rnd() * 40)},${Math.round(64 + rnd() * 20)},30,${(0.25 + rnd() * 0.35).toFixed(3)})`;
      c.beginPath(); c.arc(x, y, rr, 0, Math.PI * 2); c.fill();
    }
    for (const v of [0.33, 0.66]) {
      const y = H * (1 - v);
      c.fillStyle = 'rgba(40,44,50,0.55)'; c.fillRect(0, y, W, 2);
      c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(0, y + 2, W, 1);
      r.fillStyle = '#c8c8c8'; r.fillRect(0, y, W, 3);
    }
    return { color, rough };
  }

  steelMaterial(renderer: THREE.WebGLRenderer, vertexColors: boolean): THREE.MeshStandardMaterial {
    const tex = this.steelCache ?? (this.steelCache = this.steelCanvases());
    const map = canvasTexture(renderer, tex.color, true, true);
    const rough = canvasTexture(renderer, tex.rough, true, false);
    return new THREE.MeshStandardMaterial({
      color: vertexColors ? 0xffffff : 0x9aa0a8, vertexColors, map, roughnessMap: rough, bumpMap: rough, bumpScale: 0.6,
      roughness: 1, metalness: 0.45, envMapIntensity: 0.35,
    });
  }

  foliageMaterial(renderer: THREE.WebGLRenderer, cards: boolean): THREE.MeshStandardMaterial {
    const tex = this.leafCanvases(cards ? 256 : 512, cards, cards ? 7 : 3);
    const map = canvasTexture(renderer, tex.color, !cards, true);
    const bump = canvasTexture(renderer, tex.height, !cards, false);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true, map, bumpMap: bump, bumpScale: cards ? 1.2 : 2.5,
      roughness: 0.78, metalness: 0, envMapIntensity: 0.20,
      alphaTest: cards ? 0.45 : 0,
      alphaToCoverage: cards,
      transparent: false,
      side: cards ? THREE.DoubleSide : THREE.FrontSide,
      dithering: true,
    });
    const time = this.foliageTime;
    mat.onBeforeCompile = (shader) => {
      pixelFoliageSurface(shader);
      shader.uniforms['uFoliageTime'] = time;
      shader.uniforms['pixelSway'] = pixelCoat;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uFoliageTime;\nuniform bool pixelSway;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec3 swayAt = vec3(0.0);
          #ifdef USE_INSTANCING
            swayAt = instanceMatrix[3].xyz;
          #endif
          #ifdef USE_BATCHING
            swayAt = batchingMatrix[3].xyz;
          #endif
          float swayH = max(position.y, 0.0);
          float swayPh = swayAt.x * 0.37 + swayAt.z * 0.29;
          float swayT = pixelSway ? floor(uFoliageTime * 5.0) / 5.0 : uFoliageTime;
          transformed.x += sin(swayT * 1.7 + swayPh) * 0.05 * swayH;
          transformed.z += cos(swayT * 1.3 + swayPh * 1.3) * 0.035 * swayH;
        }`);
    };
    mat.customProgramCacheKey = (): string => cards ? 'foliage-sway-cards' : 'foliage-sway';
    return mat;
  }
}