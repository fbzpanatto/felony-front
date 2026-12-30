import { alloy, graphite, Panels, Point, Profile, recess, Surface } from './surface';

const white = 0xffffff;

function bumper(p: Panels, end: number): void {
  const { paint, trim, floor, width, street } = p;
  const front = end > 0;
  const face = front ? 2080 : 2057;
  const back = front ? 1723 : 1585;
  const lip = street ? 15 : 32;
  const path = [
    [0,face,0,1], [460,face-12,0,1], [791,face-37,0,1],
    [width-72,face-53,.42,.91], [width-24,face-87,.8,.6],
    [width-4,face-129,1,.2], [width,face-176,1,0], [width,back,1,0],
  ];
  for (const side of [-1,1]) {
    function wrap(batch: Surface, color: number, section: Profile, underside = false): void {
      batch.loft(color, path.map(([x,z,nx,nz]) => section.map(([y,d],i) =>
        underside && (i === 0 || i === section.length-1) ? [side*x*.88,y,end*(back-8)] :
        [side*(x+nx*d),y,end*(z+nz*d)])));
    }
    wrap(paint, white, [[542,-181],[552,-33],[547,-8],[525,0],[475,0],[448,-6],
      [floor+65,-4],[floor+27,street ? -11 : 8],[floor+16,street ? -13 : 3],[floor+16,-100]]);
    wrap(trim, graphite, [[floor+20,-97],[floor+24,lip-6],[floor+15,lip],[floor,lip-3],[floor,-97]],true);
    if (street) wrap(trim, graphite, [[496,-6],[496,4],[472,4],[470,-6]]);
  }
}

// Each intake has a bevel, a shadowed throat and a recessed grille following the bumper crown.
function duct(p: Panels, side: number, end: number, low: number, high: number,
              bottom: [number,number], top: [number,number], bars: number): void {
  const { trim, paint } = p;
  const center = side === 0;
  const face = end > 0 ? 2080 : 2057;
  const at = (x: number, y: number, depth: number): Point =>
    [(side || 1)*x,y,end*(face+depth-(center ? .000025 : .000055)*x*x)];
  const rim = (inset: number, depth: number): Point[] => {
    const l = low+inset, h = high-inset;
    const a = bottom[0]+inset, b = bottom[1]-inset, c = top[1]-inset, d = top[0]+inset;
    const k = Math.min(18,(h-l)*.18);
    return [at(a+k,l,depth),at(b-k,l,depth),at(b,l+k,depth),at(c,h-k,depth),
      at(c-k,h,depth),at(d+k,h,depth),at(d,h-k,depth),at(a,l+k,depth)];
  };
  const ring = (batch: Surface, color: number, a: Point[], b: Point[]) =>
    batch.loft(color, [[...a,a[0]],[...b,b[0]]], false);
  ring(paint,white,rim(-16,-20),rim(-6,28));
  ring(trim,graphite,rim(-6,28),rim(3,30));
  ring(trim,0x151921,rim(3,30),rim(12,16));
  trim.loft(recess,[rim(12,15),rim(12,16)]);
  for (let i = 1; i <= bars; i++) {
    const t = i/(bars+1);
    const y = low+(high-low)*t;
    const left = bottom[0]*(1-t)+top[0]*t+8;
    const right = bottom[1]*(1-t)+top[1]*t-8;
    const xs = center ? [left,0,right] : [left,right];
    trim.loft(0x414958, xs.map(x =>
      [at(x,y-6,16),at(x,y,26),at(x,y+5,26),at(x,y+6,16)]));
  }
}

function nose(p: Panels): void {
  const { trim, street } = p;
  if (street) duct(p,0,1,225,363,[-439,439],[-483,483],3);
  else duct(p,0,1,183,425,[-368,368],[-466,466],4);
  for (const s of [-1,1]) {
    if (street) {
      trim.disc(recess,[s*663,366,2049],82,26);
      trim.disc(alloy,[s*663,366,2075],63,6);
      trim.disc(0xe9f4ff,[s*663,366,2081],53,6);
    } else {
      duct(p,s,1,228,428,[487,781],[576,811],2);
      trim.across(0xd4faff,s*550,s*759,[[251,2075],[251,2095],[264,2095],[264,2075]]);
    }
  }
}

function tail(p: Panels): void {
  const { trim, street, floor } = p;
  const count = 2;
  const top = street ? 277 : 364;
  duct(p,0,-1,floor+13,top,[-795,795],[-(street ? 702 : 591),street ? 702 : 591],0);
  for (let i = -count; i <= count; i++) {
    const x = i*192;
    trim.across(graphite,x-7,x+7,[[floor-8,-1880],[floor+5,-2122],[top-29,-2087],[top-25,-2015]]);
  }
  for (const s of [-1,1]) {
    trim.across(recess,s*612,s*798,[[448,-2012],[449,-2058],[482,-2058],[482,-2012]]);
    trim.across(0xbc1e30,s*625,s*785,[[455,-2057],[455,-2061],[475,-2061],[475,-2057]]);
    if (street && s === 1) continue;
    const x = s*613;
    const y = floor+(street ? 60 : 90);
    trim.disc(graphite,[x,y,-2010],street ? 53 : 65,-90);
    trim.disc(alloy,[x,y,-2100],street ? 47 : 56,-28);
    trim.disc(recess,[x,y,-2128],street ? 39 : 47,-2);
    p.exhaust.tips.push([x/1000,y/1000,-2.13,street ? .047 : .056]);
  }
}

export function fascias(p: Panels): void {
  bumper(p,1);
  bumper(p,-1);
  nose(p);
  tail(p);
}
