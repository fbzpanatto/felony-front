import { mountainPlaces } from '../places/real-road/road-places';
import { dressPlace, placeUniforms, serraPlace } from './serra-place';

describe('serra place', () => {
  afterEach(() => dressPlace('campos'));

  it('paints one mountain at a time and gives the approved look back to Campos', () => {
    dressPlace('rastro');
    const forest = placeUniforms.placeHills.value;
    expect(serraPlace()).toBe('rastro');
    expect(placeUniforms.placeWeight.value).toBe(1);
    expect(placeUniforms.placeConcrete.value).toBe(1);
    dressPlace('haruna');
    expect(placeUniforms.placeHills.value).not.toBe(forest);
    expect(placeUniforms.placeConcrete.value).toBe(0);
    dressPlace('campos');
    expect(placeUniforms.placeWeight.value).toBe(0);
    expect(placeUniforms.placeRail.value.toArray()).toEqual([1, 1, 1]);
  });

  it('plants araucaria on the rim of Rastro only, and never in Japan', () => {
    const share = (label: string, y: number) => {
      const kinds: number[] = [];
      const plants = { treeAt: (kind: number) => { kinds.push(kind); } };
      const plant = mountainPlaces[label]!.trees(plants as never, { x: 0, y: 0, z: 0 });
      for (let i = 0; i < 400; i++) plant(undefined as never, i * 7, y, i * 11, 1, 6, 7, 0, (i % 20) / 20, undefined);
      return kinds.filter(kind => kind === 0).length / kinds.length;
    };
    expect(share('SC-390', 0)).toBeGreaterThan(.1);
    expect(share('SC-390', -400)).toBe(0);
    expect(share('Rota 33', 0)).toBe(0);
  });
});
