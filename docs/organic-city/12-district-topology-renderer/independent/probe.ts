import assert from 'node:assert/strict';
import { CONFIG } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/constants';
import { DEFAULT_ORGANIC_DISTRICT_RECIPE, planOrganicDistrict } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district';
import { planOrganicDistrictParcels } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district-parcels';
import { measureOrganicDistrictNative } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/city/organic-district-native';
import { organicSurfaceGeometry, organicDistrictPaint } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/city/organic-district-surfaces';
import { buildOrganicDistrictPhysicalSurface, sampleOrganicDistrictSurface, sliceOrganicSurfaces } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district-surfaces';
import {add,cross,clip,covers,extent,inflatedBox,lerp,mul,ninety,norm,overlap,posArea,rect,sub,triY,type Bounds,type Point,type Point3,type Tri} from './geometry';

const MAX = { l:Math.max(...Object.values(CONFIG.VEHICLES).map(v=>v.len/2)), w:Math.max(...Object.values(CONFIG.VEHICLES).map(v=>(v.wid+0.30)/2)) };
const AREA_EPS=2e-4;
const CELL=CONFIG.CHUNK;
const sidewalkKey = 'pilotPave';
const asphaltKey = 'pilotAsphaltTile';
const physicalKeys = [sidewalkKey,asphaltKey,'pilotGrass'];
const CARDINAL=[{x:1,z:0},{x:-1,z:0},{x:0,z:1},{x:0,z:-1}];
function cellIndex(position:number):number { return Math.floor((position+CELL/2)/CELL); }
function cellKeysFor(bounds:Bounds):string[] {
  const keys=[];for(let i=cellIndex(bounds.minX-1e-5);i<=cellIndex(bounds.maxX+1e-5);i++)for(let j=cellIndex(bounds.minZ-1e-5);j<=cellIndex(bounds.maxZ+1e-5);j++)keys.push(`${i},${j}`);return keys;
}
function audit(seed:string, region:{i:number;j:number},partial:Record<string,unknown>={}) {
  const district=planOrganicDistrict({...DEFAULT_ORGANIC_DISTRICT_RECIPE,seed,region,...partial});
  assert.equal(district.status,'planned');
  const parcels=planOrganicDistrictParcels(district,measureOrganicDistrictNative);
  assert.equal(parcels.status,'planned');
  const physical=buildOrganicDistrictPhysicalSurface(district,parcels);
  assert.equal(physical.districtId,district.descriptor.id);
  assert.deepEqual(physical.junctionMovements,district.junctions.flatMap(j=>j.movements));
  const linksById=new Map(physical.walkLinks.map(link=>[link.id,link]));
  assert.equal(linksById.size,physical.walkLinks.length,'Duplicate physical walk-link ID');
  const oldExterior=district.walkLinks.filter(link=>![link.from,link.to].some(id=>id.includes('/corner/')));
  for(const leg of oldExterior)assert.deepEqual(linksById.get(leg.id),leg,`Exterior walk-link changed ${leg.id.slice(-80)}`);
  for(const lot of parcels.parcels)if(lot.walk)assert(linksById.has(lot.walk.publicLinkId),'Parcel walk points at removed physical link');
  const endpoints=new Map<string,Point3>();
  const walkEdges=new Map<string,Set<string>>();
  for(const leg of physical.walkLinks){
    for(const [id,p] of [[leg.from,leg.points[0]],[leg.to,leg.points.at(-1)!]] as const){
      const old=endpoints.get(id);
      if(old)assert(Math.hypot(old.x-p.x,old.z-p.z,old.y-p.y)<1e-6,`Disconnected walk node by coordinates ${id.slice(-80)}`);
      endpoints.set(id,p);
      if(!walkEdges.has(id))walkEdges.set(id,new Set());
      walkEdges.get(id)!.add(id===leg.from?leg.to:leg.from);
    }
  }
  function reachable(from:string, graph:ReadonlyMap<string,Set<string>>):Set<string>{
    const seen=new Set([from]);for(const id of seen)for(const to of graph.get(id)??[])seen.add(to);return seen;
  }
  assert.equal(reachable([...walkEdges.keys()][0],walkEdges).size,walkEdges.size,'Physical navigation disconnected or an orphan walk loop exists');
  for(const node of district.walkNodes)if(!node.id.includes('/corner/')){
    const endpoint=endpoints.get(node.id);
    assert(endpoint&&Math.hypot(endpoint.x-node.x,endpoint.y-node.y,endpoint.z-node.z)<1e-8,'Stable external endpoint moved');
  }
  const stripes=organicDistrictPaint(district);
  const minI=Math.min(...parcels.cells.map(c=>c.i)),maxI=Math.max(...parcels.cells.map(c=>c.i));
  const minJ=Math.min(...parcels.cells.map(c=>c.j)),maxJ=Math.max(...parcels.cells.map(c=>c.j));
  const cells=new Map<string,Tri[]>();
  for(let i=minI;i<=maxI;i++)for(let j=minJ;j<=maxJ;j++){
    const origin={x:i*CELL,z:j*CELL}, box={minX:origin.x-CELL/2,maxX:origin.x+CELL/2,minZ:origin.z-CELL/2,maxZ:origin.z+CELL/2};
    const pieces=sliceOrganicSurfaces(physical,box);
    const batch=organicSurfaceGeometry(pieces,physical.boundaries,stripes,box,origin);
    const key=`${i},${j}`, triangles:Tri[]=[];
    for(const [material,geom] of batch){
      if(!physicalKeys.includes(material))continue;
      const positions=geom.getAttribute('position'); const index=geom.getIndex();
      assert(index);
      for(let t=0;t<index.count;t+=3){
        const p=[t,t+1,t+2].map((a):Point3=>{const slot=index.getX(a);return {x:positions.getX(slot)+origin.x,y:positions.getY(slot),z:positions.getZ(slot)+origin.z};}) as [Point3,Point3,Point3];
        const orientation=cross(sub(p[1],p[0]),sub(p[2],p[0]));
        if(Math.abs(orientation)<1e-7)continue;
        assert(orientation<0,`${material} points downward in cell ${key}`);
        triangles.push({points:p,bounds:extent(p),key:material,cell:key});
      }
    }
    const area=triangles.reduce((sum,t)=>sum+posArea(t.points),0);
    assert(Math.abs(area-CELL**2)<0.04,`Projected support area mismatch ${key} ${area}`);
    for(let a=0;a<triangles.length;a++){
      const t=triangles[a]; assert(t.points.every(p=>covers(box,p,1e-5)),`Surface escaped ${key}`);
      for(let b=a+1;b<triangles.length;b++){ const u=triangles[b]; if(overlap(t.bounds,u.bounds)) assert(posArea(clip(t.points,u.points))<2e-5,`Positive physical support overlap ${t.key}/${u.key} ${key}`); }
    }
    cells.set(key,triangles);
  }
  function near(bounds:Bounds):Tri[]{return cellKeysFor(bounds).flatMap(k=>cells.get(k)??[]).filter(t=>overlap(t.bounds,bounds,1e-5));}
  function at(p:Point):{height:number;key:string}[]{return near(extent([p])).flatMap(t=>{const height=triY(t,p);return height===null ? [] : [{height,key:t.key}];});}
  function pavedArea(polygon:readonly Point[]):number {
    return near(extent(polygon)).reduce((sum,t)=>sum+(t.key===asphaltKey?posArea(clip(polygon,t.points)):0),0);
  }
  let poses=0,maxSweepError=0,analyticReserve=0;
  const missed: unknown[]=[];
  function pavement(corners:readonly Point[],label:unknown):void {
    const sum=pavedArea(corners),body=posArea(corners),loss=body-sum;
    maxSweepError=Math.max(maxSweepError,Math.abs(loss));
    if(Math.abs(loss)>AREA_EPS) {
      if(missed.length<5)missed.push({label,sum,body,loss,corners});
    }
    poses++;
  }
  for(const lane of district.lanes){
    const length=Math.hypot(lane.to.x-lane.from.x,lane.to.z-lane.from.z);
    pavement(inflatedBox(lerp(lane.from,lane.to,0.5),norm(sub(lane.to,lane.from)),MAX.l+length/2,MAX.w),{lane:lane.id.slice(-14)});
  }
  for(const joint of district.junctions)for(const movement of joint.movements){
    for(const piece of movement.path){
      if(piece.kind==='line') {
        const delta=sub(piece.to,piece.from);
        pavement(inflatedBox(lerp(piece.from,piece.to,0.5),norm(delta),MAX.l+Math.hypot(delta.x,delta.z)/2,MAX.w),{joint:joint.nodeId.slice(-1),from:movement.fromLaneId.slice(-10),to:movement.toLaneId.slice(-10),piece:piece.kind});
        continue;
      }
      const r0=sub(piece.from,piece.center);
      const steps=512;
      const margin=(piece.radius+Math.hypot(MAX.l,MAX.w))*(1-Math.cos(Math.abs(piece.sweepRadians)/steps/2));
      analyticReserve=Math.max(analyticReserve,margin);
      for(let i=0;i<=steps;i++){
        const phi=i*piece.sweepRadians/steps;
        const radial={x:r0.x*Math.cos(phi)-r0.z*Math.sin(phi),z:r0.x*Math.sin(phi)+r0.z*Math.cos(phi)};
        const direction=mul(norm(ninety(radial)),Math.sign(piece.sweepRadians));
        pavement(inflatedBox(add(piece.center,radial),direction,MAX.l+margin,MAX.w+margin),{joint:joint.nodeId.slice(-1),from:movement.fromLaneId.slice(-10),to:movement.toLaneId.slice(-10),piece:piece.kind,i});
      }
    }
  }
  assert.equal(missed.length,0,JSON.stringify(missed));
  let sidewalkSamples=0; const mismatchedWalk:Array<{id:string;distance:number;err:number;p:Point}>=[];
  function walk(p:Point3,id:string){
    const heights=at(p); const err=heights.length?Math.min(...heights.map(q=>Math.abs(q.height-p.y))):Infinity;
    if(err>2e-5)mismatchedWalk.push({id,distance:p.y,err,p});
    sidewalkSamples++;
  }
  for(const leg of physical.walkLinks)for(let i=1;i<leg.points.length;i++){
    const a=leg.points[i-1],b=leg.points[i];
    for(let j=0;j<=12;j++) walk({...lerp(a,b,j/12),y:a.y+(b.y-a.y)*j/12},leg.id.slice(-85));
  }
  for(const {walk:parcelWalk} of parcels.parcels)if(parcelWalk){
    const a=parcelWalk.points[0],b=parcelWalk.points[1];
    for(let j=0;j<=12;j++)walk({...lerp(a,b,j/12),y:a.y+(b.y-a.y)*j/12},parcelWalk.id.slice(-85));
  }
  let closedSides=0, unusedCorners=0;
  const topology=district.nodes.map(node=>{
    const apron=district.junctions.find(j=>j.nodeId===node.id)!.apron;
    const degree=district.roads.filter(r=>r.start.id===node.id||r.end.id===node.id);
    const arms=degree.map(r=>norm(sub(r.start.id===node.id?r.end:r.start,node)));
    const neighborhoods=CARDINAL.map(dir=>({dir,p:add(node,mul(dir,district.descriptor.recipe.junctionHalfWidth*0.94))}));
    const absent=neighborhoods.filter(({dir})=>!arms.some(a=>Math.abs(a.x-dir.x)<1e-9&&Math.abs(a.z-dir.z)<1e-9));
    const entrances=neighborhoods.filter(({dir})=>arms.some(a=>Math.abs(a.x-dir.x)<1e-9&&Math.abs(a.z-dir.z)<1e-9));
    const missingDirections=absent.map(({dir,p})=>({dir,asphalt:at(p).some(hit=>hit.key===asphaltKey)}));
    const connected=entrances.every(({p})=>at(p).some(hit=>hit.key===asphaltKey));
    for(const corner of district.walkNodes.filter(p=>p.id.startsWith(`${node.id}/corner/`))){
      const hit=sampleOrganicDistrictSurface(physical,corner.x,corner.z);
      if(hit?.kind==='base')unusedCorners++;
    }
    if(degree.length===3){
      assert.equal(absent.length,1);
      const back=absent[0].dir;
      const closed=(p:Point)=>{const d=sub(p,node);return back.x*d.x+back.z*d.z>1e-5;};
      const tMouths=district.walkNodes.filter(p=>p.id.includes(`/mouth/${node.id}/`)&&closed(p));
      const localEdges=new Map<string,Set<string>>();
      const envelope={minX:apron.minX-3,maxX:apron.maxX+3,minZ:apron.minZ-3,maxZ:apron.maxZ+3};
      for(const link of physical.walkLinks){
        if(link.crossingId||!link.points.every(p=>closed(p)&&covers(envelope,p)))continue;
        for(const [from,to] of [[link.from,link.to],[link.to,link.from]]){
          if(!localEdges.has(from))localEdges.set(from,new Set());
          localEdges.get(from)!.add(to);
        }
      }
      assert.equal(tMouths.length,2,`Missing closed-side mouth anchors at T ${node.id.slice(-1)}`);
      assert(reachable(tMouths[0].id,localEdges).has(tMouths[1].id),`Closed-side sidewalk at T ${node.id.slice(-1)} routes across a carriageway or lacks a connected path`);
      closedSides++;
    }
    const pavement=pavedArea(rect(apron));
    const ratio=pavement/posArea(rect(apron));
    assert(connected,`Missing incident entrance on ${node.id.slice(-1)}`);
    assert(missingDirections.every(direction=>!direction.asphalt),`False road arm on ${node.id.slice(-1)} ${JSON.stringify(missingDirections)}`);
    assert(ratio<0.5,`Junction ${node.id.slice(-1)} remains effectively a square: ${ratio}`);
    return {id:node.id.slice(-1),degree:degree.length,ratio,missingDirections,connected};
  });
  const misses=mismatchedWalk.map(({id,p,err})=>({id,p,err:Number.isFinite(err)?err:null}));
  assert.equal(misses.length,0,JSON.stringify(misses.slice(0,4)));
  let queries=0;
  for(const t of [...cells.values()].flat()){
    const p=add(add(mul(t.points[0],0.21731),mul(t.points[1],0.56891)),mul(t.points[2],0.21378));
    const q=sampleOrganicDistrictSurface(physical,p.x,p.z);
    assert(q && q.isRoad===(t.key===asphaltKey) && Math.abs(q.y-triY(t,p)!)<2e-5,`Collision/nav query differs from triangle ${JSON.stringify({p,q,key:t.key})}`);
    queries++;
  }
  let seamSides=0;
  for(let i=minI;i<=maxI;i++)for(let j=minJ;j<=maxJ;j++)for(const [di,dj] of [[1,0],[0,1]]){
    const a=cells.get(`${i},${j}`),b=cells.get(`${i+di},${j+dj}`);
    if(!a||!b)continue;
    for(let d=0;d<74;d++){
      const across=(d+0.4123)*CELL/74-CELL/2;
      const p={x:i*CELL+(di?CELL/2:across),z:j*CELL+(dj?CELL/2:across)};
      for(const side of [-1,1]){
        const sample={x:p.x+di*side*3e-4,z:p.z+dj*side*3e-4};
        const hits=at(sample),q=sampleOrganicDistrictSurface(physical,sample.x,sample.z);
        assert(q&&hits.length>=1&&hits.every(v=>v.key===hits[0].key&&Math.abs(v.height-hits[0].height)<2e-5)&&
           Math.abs(q.y-hits[0].height)<2e-5&&q.isRoad===(hits[0].key===asphaltKey),`Cell seam ${JSON.stringify({sample,q,hits})}`);
        seamSides++;
      }
    }
  }
  let walls=0;
  for(const wall of physical.boundaries){
    const delta=sub(wall.end,wall.start), length=Math.hypot(delta.x,delta.z);
    if(length<0.001)continue;
    const n=mul(ninety(delta),Math.min(1e-5,length/500)/length);
    const p=lerp(wall.start,wall.end,0.4187);
    const a=add(p,n), b=sub(p,n);
    const left=sampleOrganicDistrictSurface(physical,a.x,a.z),right=sampleOrganicDistrictSurface(physical,b.x,b.z);
    const lower=wall.startY[0]+(wall.endY[0]-wall.startY[0])*0.4187;
    const upper=wall.startY[1]+(wall.endY[1]-wall.startY[1])*0.4187;
    assert(left&&right&&Math.abs(Math.min(left.y,right.y)-lower)<2e-5&&Math.abs(Math.max(left.y,right.y)-upper)<2e-5,
      `Spurious/missing collision face ${JSON.stringify({p,a,b,left,right,lower,upper,length})}`);
    walls++;
  }
  assert(unusedCorners>0,"Original square corner sidewalk still visible everywhere");
  return {seed,region,linkDirection:district.descriptor.linkDirection,closedSides,unusedCorners,walkNodes:walkEdges.size,walkLinks:physical.walkLinks.length,unchangedExternalLinks:oldExterior.length,cells:cells.size,triangles:[...cells.values()].flat().length,poses,analyticReserve,maxSweepError,sidewalkSamples,walkMismatches:misses.length,queries,seamSides,walls,topology};
}
console.log(JSON.stringify([
  audit('0'.repeat(32),{i:0,j:0}),
  audit('0123456789abcdef0123456789abcdef',{i:-2,j:1}),
  audit('fedcba9876543210fedcba9876543210',{i:-4,j:-3},{width:242,depth:168}),
  audit('0123456789abcdef0123456789abcdef',{i:0,j:-1},{width:274,depth:200}),
],null,2));
