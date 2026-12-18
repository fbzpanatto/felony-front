import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { shapeBroadleaf } from './broadleaf-crown';

describe('Campos broadleaf crown', () => {
  it('varies the foliage without separating UV seams or moving the trunk', () => {
    const mesh = new BufferGeometry();
    mesh.setAttribute('position', new Float32BufferAttribute([
      .02,.35,0, .3,.75,.1, .3,.75,.1, .15,.82,.1
    ],3));
    mesh.setAttribute('normal', new Float32BufferAttribute([
      0,1,0, 0,1,0, 1,0,0, 0,0,1
    ],3));
    const position = mesh.getAttribute('position');
    const point = (i: number) => new Vector3().fromBufferAttribute(position,i);
    const trunk = point(0), leaf = point(1);
    shapeBroadleaf(mesh);
    expect(point(0)).toEqual(trunk);
    expect(point(1)).not.toEqual(leaf);
    expect(point(1)).toEqual(point(2));
    expect(mesh.getAttribute('color').getY(0)).toBe(1);
    expect(new Vector3().fromBufferAttribute(mesh.getAttribute('normal'),1).length()).toBeCloseTo(1,5);
  });
});
