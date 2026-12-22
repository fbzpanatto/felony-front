const fs = require('node:fs');
const path = require('node:path');
const T = require('three');
const root = path.resolve(__dirname,'../../public/assets/characters');
const code = require('esbuild').buildSync({
  stdin: { contents: "export * from './supporting-mesh'; export * from './cast-motion'; export * from './cast-cheer'; export * from '../../src/app/services/game/anime-player/stance';",resolveDir:__dirname },
  bundle:true,write:false,platform:'node',external:['three'],
}).outputFiles[0].text;
const kit = {};
new Function('module','require',code)(kit,require);
const {supportingMesh,relaxedStance,batonPitch,civilians,patrol,waitingPose,swingWeight} = kit.exports;
const diff=(a,b,scale=1)=>a.map((v,i)=>(v-b[i])/scale);
const read = name => fs.readFileSync(path.join(root,name));
const rigData = JSON.parse(read('urban-man-rig.gltf'));
const rigBytes = Buffer.from(rigData.buffers[0].uri.split(',')[1],'base64');
function source(name) {
  const file = read(name+'.glb'), size = file.readUInt32LE(12);
  return [JSON.parse(file.subarray(20,20+size)),file.subarray(size+28)];
}
const width = {SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
function values(doc,bin,id) {
  const a=doc.accessors[id], v=doc.bufferViews[a.bufferView];
  if (a.componentType!==5126 || v.byteStride) throw Error('Expected packed float animation');
  return new Float32Array(bin.buffer,bin.byteOffset+(v.byteOffset||0)+(a.byteOffset||0),a.count*width[a.type]);
}

function writer(name,doc,initial=Buffer.alloc(0)) {
  const blocks = [initial];
  let offset = initial.length;
  function add(array,type,range=false) {
    if (!array.every(Number.isFinite)) throw Error(name+' invalid '+type);
    const bytes = Buffer.from(array.buffer,array.byteOffset,array.byteLength);
    const bufferView = doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length})-1;
    const pad=(4-bytes.length%4)%4;
    blocks.push(bytes,Buffer.alloc(pad)); offset+=bytes.length+pad;
    const entry={bufferView,type,count:array.length/width[type],componentType:array instanceof Uint16Array?5123:5126};
    if (type==='SCALAR' && range) {
      entry.min=[Math.min(...array)];entry.max=[Math.max(...array)];
    } else if(range) {
      const box=new T.Box3().setFromArray(array);
      entry.min=box.min.toArray();entry.max=box.max.toArray();
    }
    return doc.accessors.push(entry)-1;
  }
  function primitive(geometry,skin=false) {
    const attr = geometry.attributes;
    if(geometry.index.count>4500) throw Error(name+' over budget: '+geometry.index.count/3);
    const attributes = {POSITION:add(attr.position.array,'VEC3',true),NORMAL:add(attr.normal.array,'VEC3'),TEXCOORD_0:add(attr.uv.array,'VEC2')};
    if (skin) {
      attributes.JOINTS_0=add(attr.skinIndex.array,'VEC4');
      attributes.WEIGHTS_0=add(attr.skinWeight.array,'VEC4');
    }
    return {attributes,indices:add(geometry.index.array,'SCALAR')};
  }
  function save() {
    doc.buffers=[{byteLength:offset}];
    const json=Buffer.from(JSON.stringify(doc)), jsonSize=Math.ceil(json.length/4)*4;
    const h=Buffer.alloc(20+jsonSize+8,32);
    h.write('glTF');h.writeUInt32LE(2,4);h.writeUInt32LE(h.length+offset,8);
    h.writeUInt32LE(jsonSize,12);h.write('JSON',16);json.copy(h,20);
    h.writeUInt32LE(offset,20+jsonSize);h.write('BIN\0',24+jsonSize);
    fs.writeFileSync(path.join(root,name+'.glb'),Buffer.concat([h,...blocks]));
  }
  return {add,primitive,save};
}

function skeleton(doc) {
  const rig = new T.Group();
  const bones = doc.nodes.map(n=>{
    const b=new T.Bone();
    b.name=T.PropertyBinding.sanitizeNodeName(n.name||'');
    if(n.translation)b.position.fromArray(n.translation);
    if(n.rotation)b.quaternion.fromArray(n.rotation);
    if(n.scale)b.scale.fromArray(n.scale);
    return b;
  });
  doc.nodes.forEach((n,i)=>n.children?.forEach(child=>bones[i].add(bones[child])));
  doc.scenes[0].nodes.forEach(i=>rig.add(bones[i]));
  rig.updateMatrixWorld(true);
  return {rig,bones};
}

function officer() {
  const [old,bin]=source('police-officer');
  const doc=structuredClone(rigData), file=writer('anime-officer',doc,rigBytes);
  const {rig,bones}=skeleton(doc), original=skeleton(old);
  const mesh=supportingMesh(rig,true);
  const joints=mesh.skeleton.bones.map(b=>bones.indexOf(b));
  const bind=new Float32Array(mesh.skeleton.boneInverses.flatMap(m=>m.toArray()));
  doc.skins=[{joints,inverseBindMatrices:file.add(bind,'MAT4')}];
  const primitive=file.primitive(mesh.geometry,true);
  const base=mesh.geometry.attributes;
  primitive.targets=patrol.slice(1).map((_,i)=>{
    const shape=supportingMesh(skeleton(rigData).rig,true,i+1).geometry.attributes;
    return {
      POSITION:file.add(diff(shape.position.array,base.position.array),'VEC3',true),
      NORMAL:file.add(diff(shape.normal.array,base.normal.array),'VEC3'),
    };
  });
  doc.meshes=[{primitives:[primitive],extras:{targetNames:patrol.slice(1).map(p=>p.name)}}];
  doc.scenes[0].nodes.push(doc.nodes.push({mesh:0,skin:0,name:'Patrol'})-1);
  const strike=old.animations.find(a=>a.name==='baton-strike');
  const input=file.add(values(old,bin,strike.samplers[0].input),'SCALAR',true);
  const animation={name:strike.name,channels:[],samplers:[]};
  const tracks=new Map();
  const world=b=>b.getWorldQuaternion(new T.Quaternion());
  const turn=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),-Math.PI/2);
  for(const channel of strike.channels) {
    const src=original.bones[channel.target.node], dest=rig.getObjectByName(src.name);
    const frame=world(dest.parent).invert().multiply(turn).multiply(world(src.parent));
    const end=src.quaternion.clone().invert().multiply(frame.clone().invert()).multiply(dest.quaternion);
    const keys=values(old,bin,strike.samplers[channel.sampler].output).slice();
    for(let i=0;i<keys.length;i+=4) {
      new T.Quaternion().fromArray(keys,i).premultiply(frame).multiply(end).normalize().toArray(keys,i);
    }
    tracks.set(dest,keys);
  }
  const wrist=rig.getObjectByName('mixamorigRightHand');
  const axis=new T.Vector3(0,-Math.sin(batonPitch),Math.cos(batonPitch)).applyQuaternion(world(wrist).invert());
  for(const [key,x,y,z] of [[2,.3,.55,-.8],[3,.4,.8,-.44],[4,.18,.29,.94],[5,.58,-.41,.7]]) {
    for(const [bone,keys] of tracks) bone.quaternion.fromArray(keys,key*4);
    const parent=world(wrist.parent);
    const to=new T.Vector3(x,y,z).normalize().applyQuaternion(parent.invert());
    const q=new T.Quaternion().setFromUnitVectors(axis.clone().applyQuaternion(wrist.quaternion),to);
    q.multiply(wrist.quaternion).normalize().toArray(tracks.get(wrist),key*4);
  }
  for(const [dest,keys] of tracks) {
    const sampler=animation.samplers.push({input,output:file.add(keys,'VEC4')})-1;
    animation.channels.push({sampler,target:{node:bones.indexOf(dest),path:'rotation'}});
  }
  doc.animations.push(animation);
  file.save();
}

function passengers(rally = false) {
  const [old,bin]=source('capivari-passengers');
  const original=old.meshes[0].extras.targetNames;
  const motion=original.indexOf('rest0');
  const identity=civilians.length-1;
  const targetNames=[...civilians.slice(1).map(person=>person.name),...original.slice(motion)];
  const stance=targetNames.length;
  targetNames.push(...civilians.map(person=>'wait_'+person.name),'armSwing');
  if (rally) targetNames.splice(identity,targetNames.length,...Object.keys(kit.exports.cheers));
  const nodes=civilians.map(({name,height},i)=>({
    mesh:0,name,scale:[height,height,height],translation:[(i-identity/2)*1.1,0,0],
    weights:targetNames.map((_,j)=>Number(j===i-1)),
  }));
  nodes.push({name:'Threshold'});
  const doc={nodes,asset:old.asset,scene:0,scenes:[{nodes:nodes.map((_,i)=>i)}],bufferViews:[],accessors:[],animations:[]};
  const file=writer(rally?'anime-cheers':'anime-passengers',doc);
  const {rig,bones}=skeleton(rigData);
  const mesh=supportingMesh(rig,false);
  const walk=rigData.animations.find(a=>a.name==='walk');
  const curves=walk.channels.map(c=>{
    const sampler=walk.samplers[c.sampler];
    const key={translation:'position',rotation:'quaternion',scale:'scale'}[c.target.path];
    const Curve=key==='quaternion'?T.QuaternionLinearInterpolant:T.LinearInterpolant;
    const field=bones[c.target.node][key];
    const curve=new Curve(values(rigData,rigBytes,sampler.input),values(rigData,rigBytes,sampler.output),key==='quaternion'?4:3);
    return time=>field.fromArray(curve.evaluate(time));
  });
  relaxedStance(rig);
  function sample(subject) {
    subject.parent.updateMatrixWorld(true);
    const attr=subject.geometry.attributes, p=new T.Vector3(), n=new T.Vector3();
    const position=attr.position.array.slice(),normal=attr.normal.array.slice();
    const skin=subject.skeleton;
    const rotation=skin.bones.map((b,i)=>new T.Matrix3().setFromMatrix4(new T.Matrix4().multiplyMatrices(b.matrixWorld,skin.boneInverses[i])));
    for(let i=0;i<attr.position.count;i++) {
      subject.getVertexPosition(i,p).toArray(position,i*3);
      n.set(0,0,0);
      for(let j=0;j<2;j++) {
        const index=attr.skinIndex.getComponent(i,j);
        n.addScaledVector(p.fromBufferAttribute(attr.normal,i).applyMatrix3(rotation[index]),attr.skinWeight.getComponent(i,j));
      }
      n.normalize().toArray(normal,i*3);
    }
    return {position,normal};
  }
  const base=sample(mesh), box=new T.Box3().setFromArray(base.position);
  const height=box.max.y-box.min.y, geo=mesh.geometry.clone();
  geo.attributes.position.array.set(base.position.map((v,i)=>(v-(i%3===1?box.min.y:0))/height));
  geo.attributes.normal.array.set(base.normal);
  const prim=file.primitive(geo);
  const spine=rig.getObjectByName('mixamorigSpine'), head=rig.getObjectByName('mixamorigHead');
  const neutral=spine.quaternion.clone(), look=head.quaternion.clone();
  const actor=supportingMesh(skeleton(rigData).rig,false);
  relaxedStance(actor.parent);
  function delta(frame,reference,scale=1) {
    return {POSITION:file.add(diff(frame.position,reference.position,height*scale),'VEC3',true),
      NORMAL:file.add(diff(frame.normal,reference.normal,scale),'VEC3')};
  }
  function stride(time) {
    curves.forEach(set=>set(time));
    return sample(mesh);
  }
  function swing() {
    const front=stride(6/24),back=stride(20/24);
    const joints=mesh.geometry.attributes.skinIndex;
    for (let v=0;v<joints.count;v++) {
      const name=mesh.skeleton.bones[joints.getX(v)].name;
      if(/(Arm|Hand)/.test(name)) continue;
      for(const field of ['position','normal']) for(let k=v*3;k<v*3+3;k++) front[field][k]=back[field][k];
    }
    return delta(front,back,2);
  }
  prim.targets=targetNames.map((name,i)=>{
    if(rally && i>=identity) {
      const figure=skeleton(rigData).rig, fan=supportingMesh(figure,false);
      relaxedStance(figure);
      kit.exports.cheerPose(figure,name);
      return delta(sample(fan),base);
    }
    if(name==='armSwing') return swing();
    if(i>=stance) {
      const other=skeleton(rigData).rig, variant=supportingMesh(other,false,i-stance);
      relaxedStance(other);
      const rest=sample(variant);
      const bounds=new T.Box3().setFromArray(rest.position);
      waitingPose(other,civilians[i-stance].name);
      const posed=sample(variant);
      return {POSITION:file.add(diff(posed.position,rest.position,bounds.max.y-bounds.min.y),'VEC3',true),
        NORMAL:file.add(diff(posed.normal,rest.normal),'VEC3')};
    }
    let frame;
    if(i<identity) {
      const other=skeleton(rigData).rig, variant=supportingMesh(other,false,i+1);
      relaxedStance(other);
      frame=sample(variant);
      const bounds=new T.Box3().setFromArray(frame.position);
      const factor=height/(bounds.max.y-bounds.min.y);
      frame.position=frame.position.map((v,j)=>j%3===1?(v-bounds.min.y)*factor+box.min.y:v*factor);
    } else {
      if (name.startsWith('rest')) {
        const phase=(i-identity)*Math.PI/3;
        const trunk=actor.parent.getObjectByName(spine.name);
        trunk.quaternion.copy(neutral);trunk.rotateZ(.035*Math.sin(phase));trunk.rotateX(.016*Math.cos(phase));
        const face=actor.parent.getObjectByName(head.name);
        face.quaternion.copy(look);face.rotateY(.18*Math.sin(phase));face.rotateX(.045*Math.sin(phase*2));
        frame=sample(actor);
      } else {
        const t=name==='stair'?.25:Number(name.slice(6))/24;
        curves.forEach(set=>set(t));
        if(name==='stair') {
          rig.getObjectByName('mixamorigLeftUpLeg').rotateX(-.48);
          rig.getObjectByName('mixamorigLeftLeg').rotateX(.59);
        }
        frame=sample(mesh);
      }
    }
    return delta(frame,base);
  });
  doc.meshes=[{primitives:[prim],extras:{targetNames}}];
  if (rally) {
    const hand=mesh.skeleton.bones.findIndex(b=>b.name==='mixamorigLeftHand');
    const grip=mesh.geometry.attributes.skinIndex.array.findIndex((bone,i)=>i%4===0 && bone===hand)/4;
    if(hand<0 || grip<0) throw Error('Missing left palm');
    doc.nodes=[{mesh:0,name:'Cheer',extras:{grip}}];
    doc.scenes[0].nodes=[0];
    delete doc.animations;
    return file.save();
  }
  const ids=new Map();
  function copy(i,input=false) {
    if(!ids.has(i)) ids.set(i,file.add(values(old,bin,i),old.accessors[i].type,input));
    return ids.get(i);
  }
  doc.animations=old.animations.map(clip=>{
    const channels=[],samplers=[];
    for(const [index,person] of nodes.entries()) {
      const threshold=index===civilians.length;
      const source=threshold?old.nodes.length-1:Math.floor(index/2);
      const track=clip.channels.find(channel=>channel.target.node===source);
      if (!track) continue;
      const sampler=clip.samplers[track.sampler];
      const input=copy(sampler.input,true);
      let output;
      if (threshold) output=copy(sampler.output);
      else {
        const frames=values(old,bin,sampler.output);
        const weights=Float32Array.from({length:frames.length/original.length*targetNames.length},(_,i)=>{
          const slot=i%targetNames.length;
          if (slot<identity) return person.weights[slot];
          const frame=Math.floor(i/targetNames.length);
          if(slot<stance) return frames[frame*original.length+motion+slot-identity];
          if(clip.name==='wait' && slot===stance+index) return 1;
          if(clip.name==='board' && slot===targetNames.length-1) return swingWeight(person.name,(frame-3)/14);
          return 0;
        });
        output=file.add(weights,'SCALAR');
      }
      channels.push({sampler:samplers.length,target:{node:index,path:track.target.path}});
      samplers.push({...sampler,input,output});
    }
    return {name:clip.name,channels,samplers};
  });
  file.save();
}

if (!process.argv.includes('--cheers')) {
  officer();
  passengers();
}
passengers(true);
