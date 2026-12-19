import { pixelCoat, pixelFinish } from './pixel-coat';
import { CAMPOS_TOP } from '../../models/world-descriptor';
import { lightDeclarations, windows } from './reflected-lights';
import { IncomingLightUniforms, type IncomingHeadlights } from './incoming-headlights';
import { Mesh, MeshStandardMaterial, Object3D, ShaderMaterial } from 'three';
import { applyBodyLights } from '../places/campos-town/town-headlights';
import { worldOriginUniform } from './render-origin';

const uniforms = `
uniform bool pixelCoat;
uniform vec4 coatOrigin;
uniform vec3 coatZenith;
uniform vec3 coatHorizon;
uniform vec3 coatSun;
uniform vec3 coatTint;
uniform float coatNight;
`;

const reflection = `
  vec3 ray = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
  float facing = 1.0 - saturate(dot(normal, geometryViewDir));
  float fresnel = pow4(facing);
  vec2 point = (cameraPosition + coatOrigin.xyz - vViewPosition * mat3(viewMatrix)).xz;
  vec2 landscape = point * 0.36 + ray.xz * 9.0;
  float ridge = 0.21 + 0.12 * sin(landscape.x + landscape.y * 0.45)
    + 0.045 * sin(landscape.y * 2.6 - landscape.x * 1.8);
  float skyMask = smoothstep(ridge - blur, ridge + blur, ray.y);
  vec3 skyLight = mix(coatHorizon, coatZenith, smoothstep(0.05, 0.82, ray.y));
  float cloud = smoothstep(0.20, 0.90, sin(ray.x * 12.0 + ray.z * 7.0 + ridge * 5.0));
  skyLight = mix(skyLight, coatHorizon, cloud * 0.38) * (0.72 + cloud * 0.5);
  skyLight = mix(skyLight, vec3(dot(skyLight, vec3(0.21, 0.72, 0.07))), 0.55);
  float sun = saturate(dot(ray, coatSun));
  skyLight += coatTint * (pow4(pow4(sun)) * 0.52)
    * smoothstep(0.0, 0.12, coatSun.y);
  vec3 groundLight = coatHorizon * mix(0.13, 0.025, smoothstep(-0.45, 0.04, ray.y));
  vec3 reflected = mix(groundLight, skyLight, skyMask);
  float amount = gloss * (baseReflectance + (0.43 - baseReflectance) * fresnel);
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
      float v = pane.y + rise*reach - lamp.y + 2.1, top = 3.25 + 3.05*floor(face.w);
      vec2 near = vec2(clamp(u,-face.z,face.z), clamp(v,.6,top - .4));
      float miss = length(vec2(u,v) - near), lobe = .9 + reach*.16;
      if (miss > 3.*lobe) continue;
      vec2 aa = max(fwidth(vec2(u,v)),vec2(.004));
      float wall = (1. - smoothstep(face.z - aa.x - .3,face.z + aa.x,abs(u)))
        * smoothstep(.3,.3 + aa.y + .1,v) * (1. - smoothstep(top - .1,top + aa.y,v));
      float bay = floor(near.x/2.35), level = floor((near.y - 3.25)/3.05);
      vec2 cell = vec2(fract(u/2.35), fract((v - 3.25)/3.05));
      float pick = fract(sin(dot(vec2(bay,level),vec2(12.99,78.23)) + fract(face.w)*91.7) * 43758.55);
      vec2 edge = aa / vec2(2.35,3.05) + .02;
      float glazing = smoothstep(.2,.2+edge.x,cell.x) * (1. - smoothstep(.8-edge.x,.8,cell.x))
        * smoothstep(.22,.22+edge.y,cell.y) * (1. - smoothstep(.78-edge.y,.78,cell.y));
      float lit = step(.35, pick) * (.55 + .45*fract(pick*7.3));
      float ground = step(near.y,3.);
      float shop = smoothstep(.5,.6,v) * (1. - smoothstep(2.75,2.85,v))
        * (.65 + .35*smoothstep(.02,.02+edge.x,abs(cell.x - .5)));
      float store = .3 + .7*fract(pick*5.3), mean = mix(.36*lit,.4*store,ground);
      float sharp = mix(glazing*lit*step(3.25,v), shop*store*.62, ground);
      sharp = mix(sharp, mean, smoothstep(.25,.7,aa.x));
      float spill = exp(-miss*miss/(lobe*lobe)) * mean * .4;
      vec3 tone = mix(vec3(1.,.48,.17),vec3(1.,.74,.44),fract(pick*3.1));
      vec3 light = tone * power * (1. - smoothstep(18.,42.,reach));
      village += light * spill * (1. - wall);
      if (wall > .5 && reach < front.w) front = vec4(light * sharp * wall, reach);
    }
    outgoingLight += (village + front.rgb) * (.09 + .6*fresnel) * .34;
  #endif
  ${pixelFinish}
`;

type Panel = { mesh: Mesh; glass: boolean; original: Mesh['material'] };

export class PlayerReflections {
  private readonly lights = new IncomingLightUniforms();
  private readonly playerPaint = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  private readonly paint = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  private readonly glass = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  private readonly panels: Panel[] = [];
  private readonly roots = new WeakMap<Object3D, { children: number; panels: Panel[] }>();

  apply(root: Object3D | undefined, sky: ShaderMaterial, incoming?: IncomingHeadlights): void {
    if (incoming) this.lights.update(incoming);
    if (!root) return;
    let entry = this.roots.get(root);
    if (!entry || root.children.length !== entry.children) {
      const panels: Panel[] = [];
      root.traverse(mesh => {
        if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) return;
        const glass = mesh.name === 'glb_glass';
        if (glass || 'paintIndex' in mesh.geometry.userData) {
          panels.push({ mesh, glass, original: mesh.material });
        }
      });
      entry = { children: root.children.length, panels };
      this.roots.set(root, entry);
    }
    for (const panel of entry.panels) {
      const source = panel.mesh.material;
      panel.original = source;
      if (!(source instanceof MeshStandardMaterial)) continue;
      const cache = panel.glass ? this.glass : incoming ? this.playerPaint : this.paint;
      let finish = cache.get(source);
      if (!finish) {
        finish = this.finish(source, panel.glass, sky, cache === this.playerPaint);
        cache.set(source, finish);
      }
      this.panels.push(panel);
      panel.mesh.material = finish;
    }
  }

  restore(): void {
    for (const panel of this.panels) panel.mesh.material = panel.original;
    this.panels.length = 0;
  }

  dispose(): void {
    for (const cache of [this.playerPaint, this.paint, this.glass]) {
      for (const material of cache.values()) material.dispose();
      cache.clear();
    }
    this.restore();
  }

  private finish(source: MeshStandardMaterial, glass: boolean, sky: ShaderMaterial, player: boolean): MeshStandardMaterial {
    const material = source.clone();
    const key = source.customProgramCacheKey();
    const painted = key === 'glbPaint' || key.startsWith('glbPaint:');
    const mask = painted ? 'smoothstep(0.002, 0.07, paintSample.a)' : '1.0 - smoothstep(0.67, 0.94, roughnessFactor)';
    const surface = glass
      ? 'float gloss = 1.0, baseReflectance = 0.086, blur = 0.035;'
      : `float gloss = ${mask}, baseReflectance = 0.050, blur = 0.11;`;
    material.customProgramCacheKey = () => key + (glass ? ':playerGlass' : player ? ':incomingPaint' : ':playerPaint');
    material.onBeforeCompile = (shader, renderer) => {
      source.onBeforeCompile(shader, renderer);
      if (player) this.lights.apply(shader);
      else if (!glass && !shader.uniforms['beamShape']) applyBodyLights(shader);
      const u = sky.uniforms;
      Object.assign(shader.uniforms, {
        pixelCoat, coatOrigin: worldOriginUniform, coatZenith: u['topColor'], coatHorizon: u['bottomColor'], coatSun: u['sunDir'],
        coatTint: u['sunColor'], coatNight: u['night'],
      });
      if (glass) {
        shader.uniforms['villageLights'] = windows.sources;
        shader.uniforms['villageFacing'] = windows.facing;
        shader.uniforms['villageCount'] = windows.count;
        shader.vertexShader = 'varying vec2 paneOffset;\n' + shader.vertexShader.replace('#include <project_vertex>', `
          #include <project_vertex>
          paneOffset = (mat3(modelViewMatrix) * transformed).xy;
        `);
        shader.fragmentShader = 'varying vec2 paneOffset;\n#define VILLAGE_GLASS\n' + lightDeclarations + shader.fragmentShader;
      }
      shader.fragmentShader = uniforms + shader.fragmentShader.replace('#include <opaque_fragment>', surface + reflection);
    };
    return material;
  }
}
