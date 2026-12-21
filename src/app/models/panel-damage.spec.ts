import * as THREE from 'three';
import { wheelSlotsFor } from '../services/vehicles/factory/wheels';
import { getStylizedRigModule } from '../services/vehicles/stylized/registry';
import { clearScuffs, prepareDamage, repairFinish, scuffPaint, supportsPanelDamage, syncPanelDamage } from './paint-scuffs';
import { Vehicle } from './vehicle';

function uniforms(mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>, name: string): THREE.Vector4[] {
  const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' } as THREE.WebGLProgramParametersWithUniforms;
  mesh.material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader.uniforms[name].value;
}

describe('Vehicle panel damage', () => {
  it('supports the player, civilians and police without treating trailers as cars', () => {
    expect(supportsPanelDamage(new Vehicle('traffic', 'sedan', 0))).toBeTrue();
    const trailer = new Vehicle('traffic', 'semi', 0);
    trailer.tractor = new Vehicle('traffic', 'semi', 0);
    expect(supportsPanelDamage(trailer)).toBeFalse();
    expect(supportsPanelDamage(new Vehicle('police', 'interceptor', 0))).toBeTrue();
    expect(supportsPanelDamage(new Vehicle('player', 'taxi', 0))).toBeTrue();
  });

  for (const type of ['sedan', 'bavarian', 'hatch', 'kansainx', 'taxi', 'van', 'pickup', 'interceptor', 'countach', 'kaido', 'bus', 'dmc'] as const) {
    it(`isolates ${type} dents and fractures and restores the finish`, async () => {
      const car = new Vehicle('player', type, 0xcccccc);
      const module = getStylizedRigModule(type)!;
      const build = () => module.build({
        spec: car.spec, slots: wheelSlotsFor(type, car.spec), bodyColor: car.color,
        lamps: {
          head: new THREE.MeshStandardMaterial(), tail: new THREE.MeshStandardMaterial(),
          blinker: new THREE.MeshStandardMaterial(),
        },
      });
      const rig = build(), peer = build();
      await module.ready!();
      car.body = rig.root;
      const body = car.body.getObjectByName('body') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      const sharedGlass = car.body.getObjectByName('glb_glass') as typeof body | undefined;
      const other = peer.root.getObjectByName('body') as typeof body;
      const paint = body.material, window = sharedGlass?.material, tire = rig.refs.wheels[0].material;
      car.role = 'traffic';
      prepareDamage(car);
      expect(body.geometry).toBe(other.geometry);
      expect(body.material).toBe(paint);
      car.role = 'player';
      prepareDamage(car);
      const glass = car.body.getObjectByName('glb_glass') as typeof body;
      if (type === 'hatch' || type === 'kansainx') {
        expect(peer.root.getObjectByName('glb_glass')).toBeUndefined();
        expect(body.geometry.index!.count + glass.geometry.getAttribute('position').count).toBe(other.geometry.index!.count);
      }
      expect(body.geometry).not.toBe(other.geometry);
      expect(body.material).not.toBe(paint);
      expect(other.material).toBe(paint);
      if (window) expect(glass.material).not.toBe(window);
      const panes = uniforms(glass, 'paneHits');
      const positions = body.geometry.getAttribute('position');
      const original = other.geometry.getAttribute('position');
      const distance = () => {
        let max = 0;
        for (let i = 0; i < positions.count; i++) {
          max = Math.max(max, Math.abs(positions.getX(i) - original.getX(i)),
            Math.abs(positions.getZ(i) - original.getZ(i)));
        }
        return max;
      };
      car.hp *= .6;
      car.angle = Math.PI / 2;
      car.pos.set(20, 30);
      const side = (speed: number) => scuffPaint(car, 20, 30 - car.spec.wid / 2, speed, 0, 1);
      side(8);
      const light = distance();
      expect(light).toBeGreaterThan(0);
      expect(panes.every(p => !p.w)).toBeTrue();
      side(25);
      expect(distance()).toBeGreaterThan(light);
      expect(panes[0].w).toBeLessThan(0);
      expect(panes.slice(1).every(p => !p.w)).toBeTrue();
      scuffPaint(car, 20 + car.spec.len / 2, 30, 29, -1, 0);
      expect(panes[2].w).toBeGreaterThan(0);
      expect(distance()).toBeGreaterThan(light);
      expect(rig.refs.wheels[0].material).toBe(tire);
      repairFinish(car);
      expect(distance()).toBe(0);
      expect(panes.every(p => !p.w)).toBeTrue();
      clearScuffs(car);
      expect(body.geometry).toBe(other.geometry);
      expect(body.material).toBe(paint);
      expect(car.body.getObjectByName('glb_glass')).toBe(sharedGlass);
      if (sharedGlass && window) expect(sharedGlass.material).toBe(window);
      if (type !== 'hatch' && type !== 'interceptor') return;
      car.role = type === 'hatch' ? 'traffic' : 'police';
      side(25);
      syncPanelDamage(car, false);
      const dented = body.geometry.getAttribute('position').array.slice();
      syncPanelDamage(car, true);
      expect(body.geometry).toBe(other.geometry);
      for (let i = 0; i < 4; i++) side(4);
      syncPanelDamage(car, false);
      expect(body.geometry.getAttribute('position').array.every((v, i) => v === dented[i])).toBeTrue();
      expect(uniforms(car.body.getObjectByName('glb_glass') as typeof body, 'paneHits')[0].w).toBeLessThan(0);
      repairFinish(car);
      syncPanelDamage(car, false);
      expect(body.geometry).toBe(other.geometry);
      expect(car.body.getObjectByName('glb_glass')).toBe(sharedGlass);
    });
  }
});
