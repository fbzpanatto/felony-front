import { Vector4, type Vector3, type WebGLProgramParametersWithUniforms } from 'three';
import { beamPower, bodyBeam } from '../places/campos-town/town-headlights';
import { worldOriginUniform } from './render-origin';

const limit = 2;
const slots = () => Array.from({ length: limit * 3 }, () => new Vector4());

export class IncomingHeadlights {
  readonly beams = slots();
  private readonly scores = new Float64Array(limit);
  count = 0;

  offer(source: Vector4, pose: Vector4, shape: Vector4, score: number): void {
    let slot = this.count;
    while (slot && score > this.scores[slot - 1]) {
      if (slot < limit) {
        this.scores[slot] = this.scores[slot - 1];
        const i = slot * 3;
        for (let j = i; j < i + 3; j++) this.beams[j].copy(this.beams[j - 3]);
      }
      slot--;
    }
    if (slot === limit) return;
    this.scores[slot] = score;
    this.beams[slot * 3].copy(source);
    this.beams[slot * 3 + 1].copy(pose);
    this.beams[slot * 3 + 2].copy(shape);
    if (this.count < limit) this.count++;
  }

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
    this.beams[i + 1].set(1, 0, dx, dz);
    this.beams[i + 2].set(nose, spacing, length, width);
  }
}

export class IncomingLightUniforms {
  private readonly count = { value: 0 };
  private readonly beams = { value: slots() };

  update(lights?: IncomingHeadlights): void {
    this.count.value = lights?.count ?? 0;
    if (lights) this.beams.value = lights.beams;
  }

  apply(shader: WebGLProgramParametersWithUniforms, beam = bodyBeam): void {
    if (!shader.uniforms['beamPower']) {
      shader.uniforms['beamPower'] = beamPower;
      shader.fragmentShader = 'uniform float beamPower;\n' + shader.fragmentShader;
    }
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
        vec3 unlit = outgoingLight;
        ${beam}
        if (beamPose.x < 1.) outgoingLight = mix(unlit,outgoingLight,beamPose.x);
      }
      #include <opaque_fragment>`);
  }
}
