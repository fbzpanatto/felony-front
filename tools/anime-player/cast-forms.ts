import { MathUtils, type BufferGeometry } from 'three';
import { grid, tiles } from '../../src/app/services/game/anime-player/mesh';

export interface Build {
  neck:number; shoulder:number; chest:number; waist:number; depth:number; hip:number;
  arm:number; leg:number; hem:number;
}

function build(neck:number,shoulder:number,chest:number,waist:number,depth:number,hip:number,
  arm:number,leg:number,hem:number):Build {
  return {neck,shoulder,chest,waist,depth,hip,arm,leg,hem};
}

export const builds: Record<string,Build> = {
  Rui:   build(31,134,138,106, 94,119,1.14,1.05,520),
  Lia:   build(22,100,105, 82, 83,112, .80, .94,551),
  Bento: build(36,138,147,158,127,152,1.19,1.24,493),
  Joana: build(27,117,130,107,103,149,1.06,1.25,521),
  Ivo:   build(25,106,107, 94, 71,104, .81, .82,503),
  Nina:  build(23, 99,112,100, 90,129, .88,1.07,508),
  Caio:  build(32,142,149,117,102,124,1.23,1.12,531),
  Yara:  build(24,112,112, 85, 82,116, .96, .95,542),
  Davi:  build(32,126,133,134,111,131,1.04,1.08,550),
  Marta: build(26,115,132,125,116,151,1.10,1.25,514),
  Leo:   build(25,109,115,102, 79,112, .87, .87,530),
  Clara: build(23,104,112, 90, 88,132, .84,1.04,534),
  Rocha: build(34,138,146,128,105,132,1.19,1.15,513),
  Reis:  build(24,111,116, 91, 92,128, .94,1.01,515),
  Costa: build(29,126,125,101, 88,116,1.01, .96,513),
  Lima:  build(26,111,123,104,101,143,1.01,1.16,510),
};

type Face = [temple:number, cheek:number, jaw:number, length:number, bridge:number, chin:number];
const faces:Record<string,Face> = {
  Rui:   [1.00,1.02,1.07, 2,  1, 2],
  Lia:   [ .96, .97, .82,-3, -3,-3],
  Bento: [1.05,1.13,1.24,-3,  4, 3],
  Joana: [1.01,1.05, .95,-6, -1,-2],
  Ivo:   [ .93, .92, .89, 8,  4, 1],
  Nina:  [1.02,1.06, .86,-9, -4,-3],
  Caio:  [1.01,1.02,1.27, 5, -2, 4],
  Yara:  [ .97,1.01, .91, 5,  1, 0],
  Davi:  [1.04,1.08,1.14, 2,  5, 1],
  Marta: [1.04,1.10,1.04,-3,  1, 0],
  Leo:   [ .99, .96, .90,-5, -2,-3],
  Clara: [ .97,1.00, .88,-1, -2,-2],
  Rocha: [1.03,1.04,1.23, 3,  4, 3],
  Reis:  [ .99,1.02, .88,-2, -2,-2],
  Costa: [ .98,1.00,1.06, 5,  2, 2],
  Lima:  [1.02,1.07, .98,-5, -3,-1],
};

export function sculpt(geometry:BufferGeometry,name:string):void {
  const {position,normal,uv}=geometry.attributes;
  const [temple,cheek,jaw,length,bridge,chin]=faces[name];
  const smooth=MathUtils.smoothstep;
  const scale=['Joana','Nina','Leo','Lima','Rocha','Caio','Marta'].includes(name)?1.085:1.055;
  const boot=['Lia','Ivo','Nina','Clara','Reis','Yara'].includes(name)?.88:1;
  for(let i=0;i<position.count;i++) {
    const tile=tiles[Math.floor(uv.getX(i)*grid)+grid*Math.floor(uv.getY(i)*grid)];
    if(tile==='sneaker') {
      const x=position.getX(i),center=.095*Math.sign(x);
      position.setX(i,center+(x-center)*boot);
      position.setZ(i,position.getZ(i)*boot);
    }
    if(tile==='face'||tile==='hair'||tile==='nape'||tile==='ear'||tile==='collar') {
      position.setXYZ(i,position.getX(i)*scale,.872+(position.getY(i)-.872)*scale,position.getZ(i)*scale);
    }
    if(tile!=='face' && tile!=='nape' && tile!=='ear') continue;
    const x=position.getX(i)*1000, y=((position.getY(i)*1000-872)/scale+14)/.93+857, z=position.getZ(i)*1000;
    const lower=1-smooth(y,860,915);
    const width=MathUtils.lerp(MathUtils.lerp(cheek,temple,smooth(y,912,957)),jaw,1-smooth(y,873,908));
    const nose=Math.exp(-((x/9)**2+((y-905)/12)**2));
    const depth=smooth(z,18,43)*(nose*bridge+chin*lower);
    position.setXYZ(i,x*width/1000,position.getY(i)-length*lower/1000,(z+depth)/1000);
    normal.setXYZ(i,normal.getX(i)/width,normal.getY(i)/(1+length*lower/62),normal.getZ(i));
  }
  geometry.normalizeNormals();
}
