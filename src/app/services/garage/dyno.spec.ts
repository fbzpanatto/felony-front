import { applyPartMods } from '../../models/part';
import { PART_BY_ID } from './parts-catalog';
import { CONFIG } from '../../models/constants';
import { Vehicle, realTopSpeed } from '../../models/vehicle';
import type { VehicleSpec } from '../../models/types';
import { computeTrueStats, indiceDeBuild, linhasDyno } from './dyno';

/**
 * GUARDA DE PARIDADE dyno × pista (TUNNING P1.2).
 *
 * O dyno promete "o número do painel é o número do velocímetro". Estes testes
 * existem porque a versão analítica original divergia da pista no único lugar
 * que o jogador mais olha: velocidade. As regras cobradas aqui:
 *
 *  1. A final sustentada é a fórmula do PRÓPRIO `Vehicle` (`realTopSpeed`).
 *  2. O 0–100 do dyno bate com um `Vehicle` DE VERDADE rodando `step()` quadro
 *     a quadro — com e sem nitro (o boost muda vmax/accel via `speedMult`).
 *  3. O nitro aparece: pico N2O > final sustentada, e frasco melhor = pico maior.
 *
 * Se a física do `Vehicle.step` mudar, este teste muda junto — é o alarme que
 * impede o painel de voltar a mentir.
 */

const DT = CONFIG.FIXED_DT;
const V100 = 100 / 3.6;
const CTL = { throttle: 1, brake: 0, steer: 0, handbrake: false };

/** Roda um Vehicle de verdade até cruzar 100 km/h (ou estourar o teto de tempo). */
function time100DoVehicle(spec: VehicleSpec, comBoost: boolean): number {
  const v = new Vehicle('player', 'sedan', 0xffffff, { customSpec: { ...spec } });
  let tanque = comBoost ? CONFIG.BOOST_MAX : 0;
  let t = 0;
  while (t < 45) {
    const boosting = comBoost && tanque > 0;
    // É exatamente o que o PlayerDriving faz a cada quadro com o Shift segurado.
    v.speedMult = boosting ? CONFIG.BOOST_MULT * (1 + (spec.boostPower ?? 0) / 100) : 1;
    v.step(DT, CTL, true);
    t += DT;
    if (boosting) tanque -= (CONFIG.BOOST_DRAIN / (1 + (spec.boostDuration ?? 0) / 100)) * DT;
    if (v.groundSpeed() >= V100) return t;
  }
  return Infinity;
}

describe('dyno — paridade com a pista', () => {
  const sedan = CONFIG.VEHICLES['sedan'];

  function fitted(type: 'bavarian' | 'sedan', id: string) {
    const spec = { ...CONFIG.VEHICLES[type] };
    applyPartMods(spec, [PART_BY_ID.get(id)!.mods]);
    return computeTrueStats(spec);
  }

  it('keeps launch, balanced gearing and top speed distinct on the Bavarian', () => {
    const short = fitted('bavarian', 'gearbox-short');
    const sequential = fitted('bavarian', 'gearbox-seq');
    const long = fitted('bavarian', 'gearbox-long');
    expect(short.time100).toBeLessThan(sequential.time100);
    expect(sequential.time100).toBeLessThan(long.time100);
    expect(long.trueMaxSpeed).toBeGreaterThan(sequential.trueMaxSpeed);
    expect(sequential.trueMaxSpeed).toBeGreaterThan(short.trueMaxSpeed);
  });

  it('rewards sustained boost on the sedan and burst power on the Bavarian', () => {
    expect(fitted('sedan', 'nitro-direct').time100Boost).toBeLessThan(fitted('sedan', 'nitro-proto').time100Boost);
    expect(fitted('bavarian', 'nitro-proto').time100Boost).toBeLessThan(fitted('bavarian', 'nitro-direct').time100Boost);
  });

  it('final sustentada é a fórmula do próprio Vehicle (fonte única)', () => {
    const t = computeTrueStats(sedan);
    expect(t.trueMaxSpeed).toBeCloseTo(realTopSpeed(sedan), 10);
    // Sem boost a pista e o dyno dizem a mesma coisa.
    expect(t.trueMaxSpeed).toBeLessThan(sedan.maxSpeed);
  });

  it('0–100 do dyno bate o Vehicle.step quadro a quadro (±3%)', () => {
    const pista = time100DoVehicle(sedan, false);
    const dyno = computeTrueStats(sedan);
    expect(dyno.time100).toBeGreaterThan(0);
    expect(Math.abs(pista - dyno.time100) / dyno.time100).toBeLessThan(0.03);
  });

  it('0–100 N2O do dyno bate o Vehicle.step com speedMult de boost (±5%)', () => {
    const pista = time100DoVehicle(sedan, true);
    const dyno = computeTrueStats(sedan);
    expect(Math.abs(pista - dyno.time100Boost) / dyno.time100Boost).toBeLessThan(0.05);
    // E é MESMO mais rápido que sem nitro — senão a linha não deveria existir.
    expect(dyno.time100Boost).toBeLessThan(dyno.time100 * 0.9);
  });

  it('pico N2O supera a final sustentada e cresce com o frasco', () => {
    const fabrica = computeTrueStats(sedan);
    expect(fabrica.boostMaxSpeed).toBeGreaterThan(fabrica.trueMaxSpeed * 1.1);

    const comT1 = fitted('sedan', 'nitro-junk');
    const comT4 = fitted('sedan', 'nitro-proto');
    expect(comT1.boostMaxSpeed).toBeGreaterThan(fabrica.boostMaxSpeed);
    expect(comT4.boostMaxSpeed).toBeGreaterThan(comT1.boostMaxSpeed);
    expect(comT4.time100Boost).toBeLessThan(comT1.time100Boost);
  });

  it('includes the heavy launch response in the boosted sprint', () => {
    const truck = { ...CONFIG.VEHICLES.truck, accel: 10, boostPower: 60, boostDuration: 80 };
    const onRoad = time100DoVehicle(truck, true);
    expect(Number.isFinite(onRoad)).toBeTrue();
    expect(computeTrueStats(truck).time100Boost).toBeCloseTo(onRoad, 8);
  });

  it('carro lento demais para 100 km/h devolve Infinity (o painel mostra N/A)', () => {
    // Ônibus: final sustentada ≈ 78 km/h — nunca cruza 100 sem boost.
    const bus = computeTrueStats(CONFIG.VEHICLES['bus']);
    expect(bus.time100).toBe(Infinity);
  });

  it('linhasDyno: melhoria e piora sinalizadas nos dois sentidos', () => {
    const antes = computeTrueStats(sedan);
    const depois = computeTrueStats({
      ...sedan, maxSpeed: sedan.maxSpeed * 1.1, accel: sedan.accel * 1.1, mass: sedan.mass * 1.05,
    });
    const linhas = linhasDyno(antes, depois, 0, 200);
    const por = (label: string) => linhas.find((l) => l.label === label);

    expect(por('FINAL')!.melhor).toBe(true);
    expect(por('0–100')!.melhor).toBe(true);
    expect(por('PESO')!.melhor).toBe(false);      // engordou: pior
    expect(por('ÍNDICE')!.melhor).toBe(true);
    expect(por('CURVA')!.melhor).toBeNull();      // intocado: sem cor
    // O dyno fala a língua da pista: hp é LATARIA, não potência.
    expect(por('LATARIA (PV)')).toBeTruthy();
    expect(por('POTÊNCIA')).toBeUndefined();
  });

  it('índice de build: 25 pontos por tier (T4 completa = 800)', () => {
    expect(indiceDeBuild(0)).toBe(0);
    expect(indiceDeBuild(8 * 4)).toBe(800);
  });
});
