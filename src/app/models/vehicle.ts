import { headlessSuspension } from '../services/suspension-physics';
import { repairFinish } from './paint-scuffs';
import * as THREE from 'three';
import { VEHICLE_PAINTS } from './vehicle-paints';
import { BUS_WHEELBASE_RATIO, CONFIG, KANJO_WHEELBASE_RATIO } from './constants';
import { playerBrake } from './player-brake';
import { stepImpactSlide, stepSpin } from './vehicle-impact';
import { ReverseTurn } from './reverse-turn';
import { DriftModePhysics, type VehicleControls, type VehicleDriveAdapter } from './drift-modes/drift-mode-physics';
import { GutterContact, type GutterProbe } from './gutter';
import { VehicleVisuals, type VehicleEngineEffects } from './vehicle-visuals';
import { DriverProfile, GridNode, PoliceUnitKind, VehicleRole, VehicleSpec, VehicleType } from './types';
import {
  VAN_BRAND_PAINTS, TRUCK_LIVERY_COLORS, SEMI_LIVERY_COLORS,
} from './vehicle-liveries';

export { driftCharacter, driveLaunchFactor, realTopSpeed, rollingResistance, SUSPENSION_TRAVEL } from './vehicle-physics';

export interface VehicleOptions {
  police?: boolean;
  variant?: number;
  trim?: number;
  cargo?: number;
  player?: boolean;
  liveryId?: number;
  customSpec?: VehicleSpec;
  instanceId?: string;
}

export class Vehicle {
  public id: string = Math.random().toString(36).slice(2);
  public instanceId?: string;
  public streetId?: string;
  public dir: number[] = [0, 1];
  public node: GridNode = { i: 0, j: 0 };
  public kind: PoliceUnitKind | '' = '';   // só viaturas usam; '' para jogador e tráfego
  public isBlock: boolean = false;
  public blocking: boolean = false;
  // Perseguição ativa (chase/box-in/pit), publicada pela PoliceService a cada quadro. É o que
  // o trânsito lê para abrir caminho: uma viatura LENTA e em perseguição também manda o civil
  // sair da frente (antes só valia acima de 4 m/s e a viatura parada era invisível para ele).
  public pursuing: boolean = false;
  public corner: number[] = [1, 1];
  public stun: number = 0;
  public cruise: number = 0;
  public patience: number = 0;
  public temper: number = 0;
  public honkCd: number = 0;
  public overtake: number = 0;
  public blockedTime: number = 0;
  public waiting: boolean = false;
  public atLight: boolean = false;
  public accelCap: number = 0;
  public stopped: boolean = false;
  public nearMissed: boolean = false;
  public panic: number = 0;
  public driver: DriverProfile = 'calm';
  public reaction: number = 1.0;
  public lane: number = 0;
  public nextDir: number[] | null = null;
  public laneCd: number = 0;
  public fireTimer: number = -1; // -1 significa que não está pegando fogo

  // --- Navegação urbana do tráfego (arco de conversão + malha) ---
  public turnActive: boolean = false;   // está percorrendo o arco dentro do cruzamento
  public turnCx: number = 0;            // centro do arco (x)
  public turnCz: number = 0;            // centro do arco (z)
  public turnR: number = 0;             // raio do arco, derivado da geometria da via
  public turnSign: number = 0;          // +1 gira para a direita do carro, -1 para a esquerda
  public turnA0: number = 0;            // ângulo inicial no círculo, para medir o arco varrido
  public wantLane: number = -1;         // faixa exigida pela rota escolhida (-1 = tanto faz)
  public boxT: number = 0;              // tempo dentro da caixa do cruzamento (failsafe)
  public claimKey: number | string = '';         // cruzamento reservado por este carro
  public queueKey: number | string = '';         // fila em que o carro está aguardando
  public stallT: number = 0;            // tempo parado onde não deveria estar parado
  public escapeT: number = 0;           // manobra de saída (ré) em andamento
  public escapeCd: number = 0;          // intervalo mínimo entre manobras
  public escapeSide: number = 0;        // lado para onde a traseira sai na manobra
  public maneuverMode: 'none' | 'j_reverse' | 'j_swing' | 'j_forward' | 'u_turn' | 'k_step1' | 'k_step2' | 'k_step3' | 'bulldozer' = 'none';
  public maneuverTimer: number = 0;
  public maneuverTargetAngle: number = 0;
  public maneuverExitDir: number[] = [0, 1];
  public stopT: number = 0;             // tempo parado, por qualquer motivo (rede de segurança contra impasse)
  public lightKey: number | string = '';         // cruzamento cuja decisão de semáforo está travada
  public lightReact: number = 0;        // tempo de reação restante antes de decidir
  public lightDecided: boolean = false;
  public lightGo: boolean = false;      // decidiu passar (comprometido ou infrator)
  public queueLegit: boolean = false;   // parado por um motivo VIVO (semáforo/fila que anda), próprio ou herdado
  public jamT: number = 0;              // s de impasse REAL: só corre quando a parada não tem atestado vivo
  public jamX: number = 0;              // âncora do último progresso do próprio carro
  public jamZ: number = 0;
  public jamBlkId: string = '';         // veículo que estava à frente quando o relógio de impasse começou
  public jamBlkX: number = 0;           // âncora da posição dele (se ele andar, a fila está viva)
  public jamBlkZ: number = 0;
  public legitDepth: number = 0;        // saltos da corrente de legitimidade herdada (o teto quebra ciclo A↔B)
  public sirenLatched: boolean = false; // L14: já decidiu se cede a esta sirene (trava por evento, não por quadro)
  public sirenIgnore: boolean = false;  // L14: resultado travado do sorteio de ignorar a sirene
  public yieldT: number = 0;
  public yieldCd: number = 0;
  public staticT: number = 0;           // tempo imóvel: acima de TRAFFIC_OBSTACLE_T deixa de ser trânsito e vira obstáculo
  public detour: number = 0;            // desvio lateral em curso para contornar um obstáculo parado
  public rerouteCd: number = 0;         // carência antes de redecidir a rota outra vez
  public frontNonTraffic: boolean = false; // parado atrás de não-tráfego (jogador/viatura) antes da caixa: não lidera a fila
  public role: VehicleRole;
  public type: VehicleType;
  public spec: VehicleSpec;
  
  public isStored?: boolean;
  public temporaryPolice = false;
  public justStolen?: boolean;
  public wrongWayAtStop?: boolean;

  public pos: THREE.Vector2 = new THREE.Vector2();
  public vel: THREE.Vector2 = new THREE.Vector2();
  public angle: number = 0;

  // --- Apoio de via elevada (viaduto; plano drivable-viaduct) ---
  /** Elevação da superfície que sustenta o veículo (0 = solo). */
  public roadY: number = 0;
  public gutterProbe?: GutterProbe;
  public gutter?: GutterContact;
  public onPlaceRoad = false;
  /** Estação no viaduto (-1 = fora dele). */
  public roadSegS: number = -1;
  /** Declive assinado NA DIREÇÃO do rumo do veículo (positivo = subindo). */
  public roadGrade: number = 0;
  /** Curvatura assinada da via no ponto de apoio (1/m; 0 no solo). */
  public roadCurv: number = 0;
  /** true quando o apoio é o viaduto. */
  public get onViaduct(): boolean { return this.roadSegS >= 0 || this.deckLevel === 1; }
  /** 1 on the street-city flyover (ramp or deck), 0 at grade. */
  public deckLevel: 0 | 1 = 0;
  /** Limpa o apoio (pool/reset). */
  public clearSupport(): void { this.gutterProbe = undefined; this.gutter = undefined; this.onPlaceRoad = false; this.roadY = 0; this.roadSegS = -1; this.roadGrade = 0; this.roadCurv = 0; this.deckLevel = 0; }
  /**
   * Escolha na bifurcação do viaduto (tráfego; T06): 0 = sem escolha pendente,
   * 1 = segue na avenida (faixa 0), 2 = entra na rampa (faixa 1). Consumida na
   * captura ou ao passar do gotejo (gore); zerada no resync/respawn.
   */
  public viaIntent: number = 0;
  
  public speed: number = 0;
  public steer: number = 0;
  public lateral: number = 0;
  public receivingShove = false;
  
  public hp: number;
  public maxHp: number;
  public alive: boolean = true;
  public punctureTimer: number = 0;
  public sinceHit: number = 0;
  public contact: number = 0;
  readonly wallNormal = new THREE.Vector2();
  private flats?: Map<number, number>;

  get wheelContacts() { return this.visuals.wheelContacts; }
  get wheelTurn() { return this.visuals.turn; }
  get flatTires(): number { return this.flats?.size ?? 0; }
  set flatTires(count: number) {
    const n = Math.max(0, Math.min(32, Math.trunc(count)));
    if (!n) {
      this.flats?.clear();
      return;
    }
    this.flats ??= new Map();
    while (this.flats.size > n) this.flats.delete(this.flats.keys().next().value!);
    for (let i = 0; this.flats.size < n; i++) if (!this.flats.has(i)) this.flats.set(i, 0);
  }

  punctureWheel(index: number, lateral: number): boolean {
    this.flats ??= new Map();
    if (this.flats.has(index)) return false;
    this.flats.set(index, Math.abs(lateral) < 0.1 ? 0 : Math.sign(lateral));
    this.tireHealT = 0;
    return true;
  }

  get tirePull(): number {
    if (!this.flats) return 0;
    let bias = 0;
    for (const side of this.flats.values()) bias += side;
    return Math.max(-2, Math.min(2, bias)) * 0.065;
  }
  public tireHealT: number = 0;
  public speedMult: number = 1;
  public limiter: boolean = false;
  public drifting: boolean = false;
  public driftCarry: number = 0;
  public driftThrottle: number = 0;
  public driftKickT: number = 0;
  public driftSide: number = 0;
  public driftSpinT: number = 0;
  public slipAngle: number = 0;
  /** Ângulo (rad) em que este carro roda no drift — muda com pneu e acerto. */
  public get driftSpinSlip(): number { return this.physics.driftSpinSlip(this); }
  private readonly reverseTurn = new ReverseTurn();
  private readonly physics = new DriftModePhysics();
  public traumaTimer: number = 0;
  public impactRollingSpeed: number | null = null;
  public get impactSliding(): boolean { return this.impactRollingSpeed !== null; }
  public driveForce = 0;
  public spinRate: number = 0;
  public shakenT: number = 0;
  public signalT: number = 0;
  public braking: boolean = false;
  public wheelspin = 0;
  /** The handbrake is holding the rear wheels still. */
  public rearLocked = false;
  public engineLife = 1;
  public suspension?: import('./suspension/chassis').ChassisSuspension;
  public pitch: number = 0;
  public roll: number = 0;
  /**
   * Chassi separado das rodas (ver `rigSuspension`): é o grupo que recebe
   * pitch/roll. `null` = veículo ainda não montado, ou moto (inclina inteira).
   */
  public chassisPivot: THREE.Group | null = null;
  public wheelsRoot: THREE.Group | null = null;
  private readonly visuals = new VehicleVisuals();
  /** Ground height under a point (sidewalk, curb, road); set only for vehicles that may climb curbs. */
  public groundAt: ((x: number, z: number) => number) | null = null;
  /** Ground height last seen by `groundAt`; a change is a curb crossing. */
  public curbLevel = 0;
  public readonly push = new THREE.Vector2();
  public radius: number;
  public halfLen: number;
  public wheelbase: number;
  public get mass(): number { return this.spec.mass; }
  
  public color: number;
  public variant: number;
  public trim: number;
  public geoOpt: VehicleOptions;

  public mesh!: THREE.Group;
  public body!: THREE.Mesh | THREE.Group;
  public headLamp!: THREE.Mesh;
  public tailLamp!: THREE.Mesh;
  public reverseLamp!: THREE.Object3D;
  public beam!: THREE.Object3D;

  public blinkerL!: THREE.Group;
  public blinkerR!: THREE.Group;

  public wheelAngle: number = 0;
  public wheels: THREE.Mesh[] = [];
  public frontWheelPivots: THREE.Group[] = [];

  /** Cavalo mecânico: a carreta é um Vehicle próprio no trânsito; a malha dela é própria. */
  public trailer: Vehicle | null = null;
  public isTrailer = false;
  public tractor: Vehicle | null = null;
  public parked = false;
  public keep = false;

  // Police specific
  public sirenR?: THREE.Mesh;
  public sirenB?: THREE.Mesh;
  public sirenGlow?: THREE.Sprite;
  
  public night: boolean = false;
  
  constructor(role: VehicleRole, type: VehicleType, colorHex: number, opts: VehicleOptions = {}) {
    this.role = role;
    this.type = type;
    
    // `CONFIG.VEHICLES` é o ESPELHO em memória do catálogo do servidor: o `CatalogService`
    // reescreve esta tabela no boot (ver `espelharSpecsNoConfig`). Aqui só chega a cópia
    // compilada quando a API não respondeu (offline) — por isso a tabela é fallback, não fonte.
    const baseSpec = CONFIG.VEHICLES[type];
    this.spec = opts.customSpec ? opts.customSpec : { ...baseSpec };

    this.hp = this.spec.hp;
    this.maxHp = this.spec.hp;
    this.radius = this.spec.wid * 0.5 + 0.15;
    this.halfLen = this.spec.len * 0.5;
    this.wheelbase = this.spec.len * (type === 'kanjo' ? KANJO_WHEELBASE_RATIO : type === 'bus' ? BUS_WHEELBASE_RATIO : CONFIG.WHEELBASE_RATIO);

    this.color = colorHex;
    this.variant = opts.variant ?? Math.floor(Math.random() * 4);
    this.trim = opts.trim ?? 0;
    if (opts.instanceId) {
      this.instanceId = opts.instanceId;
    }
    
    let liveryId = opts.liveryId;
    let cargoColor = type === 'truck' ? (opts.cargo ?? colorHex) : undefined;
    
    // Caminhões: 10 liveries oficiais imutáveis (Sprunk, eCola, GoPostal, Logger, Mercado Solto, Jamaicanas, Ambreja, NudeBank, Itaó, Banco Caixão)
    if (type === 'truck') {
      liveryId = (opts.liveryId ?? Math.floor(Math.random() * TRUCK_LIVERY_COLORS.length)) % TRUCK_LIVERY_COLORS.length;
      // A cor da marca vem de `models/vehicle-liveries.ts` — a MESMA tabela que a fábrica usa.
      this.color = TRUCK_LIVERY_COLORS[liveryId];
      cargoColor = 0xeeeeee;
    }

    if (type === 'semi') {
      liveryId = (opts.liveryId ?? Math.floor(Math.random() * SEMI_LIVERY_COLORS.length)) % SEMI_LIVERY_COLORS.length;
      this.color = SEMI_LIVERY_COLORS[liveryId];
    }

    if (type === 'van' || type === 'bus') {
      const palette = VEHICLE_PAINTS[type];
      const fleetPaint = type === 'van' && role === 'traffic' && VAN_BRAND_PAINTS.includes(colorHex);
      this.color = fleetPaint ? colorHex : palette.find(color => color === colorHex) ?? palette[0];
      liveryId = undefined;
    }
    
    this.geoOpt = {
      police: role === 'police',
      trim: this.trim,
      variant: this.variant,
      cargo: cargoColor,
      liveryId: liveryId,
    };
  }

  public groundSpeed(): number {
    return Math.hypot(this.vel.x, this.vel.y);
  }

  /**
   * Cronômetro de imobilidade, atualizado uma vez por quadro para TODO veículo (jogador,
   * tráfego e viatura). É o que separa "carro na minha frente que vai andar" de "coisa
   * parada no meio da rua".
   */
  public trackStatic(dt: number): void {
    if (this.groundSpeed() < CONFIG.TRAFFIC_OBSTACLE_SPEED) this.staticT += dt;
    else this.staticT = 0;
  }

  public get driftBlocked(): boolean { return this.physics.driftContact.blocked; }

  public softContact(approach: number): void {
    this.physics.contactDrift(this, approach);
  }

  public applyImpulse(ix: number, iz: number, approach?: number): void {
    this.physics.applyImpulse(this, ix, iz, approach);
  }

  public decayPush(dt: number, gripK: number): void {
    this.physics.decayPush(this, dt, gripK);
  }

  public get usesDriftBrake(): boolean {
    return this.spec.cls !== 'heavy' && this.spec.cls !== 'bike';
  }

  public get groundProbeReach(): number {
    return this.visuals.wheelContacts.reduce((reach, { x, z, r }) => Math.max(reach, Math.hypot(x, z) + Math.SQRT2 * r), 0);
  }

  public offroadFraction(isOnRoad: boolean): number {
    return this.physics.offroadFraction(this, this.visuals.wheelContacts, isOnRoad);
  }

  public step(dt: number, ctl: VehicleControls, isOnRoad: boolean, grade: number = 0, adapter?: VehicleDriveAdapter): number {
    this.driveForce = this.wheelspin = 0;
    this.rearLocked = playerBrake.locks && this.role === 'player' && ctl.handbrake;
    if (!this.suspension?.contactDriven) adapter = headlessSuspension.standaloneStep(this, dt, adapter);
    if (this.impactSliding) {
      this.reverseTurn.reset();
      return stepImpactSlide(this, dt, adapter);
    }
    if (adapter?.road && !adapter.road.frontGrip && !adapter.road.rearGrip) return this.physics.coast(this, dt, adapter);
    stepSpin(this, dt);
    this.push.set(0, 0);
    const wheels = adapter?.wheels ?? this.visuals.wheelContacts;
    if (this.gutterProbe && dt > 0) {
      (this.gutter ??= new GutterContact()).step(this, this.suspension?.corners ?? wheels, this.gutterProbe, dt);
    } else this.gutter = undefined;
    if (this.reverseTurn.engage(this, ctl)) {
      const offroad = adapter?.offroad ?? this.physics.offroadFraction(this, wheels, isOnRoad);
      return this.reverseTurn.step(this, ctl, dt, grade, offroad, adapter);
    }
    return this.physics.step(this, wheels, dt, ctl, isOnRoad, grade, adapter);
  }

  public resolveWorldCollision(n: THREE.Vector2, dt: number = 1 / 60, surface?: typeof CONFIG.WALL_SURFACES.solid): number {
    return this.physics.resolveWorldCollision(this, n, dt, surface);
  }

  public respawn(): void {
    repairFinish(this);
    this.hp = this.maxHp;
    this.engineLife = 1;
    this.alive = true;
    this.clearSupport();
    this.viaIntent = 0;
    this.curbLevel = 0;
    this.speed = 0;
    this.steer = 0;
    this.lateral = 0;
    this.suspension?.reset();
    this.pitch = 0;
    this.roll = 0;
    this.vel.set(0, 0);
    this.push.set(0, 0);
    this.flatTires = this.tireHealT = this.punctureTimer = 0;
    this.contact = 0;
    this.speedMult = 1;
    this.limiter = false;
    this.drifting = false;
    this.driftCarry = 0;
    this.driftThrottle = 0;
    this.driftKickT = this.driftSide = this.driftSpinT = this.traumaTimer = 0;
    this.reverseTurn.reset();
    this.physics.resetDrift();
    this.braking = false;
    this.stun = 0;
    this.blocking = false;
    this.blockedTime = 0;
    this.overtake = 0;
    this.honkCd = 0;
    this.waiting = false;
    this.atLight = false;
    this.stopped = false;
    this.nearMissed = false;
    this.panic = 0;
    this.impactRollingSpeed = null;
    this.driveForce = this.wheelspin = 0;
    this.spinRate = 0;
    this.shakenT = 0;
    this.lane = 0;
    this.laneCd = 0;
    this.nextDir = null;
    this.turnActive = false;
    this.turnR = 0;
    this.turnSign = 0;
    this.turnA0 = 0;
    this.wantLane = -1;
    this.boxT = 0;
    this.claimKey = '';
    this.queueKey = '';
    this.stallT = 0;
    this.stopT = 0;
    this.queueLegit = false;
    this.jamT = 0;
    this.jamBlkId = '';
    this.jamBlkX = 0;
    this.jamBlkZ = 0;
    this.legitDepth = 0;
    this.sirenLatched = false;
    this.sirenIgnore = false;
    this.yieldT = 0;
    this.yieldCd = 0;
    this.lightKey = '';
    this.lightReact = 0;
    this.lightDecided = false;
    this.lightGo = false;
    this.escapeT = 0;
    this.escapeCd = 0;
    this.escapeSide = 0;
    this.maneuverMode = 'none';
    this.maneuverTimer = 0;
    this.maneuverTargetAngle = 0;
    this.maneuverExitDir[0] = 0;
    this.maneuverExitDir[1] = 1;
    this.staticT = 0;
    this.detour = 0;
    this.rerouteCd = 0;
    if (this.mesh) this.mesh.visible = true;
  }

  public damage(amount: number): number {
    this.hp -= amount;
    if (amount > 0) this.sinceHit = 0;
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
    }
    const hpRatio = this.hp / this.maxHp;
    if (this.visuals.applyDamageTint(this, hpRatio)) {
      if (hpRatio < 0.2) {
        if (this.fireTimer < 0) this.fireTimer = 10.0 + Math.random() * 10.0;
      } else {
        this.fireTimer = -1; // Caso tenha sido consertado
      }
    }

    return this.hp;
  }

  public rigSuspension(): void {
    this.visuals.rigSuspension(this);
  }

  public syncMesh(lampMatTail: THREE.Material, lampMatBrake: THREE.Material, dt: number = 0.016, distantSuspension = false): void {
    this.visuals.syncMesh(this, lampMatTail, lampMatBrake, dt, distantSuspension);
  }

  public drawEffects(graphics: VehicleEngineEffects): void {
    this.visuals.drawEffects(this, graphics);
  }

  public dispose(scene: THREE.Scene): void {
    this.visuals.dispose(this, scene);
  }
}
