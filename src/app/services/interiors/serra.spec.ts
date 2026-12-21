import { CONFIG } from '../../models/constants';
import { free, walk, walkIndoors } from './floor-plan';
import { nearSerraDoor, serra } from './serra';
import { CAMPOS_HOME } from '../places/campos-town/town-services';

describe('Campos starter home', () => {
  it('walks at the outdoor walking pace even with Shift and diagonal input', () => {
    const inputs: Record<string,boolean>[] = [{ KeyW:true }, { KeyD:true, ShiftLeft:true }, { ArrowUp:true, ArrowRight:true, ShiftRight:true }];
    for (const keys of inputs) {
      const pos = { x:serra.entryX, z:3.15 };
      const speed = walkIndoors(serra,pos,.25,keys);
      expect(speed).toBeCloseTo(CONFIG.FOOT_SPEED,6);
      expect(speed).toBeLessThanOrEqual(CONFIG.FOOT_SPEED);
      expect(Math.hypot(pos.x-serra.entryX,pos.z-3.15)).toBeCloseTo(CONFIG.FOOT_SPEED*.25,6);
    }
  });

  it('stops the walking animation when idle or blocked', () => {
    const pos = { x:serra.entryX, z:3.73 };
    expect(walkIndoors(serra,pos,.1,{ ShiftLeft:true })).toBe(0);
    expect(walkIndoors(serra,pos,.1,{ KeyS:true })).toBe(0);
  });

  it('keeps the garage and adjacent facade outside the front door interaction', () => {
    expect(nearSerraDoor(CAMPOS_HOME.x,CAMPOS_HOME.y,CAMPOS_HOME.z)).toBeFalse();
    expect(nearSerraDoor(6069.98,979.65,-47712.45)).toBeTrue();
    expect(nearSerraDoor(6069.98,979.65,-47715)).toBeFalse();
    expect(nearSerraDoor(6069.98,940,-47712.45)).toBeFalse();
  });

  it('blocks furniture and walls even across a long frame', () => {
    const pos = {x:serra.entryX,z:3.15};
    walk(serra,pos,-9,0);
    expect(pos.x).toBeGreaterThan(0);
    walk(serra,pos,0,8);
    expect(pos.z).toBeLessThan(4);
  });

  it('connects the entrance to every furnished room', () => {
    const queue = [[9,31]];
    const seen = new Set<string>();
    for (const [x,z] of queue) {
      const key = x+','+z;
      if (seen.has(key) || !free(serra,x/10,z/10)) continue;
      seen.add(key);
      queue.push([x+1,z],[x-1,z],[x,z+1],[x,z-1]);
    }
    for (const key of ['-43,0','-7,-12','10,-15','32,8','-14,8']) {
      expect(seen.has(key)).withContext(key).toBeTrue();
    }
  });
});
