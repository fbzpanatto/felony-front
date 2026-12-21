import * as T from 'three';
import type { BayProps } from './props';
import { mural, shutter, surface } from './finishes';

const dark = 0x111925, steel = 0x97aabe, red = 0xc02939, brass = 0xf5a534;
const slate = 0x344458, ice = 0xd8f6ff;

function cabinet(group: T.Group, props: BayProps, x: number) {
  const b = props.block.bind(props,group);
  b(dark,x,.65,-4.16,1.65,1.04,.74);
  b(red,x,.65,-4.13,1.61,1,.75);
  b(dark,x,1.2,-4.13,1.76,.115,.84);
  b(steel,x,1.255,-4.13,1.77,.025,.85);
  for (const side of [-1,1]) {
    props.drum(group,dark,x+side*.62,.11,-3.91,.11,.09).rotation.x = Math.PI/2;
    b(dark,x+side*.79,.64,-3.74,.04,1,.03);
  }
  for (let i=0;i<5;i++) {
    b(dark,x,.25+i*.19,-3.749,1.46,.029,.018);
    b(steel,x,.286+i*.19,-3.73,1.31,.026,.036);
    b(ice,x-.55,.2+i*.19,-3.736,.16,.037,.02);
  }
}

function tools(group: T.Group, props: BayProps, x: number) {
  const b = props.block.bind(props,group);
  b(dark,x,1.96,-4.59,1.8,1.3,.13);
  b(slate,x,1.98,-4.5,1.66,1.13,.06);
  for (let i=0;i<8;i++) {
    const u = x-.69+i*.195;
    const y = 2.03+i*.021;
    b(steel,u,y,-4.418,.045,.73-i*.042,.047);
    b(i%2 ? red : brass,u,y-.235+i*.014,-4.398,.085,.26,.084);
    if (i<4) {
      b(steel,u,2.38,-4.414,.138,.07,.065);
      for (const side of [-1,1]) b(steel,u+side*.055,2.425,-4.41,.038,.09,.065);
    }
  }
  b(ice,x,2.61,-4.39,1.77,.055,.13,true);
  for (let i=0;i<3;i++) {
    const u = x+.32+i*.18;
    props.drum(group,i===1 ? red : steel,u,1.41,-4.09,.073,.29);
    props.drum(group,dark,u,1.585,-4.09,.056,.062);
  }
  b(red,x-.42,1.405,-4.14,.64,.26,.34);
  b(dark,x-.42,1.54,-4.14,.31,.048,.06);
}

function tires(group: T.Group, props: BayProps, x:number) {
  const b = props.block.bind(props,group);
  const wheel = (tint:number, y:number, z:number, radius:number, depth:number) => {
    props.drum(group,tint,x,y,z,radius,depth).rotation.x = Math.PI/2;
  };
  for (const side of [-1,1]) b(slate,x+side*.65,1.27,-4.21,.065,2.54,.44);
  for (let i=0;i<2;i++) {
    const y = .67+i*1.22;
    b(red,x,y-.55,-4.19,1.4,.11,.62);
    wheel(dark,y,-4.18,.51,.36);
    wheel(steel,y,-3.99,.35,.045);
    wheel(dark,y,-3.958,.308,.026);
    for (let j=0;j<3;j++) b(i ? brass : steel,x,y,-3.93,.065,.62,.04).rotation.z = j*Math.PI/3;
    wheel(steel,y,-3.9,.1,.07);
    wheel(dark,y,-3.85,.057,.045);
  }
}

export function wallFixtures(group: T.Group, props: BayProps, index:number) {
  const b = props.block.bind(props,group);
  b(0x233044,0,3,-4.91,9.8,6,.17);
  b(0x101825,0,.66,-4.8,9.6,1.32,.06);
  b(red,0,1.33,-4.76,9.6,.21,.05);
  b(brass,0,1.51,-4.76,9.6,.055,.05);
  for (const x of [-4.48,-2.19,2.19,4.48]) {
    b(dark,x,2.65,-4.62,.24,5.3,.36);
    b(slate,x,2.65,-4.42,.15,5.3,.052);
    b(ice,x,2.54,-4.38,.056,2.62,.04,true);
    for (let j=0;j<4;j++) b(brass,x,.21+j*.25,-4.37,.206,.106,.025).rotation.z = -.39;
  }
  if (index === 1) {
    surface(group,'mural',4.2,2,mural,192).position.set(0,1.92,-4.65);
    b(dark,0,.64,-4.33,4.1,1.28,.72);
    b(0xc17744,0,1.29,-4.3,4.19,.095,.86);
    for(let i=0;i<4;i++) {
      const x = -1.5+i;
      b(slate,x,.68,-3.944,.96,1.07,.04);
      b(steel,x,1.08,-3.9,.41,.038,.06);
      for (let j=0;j<3;j++) b(dark,x,.32+j*.063,-3.917,.57,.025,.02);
    }
    for(const side of [-1,1]) {
      b(0xd64836,side*1.6,1.515,-4.25,.59,.35,.38);
      b(dark,side*1.6,1.71,-4.25,.28,.067,.09);
    }
    b(ice,0,2.96,-4.4,4.18,.079,.17,true);
  } else {
    surface(group,'door',4,4,shutter,160).position.set(0,1.86,-4.68);
    b(dark,0,.07,-4.58,4.13,.14,.19);
    for (const x of [-1.92,1.92]) b(steel,x,2,-4.605,.054,4,.04);
    b(ice,0,4.07,-4.44,4.2,.08,.1,true);
  }
  const side = index===2 ? -1 : 1;
  cabinet(group,props,side*3.11);
  tools(group,props,side*3.11);
  tires(group,props,-side*3.04);
}
