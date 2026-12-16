import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { pavement } from '../places/real-road/road-mesh';
import type { RoadSection } from '../places/real-road/real-road';
import { tireMarkMaterial } from '../graphics/tire-mark-material';
import { Vehicle } from '../../models/vehicle';
import { cycleNeon, updateNeon } from './neon';

describe('Road-projected neon', () => {
  it('keeps ground effects visible at low pixel densities on slopes and flat asphalt', () => {
    const car = new Vehicle('player','bavarian',0xffffff);
    car.mesh = new THREE.Group();
    cycleNeon(car);
    const section = (z: number): RoadSection => ({
      p: new THREE.Vector3(0,0,z), tx: 0, tz: 1, leftCut: 0, rightCut: 0, meters: z, divider: 0, radius: 8,
      layout: { lanes: 1, travelLanes: 1, radius: 8, divider: 0, structure: 'road' },
    });
    const road = pavement({ sections: [section(-10),section(10)] },[0],() => true,
      { laneWidth: () => 3, walkWidth: () => 1 });
    const renderer = new THREE.WebGLRenderer();
    const camera = new THREE.OrthographicCamera(-4,4,4,-4,-1200,2000);
    camera.position.fromArray(CONFIG.CAM_ISO_OFFSET);
    camera.lookAt(0,0,0);
    const scene = new THREE.Scene();
    const mark = new THREE.InstancedMesh(new THREE.PlaneGeometry(.26,4),tireMarkMaterial(),1);
    mark.setColorAt(0,new THREE.Color(0));
    mark.setMatrixAt(0,new THREE.Matrix4().makeRotationX(-Math.PI/2).setPosition(0,.045,0));
    road.add(mark);
    scene.add(car.mesh,road,new THREE.AmbientLight(0xffffff,Math.PI));
    const target = new THREE.WebGLRenderTarget(128,128);
    target.texture.colorSpace = THREE.SRGBColorSpace;
    let pixels: Uint8Array;
    const draw = () => {
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      renderer.readRenderTargetPixels(target,0,0,target.width,target.height,pixels);
    };
    try {
      for (const [density, zoom, azimuth, elevation] of [[1,1,0,0],[.75,.8,1.3,.7],[2,1.2,-.7,1.15]]) {
        const size = Math.round(128 * density);
        target.setSize(size, size);
        pixels = new Uint8Array(size * size * 4);
        camera.zoom = zoom;
        if (elevation) camera.position.setFromSphericalCoords(40, Math.PI / 2 - elevation, azimuth);
        camera.lookAt(0,0,0);
        camera.updateProjectionMatrix();
        for (const slope of [-.12,0,.12]) {
          road.rotation.z = Math.atan(slope);
          car.mesh.rotation.y = slope+.2;
          updateNeon(car,1/60,x => ({ y:x*slope, grass:false }));
          car.mesh.visible = mark.visible = false;
          draw();
          const base = pixels.slice();
          car.mesh.visible = mark.visible = true;
          draw();
          let glow = 0, rubber = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            const delta = pixels[i]-base[i];
            if (delta > 20) glow++;
            if (delta < -10) rubber++;
          }
          const context = 'slope ' + slope + ', density ' + density + ', zoom ' + zoom;
          const area = (density * zoom) ** 2;
          expect(glow).withContext('neon ' + context).toBeGreaterThan(1000 * area);
          expect(rubber).withContext('mark ' + context).toBeGreaterThan(70 * area);
        }
      }
    } finally {
      mark.geometry.dispose();
      mark.material.dispose();
      mark.dispose();
      road.geometry.dispose();
      target.dispose();
      renderer.dispose();
    }
  });

  it('keeps the glow above a pavement step between samples', () => {
    const car = new Vehicle('player', 'delta', 0x20aaff);
    car.mesh = new THREE.Group();
    cycleNeon(car);
    updateNeon(car, 1 / 60, (x,z) => ({ y: Math.abs(z) < .5 ? .18 : 0, grass: false }));
    const pos = (car.mesh.children[0] as THREE.Mesh).geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getX(i)) < .01 && Math.abs(pos.getZ(i)) < .8) expect(pos.getY(i)).toBeGreaterThan(.18);
    }
  });

  it('follows both slopes at the rendered pose without applying pitch twice', () => {
    const car = new Vehicle('player', 'bavarian', 0x20aaff);
    car.mesh = new THREE.Group();
    const surface = (x: number, z: number) => ({ y: 960 + .17 * x - .11 * z, grass: false });
    cycleNeon(car);
    const glow = car.mesh.children[0] as THREE.Mesh;
    const pos = glow.geometry.getAttribute('position');
    const point = new THREE.Vector3();
    for (const yaw of [0, .7, -2, Math.PI]) {
      car.mesh.position.set(2, 960.3, 1);
      car.mesh.rotation.set(.12, yaw, 0, 'YXZ');
      updateNeon(car, 1 / 60, surface);
      glow.updateWorldMatrix(true, false);
      for (let i = 0; i < pos.count; i++) {
        point.fromBufferAttribute(pos, i).applyMatrix4(glow.matrixWorld);
        expect(point.y - surface(point.x, point.z).y).toBeCloseTo(.035, 5);
      }
    }
    cycleNeon(car);
    cycleNeon(car);
    expect(glow.visible).toBeFalse();
  });
});
