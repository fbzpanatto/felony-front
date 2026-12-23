import * as THREE from 'three';
import { pavement } from '../real-road/road-mesh';
import { RAIL_OFFSET, type RoadSection } from '../real-road/real-road';
import { paintAccess, TownAccess } from './town-access';
import { townGroundMaterial } from './town-ground';
import { TOWN_TEXTURE_PAD, townTexture } from './town-surface';
import type { TownPack, TownTile } from './town-pack';

describe('Campos paving', () => {
  it('keeps the gate open when a neighboring frontage shares its lookup cell', () => {
    const tile: TownTile = { i: 0, j: 0, minX: -240, minZ: -180, roads: [], h: [] };
    const radius = 6.24;
    const section: RoadSection = {
      p: new THREE.Vector3(), tx: 0, tz: 1, meters: 0, leftCut: 0, rightCut: 0, divider: 0, radius,
      layout: { lanes: 2, travelLanes: 1, radius, divider: 0, structure: 'road' },
    };
    for (const order of [[10,0],[0,10]]) {
      const access = new TownAccess(tile, () => 0);
      for (const z of order) access.add({ x: 23, z, fx: -1, fz: 0, yaw: -Math.PI/2,
        base: 0, type: 'chale-alpino', size: 11, corners:[],interior:false });
      const surface = new THREE.Color();
      expect(access.weight(section, 1, surface)).toBe(1);
      expect(surface.b).toBeGreaterThan(.5);
    }
  });

  it('paves both shelter orientations without covering the opposite lawn', () => {
    const tile: TownTile = { i: 0, j: 0, minX: -240, minZ: -180, roads: [], h: [] };
    const pack = { campos: true, manifest: { features: [] }, clearance: (_x: number,z: number) => 18-z } as unknown as TownPack;
    for (const side of [-1,1]) {
      const mask = townTexture(pack,tile,1,undefined,true);
      const ctx = (mask.image as HTMLCanvasElement).getContext('2d')!;
      const lot = { x:0,z:0,base:0,fx:0,fz:1,yaw:0,type:'estacao-da-vila' as const,size:20,corners:[],interior:false };
      paintAccess(ctx,tile,lot,pack);
      const paving = (x: number,z: number) => ctx.getImageData(x-tile.minX+TOWN_TEXTURE_PAD,z-tile.minZ+TOWN_TEXTURE_PAD,1,1).data;
      const opposite = paving(-side*8,13);
      paintAccess(ctx,tile,lot,pack,side);
      expect(paving(side*8,13)[2]).toBe(255);
      expect(paving(side*8,13)[0]).toBeGreaterThan(188);
      expect(paving(side*8,15)[2]).toBeGreaterThan(220);
      expect(paving(-side*8,13)).toEqual(opposite);
      expect(opposite[0]).toBeLessThan(188);
      mask.dispose();
    }
  });

  it('covers the newsstand corners while retaining the grass beyond the stall', () => {
    const tile: TownTile = { i: 0, j: 0, minX: -240, minZ: -180, roads: [], h: [] };
    const pack = { campos: true, manifest: { features: [] }, clearance: (_x: number,z: number) => 18-z } as unknown as TownPack;
    const lot = { x:0,z:0,base:0,fx:0,fz:1,yaw:0,type:'edificio-comercial' as const,size:18,corners:[],interior:false };
    const mask = townTexture(pack,tile,1,undefined,true);
    const ctx = (mask.image as HTMLCanvasElement).getContext('2d')!;
    paintAccess(ctx,tile,lot,pack);
    paintAccess(ctx,tile,lot,pack,1,9.12);
    const red = (x: number,z: number) => ctx.getImageData(x-tile.minX+TOWN_TEXTURE_PAD,z-tile.minZ+TOWN_TEXTURE_PAD,1,1).data[0];
    expect(red(7,8)).toBeGreaterThan(188);
    expect(red(-7,8)).toBeLessThan(188);
    expect(red(7,11)).toBeLessThan(188);
    mask.dispose();
  });

  it('cuts both sides of the ramp at the actual gate even between road samples', () => {
    const tile: TownTile = { i: 0, j: 0, minX: -240, minZ: -180, roads: [], h: [] };
    const access = new TownAccess(tile, () => -.32);
    for (const side of [-1,1]) {
      access.add({ x: side*23, z: 0, fx: -side, fz: 0, yaw: -side*Math.PI/2,
        base: 0, type: 'chale-alpino', size: 11, corners:[],interior:false });
    }
    const radius = 6.24;
    const sections = [-3,-2,-1,0,1,2,3].map((z): RoadSection => ({
      p: new THREE.Vector3(0,0,z), tx: 0, tz: 1, meters: z, leftCut: 0, rightCut: 0, divider: 0, radius,
      layout: { lanes: 2, travelLanes: 1, radius, divider: 0, structure: 'road' },
    }));
    const mesh = pavement({ sections },[0,1,2,3,4,5],undefined,{
      access, laneWidth: () => 5.94, walkWidth: () => 1.4,
    });
    const pos = mesh.geometry.getAttribute('position');
    for (const side of [-1,1]) {
      const ends: number[] = [];
      for (let i = 0; i < pos.count; i++) {
        if (side*pos.getX(i) > radius+RAIL_OFFSET+1.401) ends.push(pos.getZ(i));
      }
      expect(Math.min(...ends)).toBeCloseTo(-1.35, 4);
      expect(Math.max(...ends)).toBeCloseTo(1.35, 4);
    }
    mesh.geometry.dispose();
  });

  it('changes the surface inside the access without adding a draw or covering the lawn', () => {
    const renderer = new THREE.WebGLRenderer();
    const error = jasmine.createSpy('shaderError');
    renderer.debug.onShaderError = error;
    const target = new THREE.WebGLRenderTarget(128,128);
    const camera = new THREE.OrthographicCamera(-12,12,12,-12,.1,50);
    camera.position.set(0,20,9);
    camera.up.set(0,0,-1);
    camera.lookAt(0,0,9);
    const scene = new THREE.Scene();
    const geometry = new THREE.PlaneGeometry(32,32).rotateX(-Math.PI/2).translate(0,0,9);
    for (const name of ['rockExposure', 'soilExposure']) {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(4),1));
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(12).fill(.18),3));
    const tile: TownTile = { i: 0, j: 0, minX: -240, minZ: -180, roads: [], h: [] };
    const pack = { campos: true, manifest: { features: [] }, clearance: (x: number,z: number) => 17-z } as unknown as TownPack;
    const mask = townTexture(pack,tile,1,undefined,true);
    const texture = (rgb: number[]) => {
      const map = new THREE.DataTexture(new Uint8Array([...rgb,255]),1,1);
      map.needsUpdate = true;
      return map;
    };
    const grass = texture([60,100,35]), paving = texture([210,160,120]), normal = texture([128,128,255]);
    const pilotGrass = new THREE.MeshStandardMaterial({map: grass});
    const placeholder = texture([40,40,40]);
    const apron = new THREE.MeshStandardMaterial({map: placeholder, normalMap: normal});
    const ground = townGroundMaterial({pilotGrass,apron},mask,tile);
    scene.add(new THREE.AmbientLight(0xffffff,2), new THREE.Mesh(geometry,ground));
    function render() {
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      expect(renderer.info.render.calls).toBe(1);
      const row = new Uint8Array(128*4);
      renderer.readRenderTargetPixels(target,0,64,128,1,row);
      return row;
    }
    try {
      const lawn = render();
      paintAccess((mask.image as HTMLCanvasElement).getContext('2d')!,tile,{
        x:0,z:0,base:0,fx:0,fz:1,yaw:0,type:'chale-alpino',size:11,corners:[],interior:false,
      },pack);
      mask.needsUpdate = true;
      const provisional = render();
      apron.map = paving;
      apron.needsUpdate = true;
      const paved = render();
      expect(paved[64*4]).toBeGreaterThan(provisional[64*4]+50);
      expect(error).not.toHaveBeenCalled();
      expect(paved[64*4]).toBeGreaterThan(lawn[64*4]+50);
      expect(paved.slice(0,16)).toEqual(lawn.slice(0,16));
      expect(paved.slice(24*4,40*4)).toEqual(lawn.slice(24*4,40*4));
      expect(paved[75*4]).toBeLessThan(paved[64*4]/2);
    } finally {
      for (const resource of [ground,pilotGrass,apron,geometry,grass,placeholder,paving,normal,mask,target,renderer]) resource.dispose();
    }
  });
});
