import * as THREE from 'three';
import { SUSPENSION_TRAVEL, Vehicle } from './vehicle';

/**
 * SUSPENSÃO — o chassi balança, as rodas ficam plantadas.
 *
 * Regressão do bug em que pitch/roll era aplicado no `body` inteiro (rodas
 * inclusas): o carro girava em torno do chão e o para-choque entrava no
 * asfalto a cada freada. Estes testes usam uma carroceria sintética com o
 * mesmo arranjo dos rigs reais (grupo raiz + pivô de esterço + rodas).
 */

const PITCH = SUSPENSION_TRAVEL.pitchLimit; // curso máximo de freada
const ROLL = SUSPENSION_TRAVEL.rollLimit;   // curso máximo de curva
const ROCKER = 0.19; // altura do assoalho nos carros do jogo

function carroSintetico(): Vehicle {
  const v = new Vehicle('traffic', 'sedan', 0xffffff, {});
  v.mesh = new THREE.Group();
  v.body = new THREE.Group();

  // Caixa de 1,40 m de altura, apoiada no rocker (0,19 m do chão).
  const shell = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.4, 4.6));
  shell.position.y = ROCKER + 0.7;
  v.body.add(shell);
  v.mesh.add(v.body);

  v.wheels = [];
  v.frontWheelPivots = [];

  const frontPivot = new THREE.Group();
  frontPivot.position.set(0.9, 0.33, 1.5);
  const frontTyre = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.33, 0.33));
  frontTyre.position.y = -0.165;
  frontPivot.add(frontTyre);
  v.body.add(frontPivot);
  v.frontWheelPivots.push(frontPivot);
  v.wheels.push(frontTyre);

  const rearTyre = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.33, 0.33));
  rearTyre.position.set(-0.9, 0.165, -1.5);
  v.body.add(rearTyre);
  v.wheels.push(rearTyre);

  return v;
}

function menorY(v: Vehicle, alvo: THREE.Object3D): number {
  v.mesh.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(alvo).min.y;
}

function alturaMundialDasRodas(v: Vehicle): number[] {
  v.mesh.updateMatrixWorld(true);
  const p = new THREE.Vector3();
  return v.wheels.map((w) => {
    w.getWorldPosition(p);
    return Number(p.y.toFixed(4));
  });
}

function emCursoMaximo(v: Vehicle): void {
  v.pitch = PITCH;
  v.roll = ROLL;
  v.syncMesh(new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial(), 0.016);
}

describe('Vehicle.rigSuspension', () => {
  it('absorbs a curb step without snapping the chassis up or overshooting', () => {
    const car = carroSintetico();
    car.rigSuspension();
    const lamp = new THREE.MeshBasicMaterial();
    const pivot = car.chassisPivot!, rest = pivot.position.y;
    car.groundAt = () => 0.2;
    let previous = 0;
    for (let i = 0; i < 30; i++) {
      car.syncMesh(lamp, lamp, 1 / 60);
      const lift = pivot.position.y - rest;
      expect(lift - previous).toBeLessThan(0.05);
      expect(lift).toBeGreaterThanOrEqual(previous);
      previous = lift;
    }
    expect(previous).toBeCloseTo(0.2, 3);
    lamp.dispose();
  });

  it('reduces distant suspension sampling without changing tire contact and restores full detail', () => {
    const car = carroSintetico();
    car.rigSuspension();
    const ground = jasmine.createSpy('ground').and.callFake((x: number) => x > 0 ? 0.2 : 0);
    car.groundAt = ground;
    const lamp = new THREE.MeshStandardMaterial();
    car.syncMesh(lamp, lamp, 1 / 60, true);
    expect(ground.calls.count()).toBe(18);
    expect(car.offroadFraction(true)).toBe(0.5);
    const heights = alturaMundialDasRodas(car);
    expect(heights[0]).toBeGreaterThan(heights[1]);
    ground.calls.reset();
    car.syncMesh(lamp, lamp, 1 / 60);
    expect(ground.calls.count()).toBe(42);
    expect(alturaMundialDasRodas(car)).toEqual(heights);
    expect(car.offroadFraction(true)).toBe(0.5);
    lamp.dispose();
  });

  it('tira as rodas do chassi para elas não acompanharem o balanço', () => {
    const v = carroSintetico();
    v.rigSuspension();

    expect(v.chassisPivot).not.toBeNull();
    expect(v.wheelsRoot).not.toBeNull();
    expect(v.wheels[1].parent).toBe(v.wheelsRoot!);
    // O chassi continua no seu lugar: o pivô só muda de pai.
    expect(menorY(v, v.body)).toBeCloseTo(ROCKER, 6);
  });

  it('rodas ficam plantadas quando o chassi mergulha e rola', () => {
    const v = carroSintetico();
    v.rigSuspension();
    const antes = alturaMundialDasRodas(v);

    emCursoMaximo(v);

    expect(alturaMundialDasRodas(v)).toEqual(antes);
  });

  it('o chassi nunca desce abaixo do asfalto no curso máximo', () => {
    const v = carroSintetico();
    v.rigSuspension();
    emCursoMaximo(v);

    expect(menorY(v, v.body)).toBeGreaterThanOrEqual(0);
    // E o mergulho continua existindo: o carro não fica "duro".
    expect(menorY(v, v.body)).toBeLessThan(ROCKER);
  });

  it('sem o rig (moto), o comportamento antigo continua e o chassi inclina inteiro', () => {
    const v = carroSintetico();
    v.spec = { ...v.spec, cls: 'bike' };
    v.rigSuspension();

    expect(v.chassisPivot).toBeNull();
    emCursoMaximo(v);
    expect(v.body.rotation.x).toBeCloseTo(PITCH, 6);
    expect(v.body.rotation.z).toBeCloseTo(ROLL, 6);
  });
});
