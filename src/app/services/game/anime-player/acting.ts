import * as T from 'three';
import { grid, tiles } from './mesh';

export function expressionShapes(geometry: T.BufferGeometry, officer=false): void {
  const uv=geometry.getAttribute('uv'), position=geometry.getAttribute('position');
  const shapes=['blink','gaze','focus',...officer?[]:['breeze']].map(name=>{
    const shape=new T.Float32BufferAttribute(new Float32Array(position.count*3),3);
    shape.name=name;
    return shape;
  });
  const [blink,gaze,focus,breeze]=shapes;
  for(let i=0;i<uv.count;i++) {
    const x=uv.getX(i)*grid, y=uv.getY(i)*grid;
    const tile=tiles[Math.floor(x)+grid*Math.floor(y)];
    const u=(x%1-.005)/.99, v=(y%1-.005)/.99;
    if(tile==='hair' && breeze) {
      const tip=v*v, side=position.getX(i);
      breeze.setXYZ(i,.0024*tip,tip*(.002+side*.032),-.003*tip);
    }
    if(tile!=='face') continue;
    const side=Math.abs(u-.495);
    const eye=T.MathUtils.smoothstep(side,.03,.116)*(1-T.MathUtils.smoothstep(side,.43,.477));
    if(v>.439 && v<.57) {
      blink.setY(i,(v<.48?-.00065:.0005)*eye);
      gaze.setX(i,.003*eye);
    }
    if(v>.31 && v<.439) focus.setY(i,(side-.35)*.005*eye);
    if(!officer && v>.67 && v<.83) {
      focus.setY(i,-.005*T.MathUtils.smoothstep(side,.02,.22)*(1-T.MathUtils.smoothstep(side,.23,.37)));
    }
  }
  geometry.morphTargetsRelative=true;
  const morph=geometry.morphAttributes;
  morph.position=[...shapes,...(morph.position??[])];
  if(morph.normal) {
    const still=new T.Float32BufferAttribute(new Float32Array(position.count*3),3);
    morph.normal=[...shapes.map(()=>still),...morph.normal];
  }
  geometry.computeBoundingSphere();
}

export function acting(rig: T.Object3D, actors: T.SkinnedMesh[], offset=0) {
  const joint=(name:string)=>rig.getObjectByName('mixamorig'+name)!;
  const spine=joint('Spine'), chest=joint('Spine2'), head=joint('Head');
  const grip: {bone:T.Object3D; axis:T.Vector3; amount:number}[]=[];
  for(const side of ['Left','Right']) {
    for(const digit of ['Index','Middle','Ring','Pinky']) {
      for(const k of ['1','2','3']) {
        const bone=joint(side+'Hand'+digit+k);
        const axis=new T.Vector3(0,0,side==='Left'?-1:1).applyQuaternion(bone.getWorldQuaternion(new T.Quaternion()).invert());
        grip.push({bone,axis,amount:k==='2'?.42:.18});
      }
    }
  }
  const bones=[spine,chest,head,...grip.map(item=>item.bone)];
  const rest=bones.map(b=>b.quaternion.clone());
  let applied=false;
  let breathing=offset, balance=offset, breeze=offset, blinkTime=offset, look=0;
  let interval=2.45+offset*.5;
  const q=new T.Quaternion();
  function reset() {
    if(!applied) return;
    for(let i=0;i<bones.length;i++) bones[i].quaternion.copy(rest[i]);
    applied=false;
  }
  function advance(dt:number,moving:number,sprinting:number,breath=0,action=false) {
    for(let i=0;i<bones.length;i++) rest[i].copy(bones[i].quaternion);
    applied=true;
    breathing=(breathing+dt*2.2)%(2*Math.PI);
    balance=(balance+dt*.82)%(2*Math.PI);
    breeze=(breeze+dt*(3.5+9*sprinting))%(2*Math.PI);
    blinkTime+=dt;
    if(blinkTime>interval+.16) {
      blinkTime=0;
      interval=3.15+.88*Math.sin(balance);
    }
    const lid=T.MathUtils.smoothstep(blinkTime,interval,interval+.062)*
      (1-T.MathUtils.smoothstep(blinkTime,interval+.08,interval+.16));
    const idle=action?0:1-moving;
    const weight=Math.sin(balance)*idle;
    const air=breath ? breath*200 : Math.sin(breathing)*idle;
    look=T.MathUtils.damp(look,Math.abs(weight)>.78?Math.sign(weight)*idle:0,11,dt);
    const effort=action?1:Math.min(1,.45*moving+.55*sprinting);
    for(const actor of actors) {
      const shapes=actor.morphTargetInfluences!;
      shapes[0]=lid;
      shapes[1]=look*(1-lid);
      shapes[2]=effort*(1-lid);
      const hair=actor.morphTargetDictionary?.['breeze'];
      if(hair!==undefined) shapes[hair]=Math.sin(breeze)*(.24+.74*moving);
    }
    if(action) return;
    spine.rotateZ(weight*.029);
    chest.rotateX(-air*.017);
    chest.rotateZ(-weight*.018);
    head.rotateX(.016*air);
    head.rotateY(look*.085);
    if(sprinting>0) {
      for(const digit of grip) {
        digit.bone.quaternion.multiply(q.setFromAxisAngle(digit.axis,digit.amount*sprinting));
      }
    }
  }
  return {reset,advance};
}
