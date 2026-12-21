import { Vector3 } from 'three';
import type { Figure } from '../../src/app/services/game/anime-player/mesh';

const head='Head', white=0xffffff;
type Cut=[volume:number, height:number, part:number, fringe:number, length:number, wave:number, tie:number];
const cuts:Record<string,Cut>={
  Rui:   [ 5, 9,-12, 6,  0,3,0],
  Lia:   [ 9, 9, 26,13, 83,2,0],
  Bento: [ 3, 0,  0, 0,  0,1,0],
  Joana: [18,15,-11, 4, 19,8,43],
  Ivo:   [ 5,12, 21,14,  3,2,0],
  Nina:  [10, 7,  0,16, 58,1,0],
  Caio:  [ 7,19,-18, 1,  0,3,0],
  Yara:  [ 4, 4, 12, 1, 12,2,70],
  Davi:  [ 6, 0,  3, 0,  1,1,0],
  Marta: [14,15,-22, 6, 40,7,0],
  Leo:   [12,17, 10,12,  7,7,0],
  Clara: [14,12, 12, 9,136,4,0],
};

function tied(f:Figure,amount:number,police:boolean):void {
  const long=amount>45;
  const r=amount?long?26:amount:9;
  const anchor=!amount?946:police?924:long?976:1003;
  const z=amount?police?-86:long?-80:-63:-55;
  f.surface(police?'nape':'hair',police?5:6,3,(i,j)=>{
    const u=i/(police?5:6),a=u*Math.PI*2;
    const w=[.005,1,.94,.005][j]*r;
    const y=long?[r,5,-43,police?-91:-118][j]:r*[1,.61,-.33,-1][j];
    const x=long?[0,0,16,29][j]:amount && !police?-13:0;
    const back=long?[9,0,-21,-40][j]:0;
    const point=new Vector3(x+Math.sin(a)*w,anchor+y,z+back+Math.cos(a)*w);
    const normal=new Vector3(Math.sin(a),[1,.6,-.3,-1][j],Math.cos(a)).normalize();
    return {point,normal,u,v:j/3*(police?.45:1)};
  });
}

export function cap(f:Figure,name:string):void {
  const locks=name==='Reis'?30:name==='Lima'?70:0;
  f.lathe([[1005,0,-10,1,2,head],[1003,0,-7,49,65,head],
    [984,0,-6,63,79,head],[964,0,-7,57,72,head],[952,0,-7,55,71,head]],9,'hair');
  f.lathe([[959,0,55,50,23,head],[952,0,64,56,39,head],[947,0,64,54,37,head]],8,'collar');
  for(const s of [-1,1]) {
    const length=locks?locks+(s<0?17:-14):0;
    f.lathe([[955,42*s,16,9,14,head],[939,50*s,24,locks?13:6,locks?15:9,head,.22],
      [922-length,(locks?42:51)*s,locks?34:14,2,3,head,.48]],4,'nape',white,s<0);
  }
  tied(f,name==='Reis'?32:name==='Lima'?60:0,true);
}

function innerHair(f:Figure,name:string):void {
  const bob=name==='Nina',long=name==='Clara';
  const lower=long?798:bob?851:834;
  const width=long?75:bob?65:58;
  f.surface('hair',6,3,(i,j)=>{
    const side=(i-3)/3, edge=side*side;
    const wave=long?Math.sin(i*2.45+j)*5:0;
    const x=side*[47,57,width,width*.93][j]+wave;
    const z=[-16,-34,-54,-66][j]+edge*[18,42,65,72][j];
    const y=[936,897,lower+25,lower+(i%2?5:-5)][j]+(bob?0:side*9);
    return {point:new Vector3(x,y,z),normal:new Vector3(-side,-1.2,.54).normalize(),u:i/6,v:.6+j*.13};
  });
}

export function hair(f:Figure,name:string):void {
  const [volume,height,part,fringe,length,wave,tie]=cuts[name];
  const crop=name==='Bento'||name==='Davi';
  const bob=name==='Nina';
  const long=name==='Clara';
  f.surface('hair',14,5,(i,j)=>{
    const a=(i/14-.25)*2*Math.PI;
    const front=Math.cos(a),side=Math.sin(a);
    const ripple=Math.sin(a*5+part);
    const skirt=Math.min(1,Math.max(0,(.78-front)*3));
    const flare=length>22?skirt*Math.max(0,j-3)*(bob?.115:long?.145:.107):0;
    const radius=([.002,.72,1,1.03,.99,.79][j]+flare)*(1+wave*.014*ripple);
    const back=length*skirt*((j-3)/2)**2;
    const tips=name==='Leo' && j===1?i%2*12:0;
    const y=[1002+height,990+height,965+height*.6,941,917,895][j]+tips
      +(j>2?(j-2)*(9+15*front+6*Math.abs(side))+wave*ripple*1.7-back:j?part*.22*side:0)
      +(crop&&j>1?Math.max(front,0)*14:0)+(long&&j>3?8*Math.sin(7*a+j):0);
    const x=side*radius*(52+volume)+part*[.5,.25,.04,0,0,0][j]+(long&&j>=4?side*4:0);
    const z=front*radius*(73+volume)-12-length*.09*flare;
    return {point:new Vector3(x,y,z),normal:new Vector3(side,[1,.8,.32,0,-.1,-.5][j],front).normalize(),u:i/14,v:j/5};
  });
  for(const s of [-1,0,1]) {
    const lock=s!==0 && (length>=12 || tie);
    const end=lock?913-Math.min(115,length)+s*part*.51:960-fringe*(s?1:1.5);
    const z=lock?34:(s?32:40)+fringe;
    const sweep=name==='Caio'||name==='Rui'||name==='Ivo';
    const root=part*.7+s*19;
    const lift=crop?-22:sweep?5:0;
    const tipX=lock?s*(long?53:bob?45:42+volume*.7):s*36-part*.85;
    const tipY=crop?944:bob?(s?851:949):name==='Caio'?974+s*6:long&&s===1?end+30:end;
    f.lathe([[985+height+lift,root,29,9,12,head],
      [lock?935:972+height*.6+lift,lock?s*(48+volume*.42):s*28+part*.5,crop?18:z,lock?17:19+fringe*.33,lock?20:14,head],
      [tipY,tipX,crop?19:z+(lock?11:6),lock&&bob?5:long?6:2,lock&&bob?7:3,head]],5,'hair',white,s<0);
  }
  if (bob || long || name==='Lia') innerHair(f,name);
  else tied(f,tie,false);
}
