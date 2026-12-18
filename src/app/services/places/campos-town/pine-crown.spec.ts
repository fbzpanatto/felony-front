import * as T from 'three';
import { shapePine } from './pine-crown';

describe('SP-123 pine crown', () => {
  it('bends foliage consistently across UV seams while preserving the trunk and topology', () => {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute([
      .02,.2,0, .2,.5,0, 0,.5,.2, .2,.5,0, 0,1,0
    ], 3));
    geometry.setAttribute('normal', new T.Float32BufferAttribute([
      1,0,0, 0,1,0, 0,1,0, 0,1,0, 0,1,0
    ], 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute([0,0, 1,0, 1,1, 0,1, .5,.5],2));
    geometry.setIndex([0,1,2,2,3,4]);
    const original = geometry.clone();
    shapePine(geometry);
    const read = (key: string, i: number, source = geometry) =>
      new T.Vector3().fromBufferAttribute(source.getAttribute(key),i);
    expect(geometry.index!.array).toEqual(original.index!.array);
    expect(geometry.getAttribute('uv').array).toEqual(original.getAttribute('uv').array);
    expect(read('position',0)).toEqual(read('position',0,original));
    expect(read('position',4)).toEqual(read('position',4,original));
    expect(read('position',1)).not.toEqual(read('position',1,original));
    expect(read('position',1)).toEqual(read('position',3));
    expect(read('color',1)).toEqual(read('color',3));
    expect(read('color',0)).toEqual(new T.Vector3(1,1,1));
    expect(read('normal',1).length()).toBeCloseTo(1,5);
    expect(geometry.boundingSphere!.containsPoint(read('position',1))).toBeTrue();
  });
});
