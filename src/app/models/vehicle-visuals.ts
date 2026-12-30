import { clearScuffs, repairFinish } from './paint-scuffs';
import * as THREE from 'three';
import { clamp } from './utils';
import { drivenAxle } from './drift-wheelspin';
import { CasterWheels, looseRearWheels } from './caster-wheels';
import { WheelTurn, wheelShow } from './wheel-turn';
import type { Vehicle } from './vehicle';
import type { WheelSuspension } from './suspension/wheel';
import type { WheelContact } from './vehicle-physics';

/** Extra turn of a fully lit driven wheel, rad/s. */
const WHEELSPIN_RATE = 40;

export interface VehicleEngineEffects {
  fxY: number;
  engineSmoke(x: number, y: number, z: number, isFire: boolean, vx: number, vz: number): void;
}

export class VehicleVisuals {
  private chassisPivotY = 0;
  /** Folga real do chassi até o asfalto no repouso (m). */
  private chassisClearance = 0.15;
  private wheelRest: { node: THREE.Object3D; y: number; x: number; z: number; r: number; lift: number; restY: number }[] = [];
  private springs?: WheelSuspension[];
  private groundPitch = 0;
  private groundRoll = 0;
  private groundLift = 0;
  private bikeBodyY = 0;
  /** Material do corpo próprio, criado só quando o veículo sofre avaria (copy-on-write). */
  private bodyMatOwn: THREE.MeshStandardMaterial | null = null;
  private spinAngle = 0;
  readonly turn = new WheelTurn();
  private prevAngle?: number;
  private casters?: CasterWheels;

  public get wheelContacts(): readonly WheelContact[] {
    return this.wheelRest;
  }

  public applyDamageTint(vehicle: Vehicle, hpRatio: number): boolean {
    if (hpRatio >= 1) repairFinish(vehicle);
    const mat = this.ownBodyMat(vehicle);
    if (!mat) return false;
    const t = clamp((0.8 - hpRatio) * 1.5, 0, 1);
    mat.color.setRGB(1 - t * 0.22, 1 - t * 0.22, 1 - t * 0.22);
    mat.roughness = 0.35 + t * 0.35;
    return true;
  }

  /**
   * Material do corpo DESTE veículo. A fábrica entrega um material compartilhado — a cor
   * do carro vive nas cores de vértice da geometria, não no material — então só clonamos
   * na primeira vez que precisamos escrever nele, o que só acontece em `damage()`. Assim
   * os veículos sem avaria seguem compartilhando um único material, e cada material
   * distinto desenhado por quadro custa uma troca de programa no Three (~50 µs).
   */
  private ownBodyMat(vehicle: Vehicle): THREE.MeshStandardMaterial | null {
    if (!vehicle.body || !('material' in vehicle.body) || !vehicle.body.material) return null;
    if (!this.bodyMatOwn) {
      this.bodyMatOwn = ((vehicle.body as THREE.Mesh).material as THREE.MeshStandardMaterial).clone();
      (vehicle.body as THREE.Mesh).material = this.bodyMatOwn;
    }
    return this.bodyMatOwn;
  }

  /**
   * SEPARA O CHASSI DAS RODAS (carros; a moto inclina inteira).
   *
   * Antes o pitch/roll era aplicado no `body`, que também continha as rodas: o
   * veículo inteiro girava em torno do chão e o para-choque entrava no asfalto.
   * Aqui as rodas passam para um `wheelsRoot` (irmão do chassi) e o chassi ganha
   * um pivô na ALTURA DO EIXO. A partir daí o que balança é o chassi — que é
   * exatamente o trabalho da suspensão.
   *
   * Idempotente; chamado pela fábrica depois de montar rodas, luzes e decais.
   */
  public rigSuspension(vehicle: Vehicle): void {
    if (vehicle.chassisPivot || !vehicle.mesh || !vehicle.body) return;
    // Moto não tem chassi separado: piloto e rodas inclinam juntos.
    if (vehicle.spec.cls === 'bike') {
      if (this.wheelRest.length) return;
      vehicle.mesh.updateMatrixWorld(true);
      this.bikeBodyY = vehicle.body.position.y;
      this.wheelRest = vehicle.wheels.map((node) => {
        const hub = vehicle.mesh!.worldToLocal(node.getWorldPosition(new THREE.Vector3()));
        return { node, restY: node.position.y, y: hub.y, x: hub.x, z: hub.z, r: Math.max(0.3, hub.y), lift: 0 };
      });
      return;
    }

    // 1) Rodas para fora do chassi. A dianteira mora dentro de um pivô de
    //    esterço: é o pivô inteiro que muda de pai, não a roda solta.
    const wheelsRoot = new THREE.Group();
    wheelsRoot.name = 'wheels';
    vehicle.mesh.add(wheelsRoot);
    vehicle.mesh.updateMatrixWorld(true);
    const movable = new Set<THREE.Object3D>();
    for (const wheel of vehicle.wheels) {
      const node = wheel.parent && wheel.parent !== vehicle.body ? wheel.parent : wheel;
      if (node.parent === vehicle.body) movable.add(node);
    }
    for (const node of movable) wheelsRoot.attach(node); // preserva a posição no mundo
    const radius = vehicle.spec.cls === 'heavy' ? 0.58 : vehicle.spec.cls === 'van' ? 0.46 : 0.38;
    this.wheelRest = [...movable].map((node) => ({ node, restY: node.position.y, y: node.position.y, x: node.position.x, z: node.position.z, r: Math.max(radius, node.position.y), lift: 0 }));
    vehicle.wheelsRoot = wheelsRoot;
    // O underglow é LUZ NO CHÃO, não chassi: fica fora do balanço também.
    const glow = vehicle.body.getObjectByName('underglow');
    if (glow) vehicle.mesh.attach(glow);

    // 2) Pivô do chassi na altura dos eixos: rolar em torno do plano em que a
    //    suspensão realmente trabalha (e não em torno do chão).
    const hPivot = this.axleHeight(vehicle);
    const pivot = new THREE.Group();
    pivot.name = 'chassis';
    pivot.position.y = hPivot;
    vehicle.mesh.add(pivot);
    const bodyY = vehicle.body.position.y;
    pivot.add(vehicle.body);            // add() remove o chassi do mesh
    vehicle.body.position.y = bodyY - hPivot;
    // Se algum syncMesh rodou antes do rig, o pitch/roll antigo ficaria
    // somado ao do pivô. Quem manda agora é o pivô.
    vehicle.body.rotation.set(0, 0, 0);
    vehicle.chassisPivot = pivot;
    this.chassisPivotY = hPivot;

    // 3) Folga REAL do chassi: medimos o ponto mais baixo da carroceria (sem
    //    as rodas, que já saíram, e sem o underglow, que é um plano no chão).
    //    É contra esse número que o `lift` do syncMesh compara o mergulho.
    this.chassisClearance = Math.max(0.08, this.measureChassisBottom(vehicle));
  }

  /**
   * Ponto mais baixo da carroceria em repouso, em metros acima do asfalto.
   * Ignora o `underglow` (plano aditivo rente ao chão) — ele não é chassi.
   */
  private measureChassisBottom(vehicle: Vehicle): number {
    if (!vehicle.body) return vehicle.spec.hgt * 0.12;
    vehicle.mesh?.updateMatrixWorld(true);
    const caixa = new THREE.Box3();
    const peca = new THREE.Box3();
    vehicle.body.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry || obj.name === 'underglow') return;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const bb = mesh.geometry.boundingBox;
      if (!bb) return;
      peca.copy(bb).applyMatrix4(mesh.matrixWorld);
      caixa.union(peca);
    });
    return caixa.isEmpty() ? vehicle.spec.hgt * 0.12 : caixa.min.y;
  }

  /** Altura do eixo: o pivô de esterço dianteiro ou a roda traseira. */
  private axleHeight(vehicle: Vehicle): number {
    const frontY = vehicle.frontWheelPivots[0]?.position.y;
    if (frontY !== undefined) return clamp(frontY, 0.12, 0.6);
    const rearY = vehicle.wheels.find((w) => w.position.y > 0.01)?.position.y;
    return clamp(rearY ?? vehicle.spec.hgt * 0.18, 0.12, 0.6);
  }

  /**
   * Independent suspension over curbs: each wheel rides its own patch of ground (a round tire
   * meets the curb edge before its center does) and the chassis takes the plane of the four hubs.
   */
  private followGround(vehicle: Vehicle, dt: number, distant: boolean): void {
    const rig = vehicle.suspension;
    if (rig) {
      const springs = this.springs ??= rig.matchHubs(this.wheelRest);
      this.groundLift = rig.heave;
      this.groundPitch = this.groundRoll = 0;
      const bike = vehicle.spec.cls === 'bike';
      for (let i = 0; i < this.wheelRest.length; i++) {
        const w = this.wheelRest[i], spring = springs[i];
        if (!spring) continue;
        const y = spring.hubHeight;
        w.node.position.y = w.restY + (bike ? y - rig.heave + rig.pitch * w.z : y);
      }
      return;
    }
    const ground = vehicle.groundAt;
    if ((!ground && !vehicle.gutterProbe) || this.wheelRest.length === 0) return;
    const sin = Math.sin(vehicle.angle), cos = Math.cos(vehicle.angle);
    const steerSin = Math.sin(vehicle.angle + vehicle.steer), steerCos = Math.cos(vehicle.angle + vehicle.steer);
    const drop = 1 - Math.exp(-30 * dt);
    const bike = vehicle.spec.cls === 'bike';
    let front = 0, rear = 0, left = 0, right = 0, nf = 0, nr = 0, nl = 0, nrt = 0;
    let zFront = 0, zRear = 0, xLeft = 0, xRight = 0;
    for (let i = 0; i < this.wheelRest.length; i++) {
      const w = this.wheelRest[i];
      const wx = vehicle.pos.x + cos * w.x + sin * w.z;
      const wz = vehicle.pos.y - sin * w.x + cos * w.z;
      // Sweep the tire footprint along the wheel's own heading (front wheels steer) and across its width.
      const fx = w.z > 0 ? steerSin : sin, fz = w.z > 0 ? steerCos : cos;
      const half = w.r * 0.38;
      let support = -(vehicle.gutter?.drops[i] ?? 0);
      if (ground && !vehicle.gutterProbe) for (let k = distant ? -2 : -3; k <= 3; k += distant ? 2 : 1) {
        const s = (k / 3) * w.r * 0.95;
        for (let j = -1; j <= 1; j++) {
          const h = ground(wx + fx * s + fz * half * j, wz + fz * s - fx * half * j);
          if (h > 0) support = Math.max(support, h - w.r + Math.sqrt(w.r * w.r - s * s));
        }
      }
      w.lift = vehicle.gutterProbe || support >= w.lift ? support : w.lift + (support - w.lift) * drop;
      if (!bike) w.node.position.y = w.y + w.lift;
      if (w.z > 0) { front += w.lift; zFront += w.z; nf++; } else { rear += w.lift; zRear += w.z; nr++; }
      if (w.x > 0) { left += w.lift; xLeft += w.x; nl++; } else { right += w.lift; xRight += w.x; nrt++; }
    }
    if (!nf || !nr || (!bike && (!nl || !nrt))) return;
    const base = zFront / nf - zRear / nr;
    const pitch = Math.atan2(rear / nr - front / nf, base);
    const roll = bike ? 0 : Math.atan2(left / nl - right / nrt, xLeft / nl - xRight / nrt);
    const lift = (front / nf + rear / nr) / 2;
    const follow = 1 - Math.exp(-14 * dt);
    this.groundPitch += (pitch - this.groundPitch) * follow;
    this.groundRoll += (roll - this.groundRoll) * follow;
    const travel = vehicle.gutterProbe ? 0.06 : Math.min(0.16, this.chassisClearance);
    this.groundLift = Math.max(this.groundLift + (lift - this.groundLift) * follow, lift - travel);
  }

  public syncMesh(vehicle: Vehicle, lampMatTail: THREE.Material, lampMatBrake: THREE.Material, dt: number, distantSuspension = false): void {
    if (!vehicle.mesh) return;
    vehicle.mesh.position.set(vehicle.pos.x, vehicle.roadY, vehicle.pos.y);
    // Raiz segue o perfil da via (as rodas acompanham a rampa); o chassi continua
    // balançando só com a suspensão (pitch/roll do pivô).
    if (vehicle.roadSegS >= 0 || vehicle.roadY !== 0) {
      vehicle.mesh.rotation.order = 'YXZ';
      vehicle.mesh.rotation.set(-Math.atan(vehicle.roadGrade), vehicle.angle, 0);
    } else {
      vehicle.mesh.rotation.set(0, vehicle.angle, 0);
    }
    if (vehicle.isTrailer && vehicle.blinkerL) {
      vehicle.blinkerL.visible = !!vehicle.tractor && vehicle.tractor.blinkerL.visible;
      vehicle.blinkerR.visible = !!vehicle.tractor && vehicle.tractor.blinkerR.visible;
    }
    if (vehicle.chassisPivot) {
      // O chassi gira sobre as rodas. O `lift` é o limite de curso: quando
      // pitch e roll somam (freada forte dentro de curva), o chassi sobe o
      // mínimo para nenhum canto furar o asfalto.
      this.followGround(vehicle, dt, distantSuspension);
      const { pitch, roll } = vehicle;
      vehicle.chassisPivot.rotation.x = pitch + this.groundPitch;
      vehicle.chassisPivot.rotation.z = roll + this.groundRoll;
      const dip = Math.abs(Math.sin(pitch)) * vehicle.spec.len * 0.5
        + Math.abs(Math.sin(roll)) * (vehicle.spec.wid * 0.5 + 0.08);
      vehicle.chassisPivot.position.y = this.chassisPivotY + Math.max(this.groundLift, dip - this.chassisClearance);
    } else if (vehicle.body) {
      // Moto (inclina inteira) e veículos montados fora da fábrica.
      this.followGround(vehicle, dt, distantSuspension);
      vehicle.body.rotation.x = vehicle.pitch + this.groundPitch;
      vehicle.body.rotation.z = vehicle.roll;
      if (this.wheelRest.length) vehicle.body.position.y = this.bikeBodyY + this.groundLift;
    }

    // Animação de Giro das Rodas 3D e Esterçamento (Steering) em Tempo Real
    if (vehicle.wheels && vehicle.wheels.length > 0) {
      // Estimating police steering from yaw would center the wheels during a stopped K-turn.
      if (vehicle.role === 'traffic') {
        const prevA = this.prevAngle !== undefined ? this.prevAngle : vehicle.angle;
        let da = vehicle.angle - prevA;
        while (da < -Math.PI) da += Math.PI * 2;
        while (da > Math.PI) da -= Math.PI * 2;
        this.prevAngle = vehicle.angle;

        const safeDt = Math.max(0.001, dt);
        const angVel = da / safeDt;
        const wb = vehicle.wheelbase || (vehicle.spec.len * 0.58) || 2.6;
        const spd = Math.max(0.5, Math.abs(vehicle.speed));
        const targetSteer = Math.atan2(wb * angVel, spd);
        const maxSteer = vehicle.spec.steerMax || 0.55;

        const lambda = 14.0;
        const alpha = 1.0 - Math.exp(-lambda * safeDt);
        vehicle.steer += (clamp(targetSteer, -maxSteer, maxSteer) - vehicle.steer) * alpha;
      }

      const wr = vehicle.spec.cls === 'heavy' ? 0.58 : (vehicle.spec.cls === 'van' ? 0.46 : (vehicle.spec.cls === 'bike' ? 0.31 : 0.38));
      const deltaRot = (vehicle.speed * dt) / Math.max(0.1, wr);
      vehicle.wheelAngle += deltaRot;

      this.spinAngle += vehicle.wheelspin * WHEELSPIN_RATE * dt;
      const shown = wheelShow.on && vehicle.role === 'player';
      if (shown) this.turn.step(vehicle, wr, vehicle.wheels[0].geometry.userData['spokes'] ?? 5, dt);
      for (let i = 0; i < vehicle.wheels.length; i++) {
        const front = vehicle.frontWheelPivots.some(pivot => pivot === vehicle.wheels[i].parent);
        if (vehicle.rearLocked && !front) continue;
        if (shown) vehicle.wheels[i].rotation.x = front ? this.turn.frontAngle : this.turn.rearAngle;
        else vehicle.wheels[i].rotation.x = vehicle.wheelAngle + (drivenAxle(vehicle.spec.drivetrain, vehicle.suspension?.corners[i]?.front ?? false) ? this.spinAngle : 0);
      }
      if (vehicle.frontWheelPivots && vehicle.frontWheelPivots.length > 0) {
        for (let i = 0; i < vehicle.frontWheelPivots.length; i++) {
          vehicle.frontWheelPivots[i].rotation.y = vehicle.steer;
        }
      }
      if (looseRearWheels(vehicle)) (this.casters ??= new CasterWheels()).follow(vehicle, wr, dt);
    }

    const brakeOn = vehicle.braking || (vehicle.role === 'player' && (vehicle.speed > 0.4 && vehicle.braking));

    if (vehicle.tailLamp) {
      if (vehicle.isTrailer && !vehicle.tractor) {
        vehicle.tailLamp.visible = false;
      } else if (brakeOn) {
        vehicle.tailLamp.material = lampMatBrake;
        vehicle.tailLamp.visible = true;
      } else {
        vehicle.tailLamp.material = lampMatTail;
        const isNight = (lampMatTail as THREE.MeshStandardMaterial).emissiveIntensity > 0;
        vehicle.tailLamp.visible = isNight;
      }
    }

    const isReverse = vehicle.speed < -0.1;
    if (vehicle.reverseLamp) {
      vehicle.reverseLamp.visible = isReverse;
    }

    if (vehicle.beam) {
      vehicle.beam.visible = (vehicle.role === 'player') && (lampMatTail as THREE.MeshStandardMaterial).emissiveIntensity > 0;
    }
  }

  public drawEffects(vehicle: Vehicle, graphics: VehicleEngineEffects): void {
    if (!vehicle.alive && vehicle.fireTimer <= 0) return;
    const hpRatio = Math.min(vehicle.hp / vehicle.maxHp, vehicle.engineLife);
    if (hpRatio < 0.5 || vehicle.fireTimer > 0) {
      const isFire = hpRatio < 0.2 || vehicle.fireTimer > 0;
      const fx = Math.sin(vehicle.angle);
      const fz = Math.cos(vehicle.angle);
      const px = vehicle.pos.x + fx * vehicle.halfLen * 0.7;
      const pz = vehicle.pos.y + fz * vehicle.halfLen * 0.7;
      const py = vehicle.spec.hgt * .58 + vehicle.roadGrade * vehicle.halfLen * .7 + this.groundLift;
      const keep = graphics.fxY;
      graphics.fxY = vehicle.roadY;
      graphics.engineSmoke(px, py, pz, isFire, vehicle.vel.x, vehicle.vel.y);
      graphics.fxY = keep;
    }
  }

  public dispose(vehicle: Vehicle, scene: THREE.Scene): void {
    clearScuffs(vehicle);
    if (vehicle.mesh) {
      scene.remove(vehicle.mesh);
      // Só descartamos o material que é NOSSO: o corpo pode apontar para o material
      // compartilhado da fábrica, e nenhum veículo pode descartar o dos outros.
      if (this.bodyMatOwn) this.bodyMatOwn.dispose();
      if (vehicle.sirenGlow && vehicle.sirenGlow.material) (vehicle.sirenGlow.material as THREE.Material).dispose();
      vehicle.mesh = null!;
    }
  }
}
