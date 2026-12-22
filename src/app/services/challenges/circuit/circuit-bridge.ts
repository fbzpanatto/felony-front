import * as T from 'three';
import { onChunkView } from '../../graphics/chunk-view-cull';
import { type EventMaterials, sign } from './circuit-event';
import { frontage, Structure } from './circuit-structure';
import { type CircuitRoute, circuitOrigin } from './circuit-track';

export function footbridge(route: CircuitRoute, mats: EventMaterials) {
  const [west,a,b,east] = route.pack.scenery.footbridge;
  const base = Math.max(...[a,b].map(([x,z]) => route.terrain(x+circuitOrigin.x,z+circuitOrigin.z)-circuitOrigin.y));
  const { group,width } = frontage(b,a,base,'Passarela do S do Senna');
  const steel = 0x426387, silver = 0xe3e7e8;
  const span = new Structure(), panel = new Structure();
  span.box(0,7.53,0,width+1,1.02,5.42,steel);
  span.box(0,11.82,0,width+1,.26,6.6,silver,-.26);
  for (const side of [-1,1]) {
    const x = side*width/2;
    for (const z of [-2,2]) span.box(x,2,z,.82,11,.82,0x95a1a9);
    span.box(0,8.6,side*2.56,width+1,1.3,.25,0x104775);
    span.box(0,11.56,side*2.98,width+1,.29,.23,steel);
    for (let j=0;j<=18;j++) span.box((j/18-.5)*width,9.8,side*2.53,.12,3.75,.13,silver);
    const p = side>0 ? west : east, q = side>0 ? a : b;
    const run = Math.hypot(p[0]-q[0],p[1]-q[1]);
    const low = route.terrain(p[0]+circuitOrigin.x,p[1]+circuitOrigin.z)-circuitOrigin.y-base;
    const n = Math.ceil(run/.36);
    for(let j=0;j<n;j++) {
      const t=(j+.5)/n;
      span.box(x+side*run*t,7.86+(low-8.04)*t,0,run/n,.65,4.9,0xa0acb6);
    }
    for (const z of [-2.43,2.43]) {
      span.face([x,8,z],[x+side*run,low,z],[x+side*run,low+1.35,z],[x,9.35,z],steel);
    }
  }
  for(let j=0;j<2;j++) sign(panel,j+1,(j-.5)*width/2,8.31,2.71,width/2,1.84);
  group.add(span.mesh(mats.solid,'Passarela'),panel.mesh(mats.numbers,'Letreiro'));
  return group;
}

export function overheadClearance(root: T.Group, structures: T.Object3D[]) {
  const ray = new T.Ray(), eye = new T.Vector3(), hit = new T.Vector3();
  const views = structures.map(obj => {
    obj.updateMatrix();
    const inverse = obj.matrix.clone().invert();
    const box = new T.Box3();
    for (const part of obj.children) {
      if (!(part instanceof T.Mesh)) continue;
      part.geometry.computeBoundingBox();
      box.union(part.geometry.boundingBox);
    }
    box.expandByScalar(1.6);
    if (obj.name === 'Pórtico de largada' || obj.name === 'Passarela do S do Senna') box.min.y = 4.2;
    return { obj, inverse, box };
  });
  onChunkView(root,(camera,_,offset,focus) => {
    eye.subVectors(camera.position,offset);
    for (const {obj,inverse,box} of views) {
      obj.visible = true;
      if (!focus) continue;
      ray.origin.copy(eye);
      ray.direction.subVectors(focus,eye).normalize();
      ray.applyMatrix4(inverse);
      if (ray.intersectBox(box,hit) && hit.distanceTo(ray.origin) < eye.distanceTo(focus)) obj.visible = false;
    }
  });
}
