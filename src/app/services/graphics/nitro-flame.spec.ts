import { Group } from 'three';
import { NitroFlame } from './nitro-flame';

describe('Nitro exhaust', () => {
  it('renders a new jet even when a frame outlasts its hold and releases it after boost', () => {
    const anchor = new Group();
    const flame = new NitroFlame();
    for (const dt of [.25,.1,1/60]) {
      flame.fire(anchor,0,.45,-2);
      flame.update(dt);
      expect(anchor.children.length).toBe(1);
      expect(anchor.children[0].visible).toBeTrue();
    }
    flame.update(.25);
    flame.update(.25);
    expect(anchor.children.length).toBe(0);
  });
});
