import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCurvedCorridor, sampleCorridorAt, projectCorridorPoint, sampleCorridorLane } from '../../../src/app/models/curved-corridor';
import { buildCorridorReservation } from '../../../src/app/models/corridor-reservation';
import { CONFIG } from '../../../src/app/models/constants';
import { ROAD_PROFILES } from '../../../src/app/models/road-profile';
import { CROSSWALK, STOP_BAR } from '../../../src/app/services/graphics/signal-lamp-geometry';
import { Lot } from '../../../src/app/services/city/lot';
import { MAX_OVERHANG } from '../../../src/app/services/city/shophouse';
const observed=JSON.parse(readFileSync(process.argv[2], 'utf8'));
const road=buildCurvedCorridor();
const result={lots:0, routePoints:0, sedanPoints:0, partitionChecks:0, outsideChecks:0, fitCounts:[], minLaneClearance:Infinity, maxAreaDelta:0, minWalkSideClearance:Infinity, minForegroundGap:Infinity};
const eps=1e-9;
type Side=-1|1;
function atZ(side: Side, offset:number, z:number, start=0, end=road.length){
  for(let i=0;i<48;i++){
    const mid=(start+end)/2;
    if (sampleCorridorAt(road,mid,side*offset)!.z<z) start=mid;
    else end=mid;
  }
  return sampleCorridorAt(road,(start+end)/2,side*offset)!;
}
assert.equal(ROAD_PROFILES[road.profileId].access,'frontage');
for(const margin of [0,2,84]){
 const reservation=buildCorridorReservation({crosswalk:CROSSWALK,stopBar:STOP_BAR,frontageMargin:margin});
 const sampleResult=margin===0?observed.primary:observed.changed;
 for(const {side,frontage} of reservation.sidewalks){
  let goodWorkshop=0;
  for(let ord=0;ord<8;ord++){
   const t=(x:number)=>frontage.from+(frontage.to-frontage.from)*x/8;
   const lo=t(ord),hi=t(ord+1);
   const roadOffset=side*road.reservationHalfWidth;
   const bounds=[sampleCorridorAt(road,lo,roadOffset)!,sampleCorridorAt(road,hi,roadOffset)!];
   const crossSamples=road.stations.filter(p=>lo<p.station&&p.station<hi).map(p=>sampleCorridorAt(road,p.station,roadOffset)!);
   const xs=[...bounds,...crossSamples].map(p=>side*p.x);
   const a=Math.max(...xs), b=Math.min(...xs)+24;
   const z0=bounds[0].z,z1=bounds[1].z;
   const lot=new Lot(side*(a+b)/2,(z0+z1)/2,b-a,z1-z0,[-side,0],6.4,false,false);
   lot.street=true;lot.streetTop=6.4;
   const fit=lot.buildable();
   goodWorkshop+=+(fit.sx>=12+2*MAX_OVERHANG&&fit.sz>=16+2*MAX_OVERHANG);
   for(let step=0;step<=20;step++){
      const x=side*sampleCorridorAt(road,lo+(hi-lo)*step/20,roadOffset)!.x;
      assert(x<=a+eps&&b<=x+24+eps);
      result.outsideChecks++;
   }
   if(margin===84)continue;
   assert(fit.sx>=10+2*MAX_OVERHANG&&fit.sz>=12+2*MAX_OVERHANG);
   const xmin=Math.min(side*a,side*b),xmax=Math.max(side*a,side*b);
   for(const [gx,gz] of [[0,0],[17,-23],[-51,41]]){
    const slices:number[]=[];
    for(let x=-5;x<=5;x++)for(let z=10;z<=18;z++){
      const nx=gx+CONFIG.CHUNK*x,nz=gz+CONFIG.CHUNK*z,h=CONFIG.CHUNK/2;
      const width=Math.min(xmax,nx+h)-Math.max(xmin,nx-h), length=Math.min(z1,nz+h)-Math.max(z0,nz-h);
      if(width>eps&&length>eps)slices.push(width*length);
    }
    assert(slices.length);
    const area=(xmax-xmin)*(z1-z0);
    for(const version of [slices,slices.slice().reverse()]){
      const diff=Math.abs(version.reduce((x,y)=>x+y,0)-area);
      result.maxAreaDelta=Math.max(result.maxAreaDelta,diff);
      assert(diff<1e-8);
      result.partitionChecks++;
    }
   }
   result.lots++;
  }
  result.fitCounts.push({margin,side,goodWorkshop});
  if(margin===84){assert.equal(goodWorkshop,0);continue;}
  const workshop=sampleResult.witnesses[side===-1?0:1];
  const {start,end,width,height}=workshop.walk;
  assert(height===road.sidewalk.height);
  const box=workshop.envelope.bounds;
  const foreground=side<0?-box.maxX:box.minX;
  result.minForegroundGap=Math.min(result.minForegroundGap,foreground-side*end.x);
  assert(foreground-side*end.x>0);
  for(let iz=0;iz<=32;iz++){
    const z=start.z+width*(iz/32-0.5);
    const x=atZ(side,road.sidewalk.offset,z).x;
    for(let ix=0;ix<=48;ix++){
      const qx=x+(end.x-x)*ix/48;
      if(Math.abs(qx)<=40) {
       // Verified against the sealed physical patch: outside paved reservation, top surface is at same sidewalk level.
       const closest=projectCorridorPoint(road,{x:qx,z});
       if(closest){assert.equal(closest.y,height);result.minWalkSideClearance=Math.min(result.minWalkSideClearance,side*closest.offset-road.carriagewayWidth/2);}
      }
      assert(qx<box.minX-eps||qx>box.maxX+eps||z<box.minZ-eps||z>box.maxZ+eps);
      result.routePoints++;
    }
  }
  const anchor=workshop.vehicleAnchor;
  const lane=road.lanes.find(l=>l.id===anchor.laneId)!;
  assert(lane.direction===side&&Math.abs(lane.offset)>road.carriagewayWidth/4&&anchor.direction===side);
  const sample=sampleCorridorLane(road,lane.id,anchor.station)!;
  const {len,wid}=CONFIG.VEHICLES.sedan;
  for(let il=0;il<=40;il++)for(let iw=0;iw<=20;iw++){
    const along=len*(il/40-0.5),across=wid*(iw/20-0.5);
    const probe=projectCorridorPoint(road,{x:sample.x+along*sample.tangent.x+across*sample.tangent.z,z:sample.z+along*sample.tangent.z-across*sample.tangent.x})!;
    assert.equal(probe.y,0);
    const clearance=lane.width/2-Math.abs(probe.offset-lane.offset);
    assert(clearance>2);
    result.minLaneClearance=Math.min(result.minLaneClearance,clearance);
    result.sedanPoints++;
  }
 }
}
console.log(JSON.stringify(result,null,2));
