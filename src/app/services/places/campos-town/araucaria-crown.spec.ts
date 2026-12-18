import * as T from 'three';
import { shapeAraucaria } from './araucaria-crown';

describe('Campos araucaria', () => {
  it('keeps the trunk, underside and crown span while shaping the upper foliage', () => {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute([
      .02,.74,0, .25,.75,0, .28,.8,.15, 0,.59,.2, .25,.75,0, .1,1,.1
    ], 3));
    geometry.setAttribute('normal', new T.Float32BufferAttribute([
      0,1,0, 0,1,0, 0,-1,0, 0,1,0, 0,1,0, 0,1,0
    ], 3));
    geometry.setIndex([0,1,2,3,4,5]);
    const source = geometry.clone();
    shapeAraucaria(geometry);
    const point = (i: number, mesh = geometry) =>
      new T.Vector3().fromBufferAttribute(mesh.getAttribute('position'),i);
    expect(geometry.index!.array).toEqual(source.index!.array);
    for (const i of [0,2,3,5]) expect(point(i)).toEqual(point(i,source));
    for (let i=0; i<6; i++) {
      expect(point(i).x).toBe(point(i,source).x);
      expect(point(i).z).toBe(point(i,source).z);
    }
    expect(point(1).y).not.toBe(point(1,source).y);
    expect(point(1)).toEqual(point(4));
    expect(geometry.getAttribute('color').getY(2)).toBe(1);
    expect(new T.Vector3().fromBufferAttribute(geometry.getAttribute('normal'),1).length()).toBeCloseTo(1,5);
  });
});
