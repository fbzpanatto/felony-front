import * as THREE from 'three';
import { Pt, SIDES } from '../types';
import { PartBin, mergeAll, addBox, addChamfer, conformPatch, orientLoft, profileTopAt, roundCorners } from '../kit';
import { C } from '../passenger/materials';
import { addRing, addCentre, lensStrips, overlayOf, patchSide, rounded } from '../passenger/patch';
import { bumperSurface } from '../passenger/bumper';
import { capFaceMap, topMap, SurfaceMap } from '../passenger/groove';
import { Dims } from './dims';
import { FRONT_BUMPER, REAR_BUMPER, bodyProfile, capFrame, frontCap, rearCap } from './body';
import { HEAD, GRILLE, AIR, DUCT, TAIL, REAR_DUCT, PLATE, mirror, solid, pocket, projector } from './fascia';

const DRL: Pt[] = [[0.729,0.46],[0.744,0.46],[0.768,0.85],[0.750,0.85]];
const TURN = rounded(0.687,0.714,0.813,0.849,0.006);
const TAIL_SEGMENTS: Pt[][] = [
  [[0.844,0.713],[0.882,0.76],[0.895,0.853],[0.871,0.853]],
  rounded(0.725,0.88,0.833,0.857,0.008),
  [[0.701,0.594],[0.723,0.62],[0.750,0.84],[0.724,0.85]],
];
const REVERSE = rounded(0.749,0.771,0.708,0.805,0.006);
const REAR_TURN = rounded(0.788,0.811,0.75,0.817,0.006);

function bars(bin: PartBin,map: SurfaceMap,outline: readonly Pt[],at: number[],axis: 0|1=0): void {
  for(const p of lensStrips(outline,axis,at,0.012,0.014)) solid(bin,map,p,-0.035,-0.008,C.skirtStrip);
}

export function addNose(trim: PartBin,d: Dims): void {
  const frame=capFrame(d), cap=frontCap(d), map=capFaceMap(frame,cap);
  const bumper=bumperSurface(frame,cap,FRONT_BUMPER), bm=capFaceMap(bumper.frame,bumper.cap);
  pocket(trim,map,GRILLE,0.075);
  bars(trim,map,GRILLE,[-0.32,-0.24,-0.16,-0.08,0,0.08,0.16,0.24,0.32],1);
  bars(trim,map,GRILLE,[0.647,0.685]);
  pocket(trim,bm,AIR,0.095);
  bars(trim,bm,AIR,[-0.36,-0.28,-0.20,-0.12,-0.04,0.04,0.12,0.20,0.28,0.36],1);
  bars(trim,bm,AIR,[0.31,0.37,0.43,0.49]);
  for(const side of SIDES) {
    pocket(trim,map,mirror(HEAD,side),0.065);
    solid(trim,map,mirror(DRL,side),-0.012,0.008,C.drl);
    solid(trim,map,mirror(TURN,side),-0.016,0.004,C.amber);
    for(const x of [0.51,0.61,0.71]) projector(trim,map,0.696,x*side,0.026);
    pocket(trim,bm,mirror(DUCT,side),0.10);
    bars(trim,bm,mirror(DUCT,side),[0.40,0.47,0.54]);
    projector(trim,bm,0.348,side*0.72,0.026);
  }
  solid(trim,bm,rounded(0.195,0.25,-0.88,0.88,0.015),0.001,0.018,C.skirt);
  solid(trim,bm,rounded(0.201,0.213,-0.85,0.85,0.004),0.018,0.025,C.tailRed);
}

export function addTail(trim: PartBin,d: Dims): void {
  const frame=capFrame(d), cap=rearCap(d), map=capFaceMap(frame,cap);
  const bumper=bumperSurface(frame,cap,REAR_BUMPER), bm=capFaceMap(bumper.frame,bumper.cap);
  for(const side of SIDES) {
    pocket(trim,map,mirror(TAIL,side),0.065);
    for(const shape of TAIL_SEGMENTS) {
      solid(trim,map,mirror(shape,side),-0.026,0.003,C.tailRed);
      for(const rib of lensStrips(shape,1,[0.63,0.67,0.71,0.75,0.79,0.83,0.85],0.003,0.004)) solid(trim,map,mirror(rib,side),0.003,0.007,C.tailRed);
    }
    solid(trim,map,mirror(REVERSE,side),-0.02,0.003,C.lens);
    solid(trim,map,mirror(REAR_TURN,side),-0.02,0.003,C.amber);
    pocket(trim,bm,mirror(REAR_DUCT,side),0.09);
    bars(trim,bm,mirror(REAR_DUCT,side),[0.38,0.43,0.48]);
    solid(trim,bm,mirror(rounded(0.555,0.574,0.65,0.84,0.006),side),0.003,0.012,C.tailRed);
  }
  pocket(trim,bm,PLATE,0.045);
  solid(trim,bm,rounded(0.38,0.49,-0.25,0.25,0.008),-0.025,-0.016,C.plate);
  solid(trim,map,rounded(0.80,0.832,-0.15,0.15,0.01),0.002,0.016,C.handle);
  solid(trim,bm,rounded(0.185,0.30,-0.83,0.83,0.025),0.002,0.017,C.skirt);
  for(const x of [-0.16,0,0.16]) {
    trim.add(new THREE.CylinderGeometry(0.05,0.05,0.18,32,1,true).rotateX(Math.PI/2).translate(x,0.215,-d.half+0.11),C.chrome);
    trim.add(new THREE.TorusGeometry(0.05,0.008,8,32).translate(x,0.215,-d.half+0.02),C.trimRing);
    trim.add(new THREE.CircleGeometry(0.043,32).rotateY(Math.PI).translate(x,0.215,-d.half+0.12),C.arch);
  }
}

export function headOverlay(d: Dims): THREE.BufferGeometry {
  return overlayOf(capFrame(d),frontCap(d),DRL,0.012);
}
export function tailOverlay(d: Dims): THREE.BufferGeometry {
  return mergeAll(TAIL_SEGMENTS.map(p=>overlayOf(capFrame(d),rearCap(d),p,0.010,16,12)));
}
export function reverseOverlay(d: Dims): THREE.BufferGeometry {
  return overlayOf(capFrame(d),rearCap(d),REVERSE,0.009);
}
export function blinkerGeometry(d: Dims,side: number): THREE.BufferGeometry {
  return mergeAll([patchSide(capFrame(d),frontCap(d),TURN,0.010,side),patchSide(capFrame(d),rearCap(d),REAR_TURN,0.009,side)]);
}

export function addAero(body: PartBin, trim: PartBin, d: Dims): void {
  const hood = topMap(z => profileTopAt(bodyProfile(d),z));
  const vent = roundCorners([[1.12,-0.30],[1.42,-0.25],[1.42,0.25],[1.12,0.30]],0.025,4);
  addRing(body,hood,vent,{ lift:0.004,rise:0.032,width:0.025,color:C.paint,wallColor:C.arch });
  trim.add(orientLoft(conformPatch(vent,(z,x)=>hood.at(z,x,0.008),10,12),[0,5,0],1),C.grille);
  for (const z of [1.18,1.25,1.32]) addBox(trim,C.skirtStrip,[0,profileTopAt(bodyProfile(d),z)+0.018,z],[0.45,0.015,0.018]);
  for (const side of SIDES) {
    addChamfer(body,C.paint,[side*0.67,1.13,-1.84],[0.075,0.40,0.24],0.025);
    addChamfer(trim,C.skirt,[side*0.83,1.32,-1.92],[0.045,0.16,0.29],0.015);
  }
  addChamfer(body,C.paint,[0,1.30,-1.91],[1.69,0.065,0.29],0.025);
  addChamfer(trim,C.skirt,[0,1.267,-1.91],[1.55,0.022,0.24],0.008);
  for (const x of [-0.65,-0.40,0.40,0.65]) addChamfer(trim,C.skirt,[x,0.19,-1.99],[0.025,0.13,0.29],0.008);
}
