import * as T from 'three';
import { hash2, mulberry32 } from '../../../models/utils';
import { sceneInk } from '../../graphics/anime-light';
import { type CircuitPack, type Footprint, type Grid, gridHeight } from './circuit-pack';
import { circuitOrigin, type CircuitRoute } from './circuit-track';
import { enamel, Structure, type XYZ } from './circuit-structure';
import type { CircuitGround } from './circuit-ground';

const stucco = [0xecc99d, 0xb1c2c6, 0xf3e2cc, 0xbfb8ba, 0xdf977c, 0xf2cf82, 0xb7c5a8];
const concrete = [0xd9e2ee, 0xf8f1dc, 0xd3d1d4, 0xf3dad1, 0x9fbed0, 0xf8ebdc];
const roofs = [0x995947, 0xb96d50, 0xbbada8, 0x9d9c9e, 0xd6946d];
const pick = (palette: number[], seed: number) => palette[Math.floor(seed * palette.length)];

function districtMaterial() {
  const material = enamel();
  const bind = material.onBeforeCompile;
  material.customProgramCacheKey = () => 'interlagos-district';
  material.onBeforeCompile = (shader, renderer) => {
    bind(shader, renderer);
    shader.uniforms['cityNight'] = sceneInk.inkNight;
    shader.vertexShader = 'varying vec2 facade;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nfacade=uv;');
    shader.fragmentShader = 'varying vec2 facade; uniform float cityNight;\n' + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        vec2 pane = fract(facade);
        float stories = step(.01, facade.y);
        float lit = step(.72, fract(sin(dot(floor(facade), vec2(45.5,62.8))) * 351.2));
        float gap = step(.16,pane.x)*step(pane.x,.84)*step(.28,pane.y)*step(pane.y,.84);
        float fade = 1.-smoothstep(.42,1.5,max(fwidth(facade).x,fwidth(facade).y));
        float windowMask = mix(.28,gap,fade) * stories;
        vec3 paneColor = mix(vec3(.019,.066,.129),vec3(.18,.39,.53),lit*.55 + .28*step(.42,pane.y));
        diffuseColor.rgb *= 1.-stories*fade*(.34*step(.92,pane.y)+.16*step(pane.y,.085));
        diffuseColor.rgb = mix(diffuseColor.rgb,paneColor,windowMask);
        totalEmissiveRadiance += vec3(.98,.61,.21) * windowMask * lit * cityNight;
      `)
      .replace('#include <fog_fragment>', `
        #ifdef USE_FOG
          float depthM = length(vViewPosition);
          float veil = .38*smoothstep(65.,1200.,depthM) + .48*smoothstep(1250.,5600.,depthM);
          vec3 blue = mix(vec3(.26,.53,.76), vec3(.035,.084,.165),cityNight);
          gl_FragColor.rgb = mix(gl_FragColor.rgb,mix(blue,fogColor,smoothstep(600.,4000.,depthM)),veil);
        #endif
      `);
  };
  return material;
}

type Point = [number, number];
function walls(batch: Structure, ring: Point[], base: number, top: number, color: number, stories: number) {
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i], [u, v] = ring[(i + 1) % ring.length];
    const columns = Math.max(1, Math.round(Math.hypot(u-x,v-z) / 3.2));
    batch.face([x,base,z], [u,base,v], [u,top,v], [x,top,z], color, 0, 0, columns, stories);
  }
}

function mappedBlock(batch: Structure, b: Footprint, ground: CircuitGround) {
  const points = b.ring.map(([x,z]) => new T.Vector2(x,z));
  const floor = Math.min(b.y, ...points.map(p => ground.height(circuitOrigin.x+p.x, circuitOrigin.z+p.y)-circuitOrigin.y));
  const high = b.y + b.height;
  const k = hash2(b.ring[0][0]*10, b.ring[0][1]*10);
  const cap = pick(roofs, k);
  walls(batch, b.ring, floor - .5, high, pick(b.height > 12 ? concrete : stucco, k), Math.max(1, Math.round(b.height/3)));
  walls(batch, b.ring, high - .18, high + .32, 0xf5e2c7, 0);
  const roof = points.map<XYZ>(p => [p.x,high,p.y]);
  for (const [i,j,l] of T.ShapeUtils.triangulateShape(points, [])) batch.face(roof[i],roof[j],roof[l],roof[l],cap);
  if (b.height < 8 || k < .45) return;
  const middle = new T.Box2().setFromPoints(points).getCenter(new T.Vector2());
  batch.box(middle.x,high+.72,middle.y,3.2,1.45,2.7,0xa19c93);
  batch.box(middle.x,high+1.5,middle.y,3.5,.17,3,0xe2d8c6);
}

function tower(batch: Structure, x: number, z: number, y: number, h: number, seed: number, large = false) {
  const k = hash2(x*5,z*4);
  const w = large ? 16 + 12*k : 10 + 8*k, d = large ? 14 + 11*seed : 11 + 7*seed;
  const a = (k-.5)*.8, c = Math.cos(a), s = Math.sin(a);
  const point = (u: number, v: number): Point => [x+c*u-s*v,z+s*u+c*v];
  const ring = [point(-w/2,d/2),point(w/2,d/2),point(w/2,-d/2),point(-w/2,-d/2)];
  const top = y+h, bottom = y - (large ? 9 : 3);
  walls(batch, ring, bottom, top, pick(large ? concrete : stucco, seed), Math.ceil((top-bottom)/3.1));
  const cap = ring.map<XYZ>(([u,v]) => [u,top,v]);
  batch.face(cap[0],cap[1],cap[2],cap[3],large ? 0xc9c2ba : pick(roofs,k));
  if (!large) return;
  walls(batch,ring,top-.02,top+1.1,0xf8edda,0);
  batch.box(x,top+1.9,z,w*.48,3.8,d*.49,0xa79692);
  batch.box(x,top+3.95,z,w*.51,.38,d*.53,0xefe8db);
  const riser = point(w*.23,0);
  batch.box(riser[0],top-h*.47,riser[1],w*.14,h*.98,d+1.2,k < .38 ? 0xc2a49a : 0x688899);
  if (seed < .21) batch.box(x+1,top+8,z,.42,8,.42,0x506486);
}

function relief(batch: Structure, grid: Grid) {
  const at = (i: number, j: number): XYZ => [grid.x+(i+.5)*grid.cell,grid.dm[j*grid.cols+i]/10-7,grid.z+(j+.5)*grid.cell];
  for (let j=0; j<grid.rows-1; j++) for (let i=0; i<grid.cols-1; i++) {
    const a=at(i,j), b=at(i+1,j+1);
    if (a[0] > -850 && b[0] < 1290 && a[2] > -1170 && b[2] < 1140) continue;
    batch.face(a,at(i,j+1),b,at(i+1,j),0x5c8878);
  }
}

function skyline(city: CircuitPack['scenery']['city']) {
  const districts = Array.from({ length: 12 }, () => new Structure());
  const at = (x: number,z: number) => districts[Math.floor((Math.atan2(z+170,x-260)/Math.PI+1)*6)%12];
  const random = mulberry32(33779114);
  for (const [x,z,y,h,id] of city.towers) tower(at(x,z),x,z,y,h,hash2(id,73),true);
  for (const [x,z,y,h] of city.blocks) {
    if (city.towers.some(t => Math.abs(t[0]-x)<17 && Math.abs(t[1]-z)<17)) continue;
    tower(at(x,z),x,z,y,Math.min(h,60),random(),h > 22);
  }
  // Interpret distant neighbourhoods beyond the LiDAR perimeter, leaving the reservoirs open.
  for (let i=0; i<185; i++) {
    const angle = random()*2*Math.PI, r = 1550+random()*3100;
    const x = Math.cos(angle)*r, z = Math.sin(angle)*r;
    const height = 22 + 105 * random()**1.65;
    for (let j=0; j<8; j++) {
      const u = x+(j%4-1.5)*52, v = z+(j<4 ? -28 : 28)+random()*20;
      const ground = gridHeight(city.relief,u,v);
      if (ground === null || ground < -26 || city.towers.some(t => Math.hypot(t[0]-u,t[1]-v)<42)) continue;
      tower(at(u,v),u,v,ground-3,height*(.44+.72*random()),random(),true);
    }
  }
  return districts;
}

export function circuitCity(route: CircuitRoute, ground: CircuitGround) {
  const { scenery } = route.pack;
  const city = new T.Group();
  city.position.copy(circuitOrigin);
  city.name = 'São Paulo';
  const material = districtMaterial();
  const suburb = new Structure(), skylineBatch = new Structure();
  for (const b of scenery.buildings) {
    if (b.osm === 33779114 || b.osm === 1262374301 || b.kind === 'stand') continue;
    if (b.source === 'lidar' && b.ring.some(([x,z]) => {
      const at = route.surfaceSample(x+circuitOrigin.x,z+circuitOrigin.z);
      return at.offset - at.radius < 4;
    })) continue;
    mappedBlock(suburb,b,ground);
  }
  relief(skylineBatch, scenery.city.relief);
  city.add(suburb.mesh(material,'Cidade Dutra'),skylineBatch.mesh(material,'Relevo da zona sul'));
  for (const batch of skyline(scenery.city)) city.add(batch.mesh(material,'Horizonte de São Paulo'));
  return city;
}
