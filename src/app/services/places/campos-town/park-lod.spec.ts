import * as T from 'three';
import { ChunkViewCull } from '../../graphics/chunk-view-cull';
import { STATIC_SHADOW } from '../../graphics/shadow-cache';
import { parkBatch, parkDetail } from './park-lod';

describe('Campos park detail', () => {
  it('keeps a stable level around the two transition distances', () => {
    expect(parkDetail(31,30,0)).toBe(0);
    expect(parkDetail(31,30,1)).toBe(1);
    expect(parkDetail(57,30,1)).toBe(1);
    expect(parkDetail(57,30,2)).toBe(2);
    expect(parkDetail(12,30,2)).toBe(0);
  });

  it('culls individual instances and keeps the same world transform across camera orbits and detail levels', () => {
    const scene = new T.Scene(), root = new T.Group(), view = new ChunkViewCull();
    const camera = new T.PerspectiveCamera(45,1,.1,300);
    const material = new T.MeshStandardMaterial();
    const levels = [new T.SphereGeometry(1),new T.IcosahedronGeometry(),new T.OctahedronGeometry()];
    const first = new T.Matrix4().makeRotationY(.73).setPosition(5,0,1);
    const second = new T.Matrix4().makeRotationY(-1.2).setPosition(85,0,1);
    const actual = new T.Matrix4();
    scene.position.set(-4800,0,48000);
    root.position.set(3840,982,-45360);
    root.userData[STATIC_SHADOW] = true;
    scene.add(root);
    parkBatch(root,'park',levels,material,[first,second],30);
    scene.updateMatrixWorld(true);
    const mesh = root.children[0] as T.InstancedMesh;
    function check(expected: T.Matrix4, x: number, z: number, level: number) {
      const target = new T.Vector3().setFromMatrixPosition(expected).add(root.position).add(scene.position);
      camera.position.copy(target).add(new T.Vector3(x,0,z));
      camera.lookAt(target);
      view.hide(scene,camera);
      expect(mesh.visible).toBeTrue();
      expect(mesh.count).toBe(1);
      expect(mesh.geometry).toBe(levels[level]);
      mesh.getMatrixAt(0,actual);
      expect(actual.elements).toEqual(expected.elements.map(Math.fround));
      view.show();
    }
    check(first,0,12,0);
    check(first,0,-46,1);
    check(first,0,86,2);
    check(second,0,19,0);
    check(first,0,12,0);
    mesh.dispose();
    material.dispose();
    levels.forEach(g => g.dispose());
  });

  it('moves only visible plants into the matching 3D batch and restores their colors on return', () => {
    const root = new T.Group(), scene = new T.Scene(), view = new ChunkViewCull();
    const camera = new T.PerspectiveCamera(45,1,.1,300);
    const material = new T.MeshStandardMaterial(), levels = [new T.IcosahedronGeometry(),new T.OctahedronGeometry()];
    root.userData[STATIC_SHADOW] = true;
    scene.add(root);
    const spots = [15,65,120].map(z => new T.Matrix4().makeTranslation(0,0,-z));
    parkBatch(root,'garden',levels,material,spots,42,[0x993322,0x317748,0x552277]);
    const [near,far] = root.children as T.InstancedMesh[];
    const color = new T.Color();
    function check(z: number, close: number, distant: number, first: number) {
      camera.position.z = z;
      view.hide(scene,camera);
      expect(near.count).toBe(close);
      expect(far.count).toBe(distant);
      near.getColorAt(0,color);
      expect(color.getHex()).toBe(first);
      view.show();
    }
    check(0,1,2,0x993322);
    check(-55,1,1,0x317748);
    check(0,1,2,0x993322);
    near.dispose();
    far.dispose();
    levels.forEach(g => g.dispose());
    material.dispose();
  });

  it('swaps distant sections without dropping adjacent beams or flickering on return', () => {
    const root = new T.Group(), scene = new T.Scene(), view = new ChunkViewCull();
    const camera = new T.PerspectiveCamera(45,1,.1,300);
    const material = new T.MeshStandardMaterial(), beam = new T.BoxGeometry();
    root.userData[STATIC_SHADOW] = true;
    scene.add(root);
    const spots = [10,11,12,11.5,90,91,90.5,92].map(z => new T.Matrix4().makeTranslation(0,0,-z));
    parkBatch(root,'walk',[beam],material,spots,80,undefined,
      {sections: [{start:1,split:3,end:4},{start:4,split:6,end:7}]});
    const mesh = root.children[0] as T.InstancedMesh;
    function positions(z: number) {
      camera.position.z = z;
      view.hide(scene,camera);
      const depths = Array.from({length:mesh.count},(_,i) => -mesh.instanceMatrix.array[i*16+14]);
      view.show();
      return depths;
    }
    expect(positions(0)).toEqual([10,11,12,90.5,92]);
    expect(positions(-30)).toEqual([90.5,92]);
    expect(positions(-42)).toEqual([90,91,92]);
    expect(positions(-30)).toEqual([90,91,92]);
    expect(positions(0)).toEqual([10,11,12,90.5,92]);
    mesh.dispose();
    material.dispose();
    beam.dispose();
  });

  it('keeps the nearest bench detailed without promoting the distant benches', () => {
    const root = new T.Group(), scene = new T.Scene(), view = new ChunkViewCull();
    const camera = new T.PerspectiveCamera(45,1,.1,300);
    const material = new T.MeshStandardMaterial();
    const levels = [new T.SphereGeometry(),new T.IcosahedronGeometry(),new T.OctahedronGeometry()];
    root.userData[STATIC_SHADOW] = true;
    scene.add(root);
    const spots = [15,95,140].map(z => new T.Matrix4().makeTranslation(0,0,-z));
    parkBatch(root,'bench',levels,material,spots,36,undefined,{splitFurniture:true});
    const [near,far] = root.children as T.InstancedMesh[];
    view.hide(scene,camera);
    expect(near.geometry).toBe(levels[0]);
    expect(near.count).toBe(1);
    expect(far.geometry).toBe(levels[2]);
    expect(far.count).toBe(2);
    view.show();
    near.dispose();
    far.dispose();
    levels.forEach(g => g.dispose());
    material.dispose();
  });
});
