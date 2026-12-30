import { Material, Mesh, MeshStandardMaterial, Vector3, Vector4, type Object3D, type WebGLProgramParametersWithUniforms } from 'three';
import type { Vehicle } from '../../../models/vehicle';
import { CAMPOS_TOP } from '../../../models/world-descriptor';
import type { TownWorld } from './town-world';
import { castHeadlights } from '../../graphics/headlight-pass';
import { renderedForward } from '../../graphics/render-interpolator';
import { worldOriginUniform } from '../../graphics/render-origin';

const direction = new Vector3();
const source = new Vector4(0,0,0,0);
export const beamPower = { value: 1 };
export const beamPose = new Vector4();
export const bodyShape = new Vector4(0,0,0,0);
export const beamShape = new Vector4(0,0,0,0);

export function updateTownHeadlights(car: Vehicle, town: TownWorld | null | undefined, level: number): void {
  beamPower.value = level;
  bodyShape.z = beamShape.z = 0;
  source.set(0,0,0,0);
  const beam = car.beam;
  if (!beam) return;
  if (castHeadlights(car, level)) {
    beam.visible = false;
    return;
  }
  beam.visible = level > 0 && car.role === 'player';
  if (car.isStored || !beam.visible || !car.mesh?.visible) return;
  const { position } = car.mesh;
  const origin = town?.origin ?? CAMPOS_TOP;
  const x = position.x - origin.x, z = position.z - origin.z;
  const lamp = beam.children[0];
  if (!lamp) return;
  renderedForward(car.mesh, direction);
  const horizontal = Math.hypot(direction.x, direction.z);
  if (horizontal < 1e-6) return;
  beamPose.set(x,z,direction.x / horizontal,direction.z / horizontal);
  bodyShape.set(beam.position.z, Math.abs(lamp.position.x), lamp.scale.z, lamp.scale.x);
  source.set(position.x, position.y + Math.min(1.1,car.spec.hgt*.46), position.z, direction.y / horizontal);
  if (!town || town.pack.clearance(x,z) > 0) return;
  beamShape.copy(bodyShape);
  beam.visible = false;
}

const profile = `
  float ahead = dot(delta, beamPose.zw) - beamShape.x;
  float side = dot(delta,vec2(beamPose.w,-beamPose.z));
  if (ahead > 0. && ahead < beamShape.z && abs(side) < beamShape.w) {
    float d = ahead / beamShape.z;
    vec2 across = abs(vec2(side) + vec2(-beamShape.y,beamShape.y)) * 2. / beamShape.w;
    float width = .22 + 1.08 * sqrt(d);
    vec2 spread = 1. - smoothstep(width * .18, width, across);
    float reach = smoothstep(0., .09, d) * (1. - smoothstep(.60,1.,d)) / (1. + 3.*d*d);
    float lamps = spread.x + (beamShape.y > 0. ? spread.y : 0.);
    vec3 flux = vec3(1.,.87,.69) * reach * lamps * beamPower;
`;

export const streetLights = `
  if (beamShape.z > 0.) {
    vec2 delta = vStreet.xy - beamPose.xy;
    ${profile}
      float paint = vStreet.z > 1.5 ? .55 : 0.;
      outgoingLight += flux * (.018 + diffuseColor.rgb * (1.65 + paint));
    }
  }`;

const vehicleBeam = (response: string) => `
  if (beamShape.z > 0.) {
    vec3 offset = (cameraPosition + (origin.xyz - source.xyz)) - vViewPosition * mat3(viewMatrix);
    vec2 delta = offset.xz;
    ${profile}
      float height = offset.y - source.w * (ahead + beamShape.x);
      float cutoff = 1. - smoothstep(.34,1.12 + .055*ahead,abs(height+.012*ahead));
      vec3 lightDir = normalize(mat3(viewMatrix) * -offset);
      float incidence = max(dot(normal,lightDir),0.);
      vec3 reflection = reflect(-lightDir,normal);
      float alignment = saturate(dot(reflection,geometryViewDir));
      float shine = .15 * pow4(pow4(alignment)) + .024 * pow2(alignment) + .012 * pow2(incidence);
      outgoingLight += flux * cutoff * incidence * (${response});
    }
  }`;

export const bodyBeam = vehicleBeam('.95 * diffuseColor.rgb + shine');
export const characterBeam = vehicleBeam('.82 * diffuseColor.rgb');
export const glassBeam = vehicleBeam('.08 * diffuseColor.rgb + shine + .32 * pow4(pow4(pow2(alignment)))');

export function applyBodyLights(shader: WebGLProgramParametersWithUniforms): void {
  bindVehicleBeam(shader, bodyBeam);
}

export function bindVehicleBeam(shader: WebGLProgramParametersWithUniforms, beam: string): void {
  shader.uniforms['beamPower'] = beamPower;
  shader.uniforms['origin'] = worldOriginUniform;
  shader.uniforms['source'] = { value: source };
  shader.uniforms['beamPose'] = { value: beamPose };
  shader.uniforms['beamShape'] = { value: bodyShape };
  shader.fragmentShader = 'uniform float beamPower; uniform vec4 origin, source, beamPose, beamShape;\n' +
    shader.fragmentShader.replace('#include <opaque_fragment>', beam + '\n#include <opaque_fragment>');
}

function receiveLight(material: Material): void {
  if (!(material instanceof MeshStandardMaterial) || material.transparent ||
      material.onBeforeCompile !== Material.prototype.onBeforeCompile) return;
  material.onBeforeCompile = applyBodyLights;
  material.needsUpdate = true;
}

export function receiveHeadlights(root: Object3D): void {
  root.traverse(part => {
    if (!(part instanceof Mesh)) return;
    if (Array.isArray(part.material)) part.material.forEach(receiveLight);
    else receiveLight(part.material);
  });
}
