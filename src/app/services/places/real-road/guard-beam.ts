import * as T from 'three';
import { bindSceneInk } from '../../graphics/anime-light';
import { applyRailLights } from '../../graphics/rail-headlights';
import { pixelCoat } from '../../graphics/pixel-coat';
import { bindPlace } from '../../graphics/serra-place';
import { pilotNightUniforms } from '../../graphics/pilot-night';
import { guardPatina } from './guard-patina';
import { RAIL_OFFSET, type RoadSection } from './real-road';

function galvanizedSteel() {
  const w = 256, h = 64;
  const height = new Float32Array(w*h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let relief = x < 4 ? .28 : 0;
    for (const row of [12, 30, 48]) {
      const r = Math.hypot(Math.min(Math.abs(x-5), Math.abs(x-251)), (y-row)*.52);
      relief += Math.max(0, 1 - r/1.65);
    }
    height[y*w+x] = relief;
  }
  const pixels = new Uint8Array(w*h*4);
  const normal = new T.Vector3();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y*w+x;
    const dx = height[y*w+(x+w-1)%w] - height[y*w+(x+1)%w];
    const dy = height[Math.max(0,k-w)] - height[Math.min(w*h-1,k+w)];
    normal.set(dx,dy*2,1).normalize();
    pixels.set([128+127*normal.x,128+127*normal.y,128+127*normal.z,255],k*4);
  }
  const normalMap = new T.DataTexture(pixels,w,h);
  normalMap.wrapS = T.RepeatWrapping;
  normalMap.generateMipmaps = true;
  normalMap.minFilter = T.LinearMipmapLinearFilter;
  normalMap.magFilter = T.LinearFilter;
  normalMap.needsUpdate = true;
  const material = new T.MeshStandardMaterial({ color: 0xbac1c2, roughness: .61, metalness: .32, map: guardPatina(), normalMap, flatShading: true, side: T.DoubleSide });
  material.onBeforeCompile = shader => {
    shader.uniforms['pixelRail'] = pixelCoat;
    shader.uniforms['railNight'] = pilotNightUniforms.uStreet;
    shader.fragmentShader = 'uniform bool pixelRail; uniform float railNight;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        if (pixelRail) {
          float fold = abs(vMapUv.y - .51);
          float edge = smoothstep(.21,.32,fold) * (1. - smoothstep(.34,.49,fold));
          float zinc = smoothstep(.08,.23,fold);
          float detail = 1. - smoothstep(.25,.78,fwidth(vMapUv.y));
          outgoingLight *= mix(vec3(1.), mix(vec3(.52,.59,.72), vec3(1.09,1.08,1.03), zinc), detail);
          outgoingLight += vec3(.029,.04,.059) * edge * detail * (1. - .83 * railNight);
        }
        #include <opaque_fragment>
      `);
  };
  return material;
}

let steel: T.MeshStandardMaterial | undefined;
let illustrated: T.MeshStandardMaterial | undefined;

function paintedSteel(base: T.MeshStandardMaterial) {
  const material = base.clone();
  material.customProgramCacheKey = () => 'serra-steel';
  material.onBeforeCompile = shader => {
    bindSceneInk(shader);
    applyRailLights(shader);
    bindPlace(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float h = vMapUv.y;
      float aa = max(.014,.55 * fwidth(h));
      float detail = 1. - smoothstep(.08,.29,aa);
      float crown = abs(h - .51);
      float fold = smoothstep(.23-aa,.23+aa,crown);
      float ridge = 1. - smoothstep(.018,.018+aa,abs(crown - .24));
      float lip = smoothstep(.902-aa,.902+aa,h);
      float joint = abs(fract(vMapUv.x + .5) - .5);
      float plate = (1. - smoothstep(.003,.011,joint)) * (1. - smoothstep(.004,.022,fwidth(vMapUv.x)));
      vec3 metal = mix(vec3(.49,.61,.82),vec3(1.09,1.08,1.04),fold);
      metal += mix(inkFill * .21,inkKey * .45,inkExposure) * (lip + ridge * .86);
      float stud = length(vec2((joint-.019)*9.5,crown-.26));
      float rivet = (1. - smoothstep(.023,.048,stud)) * (1. - smoothstep(.017,.059,aa));
      metal += rivet * inkKey * (.22 + .39 * inkExposure);
      metal *= (.69 + .31 * smoothstep(.06,.18,h)) * (1. - .38 * plate);
      outgoingLight *= mix(vec3(.93,.98,1.04),metal,detail) * placeRail;
      #include <opaque_fragment>
    `);
  };
  return material;
}

export function serraBeam(deck: T.Mesh) {
  const beam = deck.children.find(child => child.name === 'W-beam');
  if (!(beam instanceof T.Mesh) || !(beam.material instanceof T.MeshStandardMaterial)) return;
  const base = beam.material;
  return (anime: boolean) => {
    beam.material = anime ? (illustrated ??= paintedSteel(base)) : base;
  };
}

const folds = [[.104,.533],[.078,.575],[0,.647],[.082,.748],[0,.849],[.078,.927],[.104,.954]] as const;

export class GuardBeam {
  private readonly positions: number[] = [];
  private readonly uv: number[] = [];
  private readonly indices: number[] = [];

  add(a: RoadSection, b: RoadSection, side: number) {
    const base = this.positions.length / 3;
    for (const section of [a,b]) {
      for (const [depth, height] of folds) {
        const offset = side * (section.radius + RAIL_OFFSET + depth);
        this.positions.push(section.p.x + section.tz*offset, section.p.y + height, section.p.z - section.tx*offset);
        this.uv.push(section.meters/4, (height-.533)/.421);
      }
    }
    for (let i = 0; i < folds.length-1; i++) {
      const k = base+i, j = k+folds.length;
      if (side > 0) this.indices.push(k,j,k+1,k+1,j,j+1);
      else this.indices.push(k,k+1,j,k+1,j+1,j);
    }
  }

  attach(deck: T.Mesh) {
    if (!this.indices.length) return;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions,3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uv,2));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    const mesh = new T.Mesh(geometry, steel ??= galvanizedSteel());
    mesh.name = 'W-beam';
    mesh.castShadow = mesh.receiveShadow = true;
    deck.add(mesh);
  }
}
