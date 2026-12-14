import { vehicleContactTexture } from './vehicle-contact';
import { tireMarkMaterial } from './tire-mark-material';
import { URBAN_PAVERS } from './urban-surface';
import * as THREE from 'three';
import { buildCityNightMaterials, pilotWindowGlow } from './pilot-night';
import { CINEMA_POSTERS, CINEMA_POSTER_ASSET, cinemaPosterMaterial } from './cinema-posters';
import { MURAL_ART, MURAL_ASSET, muralMaterial } from './mural-art';
import { createArtworkAtlasLoader } from './artwork-atlas';
import { VAULT_BANK_SIGNS, vaultBankSignMaterial } from './vault-bank-signs';
import { CENTRAL_OFFICE_GLASS, centralOfficeGlassMaterial } from './glass-surface';
import { GROUND, wallSurfaceShader } from './wall-surface';
import { loadLawnSurface } from './lawn-surface';
import { loadFacadeSurface } from './facade-surface';
import { CONFIG } from '../../models/constants';
import { PALETTE } from '../../models/palette';
import {
  drawApronTile, drawRoofClayRepeat, drawRoofDeckRepeat, drawRoofDeckWoodRepeat, drawRoofGravelTopRepeat,
  drawRoofSlateRepeat, drawRoofTopRepeat,
} from './tiles';
import { normalFromCanvas } from './facades';
import type { FacadeAtlasBuilder } from './facade-atlas';
import { makeCanvas, toTex, canvasTexture } from './canvas-texture';
import { ensureIndexed } from './corner-awning-geometry';
import { POLE_BASE, buildSignalPole, buildLampPost, buildLampHead, buildLampLens } from './signal-lamp-geometry';
import type { Foliage } from './foliage';

export interface BaseResourcesContext {
  readonly tex: Record<string, THREE.Texture>;
  readonly geo: Record<string, THREE.BufferGeometry>;
  readonly mat: Record<string, THREE.Material>;
  readonly matSprite: Record<string, THREE.SpriteMaterial>;
  readonly foliage: Foliage;
  readonly facadeAtlas: FacadeAtlasBuilder;
  readonly bushVariants: number;
  renderer(): THREE.WebGLRenderer;
}

export interface SkyResources {
  skyMat: THREE.ShaderMaterial;
  skyDome: THREE.Mesh;
}

export function buildSprites(resources: BaseResourcesContext): void {
  const tex = resources.tex;
  const cv = makeCanvas(128, 128);
  const ctx = cv.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  tex['glow'] = toTex(cv);
  tex['vehicleContact'] = vehicleContactTexture();

  const beam = makeCanvas(128, 128);
  const beamCtx = beam.getContext('2d')!;
  const pixels = beamCtx.createImageData(beam.width, beam.height);
  const smooth = THREE.MathUtils.smoothstep;
  for (let y = 0; y < beam.height; y++) {
    const distance = y / (beam.height - 1);
    const width = 0.19 + 0.74 * Math.sqrt(distance);
    const reach = smooth(distance, 0, 0.19) * (1 - 0.65 * distance) * (1 - smooth(distance, 0.66, 0.98));
    for (let x = 0; x < beam.width; x++) {
      const across = Math.abs(2 * x / (beam.width - 1) - 1);
      const spread = 1 - smooth(across, width * 0.27, width);
      const i = (y * beam.width + x) * 4;
      pixels.data[i] = 255;
      pixels.data[i + 1] = 255;
      pixels.data[i + 2] = 255;
      pixels.data[i + 3] = 255 * reach * spread;
    }
  }
  beamCtx.putImageData(pixels, 0, 0);
  tex['beam'] = toTex(beam);
}

export function buildSky(): SkyResources {
  const geo = new THREE.SphereGeometry(340, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x77bced) },
      bottomColor: { value: new THREE.Color(0xd8ecff) },
      sunDir: { value: new THREE.Vector3(0.4, 0.18, -0.9).normalize() },
      moonDir: { value: new THREE.Vector3(-0.4, -0.18, -0.9).normalize() },
      sunColor: { value: new THREE.Color(0xfff3dc) },
      moonColor: { value: new THREE.Color(0xdfe8ff) },
      night: { value: 0 },
      time: { value: 0 },
      cloudCover: { value: 0.45 }
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      uniform vec3 sunDir;
      uniform vec3 moonDir;
      uniform vec3 sunColor;
      uniform vec3 moonColor;
      uniform float night;
      uniform float time;
      uniform float cloudCover;
      varying vec3 vDir;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      float hash13(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.zyx + 31.32);
        return fract((p.x + p.y) * p.z);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
          mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = p * 2.07 + vec2(11.3, 7.7);
          a *= 0.5;
        }
        return v;
      }

      // Campo de estrelas em células 3D: a direção vira um ponto no espaço, então
      // cada estrela fica fixa no céu e some sozinha conforme o dia clareia.
      vec3 stars(vec3 d) {
        vec3 p = d * 210.0;
        vec3 cell = floor(p);
        float r = hash13(cell);
        float present = step(0.986, r);
        vec3 jitter = vec3(hash13(cell + 1.7), hash13(cell + 3.3), hash13(cell + 5.9));
        vec3 center = cell + 0.5 + (jitter - 0.5) * 0.7;
        float core = smoothstep(0.40, 0.0, length(p - center));
        float twinkle = 0.72 + 0.28 * sin(time * 2.6 + r * 63.0);
        float warm = hash13(cell + 9.1);
        vec3 tint = mix(vec3(0.70, 0.80, 1.0), vec3(1.0, 0.90, 0.74), warm);
        return tint * present * core * twinkle * (0.7 + r * 2.4);
      }

      void main() {
        vec3 dir = normalize(vDir);
        float h = dir.y;
        float above = max(h, 0.0);
        vec3 sunN = normalize(sunDir);
        vec3 moonN = normalize(moonDir);

        // Gradiente zênite → horizonte. A faixa azul desce até ~10° de elevação para
        // o céu ler como azul no enquadramento baixo da câmera de 3ª pessoa.
        vec3 col = mix(bottomColor, topColor, pow(smoothstep(0.0, 0.45, above), 0.55));

        // Clarão quente no horizonte do lado do sol.
        float sunVis = smoothstep(-0.015, 0.055, sunN.y);
        float sunLow = 1.0 - smoothstep(0.05, 0.32, sunN.y);
        float az = pow(max(dot(normalize(dir.xz + vec2(1e-4)), normalize(sunN.xz + vec2(1e-4))), 0.0), 2.0);
        col += sunColor * exp(-above * above * 30.0) * az * (0.08 + 0.30 * sunLow) * sunVis;

        // Nuvens: FBM projetado no plano do céu e derivando lentamente.
        vec2 cuv = dir.xz / max(h + 0.12, 0.12);
        vec2 drift = vec2(time * 0.0050, time * 0.0024);
        float shape = fbm(cuv * 0.9 + drift);
        float detail = fbm(cuv * 2.1 - drift * 0.55 + vec2(3.7, 9.1));
        float threshold = mix(0.78, 0.46, cloudCover);
        float cover = smoothstep(threshold, threshold + 0.13, shape * 0.72 + detail * 0.38);
        cover *= smoothstep(0.020, 0.16, h);

        // As nuvens herdam o brilho do horário (night já vem da tabela do céu), então
        // ficam brancas de dia, douradas no pôr do sol e quase apagadas à noite.
        float dayF = 1.0 - night;
        dayF *= dayF;
        vec3 lit = mix(vec3(0.012, 0.015, 0.022), vec3(0.95, 0.96, 1.0), dayF);
        lit = mix(lit, sunColor * 1.05, sunLow * dayF * 0.55);
        lit += moonColor * night * 0.03;
        vec3 shade = lit * 0.52 + topColor * 0.10;
        vec3 cloudCol = mix(shade, lit, 0.28 + 0.72 * smoothstep(0.22, 0.78, detail));

        // Estrelas: só à noite, e as nuvens as escondem.
        float starA = smoothstep(0.55, 0.95, night) * smoothstep(0.02, 0.18, h) * (1.0 - cover * 0.9);
        col += stars(dir) * starA;

        col = mix(col, cloudCol, cover * 0.92);

        // Sol: disco + halo.
        float sd = max(dot(dir, sunN), 0.0);
        float sunDisc = smoothstep(0.99970, 0.99982, sd) * sunVis;
        float sunHalo = pow(sd, 1100.0) * 0.9 + pow(sd, 140.0) * 0.08;
        vec3 sunTint = mix(sunColor, vec3(1.0, 0.96, 0.88), 0.5);
        col += sunTint * sunHalo * (0.35 + sunLow * 0.85) * sunVis;
        col += sunTint * sunDisc * 5.0;

        // Lua: disco com crateras, halo prateado.
        float md = max(dot(dir, moonN), 0.0);
        float moonVis = smoothstep(-0.015, 0.06, moonN.y) * (0.35 + night * 0.65);
        float moonDisc = smoothstep(0.99958, 0.99980, md) * moonVis;
        float craters = 0.80 + 0.14 * hash13(floor(dir * 620.0)) + 0.06 * hash13(floor(dir * 1400.0));
        col += moonColor * craters * moonDisc * 2.0;
        col += moonColor * (pow(md, 520.0) * 0.55 + pow(md, 36.0) * 0.06) * moonVis;

        float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        col += (dither - 0.5) / 255.0;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  const skyDome = new THREE.Mesh(geo, skyMat);
  // Desenha por ÚLTIMO (sem escrever profundidade): o domo é opaco, então só é
  // sombreado onde nada da cidade cobriu — evita rodar o FBM do céu a tela inteira.
  skyDome.renderOrder = 9999;
  return { skyMat, skyDome };
}

type GableVertex = readonly [number, number, number];

/** Em `slopes` ficam as duas águas (com UV de telha) + o fundo fechado; em `ends`, as duas
 *  empenas triangulares, que vão na cor do corpo (pedimento) em vez de telha. */
type RoofPart = 'slopes' | 'ends';

function buildGable(part: RoofPart): THREE.BufferGeometry {
  const a: readonly GableVertex[] = [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]];
  const ridgeL: GableVertex = [-0.5, 0.5, 0];
  const ridgeR: GableVertex = [0.5, 0.5, 0];
  const faces: readonly (readonly GableVertex[])[] = part === 'slopes'
    ? [
      [a[3], a[2], ridgeR, ridgeL],
      [a[1], a[0], ridgeL, ridgeR],
      [a[0], a[1], a[2], a[3]],
    ]
    : [
      [a[0], a[3], ridgeL],
      [a[2], a[1], ridgeR],
    ];
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const n = new THREE.Vector3();
  const quadUV: readonly [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const triUV: readonly [number, number][] = [[0, 0], [1, 0], [0.5, 1]];
  for (const face of faces) {
    e1.set(face[1][0] - face[0][0], face[1][1] - face[0][1], face[1][2] - face[0][2]);
    e2.set(face[2][0] - face[0][0], face[2][1] - face[0][1], face[2][2] - face[0][2]);
    n.crossVectors(e1, e2).normalize();
    const uvs = face.length === 4 ? quadUV : triUV;
    const order = face.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2];
    for (const i of order) {
      pos.push(face[i][0], face[i][1], face[i][2]);
      nor.push(n.x, n.y, n.z);
      uv.push(uvs[i][0], uvs[i][1]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return ensureIndexed(geo);
}

/**
 * QUATRO ÁGUAS unitário: base quadrada de lado 1 (±0,5) e ápice em (0, 0,5). UV por água —
 * `u` ao longo do beiral, `v` do beiral (0) ao ápice (1) — para a telha "pendurar" reta em
 * cada face quando o material repete. A base fecha a peça por baixo.
 * Substituto direto do `ConeGeometry(1, 1, 4)` que era usado com rotação de 45°: mesma
 * silhueta (lado da base igual à escala em X/Z), agora com UV de telhado.
 */
function buildHip(): THREE.BufferGeometry {
  const a: readonly GableVertex[] = [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]];
  const apex: GableVertex = [0, 0.5, 0];
  const faces: readonly (readonly GableVertex[])[] = [
    [a[1], a[0], apex],
    [a[2], a[1], apex],
    [a[3], a[2], apex],
    [a[0], a[3], apex],
    [a[0], a[1], a[2], a[3]],
  ];
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const n = new THREE.Vector3();
  const quadUV: readonly [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const triUV: readonly [number, number][] = [[0, 0], [1, 0], [0.5, 1]];
  for (const face of faces) {
    e1.set(face[1][0] - face[0][0], face[1][1] - face[0][1], face[1][2] - face[0][2]);
    e2.set(face[2][0] - face[0][0], face[2][1] - face[0][1], face[2][2] - face[0][2]);
    n.crossVectors(e1, e2).normalize();
    const uvs = face.length === 4 ? quadUV : triUV;
    const order = face.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2];
    for (const i of order) {
      pos.push(face[i][0], face[i][1], face[i][2]);
      nor.push(n.x, n.y, n.z);
      uv.push(uvs[i][0], uvs[i][1]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return ensureIndexed(geo);
}

export function buildGeos(ctx: Pick<BaseResourcesContext, 'geo' | 'foliage' | 'bushVariants'>): void {
  const g = ctx.geo;
  g['box'] = new THREE.BoxGeometry(1, 1, 1);
  g['plane'] = new THREE.PlaneGeometry(1, 1); g['plane'].rotateX(-Math.PI / 2);
  g['roadPlane'] = new THREE.PlaneGeometry(CONFIG.CHUNK, CONFIG.CHUNK); g['roadPlane'].rotateX(-Math.PI / 2);
  g['cyl'] = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
  g['cone'] = new THREE.ConeGeometry(1, 1, 7);
  g['hip'] = buildHip();
  g['gable'] = buildGable('slopes');
  g['gableEnd'] = buildGable('ends');
  g['sphere'] = new THREE.SphereGeometry(1, 10, 8);
  g['wheel'] = new THREE.CylinderGeometry(0.5, 0.5, 1, 12); g['wheel'].rotateZ(Math.PI / 2);
  g['chip'] = new THREE.OctahedronGeometry(0.85, 0);
  g['pill'] = new THREE.IcosahedronGeometry(1.7, 0);
  g['marker'] = new THREE.ConeGeometry(0.9, 1.6, 4); g['marker'].rotateX(Math.PI);
  g['spike'] = new THREE.ConeGeometry(0.14, 0.5, 4);
  g['spark'] = new THREE.BoxGeometry(0.45, 0.45, 0.45);
  g['quad'] = new THREE.PlaneGeometry(1, 1);
  g['poleBase'] = new THREE.CylinderGeometry(
    POLE_BASE.rTop,
    POLE_BASE.rBot,
    POLE_BASE.h,
    POLE_BASE.segments,
  );
  g['sinal'] = buildSignalPole();
  g['lampPost'] = buildLampPost();
  g['lampHead'] = buildLampHead();
  g['lampLens'] = buildLampLens();
  for (let v = 0; v < ctx.bushVariants; v++) ctx.foliage.buildBush(v, ctx.geo);

  const R = CONFIG.CORNER_RADIUS;
  const h = CONFIG.SIDEWALK_H;

  const rGutterIn = R - 0.45;
  const rGutterOut = R - 0.35;
  const sGutter = new THREE.Shape();
  sGutter.moveTo(-rGutterIn, 0);
  sGutter.lineTo(-rGutterOut, 0);
  sGutter.absarc(0, 0, rGutterOut, Math.PI, Math.PI / 2, true);
  sGutter.lineTo(0, rGutterIn);
  sGutter.absarc(0, 0, rGutterIn, Math.PI / 2, Math.PI, false);
  sGutter.closePath();
  const gGutter = new THREE.ExtrudeGeometry(sGutter, { depth: 0.02, bevelEnabled: false, curveSegments: 12 });
  gGutter.rotateX(-Math.PI / 2);
  gGutter.translate(0, h, 0);
  ensureIndexed(gGutter);
  g['cornerGutter'] = gGutter;
}

/** Flagstone baked from the CC0 agora-flagstone-tile model (one 4 m tile); the canvas pavers stay until it loads. */
function flagstone(mat: THREE.MeshStandardMaterial, aniso: number): void {
  const loader = new THREE.TextureLoader();
  const load = (file: string, color: boolean): Promise<THREE.Texture> => loader.loadAsync('assets/nature/' + file).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = aniso;
    return t;
  });
  Promise.all([load('flagstone_color.png', true), load('flagstone_normal.png', false)]).then(([map, normal]) => {
    mat.map = map;
    mat.normalMap = normal;
    mat.normalScale.set(0.28, 0.28);
    mat.needsUpdate = true;
  }).catch((reason) => console.warn('[flagstone] keeping the canvas pavers', reason));
}

export function buildMats(ctx: BaseResourcesContext): void {
  const renderer = ctx.renderer();
  void loadLawnSurface(renderer.capabilities.getMaxAnisotropy());
  void loadFacadeSurface(renderer.capabilities.getMaxAnisotropy());
  const m = ctx.mat;
  const loadArtworkAtlas = createArtworkAtlasLoader(renderer);
  const cinema = cinemaPosterMaterial();
  const mural = muralMaterial();
  loadArtworkAtlas(cinema, CINEMA_POSTER_ASSET, true);
  loadArtworkAtlas(mural, MURAL_ASSET);
  m[CINEMA_POSTERS] = cinema;
  m[MURAL_ART] = mural;
  m[VAULT_BANK_SIGNS] = vaultBankSignMaterial();
  m['solid'] = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.83, metalness: 0 });
  wallSurfaceShader(m['solid']);
  m['neon'] = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, toneMapped: false });
  m['zone'] = new THREE.MeshBasicMaterial({
    color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.28,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  buildCityNightMaterials(m, ctx.tex['glow']);
  m['maspRed'] = new THREE.MeshStandardMaterial({
    map: ctx.tex['maspRedConcrete'],
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.08,
  });
  m['facade'] = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: ctx.tex['facadeAtlas'],
    emissive: 0xffffff,
    emissiveMap: ctx.tex['facadeGlowAtlas'],
    emissiveIntensity: 0.0,
    roughnessMap: ctx.tex['facadeRoughnessAtlas'],
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.10,
    normalMap: ctx.tex['facadeNormalAtlas'],
    normalScale: new THREE.Vector2(0.75, 0.75),
  });
  ctx.facadeAtlas.buildPaintedFacades();
  m['roof'] = new THREE.MeshStandardMaterial({ map: ctx.tex['roofAtlas'], roughness: 0.9, metalness: 0.0, envMapIntensity: 0.10 });
  // Telhado de casa: textura PRÓPRIA e repetível (o atlas é célula única e esticaria a telha
  // pela água inteira). `uvScale` de quem desenha divide pela metragem da água, então a
  // fiada sai no mesmo tamanho em casa pequena e grande. Uma repetição cobre ROOF_TEX_M.
  const roofPanel = (cv: HTMLCanvasElement, strength: number): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({
    map: canvasTexture(ctx.renderer(), cv, true, true),
    normalMap: canvasTexture(ctx.renderer(), normalFromCanvas(cv, strength, 0.5), true, false),
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.90,
    metalness: 0.0,
    envMapIntensity: 0.10,
  });
  const S_ROOF = 512;
  const cvClay = makeCanvas(S_ROOF, S_ROOF);
  drawRoofClayRepeat(cvClay.getContext('2d')!, S_ROOF, S_ROOF, 7311);
  const cvSlate = makeCanvas(S_ROOF, S_ROOF);
  drawRoofSlateRepeat(cvSlate.getContext('2d')!, S_ROOF, S_ROOF, 9137);
  m['roofClay'] = roofPanel(cvClay, 2.6);
  m['roofSlate'] = roofPanel(cvSlate, 2.2);
  const cvDeck = makeCanvas(S_ROOF, S_ROOF);
  drawRoofDeckRepeat(cvDeck.getContext('2d')!, S_ROOF, S_ROOF, 5519);
  m['roofDeck'] = roofPanel(cvDeck, 1.2);
  const cvDeckWood = makeCanvas(S_ROOF, S_ROOF);
  drawRoofDeckWoodRepeat(cvDeckWood.getContext('2d')!, S_ROOF, S_ROOF, 4423);
  m['roofDeckWood'] = roofPanel(cvDeckWood, 1.4);
  // topo de prédio: manta asfáltica e brita — coberturas de laje, não telha
  const cvTop = makeCanvas(S_ROOF, S_ROOF);
  drawRoofTopRepeat(cvTop.getContext('2d')!, S_ROOF, S_ROOF, 3391);
  m['roofTop'] = roofPanel(cvTop, 1.6);
  const cvGravel = makeCanvas(S_ROOF, S_ROOF);
  drawRoofGravelTopRepeat(cvGravel.getContext('2d')!, S_ROOF, S_ROOF, 8867);
  m['roofGravel'] = roofPanel(cvGravel, 1.5);
  m['ground'] = new THREE.MeshStandardMaterial({ map: ctx.tex['groundAtlas'], roughness: 0.9, metalness: 0.0, envMapIntensity: 0.10 });
  wallSurfaceShader(m['ground'], GROUND);
  const S_APRON = 512;
  const cvApron = makeCanvas(S_APRON, S_APRON);
  const ctxApron = cvApron.getContext('2d')!;
  drawApronTile(ctxApron, S_APRON);
  const apronMap = canvasTexture(ctx.renderer(), cvApron, true, true);
  const apronNormal = canvasTexture(ctx.renderer(), normalFromCanvas(cvApron, 2.0, 0.5), true, false);
  m['apron'] = new THREE.MeshStandardMaterial({
    map: apronMap,
    normalMap: apronNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.12,
  });
  wallSurfaceShader(m['apron'], URBAN_PAVERS);
  flagstone(m['apron'] as THREE.MeshStandardMaterial, ctx.renderer().capabilities.getMaxAnisotropy());
  m['concrete'] = new THREE.MeshStandardMaterial({ color: PALETTE.concrete, envMapIntensity: 0.15 });
  m['metal'] = new THREE.MeshStandardMaterial({ color: PALETTE.metal, roughness: 0.55, metalness: 0.6, envMapIntensity: 0.35 });
  m['spikeBase'] = new THREE.MeshStandardMaterial({
    color: 0xf4a52e, roughness: 0.65, emissive: 0xda7809, emissiveIntensity: 0.28,
  });
  m['spikeMetal'] = new THREE.MeshStandardMaterial({
    color: 0xebf2fa, roughness: 0.25, metalness: 0.65, envMapIntensity: 0.75,
    emissive: 0xbfd5e8, emissiveIntensity: 0.17,
  });
  m['dark'] = new THREE.MeshStandardMaterial({ color: PALETTE.dark, envMapIntensity: 0.10 });
  m['wood'] = new THREE.MeshStandardMaterial({ color: PALETTE.wood, envMapIntensity: 0.10 });
  m['sand'] = new THREE.MeshStandardMaterial({ color: PALETTE.sandstone, envMapIntensity: 0.10 });
  m['marble'] = new THREE.MeshStandardMaterial({ color: PALETTE.marble, envMapIntensity: 0.20 });
  m['patina'] = new THREE.MeshStandardMaterial({ color: PALETTE.patina, envMapIntensity: 0.10 });
  m['brick'] = new THREE.MeshStandardMaterial({ color: PALETTE.brick, envMapIntensity: 0.10 });
  m['iron'] = new THREE.MeshStandardMaterial({ color: PALETTE.iron, roughness: 0.6, metalness: 0.6, envMapIntensity: 0.35 });
  m['turf'] = new THREE.MeshStandardMaterial({ color: PALETTE.turf, envMapIntensity: 0.10 });
  m['leaf'] = new THREE.MeshStandardMaterial({ color: PALETTE.leaf, envMapIntensity: 0.10 });
  m['lampPole'] = ctx.foliage.steelMaterial(ctx.renderer(), false);
  m['signalPole'] = ctx.foliage.steelMaterial(ctx.renderer(), true);
  m['foliage'] = ctx.foliage.foliageMaterial(ctx.renderer(), false);
  m['foliageCard'] = ctx.foliage.foliageMaterial(ctx.renderer(), true);
  m['water'] = new THREE.MeshStandardMaterial({ color: 0x4a8798, roughness: 0.18, metalness: 0.05, envMapIntensity: 0.6 });
  m['glass'] = new THREE.MeshStandardMaterial({
    color: 0x0a0e12, roughness: 0.05, metalness: 0.9, transparent: true, opacity: 0.9, envMapIntensity: 1.5,
  });
  m['glassStain'] = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.92, envMapIntensity: 0.30 });
  m[CENTRAL_OFFICE_GLASS] = centralOfficeGlassMaterial();
  m['tire'] = new THREE.MeshStandardMaterial({ color: 0x14161c, envMapIntensity: 0.15 });
  m['blob'] = new THREE.MeshBasicMaterial({
    map: ctx.tex['vehicleContact'], color: 0x000000, transparent: true, opacity: 0.58,
    depthWrite: false, blending: THREE.NormalBlending,
  });

  m['neonCyan'] = new THREE.MeshBasicMaterial({ color: PALETTE.accentBlue, toneMapped: false });
  m['neonPink'] = new THREE.MeshBasicMaterial({ color: PALETTE.accentRed, toneMapped: false });
  m['neonYellow'] = new THREE.MeshBasicMaterial({ color: PALETTE.accentAmber, toneMapped: false });
  m['neonGreen'] = new THREE.MeshBasicMaterial({ color: PALETTE.accentGreen, toneMapped: false });
  m['neonRed'] = new THREE.MeshBasicMaterial({ color: PALETTE.accentRed, toneMapped: false });
  m['neonWhite'] = new THREE.MeshBasicMaterial({ color: PALETTE.accentWhite, toneMapped: false });
  m['lampLens'] = new THREE.MeshBasicMaterial({ color: PALETTE.accentAmber, vertexColors: true, toneMapped: false });
  m['windowGlow'] = new THREE.MeshBasicMaterial({ toneMapped: false });
  pilotWindowGlow(m['windowGlow'] as THREE.MeshBasicMaterial);

  [m['neonCyan'], m['neonPink'], m['neonYellow'], m['neonGreen'], m['neonRed'], m['neonWhite']].forEach(mat => {
    (mat as THREE.MeshBasicMaterial).color.multiplyScalar(1.5);
  });

  m['chip'] = new THREE.MeshBasicMaterial({ color: 0x00ffff, toneMapped: false });
  m['pill'] = new THREE.MeshBasicMaterial({ color: 0xff2e88, toneMapped: false });

  ctx.matSprite['glow'] = new THREE.SpriteMaterial({
    map: ctx.tex['glow'], color: 0xffffff, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  m['beam'] = new THREE.MeshBasicMaterial({
    map: ctx.tex['beam'], color: 0xffecd1, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, opacity: 0.27, toneMapped: false, fog: false,
  });
  m['tireMark'] = tireMarkMaterial();
  m['burnMark'] = new THREE.MeshBasicMaterial({
    color: 0xff3d00, transparent: true, opacity: 0.70, depthWrite: false, toneMapped: false,
  });

  m['markerPlayer'] = new THREE.MeshBasicMaterial({ color: 0x2ff3ff, depthTest: false, transparent: true, opacity: 0.95, toneMapped: false });
  m['markerCop'] = new THREE.MeshBasicMaterial({ color: 0xff2b2b, depthTest: false, transparent: true, opacity: 0.9, toneMapped: false });
  m['markerScared'] = new THREE.MeshBasicMaterial({ color: 0x3d6bff, depthTest: false, transparent: true, opacity: 0.9, toneMapped: false });
  m['markerMission'] = new THREE.MeshBasicMaterial({ color: 0x3dff9e, depthTest: false, transparent: true, opacity: 0.9, toneMapped: false });
}
