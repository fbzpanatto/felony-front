import { TrafficHeadlights } from '../../vehicles/traffic-headlights';
import { Vehicle } from '../../../models/vehicle';
import { beamPose, beamShape, receiveHeadlights } from './town-headlights';
import { PlayerReflections } from '../../graphics/player-reflections';
import { buildSky } from '../../graphics/base-resources';
import * as THREE from 'three';
import { pavement } from '../real-road/road-mesh';
import { EDGE_INSET, LANE_WIDTH, RAIL_OFFSET, type RoadSection } from '../real-road/real-road';
import { townAsphalt } from './town-asphalt';

describe('Campos pavement transition', () => {
  it('matches the highway at the portal, textures the town and keeps a single draw', () => {
    const radius = LANE_WIDTH + EDGE_INSET;
    const section = (z: number): RoadSection => ({
      p: new THREE.Vector3(0,0,z), tx: 0, tz: 1, leftCut: 0, rightCut: 0, meters: z, divider: 0, radius,
      layout: { lanes: 2, travelLanes: 1, radius, divider: 0, structure: 'road' },
    });
    const road = { sections: [section(-6), section(6)] };
    const highway = pavement(road,[0],() => true);
    const street = pavement(road,[0],undefined, { laneWidth: () => LANE_WIDTH, walkWidth: () => 1 });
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
    try {
      const outside = draw(highway), entrance = draw(street);
      street.geometry.translate(0,0,-350);
      street.position.z = 350;
      const center = draw(street);
      const positions = street.geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        positions.setY(i, positions.getY(i) + .1*(positions.getZ(i)+350));
      }
      positions.needsUpdate = true;
      const slope = draw(street);
      beamPose.set(0,-359,0,1);
      beamShape.set(2,.7,17,4.7);
      const lit = draw(street);
      beamShape.z = 0;
      for (let y = 5; y < 91; y++) {
        const i = (y*96+54)*4;
        expect(lit[i]-slope[i]).withContext('slope row '+y).toBeGreaterThan(5);
      }
      camera.position.x = radius + RAIL_OFFSET + .6;
      camera.lookAt(camera.position.x, 0, 0);
      const walk = draw(street);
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
      beamShape.set(2,.7,17,4.7);
      expect(draw(body)[sample]).toBeGreaterThan(dark+5);
      beamPose.w = 1;
      expect(draw(body)[sample]).toBe(dark);
      const paint = new THREE.MeshStandardMaterial({ color: 0x664433 });
      paint.customProgramCacheKey = () => 'glbPaint';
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
      expect(draw(panel)[sample]).toBeGreaterThan(unlit + 5);
      beamShape.z = 0;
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
      expect(draw(panel)[sample]).toBeGreaterThan(unlit + 5);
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
      beamShape.z = 0;
      street.geometry.dispose();
      highway.geometry.dispose();
      target.dispose();
      renderer.dispose();
    }
  });
});
