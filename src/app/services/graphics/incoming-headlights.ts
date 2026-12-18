import { Vector4, type Vector3, type WebGLProgramParametersWithUniforms } from 'three';
import { bodyBeam } from '../places/campos-town/town-headlights';
import { worldOriginUniform } from './render-origin';

const limit = 2;
const slots = () => Array.from({ length: limit * 3 }, () => new Vector4());

export class IncomingHeadlights {
  readonly beams = slots();
  count = 0;

  add(target: Vector3, position: Vector3, dx: number, dz: number, slope: number, height: number,
      nose: number, spacing: number, length: number, width: number): void {
    if (this.count === limit) return;
    const x = target.x - position.x, z = target.z - position.z;
    const ahead = x * dx + z * dz;
    if (ahead < nose - 2 || ahead > nose + length + 3 ||
        Math.abs(x * dz - z * dx) > width + 2 ||
        Math.abs(target.y - position.y - slope * ahead) > 3) return;

    const i = 3 * this.count++;
    this.beams[i].set(position.x, position.y + height, position.z, slope);
    this.beams[i + 1].set(0, 0, dx, dz);
    this.beams[i + 2].set(nose, spacing, length, width);
  }
}

export class IncomingLightUniforms {
  private readonly count = { value: 0 };
  private readonly beams = { value: slots() };

  update(lights: IncomingHeadlights): void {
    this.count.value = lights.count;
    this.beams.value = lights.beams;
  }

  apply(shader: WebGLProgramParametersWithUniforms): void {
    shader.uniforms['incomingCount'] = this.count;
    shader.uniforms['incomingBeams'] = this.beams;
    shader.uniforms['incomingOrigin'] = worldOriginUniform;
    shader.fragmentShader = `
      uniform int incomingCount;
      uniform vec4 incomingBeams[${limit * 3}], incomingOrigin;
    ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
      for (int i = 0; i < ${limit}; i++) {
        if (i >= incomingCount) break;
        vec4 origin = incomingOrigin;
        vec4 source = incomingBeams[i*3];
        vec4 beamPose = incomingBeams[i*3+1];
        vec4 beamShape = incomingBeams[i*3+2];
        ${bodyBeam}
      }
      #include <opaque_fragment>`);
  }
}
