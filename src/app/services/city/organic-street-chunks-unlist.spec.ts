import { StreetCityChunkSource } from './organic-street-chunks';

interface UnlistState {
  cells: Map<string, unknown>;
  slices: Map<string, unknown>;
  direct: Map<string, readonly string[]>;
  owners: Map<string, readonly string[]>;
  directOwnerKeys(key: string): readonly string[];
  unlist(keys: ReadonlySet<string>): void;
}

describe('StreetCityChunkSource unlist', () => {
  it('drops the removed cells and strips them from every remaining owner list in place', () => {
    const source = Object.create(StreetCityChunkSource.prototype) as UnlistState;
    source.cells = new Map(['a', 'b', 'c', 'd'].map(key => [key, {}]));
    source.slices = new Map(['a', 'b', 'c', 'd'].map(key => [key, {}]));
    source.direct = new Map([['a', []], ['b', ['a']], ['c', ['a', 'b']], ['d', ['b']]]);
    source.owners = new Map([['a', []], ['b', ['a']], ['c', ['a', 'b', 'd']], ['d', ['b', 'c']]]);

    expect(source.directOwnerKeys('c')).toEqual(['a', 'b']);
    source.unlist(new Set(['a', 'b']));
    expect(source.directOwnerKeys('c')).toEqual([]);
    expect(source.directOwnerKeys('a')).toEqual([]);

    expect([...source.cells.keys()]).toEqual(['c', 'd']);
    expect([...source.slices.keys()]).toEqual(['c', 'd']);
    expect([...source.direct.keys()]).toEqual(['c', 'd']);
    expect([...source.owners]).toEqual([['c', ['d']], ['d', ['c']]]);
  });
});
