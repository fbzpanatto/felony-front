import { pixelCoat } from '../../graphics/pixel-coat';
import '../../challenges/mountain/campos-fixture';
import { TrafficHeadlights } from '../../vehicles/traffic-headlights';
import { Vehicle } from '../../../models/vehicle';
import { beamPose, beamShape, beamPower, bodyShape, receiveHeadlights } from './town-headlights';
import { PlayerReflections } from '../../graphics/player-reflections';
import { buildSky } from '../../graphics/base-resources';
import * as THREE from 'three';
import { pavement, pavementTones } from '../real-road/road-mesh';
import { EDGE_INSET, LANE_WIDTH, RAIL_OFFSET, type RoadSection } from '../real-road/real-road';
import { townAsphalt } from './town-asphalt';
import { drain } from '../../city/street-pacer';
import { loadTown } from './town-loader';
import { townRoad } from './town-road';
import { TownBarriers } from './town-walls';

describe('Campos pavement transition', () => {
  it('keeps wheel wear off junction caps and overlapping returns but on open lanes', async () => {
    const world = await loadTown();
    for (const [i,j] of [[9,-10],[6,-13]]) {
      const tile = world.pack.tile(i,j)!;
      const road = drain(townRoad(world.pack,tile,new TownBarriers(),world.route!.sections[1]));
      const returns = road.spans.filter(k => road.laneWidth(road.sections[k]) > 0 &&
        (road.skipEdge(road.sections[k],1) || road.skipEdge(road.sections[k],-1)));
      expect(returns.length).toBeGreaterThan(0);
      expect(returns.every(k => !road.sections[k].trackWeight && !road.sections[k+1].trackWeight)).toBeTrue();
      expect([...road.caps.values()].every(s => s.trackWeight === 0)).toBeTrue();
      expect(road.sections.some(s => s.trackWeight === 1)).toBeTrue();
    }
  });

  it('matches the highway at the portal, textures the town and keeps a single draw', () => {
    const radius = LANE_WIDTH + EDGE_INSET;
    const section = (z: number): RoadSection => ({
      p: new THREE.Vector3(0,0,z), tx: 0, tz: 1, leftCut: 0, rightCut: 0, meters: z, divider: 0, radius,
      layout: { lanes: 2, travelLanes: 1, radius, divider: 0, structure: 'road' },
    });
    const road = { sections: [section(-6), section(6)] };
    const highway = pavement(road,[0],() => true);
    const street = pavement(road,[0],undefined, {
      laneWidth: s => s === road.sections[0] ? LANE_WIDTH : 0, walkWidth: () => 1,
    });
    const { position, color, uv } = street.geometry.attributes;
    const ends = new Set<number>();
    for (let i = 0; i < position.count; i++) {
      if (Math.abs(color.getX(i) - pavementTones.asphalt.r) > 1e-6) continue;
      expect(uv.getX(i)).toBeCloseTo(position.getX(i) / LANE_WIDTH, 5);
      ends.add(position.getZ(i));
    }
    expect(ends.size).toBe(2);
    const portal = section(0);
    const mat = townAsphalt(street.material, portal);
    expect(townAsphalt(street.material, portal)).toBe(mat);
    expect(mat.polygonOffsetUnits).toBe(highway.material.polygonOffsetUnits);
    expect(mat.polygonOffsetFactor).toBe(highway.material.polygonOffsetFactor);
    street.material = mat;
    const renderer = new THREE.WebGLRenderer();
    const error = jasmine.createSpy('shaderError');
    renderer.debug.onShaderError = error;
    const target = new THREE.WebGLRenderTarget(96,96);
    const camera = new THREE.OrthographicCamera(-5,5,5,-5,.1,50);
    camera.position.set(0,10,0);
    camera.up.set(0,0,-1);
    camera.lookAt(0,0,0);
    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, Math.PI));
    function draw(mesh: THREE.Mesh) {
      const pixels = new Uint8Array(96*96*4);
      scene.add(mesh);
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      expect(renderer.info.render.calls).toBe(1);
      renderer.readRenderTargetPixels(target,0,0,96,96,pixels);
      scene.remove(mesh);
      return pixels;
    }
    function drawPixel(mesh: THREE.Mesh) {
      const previous = pixelCoat.value;
      try {
        pixelCoat.value = true;
        return draw(mesh);
      } finally {
        pixelCoat.value = previous;
      }
    }
    const column = (pixels: Uint8Array, x: number) =>
      Array.from({ length: 96 }, (_, y) => pixels[(y*96+x)*4+2]);
    try {
      const outside = draw(highway), entrance = draw(street);
      street.geometry.translate(0,0,-350);
      street.position.z = 350;
      const center = draw(street);
      const pixelCenter = drawPixel(street);
      expect(column(pixelCenter, 54)).withContext('asphalt').not.toEqual(column(center, 54));
      expect(column(pixelCenter, 49)).withContext('center paint').toEqual(column(center, 49));
      expect(draw(street)).withContext('classic after switching back').toEqual(center);
      const crossing = pavement({ sections: road.sections.map(s => ({ ...s, trackWeight: 0 })) }, [0], undefined, {
        laneWidth: () => LANE_WIDTH, walkWidth: () => 1,
      });
      crossing.material = mat;
      crossing.geometry.translate(0,0,-350);
      crossing.position.z = 350;
      const junction = draw(crossing);
      const pixelJunction = drawPixel(crossing);
      const { uv: crossingUv, color: crossingColor } = crossing.geometry.attributes;
      for (let i = 0; i < crossingUv.count; i++) {
        if (Math.abs(crossingColor.getX(i) - pavementTones.asphalt.r) < 1e-6) crossingUv.setXY(i,0,0);
      }
      crossingUv.needsUpdate = true;
      expect(draw(crossing)).withContext('overlapping cap and approach must shade alike').toEqual(junction);
      expect(drawPixel(crossing)).withContext('pixel junction must ignore lane coordinates').toEqual(pixelJunction);
      expect(junction.some((value,i) => value > center[i]+2)).toBeTrue();
      crossing.geometry.dispose();
      const positions = street.geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        positions.setY(i, positions.getY(i) + .1*(positions.getZ(i)+350));
      }
      positions.needsUpdate = true;
      const slope = draw(street);
      beamPose.set(0,-359,0,1);
      beamShape.set(2,.7,17,4.7);
      beamPower.value = .5;
      const partial = draw(street);
      beamPower.value = 1;
      const lit = draw(street);
      expect(partial.some((v,i) => v > slope[i] && v < lit[i])).toBeTrue();
      beamShape.z = 0;
      for (let y = 5; y < 91; y++) {
        const i = (y*96+54)*4;
        expect(lit[i]-slope[i]).withContext('slope row '+y).toBeGreaterThan(5);
      }
      camera.position.x = radius + RAIL_OFFSET + .6;
      camera.lookAt(camera.position.x, 0, 0);
      const walk = draw(street);
      const pixelWalk = drawPixel(street);
      expect(column(pixelWalk, 43)).withContext('curb').not.toEqual(column(walk, 43));
      expect(column(pixelWalk, 48)).withContext('slab').not.toEqual(column(walk, 48));
      const slabs = Array.from({ length: 96 }, (_, y) => walk[(y*96+48)*4]);
      expect(Math.min(...slabs)).toBeGreaterThan(0);
      expect(Math.max(...slabs) - Math.min(...slabs)).toBeGreaterThan(8);
      const body = new THREE.Mesh(new THREE.BoxGeometry(3,2,2), new THREE.MeshStandardMaterial({color: 0x664433}));
      body.position.z = -6;
      receiveHeadlights(body);
      camera.position.set(0,0,0);
      camera.up.set(0,1,0);
      camera.lookAt(0,0,-6);
      const sample = (48*96+48)*4;
      const dark = draw(body)[sample];
      beamPose.set(0,0,0,-1);
      bodyShape.set(2,.7,17,4.7);
      expect(draw(body)[sample]).toBeGreaterThan(dark+5);
      beamPose.w = 1;
      expect(draw(body)[sample]).toBe(dark);
      const paint = new THREE.MeshStandardMaterial({ color: 0x664433 });
      paint.customProgramCacheKey = () => 'glbPaint:crush';
      paint.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', 'vec4 paintSample = vec4(1.0);');
      };
      const panel = new THREE.Mesh(body.geometry, paint);
      panel.geometry.userData['paintIndex'] = null;
      panel.position.copy(body.position);
      const reflections = new PlayerReflections();
      const { skyMat, skyDome } = buildSky();
      reflections.apply(panel, skyMat);
      const unlit = draw(panel)[sample];
      beamPose.w = -1;
      const fullLight = draw(panel)[sample];
      expect(fullLight).toBeGreaterThan(unlit + 5);
      beamPower.value = .5;
      const halfLight = draw(panel)[sample];
      expect(halfLight).toBeGreaterThan(unlit);
      expect(halfLight).toBeLessThan(fullLight);
      beamPower.value = 1;
      bodyShape.z = 0;
      expect(draw(panel)[sample]).toBe(unlit);
      reflections.restore();
      const traffic = new TrafficHeadlights();
      const car = new Vehicle('traffic', 'sedan', 0);
      car.mesh = new THREE.Group();
      car.mesh.rotation.y = Math.PI;
      car.mesh.position.y = -.6;
      const texture = new THREE.Texture();
      traffic.update(new THREE.Scene(), texture, 0, 0, -6, [car], []);
      reflections.apply(panel, skyMat, traffic.incoming);
      const incomingFull = draw(panel)[sample];
      expect(incomingFull).toBeGreaterThan(unlit + 5);
      beamPower.value = .5;
      const incomingHalf = draw(panel)[sample];
      expect(incomingHalf).toBeGreaterThan(unlit);
      expect(incomingHalf).toBeLessThan(incomingFull);
      beamPower.value = 1;
      reflections.restore();
      traffic.hide();
      reflections.apply(panel, skyMat, traffic.incoming);
      expect(draw(panel)[sample]).toBe(unlit);
      texture.dispose();
      reflections.dispose();
      expect(panel.material).toBe(paint);
      paint.dispose();
      skyMat.dispose();
      skyDome.geometry.dispose();
      body.geometry.dispose();
      body.material.dispose();
      expect(error).not.toHaveBeenCalled();
      let mismatch = 0, changed = 0;
      for (let x = 0; x < 96; x++) {
        const i = (48*96+x)*4;
        mismatch = Math.max(mismatch, Math.abs(outside[i]-entrance[i]));
        if (Math.abs(center[i]-entrance[i]) > 2) changed++;
      }
      expect(mismatch).toBeLessThanOrEqual(2);
      expect(changed).toBeGreaterThan(40);
    } finally {
      beamPower.value = 1;
      bodyShape.z = beamShape.z = 0;
      street.geometry.dispose();
      highway.geometry.dispose();
      target.dispose();
      renderer.dispose();
    }
  });
});
