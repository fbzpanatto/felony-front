import { Material, Mesh, MeshStandardMaterial, ShaderMaterial } from 'three';

const finish = `
  float r = length(wheelPoint.xy);
  float upper = smoothstep(-.26, .4, wheelPoint.z);
  float metal = smoothstep(.025, .24, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));
  float footprint = clamp(fwidth(r), .05, .29);
  float lip = smoothstep(.47, .56 + .36 * footprint, r) * metal;
  float detail = 1. - smoothstep(.17, .29, footprint);
  float cap = 1. - smoothstep(.13, .21, r);
  float arc = smoothstep(.29, .47, wheelPoint.z);
  vec3 silver = mix(vec3(.82, .93, 1.), vec3(.32, .54, .92), wheelNight);
  float shine = (.035 + .12 * upper + .23 * cap + .14 * arc)
    * mix(1., .36, wheelNight);
  vec3 rim = outgoingLight * .39 + silver * shine * (.24 + diffuseColor.rgb);
  vec3 tire = outgoingLight * .46 + silver * (.002 + .012 * upper) * (1. - .8 * wheelNight);
  vec3 face = mix(tire, rim, metal);
  vec3 edge = silver * (.23 + .25 * upper + .31 * arc) * mix(1., .34, wheelNight);
  outgoingLight = mix(face, max(face, edge), lip * (.48 + .52 * detail));
  #include <opaque_fragment>
`;

type WheelFrame = { wheel: Mesh; source: Mesh['material']; styled: Mesh['material']; active: boolean };

export class PixelWheels {
  private readonly finishes = new Map<Material, Material>();
  private readonly sets = new WeakMap<Material[], Material[]>();
  private readonly frames = new WeakMap<Mesh, WheelFrame>();
  private readonly active: WheelFrame[] = [];

  apply(wheels: readonly Mesh[], sky: ShaderMaterial): void {
    for (const wheel of wheels) {
      if (!wheel.visible) continue;
      let frame = this.frames.get(wheel);
      if (frame?.active) continue;
      const source = wheel.material;
      if (!frame || source !== frame.source) {
        const styled = Array.isArray(source) ? this.kit(source, sky) : this.finish(source, sky);
        frame = { wheel, source, styled, active: false };
        this.frames.set(wheel, frame);
      }
      frame.active = true;
      this.active.push(frame);
      wheel.material = frame.styled;
    }
  }

  restore(): void {
    for (const frame of this.active) {
      frame.wheel.material = frame.source;
      frame.active = false;
    }
    this.active.length = 0;
  }

  dispose(): void {
    this.restore();
    for (const material of this.finishes.values()) material.dispose();
    this.finishes.clear();
  }

  private kit(source: Material[], sky: ShaderMaterial): Material[] {
    let set = this.sets.get(source);
    if (!set) {
      set = source.map(material => this.finish(material, sky));
      this.sets.set(source, set);
    }
    return set;
  }

  private finish(source: Material, sky: ShaderMaterial): Material {
    if (!(source instanceof MeshStandardMaterial)) return source;
    const cached = this.finishes.get(source);
    if (cached) return cached;
    const material = source.clone();
    const key = source.customProgramCacheKey();
    material.customProgramCacheKey = () => key + ':pixelWheel';
    material.onBeforeCompile = (shader, renderer) => {
      source.onBeforeCompile(shader, renderer);
      shader.uniforms['wheelNight'] = sky.uniforms['night'];
      shader.vertexShader = 'varying vec3 wheelPoint;\n' + shader.vertexShader.replace('#include <project_vertex>', `
        #include <project_vertex>
        vec3 offset = mat3(modelMatrix) * vec3(0., position.yz);
        wheelPoint = vec3(position.yz, offset.y / max(.001, length(modelMatrix[1].xyz)));
      `);
      shader.fragmentShader = 'varying vec3 wheelPoint; uniform float wheelNight;\n'
        + shader.fragmentShader.replace('#include <opaque_fragment>', finish);
    };
    this.finishes.set(source, material);
    return material;
  }
}
