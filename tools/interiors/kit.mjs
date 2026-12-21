import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { writeFile } from 'node:fs/promises';

const scene = new T.Scene();
const paint = new T.MeshStandardMaterial({ vertexColors:true, roughness:.92 });
const parts = [];

function piece(geo, color, x,y,z, roll=0, pitch=0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  g.rotateX(pitch).rotateZ(roll).translate(x,y,z);
  const tint = new T.Color(color);
  const n = g.attributes.position.count;
  const colors = new Uint8Array(n*3);
  for(let i=0;i<n;i++) {
    const light = .84 + .16*Math.max(0,g.attributes.normal.getY(i));
    tint.clone().multiplyScalar(255*light).toArray(colors,i*3);
  }
  g.setAttribute('color',new T.BufferAttribute(colors,3,true));
  parts.push(g);
}

export function box(color,x,y,z,w,h,d,r=0,roll=0,pitch=0) {
  piece(r ? new RoundedBoxGeometry(w,h,d,1,r) : new T.BoxGeometry(w,h,d),color,x,y,z,roll,pitch);
}
export function pot(color,x,y,z,top,bottom,h,roll=0,pitch=0) {
  piece(new T.CylinderGeometry(top,bottom,h,12),color,x,y,z,roll,pitch);
}
export function module(name,draw) {
  draw();
  const mesh = new T.Mesh(mergeGeometries(parts), paint);
  mesh.name = name;
  scene.add(mesh);
  parts.length = 0;
}
export async function save() {
  globalThis.FileReader = class {
    async readAsArrayBuffer(blob) {
      this.result = await blob.arrayBuffer();
      this.onloadend();
    }
  };
  const data = await new GLTFExporter().parseAsync(scene,{binary:true});
  await writeFile(new URL('../../public/assets/interiors/serra.glb',import.meta.url),new Uint8Array(data));
}
