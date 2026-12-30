import * as THREE from 'three';
import { Vehicle } from '../../models/vehicle';
import { CAMPOS_TOP, TILE_DEPTH_M } from '../../models/world-descriptor';
import { GraphicsService } from '../graphics.service';
import { beamPose, beamShape, bodyShape, beamPower, updateTownHeadlights } from '../places/campos-town/town-headlights';
import { loadTown } from '../places/campos-town/town-loader';
import { cycleNeon, updateNeon } from '../vehicles/neon';
import { headlights } from './headlight-pass';
import { ParticleFx } from './particle-fx';
import { RenderInterpolator } from './render-interpolator';
import { tireMarkMaterial } from './tire-mark-material';
import { TrafficShadows } from './traffic-shadows';

describe('Campos ground effects', () => {
  let town: Awaited<ReturnType<typeof loadTown>>;
  beforeAll(async () => { town = await loadTown(); },120000);

  it('projects drifting wheels, smoke and shadow at the displayed SP-123 sector crossing without moving the car', () => {
    const seam = TILE_DEPTH_M / 2;
    const sections = town.route!.sections;
    const i = sections.findIndex(s => s.p.z >= seam);
    const a = sections[i-1], b = sections[i];
    const x = CAMPOS_TOP.x + THREE.MathUtils.lerp(a.p.x,b.p.x,(seam-a.p.z)/(b.p.z-a.p.z));
    const z = CAMPOS_TOP.z + seam;
    const surface = (wx: number, wz: number) => ({ y: town.groundY(wx,wz)!, grass: !town.onRoad(wx,wz) });
    const car = new Vehicle('player','sedan',0xffffff);
    const scene = new THREE.Scene();
    const fx = new ParticleFx({scene: () => scene, geo: {quad: new THREE.PlaneGeometry()}, mat: {tireMark: tireMarkMaterial()}});
    fx.setMarkCount(8);
    const graphics = Object.assign(Object.create(GraphicsService.prototype), { fx }) as GraphicsService;
    const marks = scene.children[0] as THREE.InstancedMesh;
    const interp = new RenderInterpolator();
    car.mesh = new THREE.Group();
    scene.add(car.mesh);
    car.drifting = true;
    car.angle = Math.atan2(a.tx, a.tz);
    car.pos.set(x + a.tx, z + a.tz);
    town.support(car);
    const physics = [car.pos.x, car.pos.y, car.angle, car.roadY, car.roadGrade, car.wheelbase];
    car.mesh.position.set(x - a.tx, surface(x-a.tx,z-a.tz).y, z - a.tz);
    car.mesh.rotation.set(-Math.atan(car.roadGrade),car.angle-.2,0,'YXZ');
    cycleNeon(car);
    interp.capture([car.mesh]);
    graphics.driftMarks(car,surface,car.mesh);
    car.mesh.position.set(car.pos.x, car.roadY, car.pos.y);
    car.mesh.rotation.y = car.angle;
    interp.apply(.5);
    expect(car.mesh.position.z).toBeCloseTo(z, 6);
    expect(car.roadY + interp.lagY(car.mesh)).toBeCloseTo(car.mesh.position.y, 7);
    spyOn(Math,'random').and.returnValue(0);
    const smoke = spyOn(fx,'smoke');
    graphics.driftMarks(car,surface,car.mesh);
    expect(smoke).toHaveBeenCalledTimes(4);
    const matrix = new THREE.Matrix4();
    for (let w = 0; w < 4; w++) {
      const [wx,wz,,height] = smoke.calls.argsFor(w);
      const angle = car.angle - .1;
      const along = car.wheelbase * (w < 2 ? .5 : -.5), side = car.spec.wid * (w%2 ? .42 : -.42);
      expect(wx).toBeCloseTo(x + along*Math.sin(angle) + side*Math.cos(angle), 5);
      expect(wz).toBeCloseTo(z + along*Math.cos(angle) - side*Math.sin(angle), 5);
      expect(height).toBeCloseTo(surface(wx,wz).y, 6);
      marks.getMatrixAt(w,matrix);
      expect(matrix.elements[13] - surface(matrix.elements[12],matrix.elements[14]).y).toBeCloseTo(.045, 2);
    }
    updateNeon(car,1/60,surface);
    scene.updateMatrixWorld(true);
    const glow = car.mesh.children[0] as THREE.Mesh;
    const pos = glow.geometry.getAttribute('position');
    const point = new THREE.Vector3();
    for (let n = 0; n < pos.count; n++) {
      point.fromBufferAttribute(pos,n).applyMatrix4(glow.matrixWorld);
      expect(point.y - surface(point.x,point.z).y).toBeCloseTo(.035, 5);
    }
    const shadows = new TrafficShadows(), pass = new THREE.Scene();
    shadows.setSources([car]);
    const frustum = new THREE.Frustum();
    spyOn(frustum,'intersectsSphere').and.returnValue(true);
    shadows.update(scene,null,frustum);
    shadows.appendTo(pass);
    expect(point.setFromMatrixPosition(pass.children[0].matrixWorld)).toEqual(car.mesh.position);
    interp.restore();
    expect([car.pos.x, car.pos.y, car.angle, car.roadY, car.roadGrade, car.wheelbase]).toEqual(physics);
  });

  it('keeps the projected headlights on between fixed steps and restores the beam off pavement', () => {
    // Another spec may have left the newer headlight pass on, which replaces this beam.
    headlights.ready = false;
    const car = new Vehicle('player','sedan',0);
    car.mesh = new THREE.Group();
    car.beam = new THREE.Group();
    car.beam.add(new THREE.Object3D());
    car.mesh.position.set(CAMPOS_TOP.x,CAMPOS_TOP.y,CAMPOS_TOP.z);
    car.mesh.rotation.set(.14,2.6,0,'YXZ');
    try {
      for (let frame = 0; frame < 2; frame++) {
        updateTownHeadlights(car,town,1);
        expect(beamShape.z).toBeGreaterThan(0);
        expect(beamPose.z).toBeCloseTo(Math.sin(2.6),6);
        expect(beamPose.w).toBeCloseTo(Math.cos(2.6),6);
        expect(car.beam.visible).toBeFalse();
      }
      updateTownHeadlights(car,null,.5);
      expect(beamShape.z).toBe(0);
      expect(car.beam.visible).toBeTrue();
      expect(bodyShape.z).toBeGreaterThan(0);
      expect(beamPower.value).toBe(.5);
      updateTownHeadlights(car,null,0);
      expect(bodyShape.z).toBe(0);
      expect(beamPower.value).toBe(0);
      expect(car.beam.visible).toBeFalse();
    } finally {
      updateTownHeadlights(car,null,0);
    }
  });
});
