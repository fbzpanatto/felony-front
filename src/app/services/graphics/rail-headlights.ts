import { Vector4, type Vector3, type WebGLProgramParametersWithUniforms } from 'three';
import { bindVehicleBeam, bodyBeam } from '../places/campos-town/town-headlights';
import type { IncomingHeadlights } from './incoming-headlights';

export const trafficBeamLimit = 8;
const count = { value: 0 };
const beams = { value: Array.from({ length: trafficBeamLimit * 3 }, () => new Vector4()) };

export function clearRailLights(): void {
  count.value = 0;
}

export function addRailLight(p: Vector3, dx: number, dz: number, slope: number, height: number,
  nose: number, spacing: number, length: number, width: number, fade: number): void {
  if (count.value >= trafficBeamLimit || fade <= 0) return;
  const i = 3 * count.value++;
  beams.value[i].set(p.x, p.y + height, p.z, slope);
  beams.value[i + 1].set(fade, 0, dx, dz);
  beams.value[i + 2].set(nose, spacing, length, width);
}

export function collectVehicleLights(target: Vector3, halfLength: number, result: IncomingHeadlights): void {
  result.count = 0;
  const radius = Math.max(2, halfLength);
  for (let i = 0; i < count.value * 3; i += 3) {
    const source = beams.value[i], pose = beams.value[i + 1], shape = beams.value[i + 2];
    const x = target.x - source.x, z = target.z - source.z;
    if (x * x + z * z < .01) continue;
    const ahead = x * pose.z + z * pose.w;
    const side = Math.abs(x * pose.w - z * pose.z);
    if (ahead < shape.x - radius || ahead > shape.x + shape.z + radius ||
        side > shape.w + radius || Math.abs(target.y - source.y - source.w * ahead) > 4) continue;
    const lateral = Math.max(0, side - shape.y);
    const range = Math.max(0, ahead - shape.x) / shape.z;
    const score = pose.x / (1 + lateral * lateral + 3 * range * range);
    result.offer(source, pose, shape, score);
  }
}

export function applyRailLights(shader: WebGLProgramParametersWithUniforms, beam = bodyBeam): void {
  bindVehicleBeam(shader, beam);
  shader.uniforms['railCount'] = count;
  shader.uniforms['railBeams'] = beams;
  shader.fragmentShader = `
    uniform int railCount;
    uniform vec4 railBeams[${trafficBeamLimit * 3}];
  ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
    for (int i = 0; i < ${trafficBeamLimit}; ++i) {
      if (i >= railCount) break;
      vec4 source = railBeams[i*3];
      vec4 beamPose = railBeams[i*3+1];
      vec4 beamShape = railBeams[i*3+2];
      vec3 previousLight = outgoingLight;
      ${beam}
      outgoingLight = mix(previousLight,outgoingLight,beamPose.x);
    }
    #include <opaque_fragment>`);
}
