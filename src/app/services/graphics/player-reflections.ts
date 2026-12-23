import { ServiceLight, serviceReflection } from './service-light';
import { SirenLight, sirenReflection } from './siren-light';
import { Searchlight, searchlightReflection } from './searchlight';
import { panelTag, pixelCoat, pixelFinish } from './pixel-coat';
import { animeCoat, animeFinish, playerShine } from './anime-coat';
import { bindSkyReflection } from './anime-reflection';
import { bindHorizon } from './coat-horizon';
import { bindSceneInk } from './anime-light';
import { CAMPOS_TOP } from '../../models/world-descriptor';
import { lightDeclarations, windows } from './reflected-lights';
import { facadeRooms } from './facade-rooms';
import { pilotNightUniforms } from './pilot-night';
import { IncomingLightUniforms, IncomingHeadlights } from './incoming-headlights';
import { collectVehicleLights } from './rail-headlights';
import type { Vehicle } from '../../models/vehicle';
import { TrafficReflections } from './traffic-reflections';
import { Mesh, MeshStandardMaterial, Object3D, ShaderChunk, ShaderMaterial, Vector3 } from 'three';
import { applyBodyLights, bindVehicleBeam, glassBeam } from '../places/campos-town/town-headlights';
import { worldOriginUniform } from './render-origin';

const uniforms = `
uniform bool pixelCoat;
uniform bool animeCoat;
uniform vec4 coatOrigin, serviceLamp;
uniform vec3 serviceTint;
uniform vec4 searchLamp;
uniform vec3 searchTint;
uniform int sirenCount;
uniform vec4 sirenLamps[2];
uniform vec3 sirenTints[2];
uniform vec3 coatFocus;
uniform vec3 coatZenith;
uniform vec3 coatHorizon;
uniform vec3 coatSun;
uniform vec3 coatTint;
uniform float coatNight;
uniform float coatShine;
float coatVisibility = 0.;
vec3 coatSpecular = vec3(0.);
float overheadInk(vec2 p) {
  vec2 cell = floor(p), f = p - cell;
  f *= f * (3. - 2. * f);
  vec4 h = fract(sin(vec4(0., 127.1, 311.7, 438.8) + dot(cell, vec2(127.1, 311.7))) * 43758.5453);
  return smoothstep(.1, 1., mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y));
}
`;

// The first directional light is the sun. Reuse Three's filtered shadow, including the range fade.
function captureSun(fragment: string): string {
  return fragment.replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin)
    .replace(/getDirectionalLightInfo\s*\([^;]+;[\s\S]*?RE_Direct\s*\([^;]+;/, `
      #if UNROLLED_LOOP_INDEX == 0
        coatSpecular = reflectedLight.directSpecular;
      #endif
      $&
      #if UNROLLED_LOOP_INDEX == 0
        coatSpecular = reflectedLight.directSpecular - coatSpecular;
        coatVisibility = saturate(max3(directLight.color) / max(.001, max3(directionalLight.color)));
      #endif
    `);
}

const reflection = `
  vec3 uncoated = outgoingLight;
  vec3 ray = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
  float facing = 1.0 - saturate(dot(normal, geometryViewDir));
  float fresnel = pow4(facing);
  vec2 point = (cameraPosition + coatOrigin.xyz - vViewPosition * mat3(viewMatrix)).xz;
  float ridge, cloud, skyMask;
  if (animeCoat) {
    vec2 skyline = reflectedHorizon(ray,blur);
    ridge = skyline.x;
    skyMask = skyline.y;
    cloud = cloudInk(ray,inkSun,inkMoon,inkNight);
  } else {
    vec2 landscape = point * 0.36 + ray.xz * 9.0;
    ridge = 0.21 + 0.12 * sin(landscape.x + landscape.y * 0.45)
      + 0.045 * sin(landscape.y * 2.6 - landscape.x * 1.8);
    cloud = smoothstep(0.20, 0.90, sin(ray.x * 12.0 + ray.z * 7.0 + ridge * 5.0));
    skyMask = smoothstep(ridge - blur, ridge + blur, ray.y);
  }
  vec3 skyLight = mix(coatHorizon, coatZenith, smoothstep(0.05, 0.82, ray.y));
  skyLight = mix(skyLight, coatHorizon, cloud * 0.38) * (0.72 + cloud * 0.5);
  skyLight = mix(skyLight, vec3(dot(skyLight, vec3(0.21, 0.72, 0.07))), 0.55);
  vec3 coatAxis = animeCoat ? inkSource.xyz : coatSun;
  float sun = saturate(dot(ray, coatAxis));
  float daylight = smoothstep(0.0, 0.12, coatAxis.y) * (animeCoat ? inkSource.w : 1.);
  float glint = smoothstep(.975, .999, sun) * daylight * coatVisibility
    * smoothstep(0., .12, dot(normal, mat3(viewMatrix) * coatAxis));
  if (animeCoat) glint *= skyMask;
  if (pixelCoat || animeCoat) {
    float suppression = gloss * daylight * (1. - smoothstep(.88, .995, sun));
    outgoingLight -= coatSpecular * suppression;
  } else {
    skyLight += coatTint * (pow4(pow4(sun)) * 0.52) * daylight;
  }
  vec3 groundLight = coatHorizon * mix(0.13, 0.025, smoothstep(-0.45, 0.04, ray.y));
  vec3 reflected = mix(groundLight, skyLight, skyMask);
  float amount = gloss * (baseReflectance + (0.43 - baseReflectance) * fresnel);
  #ifdef VILLAGE_GLASS
    float glassReflection = animeCoat ? .7 : 1.;
    amount *= glassReflection;
  #else
    if (!animeCoat) amount *= coatShine;
  #endif
  outgoingLight = mix(outgoingLight, reflected * (1.0 - 0.45 * coatNight), amount);
  #ifdef VILLAGE_GLASS
    vec3 pane = vec3(point.x,cameraPosition.y - (vViewPosition * mat3(viewMatrix)).y,point.y)
      - vec3(${CAMPOS_TOP.x}.,${CAMPOS_TOP.y}.,${CAMPOS_TOP.z}.);
    float level2d = length(ray.xz);
    vec2 dir = ray.xz / max(.01,level2d);
    float rise = ray.y / max(.05,level2d);
    vec3 village = vec3(0.);
    vec4 front = vec4(0.,0.,0.,99.);
    for(int k=0;k<villageCount;k++){
      vec4 lamp = villageLights[k], face = villageFacing[k];
      vec3 delta = lamp.xyz - pane;
      float power = abs(lamp.w);
      if (lamp.w < 0.) {
        float reach = dot(dir,delta.xz);
        if (reach < .5 || reach > 36.) continue;
        vec2 miss = vec2(dot(delta.xz,vec2(-dir.y,dir.x)), rise*reach - delta.y);
        vec2 core = miss / (.16 + reach*.018), lobe = miss / (.7 + reach*.12);
        float spot = exp(-dot(core,core)), haze = exp(-dot(lobe,lobe));
        village += vec3(1.,.62,.3) * power * (spot*1.6 + spot*spot*3. + haze*.22) * (1. - smoothstep(14.,36.,reach));
        continue;
      }
      float toward = -dot(dir,face.xy);
      if (toward < .12 || dot(delta.xz,face.xy) > 0.) continue;
      float reach = -dot(delta.xz,face.xy) / toward;
      if (reach > 42.) continue;
      vec2 hit = pane.xz + dir*reach - lamp.xz;
      float u = dot(hit,vec2(-face.y,face.x));
      float v = pane.y + rise*reach - lamp.y + 2.1;
      float top = animeCoat ? 3.2 * (1. + floor(abs(face.w))) - .12 : 3.25 + 3.05*floor(face.w);
      vec2 near = vec2(clamp(u,-face.z,face.z), clamp(v,.6,top - .4));
      float miss = length(vec2(u,v) - near), lobe = .9 + reach*.16;
      if (miss > 3.*lobe) continue;
      vec2 aa = max(fwidth(vec2(u,v)),vec2(.004));
      float wall = (1. - smoothstep(face.z - aa.x - .3,face.z + aa.x,abs(u)))
        * smoothstep(.3,.3 + aa.y + .1,v) * (1. - smoothstep(top - .1,top + aa.y,v));
      float level = animeCoat ? roomFloor(near.y) : floor((near.y - 3.25)/3.05);
      float course = animeCoat ? (v + .12)/3.2 : (v - 3.25)/3.05;
      vec2 cell = vec2(fract(u/2.35), fract(course));
      vec2 edge = aa / vec2(2.35,animeCoat ? 3.2 : 3.05) + .02;
      float glazing = smoothstep(.2,.2+edge.x,cell.x) * (1. - smoothstep(.8-edge.x,.8,cell.x))
        * smoothstep(.22,.22+edge.y,cell.y) * (1. - smoothstep(.78-edge.y,.78,cell.y));
      float shop = smoothstep(.5,.6,v) * (1. - smoothstep(2.75,2.85,v))
        * (.65 + .35*smoothstep(.02,.02+edge.x,abs(cell.x - .5)));
      float mean, sharp;
      vec3 tone;
      if (animeCoat) {
        float seed = fract(abs(face.w));
        float pick = roomSeed(seed,level);
        float store = face.w < 0. ? 1. - smoothstep(2.8,4.4,near.y) : 0.;
        float lit = roomOccupancy(pick,villageRooms,store) * roomBrightness(-near.x,seed,near.y,level);
        mean = mix(.36,.4,store) * lit;
        sharp = mix(glazing,shop*.62,store) * lit;
        tone = roomTint(pick);
      } else {
        float bay = floor(near.x/2.35);
        float pick = fract(sin(dot(vec2(bay,level),vec2(12.99,78.23)) + fract(face.w)*91.7) * 43758.55);
        float lit = step(.35, pick) * (.55 + .45*fract(pick*7.3));
        float ground = step(near.y,3.);
        float store = .3 + .7*fract(pick*5.3);
        mean = mix(.36*lit,.4*store,ground);
        sharp = mix(glazing*lit*step(3.25,v), shop*store*.62, ground);
        tone = mix(vec3(1.,.48,.17),vec3(1.,.74,.44),fract(pick*3.1));
      }
      sharp = mix(sharp, mean, smoothstep(.25,.7,aa.x));
      float spill = exp(-miss*miss/(lobe*lobe)) * mean * .4;
      vec3 light = tone * power * (1. - smoothstep(18.,42.,reach));
      village += light * spill * (1. - wall);
      if (wall > .5 && reach < front.w) front = vec4(light * sharp * wall, reach);
    }
    outgoingLight += (village + front.rgb) * (.09 + .6*fresnel) * .34 * glassReflection;
  #endif
  ${animeFinish}
  if (animeCoat) outgoingLight = mix(uncoated,outgoingLight,coatWeight);
  ${serviceReflection}
  ${sirenReflection}
  ${searchlightReflection}
  ${pixelFinish}
  #if defined(OPAQUE) && !defined(PREMULTIPLIED_ALPHA)
    if (animeCoat && gloss > .45) gl_FragColor.a -= (1. - coatWeight) * ${panelTag / 2}.;
  #endif
`;

type Panel = { mesh: Mesh; glass: boolean; children: number; original: Mesh['material'] };
type PanelList = { children: number; bodyKitId?: number; panels: Panel[] };
type GlassLight = 'incoming' | 'driver';

function changedChildren(panel: Panel): boolean {
  return panel.mesh.children.length !== panel.children;
}

export class PlayerReflections {
  readonly service = new ServiceLight();
  readonly searchlight = new Searchlight();
  readonly focus = new Vector3();
  private readonly traffic = new TrafficReflections();
  private readonly playerLights = new IncomingHeadlights();
  private readonly lights = new IncomingLightUniforms();
  private readonly playerPaint = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  private readonly paint = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  private readonly glass = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  private readonly playerGlass = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  private readonly panels: Panel[] = [];
  private readonly roots = new WeakMap<Object3D, PanelList>();
  private readonly animeRoots = new WeakMap<Object3D, PanelList>();

  constructor(readonly siren = new SirenLight()) {}

  applyPlayer(car: Vehicle | null, sky: ShaderMaterial, anime: boolean, incoming?: IncomingHeadlights): void {
    if (anime && car && !incoming) {
      collectVehicleLights(car.mesh.position, car.halfLen, this.playerLights);
      incoming = this.playerLights;
    }
    this.apply(car?.body, sky, incoming, anime ? 'incoming' : undefined);
  }

  apply(root: Object3D | undefined, sky: ShaderMaterial, incoming?: IncomingHeadlights, glassLight?: GlassLight,
    receiver?: Vehicle): void {
    if (incoming || glassLight === 'incoming') this.lights.update(incoming);
    if (!root) return;
    const anime = glassLight !== undefined;
    const roots = anime ? this.animeRoots : this.roots;
    let entry = roots.get(root);
    const bodyKitId: number | undefined = root.userData['bodyKitId'];
    if (!entry || bodyKitId !== entry.bodyKitId || root.children.length !== entry.children || (anime && entry.panels.some(changedChildren))) {
      const panels: Panel[] = [];
      root.traverse(mesh => {
        if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) return;
        const name = mesh.material.name;
        const glass = mesh.name === 'glb_glass' || (anime && name.startsWith('stylized_') && name.endsWith('_glass'));
        const data = mesh.geometry.userData;
        if (glass || 'paintIndex' in data || (anime && data['lodPaint'] === true)) {
          panels.push({ mesh, glass, children: mesh.children.length, original: mesh.material });
        }
      });
      entry = { children: root.children.length, bodyKitId, panels };
      roots.set(root, entry);
    }
    const glassCache = glassLight === 'incoming' ? this.playerGlass : this.glass;
    const nearby = glassLight === 'driver' ? this.traffic.select(receiver) : undefined;
    const paintCache = incoming || glassLight === 'incoming' ? this.playerPaint : this.paint;
    for (const panel of entry.panels) {
      const source = panel.mesh.material;
      panel.original = source;
      if (!(source instanceof MeshStandardMaterial)) continue;
      const cache = panel.glass ? nearby?.glass ?? glassCache : nearby?.paint ?? paintCache;
      let finish = cache.get(source);
      if (!finish) {
        finish = this.finish(source, panel.glass, sky, cache === this.playerPaint, panel.glass ? glassLight : undefined, nearby?.lights);
        cache.set(source, finish);
      }
      this.panels.push(panel);
      panel.mesh.material = finish;
    }
  }

  prepareTraffic(root: Object3D, sky: ShaderMaterial, anime: boolean, group: Object3D): void {
    try {
      this.apply(root, sky, undefined, anime ? 'driver' : undefined);
      for (const { mesh } of this.panels) group.add(new Mesh(mesh.geometry, mesh.material));
    } finally {
      this.restore();
    }
  }

  restore(): void {
    this.traffic.reset();
    for (const panel of this.panels) panel.mesh.material = panel.original;
    this.panels.length = 0;
  }

  dispose(): void {
    this.traffic.dispose();
    for (const cache of [this.playerPaint, this.paint, this.glass, this.playerGlass]) {
      for (const material of cache.values()) material.dispose();
      cache.clear();
    }
    this.restore();
  }

  private finish(source: MeshStandardMaterial, glass: boolean, sky: ShaderMaterial, player: boolean,
      glassLight?: GlassLight, nearby?: IncomingLightUniforms): MeshStandardMaterial {
    const material = source.clone();
    const key = source.customProgramCacheKey();
    const painted = key === 'glbPaint' || key.startsWith('glbPaint:');
    const mask = painted ? 'smoothstep(0.002, 0.07, paintSample.a)' : '1.0 - smoothstep(0.67, 0.94, roughnessFactor)';
    const surface = glass
      ? 'float gloss = 1.0, baseReflectance = 0.086, blur = animeCoat ? 0.060 : 0.035;'
      : `float gloss = ${mask}, baseReflectance = 0.050, blur = 0.11;`;
    const suffix = glassLight ? ':glass:' + glassLight : glass ? ':playerGlass' : player ? ':incomingPaint' : ':playerPaint';
    material.customProgramCacheKey = () => key + suffix + (nearby ? ':trafficLights' : '');
    material.onBeforeCompile = (shader, renderer) => {
      if (!glassLight || source.onBeforeCompile !== applyBodyLights) source.onBeforeCompile(shader, renderer);
      bindSkyReflection(shader);
      bindHorizon(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `
        float coatWeight = 1.;
        if (animeCoat) {
          vec3 delta = cameraPosition + (coatOrigin.xyz - coatFocus) - vViewPosition * mat3(viewMatrix);
          coatWeight = 1. - smoothstep(27.,38.,length(delta));
        }
        #include <lights_fragment_end>
      `);
      bindSceneInk(shader, 'coatWeight');
      if (glassLight === 'incoming') this.lights.apply(shader, glassBeam);
      else if (glassLight === 'driver' && !shader.uniforms['beamShape']) bindVehicleBeam(shader, glassBeam);
      else if (player) this.lights.apply(shader);
      else if (!glass && !shader.uniforms['beamShape']) applyBodyLights(shader);
      nearby?.apply(shader, glass ? glassBeam : undefined);
      const u = sky.uniforms;
      Object.assign(shader.uniforms, {
        ...this.service, ...this.siren.uniforms, ...this.searchlight,
        pixelCoat, animeCoat, coatOrigin: worldOriginUniform, coatFocus: { value: this.focus },
        coatZenith: u['topColor'], coatHorizon: u['bottomColor'], coatSun: u['sunDir'],
        coatTint: u['sunColor'], coatNight: u['night'], coatShine: player ? playerShine : { value: 1 },
      });
      if (glass) {
        shader.uniforms['villageLights'] = windows.sources;
        shader.uniforms['villageFacing'] = windows.facing;
        shader.uniforms['villageCount'] = windows.count;
        shader.uniforms['villageRooms'] = pilotNightUniforms.uRooms;
        shader.fragmentShader = '#define VILLAGE_GLASS\nuniform float villageRooms;\n'
          + lightDeclarations + facadeRooms + shader.fragmentShader;
      }
      shader.fragmentShader = uniforms + captureSun(shader.fragmentShader).replace('#include <opaque_fragment>', surface + reflection);
    };
    return material;
  }
}
