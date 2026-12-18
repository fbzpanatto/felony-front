import { IncomingLightUniforms, type IncomingHeadlights } from './incoming-headlights';
import { Mesh, MeshStandardMaterial, Object3D, ShaderMaterial } from 'three';
import { applyBodyLights } from '../places/campos-town/town-headlights';
import { worldOriginUniform } from './render-origin';

const uniforms = `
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
  #include <opaque_fragment>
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
    const mask = key === 'glbPaint' ? 'smoothstep(0.002, 0.07, paintSample.a)' : '1.0 - smoothstep(0.67, 0.94, roughnessFactor)';
    const surface = glass
      ? 'float gloss = 1.0, baseReflectance = 0.086, blur = 0.035;'
      : `float gloss = ${mask}, baseReflectance = 0.050, blur = 0.11;`;
    material.customProgramCacheKey = () => key + (glass ? ':playerGlass' : player ? ':incomingPaint' : ':playerPaint');
    material.onBeforeCompile = (shader, renderer) => {
      source.onBeforeCompile(shader, renderer);
      if (player) this.lights.apply(shader);
      else if (key === 'glbPaint') applyBodyLights(shader);
      const u = sky.uniforms;
      Object.assign(shader.uniforms, {
        coatOrigin: worldOriginUniform, coatZenith: u['topColor'], coatHorizon: u['bottomColor'], coatSun: u['sunDir'],
        coatTint: u['sunColor'], coatNight: u['night'],
      });
      shader.fragmentShader = uniforms + shader.fragmentShader.replace('#include <opaque_fragment>', surface + reflection);
    };
    return material;
  }
}
