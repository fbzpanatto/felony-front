import { registerLights, type LightSite } from '../../graphics/reflected-lights';
import { hospitality } from './facade-night';
import * as T from 'three';
import { batchTown } from './town-batches';
import { hash2 } from '../../../models/utils';
import { onChunkView } from '../../graphics/chunk-view-cull';
import { pilotNightUniforms } from '../../graphics/pilot-night';
import { ROAD_DEPTH } from '../../graphics/road-depth';
import { buildings, type Lot } from './town-lots';

const quad = new T.PlaneGeometry(2,2);
const glow = new T.ShaderMaterial({
  ...ROAD_DEPTH, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  uniforms: pilotNightUniforms,
  vertexShader: `

    uniform float uRooms, uStreet;
    varying vec2 delta;
    varying vec3 flux;
    varying float lens;
    void main() {
      vec4 center = modelViewMatrix * instanceMatrix[3];
      float kind = instanceMatrix[0].w;
      vec3 detail = instanceMatrix[1].xyz;
      float d = length(center.xyz);
      float power = smoothstep(.09,.83,uStreet);
      float radius = 1.;
      delta = position.xy;
      lens = 0.;
      if (kind < -1.5) {
        vec2 facing = instanceMatrix[2].xz;
        vec2 across = vec2(facing.y,-facing.x);
        vec2 p = across * delta.x * detail.z - facing * delta.y * 2.4;
        center += modelViewMatrix * vec4(p.x,dot(detail.xy,p),p.y,0.);
        power *= smoothstep(.04,.28,uRooms) * (1. - smoothstep(68.,118.,d));
        flux = vec3(.31,.136,.047) * power;
      } else if (kind < 0.) {
        power *= 1. - smoothstep(72.,125.,d);
        vec2 p = delta * 3.4;
        center += modelViewMatrix * vec4(p.x,dot(detail.xy,p),-p.y,0.);
        flux = vec3(.42,.221,.075) * power;
      } else {
        if (kind > 0.) {
          power *= smoothstep(155.,200.,d) * (1. - smoothstep(480.,710.,d));
          power *= smoothstep(detail.z-.09,detail.z+.09,uRooms+.09);
          radius = clamp(d*.003,.58,1.7);
          flux = mix(vec3(1.,.49,.17),vec3(1.,.81,.52),detail.x) * power;
          lens = .68;
        } else {
          power *= 1. - smoothstep(145.,198.,d);
          radius = 1.75;
          center.z += .32;
          flux = vec3(1.,.56,.19) * power;
          lens = 1.;
        }
        center.xy += delta * radius;
      }
      gl_Position = power > .001 ? projectionMatrix * center : vec4(2.,2.,2.,1.);
    }`,
  fragmentShader: `
    varying vec2 delta;
    varying vec3 flux;
    varying float lens;
    void main() {
      float r = dot(delta,delta);
      float soft = max(0.,1.-r);
      float light = soft*soft * mix(.34,.17,lens) + lens * (1. - smoothstep(.0,.032,r)) * 2.3;
      gl_FragColor = vec4(flux * light,1.);
      #include <colorspace_fragment>
    }`,
});

type Floor = (x: number,z: number) => number;

export function townNight(root: T.Group, lots: readonly Lot[], floor: Floor,
                          lamps: readonly (readonly [number,number,number,number])[]): void {
  const lights: LightSite[] = [];
  const sites: number[] = [], details: number[] = [];
  const entrances: number[] = [];
  const bounds = new T.Box3(), p = new T.Vector3();
  for (const [x,y,z] of lamps) {
    lights.push({x,y:y+3.12,z,lamp:true,shop:false,seed:0,fx:0,fz:0,half:0});
    sites.push(x,y+3.12,z,0, x,y+.11,z,-1);
    details.push(0,0,0, (floor(x+1,z)-floor(x-1,z))*.5,(floor(x,z-1)-floor(x,z+1))*.5,0);
    bounds.expandByPoint(p.set(x,y,z));
  }
  for (const {x,z,base,size,type,fx,fz} of lots) {
    const seed = hash2(Math.round(x*100),Math.round(z*100));
    const reach = buildings[type].front * size;
    const room = x*.1367 + base*.713 + z*.3921;
    lights.push({x:x+fx*reach,y:base+2.1,z:z+fz*reach,lamp:false,shop:hospitality.has(type),seed:room-Math.floor(room)+Math.min(3,Math.max(1,Math.floor(size/5.6))),
      fx,fz,half:buildings[type].half*size});
    if (hospitality.has(type)) {
      const a = x + fx * (reach + 1.3), b = z + fz * (reach + 1.3);
      const y = floor(a,b), dx = (floor(a+1,b)-floor(a-1,b))*.5, dz = (floor(a,b+1)-floor(a,b-1))*.5;
      const width = Math.min(4.8, buildings[type].half * size * .89);
      if (Number.isFinite(y) && dx*dx + dz*dz < .04 && Math.abs(y-base) < .55) {
        entrances.push(a,y+.06,b,dx,dz,width,fx,fz);
      }
    }
    if (seed > .84) continue;
    const y = base + Math.min(size*.31,4.6);
    sites.push(x+fx*reach,y,z+fz*reach,1);
    details.push(hash2(Math.round(z),Math.round(x)),0,seed);
    bounds.expandByPoint(p.set(x,y,z));
  }
  registerLights(root,lights);
  const original = sites.length/4, count = original + entrances.length/8;
  if (!count) return;
  const mesh = new T.InstancedMesh(quad,glow,count);
  const matrix = new T.Matrix4();
  for (let i=0; i<original; i++) {
    matrix.setPosition(sites[i*4],sites[i*4+1],sites[i*4+2]);
    // Shared tile batches copy only instance matrices. Store kind and slope or room seed here.
    matrix.elements[3] = sites[i*4+3];
    matrix.elements[4] = details[i*3];
    matrix.elements[5] = details[i*3+1];
    matrix.elements[6] = details[i*3+2];
    mesh.setMatrixAt(i,matrix);
  }
  for (let i=0; i<entrances.length; i+=8) {
    matrix.setPosition(entrances[i],entrances[i+1],entrances[i+2]);
    matrix.elements[3] = -2;
    matrix.elements[4] = entrances[i+3];
    matrix.elements[5] = entrances[i+4];
    matrix.elements[6] = entrances[i+5];
    matrix.elements[8] = entrances[i+6];
    matrix.elements[10] = entrances[i+7];
    mesh.setMatrixAt(original + i/8,matrix);
    bounds.expandByPoint(p.set(entrances[i],entrances[i+1],entrances[i+2]));
  }
  mesh.boundingSphere = bounds.expandByScalar(entrances.length ? 5.5 : 4).getBoundingSphere(new T.Sphere());
  mesh.boundingBox = bounds;
  mesh.name = 'Campos · Luzes da vila';
  mesh.visible = false;
  root.add(mesh);
  const eye = new T.Vector3(), sphere = new T.Sphere();
  onChunkView(root,(camera,frustum,offset,_focus,_frame,scene,view) => {
    mesh.count = view.pixelArt ? count : original;
    mesh.visible = mesh.count > 0 && pilotNightUniforms.uStreet.value > .09 &&
      bounds.distanceToPoint(eye.copy(camera.position).sub(offset)) < 710 &&
      frustum.intersectsSphere(sphere.copy(mesh.boundingSphere!).translate(offset));
    if (mesh.visible) batchTown(scene,mesh);
  });
}
