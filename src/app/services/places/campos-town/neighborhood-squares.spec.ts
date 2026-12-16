import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import { furniture, furniturePlan } from './furniture-plan';
import { squareAt, squareEntrance, squarePoint } from './neighborhood-squares';
import { paintSquare } from './town-access';
import type { TownPack, TownTile } from './town-pack';
import { TOWN_TEXTURE_PAD } from './town-surface';

describe('Campos neighborhood squares', () => {
  for (const [i,j] of [[4,-4],[10,-12],[4,-7],[-3,-6],[3,-5],[5,0]]) {
    it('connects the paved furniture to the sidewalk in '+[i,j], () => {
      const tile: TownTile = {i,j,minX:i*W-W/2,minZ:j*D-D/2,h:[],roads:[]};
      const square = squareAt(tile)!;
      const canvas = document.createElement('canvas');
      canvas.width = W+2*TOWN_TEXTURE_PAD;
      canvas.height = D+2*TOWN_TEXTURE_PAD;
      const ctx = canvas.getContext('2d')!;
      paintSquare(ctx,tile);
      const paved = (x: number,z: number) => {
        const pixel = ctx.getImageData(x-tile.minX+TOWN_TEXTURE_PAD,z-tile.minZ+TOWN_TEXTURE_PAD,1,1).data;
        return pixel[0] >= 188 && pixel[2] > 220;
      };
      const center = squarePoint(square.site,0,0);
      const sites = furniturePlan({} as TownPack,tile,[]).filter(p => Math.hypot(p.x-center.x,p.z-center.z)<8);
      expect(sites.length).toBe(square.fixtures.length);
      for (const {item,x,z,yaw} of sites) {
        const [,w,d] = furniture[item];
        for (const a of [-w,w]) for (const b of [-d,d]) {
          expect(paved(x+a*Math.cos(yaw)+b*Math.sin(yaw),z-a*Math.sin(yaw)+b*Math.cos(yaw))).withContext(item).toBeTrue();
        }
      }
      for (let v=0;v<=14;v++) {
        const {x,z} = squarePoint(square.site,0,v);
        expect(paved(x,z)).toBeTrue();
      }
      const gate = squarePoint(square.site,0,15);
      expect(squareEntrance(gate.x,gate.z)).toBeGreaterThan(0);
      const lawn = squarePoint(square.site,6,12);
      expect(paved(lawn.x,lawn.z)).toBeFalse();
      expect(squareEntrance(lawn.x,lawn.z)).toBeLessThan(0);
    });
  }
});
