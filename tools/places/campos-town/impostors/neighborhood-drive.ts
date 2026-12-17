import * as T from 'three';
import { CAMPOS_TOP as top } from '../../../../src/app/models/world-descriptor';
import { CONFIG } from '../../../../src/app/models/constants';
import { Vehicle } from '../../../../src/app/models/vehicle';
import { drawApronTile } from '../../../../src/app/services/graphics/ground-painters';
import { canvasTexture } from '../../../../src/app/services/graphics/canvas-texture';
import { normalFromCanvas } from '../../../../src/app/services/graphics/normal-map-canvas';
import { ThirdPersonCamera } from '../../../../src/app/services/graphics/third-person-camera';
import { ChunkViewCull } from '../../../../src/app/services/graphics/chunk-view-cull';
import { STATIC_SHADOW, markStaticShadowDirty } from '../../../../src/app/services/graphics/shadow-cache';
import { houseAssets } from '../../../../src/app/services/places/campos-town/town-houses';
import { TownStream } from '../../../../src/app/services/places/campos-town/town-stream';
import type { TownWorld } from '../../../../src/app/services/places/campos-town/town-world';
import type { ForestAssets } from '../../../../src/app/services/places/campos-town/forest-assets';
import { loadFleet } from '../vehicles';

const stops = [[2004,-2474],[1436,-1105],[3862,-2685],[3831,-3155],[1486,-2394],[1143,-1307]];

function trajectory(world: TownWorld, x: number, z: number) {
  const pack = world.pack;
  const tile = pack.tile(Math.round(x/480),Math.round(z/360))!;
  const spans = [...pack.spans(tile)].map(s => {
    const t = T.MathUtils.clamp(((x-s.x)*s.dx+(z-s.z)*s.dz)*s.invLengthSq,0,1);
    return { s,t,d:Math.hypot(x-s.x-s.dx*t,z-s.z-s.dz*t) };
  });
  const { s,t } = spans.sort((a,b)=>a.d-b.d)[0];
  const sign = s.road.oneWay ? 1 : Math.sign((z-s.z)*s.dx-(x-s.x)*s.dz);
  const points: T.Vector2[] = [];
  for (const dir of [-1,1]) {
    let node = sign*dir>0 ? s.b : s.a;
    let dx = sign*s.dx, dz = sign*s.dz;
    for (let j=0;j<45;j++) {
      const next = pack.connections.get(node)!.map(link=>{
        const side = link.a===node ? 1 : -1;
        const k = side*dir*Math.sqrt(link.invLengthSq);
        const u = link.dx*k, v = link.dz*k;
        return {link,side,u,v,score:u*dx+v*dz};
      }).sort((a,b)=>b.score-a.score)[0];
      if (next.score < .5) break;
      const {link,side,u,v} = next;
      const lane = link.road.oneWay ? 0 : 2.85;
      const p = new T.Vector2(link.x+(side<0?link.dx:0)-v*lane,link.z+(side<0?link.dz:0)+u*lane);
      if (dir<0) points.unshift(p); else points.push(p);
      node = side>0 ? link.b : link.a;
      dx=u; dz=v;
      if (Math.hypot(p.x-s.x-t*s.dx,p.y-s.z-t*s.dz)>80) break;
    }
  }
  const path = new T.CurvePath<T.Vector2>();
  points.slice(1).forEach((p,i)=>path.add(new T.LineCurve(points[i],p)));
  const length = path.getLength();
  if (length<65) throw Error('Short route at '+[x,z]);
  const vehicle = new Vehicle('player','sedan',0xff2200);
  const frames = [];
  for (let d=length/2-30;d<length/2+25;) {
    const aim = path.getPoint((d+6)/length);
    if (!frames.length) {
      vehicle.pos.copy(path.getPoint(d/length));
      vehicle.vel.copy(aim).sub(vehicle.pos).setLength(10);
      vehicle.angle = Math.atan2(vehicle.vel.x,vehicle.vel.y);
      vehicle.speed=10;
    }
    const error = Math.atan2(aim.x-vehicle.pos.x,aim.y-vehicle.pos.y)-vehicle.angle;
    vehicle.step(CONFIG.FIXED_DT,{throttle:vehicle.speed < 11 ? .48 : 0,brake:0,steer:T.MathUtils.clamp(Math.atan2(Math.sin(error),Math.cos(error))*1.6,-1,1),handbrake:false},true);
    frames.push({x:vehicle.pos.x,z:vehicle.pos.y,yaw:vehicle.angle});
    d+=vehicle.speed*CONFIG.FIXED_DT;
    if (frames.length>1000) throw Error('Stalled route');
  }
  return frames;
}

export async function neighborhoodDrive(world: TownWorld, scene: T.Scene, renderer: T.WebGLRenderer,
  sun: T.DirectionalLight, materials: Record<string,T.MeshStandardMaterial>, assets: ForestAssets, cull: ChunkViewCull) {
  const apron = document.createElement('canvas');
  apron.width=apron.height=512;
  drawApronTile(apron.getContext('2d')!,512);
  materials['apron'] = new T.MeshStandardMaterial({map:canvasTexture(renderer,apron,true,true),
    normalMap:canvasTexture(renderer,normalFromCanvas(apron,2,.5),true,false)});
  const stream = new TownStream(world,scene,materials,assets,await houseAssets());
  const car = (await loadFleet()).sedan;
  scene.add(car);
  const camera = new ThirdPersonCamera(16/9), gl=renderer.getContext(), pixel=new Uint8Array(4);
  renderer.setSize(480,270);
  const rows = [], zero=new T.Vector3(), normal=new T.Vector2(), groups=new Map<string,T.Group>();
  for (const [id,[x,z]] of stops.entries()) {
    const frames=trajectory(world,x,z), keys=new Set<string>();
    for (const p of frames) for (const dx of [-65,65]) for (const dz of [-65,65]) {
      const i=Math.round((p.x+dx)/480),j=Math.round((p.z+dz)/360),key=i+','+j;
      if (!world.pack.tile(i,j)) continue;
      keys.add(key);
      if (groups.has(key)) continue;
      const it=stream['build'](i,j);
      let step=it.next();
      while (!step.done) step=it.next();
      const group=step.value.group;
      group.position.copy(top);
      group.userData[STATIC_SHADOW]=true;
      scene.add(group);
      groups.set(key,group);
    }
    for (const [key,g] of groups) if (!keys.has(key)) { scene.remove(g); groups.delete(key); }
    await new Promise(resolve=>setTimeout(resolve,1000));
    let hits=0;
    for (const p of frames) for (const k of [-1.3,0,1.3]) {
      if (world.collide(new T.Vector2(top.x+p.x+k*Math.sin(p.yaw),top.z+p.z+k*Math.cos(p.yaw)),1,normal)) hits++;
    }
    sun.position.set(top.x+x-75,top.y+94,top.z+z-48);
    sun.target.position.set(top.x+x,top.y,top.z+z);
    markStaticShadowDirty();
    for(let i=-2;i<10;i++) {
      const p=frames[Math.floor(Math.max(0,i)*(frames.length-1)/9)];
      const a=p.x+top.x,b=p.z+top.z,y=world.groundY(a,b)!;
      car.position.set(a,y,b); car.rotation.y=p.yaw;
      camera.follow(a+scene.position.x,y,b+scene.position.z,p.yaw,false,zero);
      scene.updateMatrixWorld(true); sun.shadow.updateMatrices(sun);
      const t=performance.now();
      cull.hide(scene,camera);
      renderer.render(scene,camera);
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      const ms=performance.now()-t;
      cull.show();
      if(i<0) continue;
      const {calls,triangles}=renderer.info.render;
      rows.push({id,i,hits,ms,calls,triangles,...p});
      if([2,4,6].includes(i)) await fetch('/ride-'+(id*10+i)+'.png',{method:'POST',
        body:await new Promise<Blob|null>(resolve=>renderer.domElement.toBlob(resolve))});
    }
  }
  await fetch('/result',{method:'POST',body:JSON.stringify(rows)});
}
