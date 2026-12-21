import { type Point } from '../gol-kits/surface';
import { sides, white } from './coachwork';
import type { Shell } from './shell';

function lip(p: Shell): void {
  const stations = [-736,-678,-560,-350,0,350,560,678,736];
  p.paint.loft(white,stations.map(x => {
    const u = Math.abs(x)/736;
    const z = -2436+143*u*u+47*u**8;
    const y = 1154-18*u*u-46*u**6;
    const depth = 1-.5*u**4;
    return [[x,1033,z+202*depth],[x,1057,z+188*depth],[x,y-13,z-43*depth],
      [x,y,z-77*depth],[x,y-2,z-100*depth],[x,y-24,z-97*depth],
      [x,1057-20*u**6,z-9*depth],[x,1022,z+32*depth]];
  }));
}

export function muscleSpoiler(p: Shell): void {
  if (p.street) return lip(p);
  const {paint} = p;
  const half = 809;
  const height = 1219;
  const stations = [-1,-.98,-.92,-.8,-.64,-.37,0,.37,.64,.8,.92,.98,1];
  paint.loft(white,stations.map(u => {
    const x = u*half;
    const y = height-29*u*u-54*u**6;
    const z = -2442+126*u*u+41*u**8;
    const chord = 245*(1-.2*u*u-.24*u**10);
    const thickness = 57*(1-.44*u**10);
    return [[1,-.14],[.92,.12],[.72,.27],[.21,.49],[0,.77],[0,.41],
      [.24,-.19],[.74,-.73],[.94,-.55]].map(([d,h]): Point => [x,y+h*thickness,z+d*chord]);
  }));
  for (const s of sides) {
    const mount = (x: number, y: number, z: number, width: number, depth: number): Point[] =>
      [[-.29,0],[.29,0],[.5,.15],[.46,.8],[.21,1],[-.21,1],[-.46,.8],[-.5,.15]]
        .map(([a,b])=>[s*(x+width*a),y,z+depth*b]);
    paint.loft(white,[mount(610,1031,-2277,161,276),mount(622,1095,-2286,116,211),
      mount(647,1144,-2291,81,145),mount(659,1175,-2295,109,124)]);
  }
}
