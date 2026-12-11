import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { PlayerApiService } from './api/player-api.service';
import { ApiCatalog } from './api/api.types';
import { ORGANIC_LATERAL_G, ORGANIC_FACTORY_SPECS } from '../models/organic-vehicle-balance';
import { streetCityRequested } from './city/street-world';
import { CONFIG } from '../models/constants';
import { VehicleSpec, VehicleType } from '../models/types';

/**
 * Catálogo de REGRA DE NEGÓCIO vindo do servidor (fonte da verdade).
 *
 * Carregado no boot (app initializer). Se a API estiver fora (offline,
 * dev sem backend), cai no fallback local compilado (`CONFIG`) — o jogo
 * segue jogável, mas sem persistência e sem autoridade de economia.
 *
 * O front NUNCA mais edita estes valores localmente: balanceamento muda no
 * backend (`seed/catalog.data.ts`) e chega aqui via API.
 *
 * ⚠️ ESPELHO: ao carregar, as specs são escritas de volta em `CONFIG.VEHICLES`
 * (ver `espelharSpecsNoConfig`). Muita coisa lê aquela tabela DIRETO — o construtor de
 * `Vehicle` (spec do trânsito e da polícia), `buildBody`/`buildLamps` da fábrica (a malha
 * é feita dessas dimensões), `escalation.ts` e o menu — e nenhuma tem DI para chegar aqui.
 * Sem o espelho, o carro do jogador (que passa por `specDe`) e os da IA (que leem `CONFIG`)
 * podiam ter dimensões diferentes: em 2026-09-28 a geometria divergia em 31/31 tipos e o
 * MESMO `type` tinha dois tamanhos, dois raios de colisão e dois `halfLen` conforme quem
 * dirigia — e o carro do jogador ainda mudava de tamanho conforme a API respondesse ou não.
 */
@Injectable({ providedIn: 'root' })
export class CatalogService {
  private readonly api = inject(PlayerApiService);

  /** true quando o catálogo veio do servidor (não do fallback local). */
  public readonly online = signal(false);

  private catalogo: ApiCatalog | null = null;

  /** Specs no formato que o motor de física já consome (camelCase). */
  private specs: Record<string, VehicleSpec> = CONFIG.VEHICLES as Record<string, VehicleSpec>;

  public async carregar(): Promise<void> {
    try {
      this.catalogo = await firstValueFrom(this.api.getCatalog());
      this.specs = Object.fromEntries(
        this.catalogo.vehicles.map((v) => [v.type, {
          maxSpeed: v.max_speed, accel: v.accel, mass: v.mass, hp: v.hp,
          len: v.len, wid: v.wid, hgt: v.hgt, cls: v.cls_code as VehicleSpec['cls'],
          brake: v.brake, grip: v.grip, steerRate: v.steer_rate, steerMax: v.steer_max,
          driftGrip: v.drift_grip, offroadMult: v.offroad_mult, maxLateralG: v.max_lateral_g,
          drivetrain: v.drivetrain ?? undefined,
          powerOversteer: v.power_oversteer,
        }]),
      );
      // Espelha na tabela compilada: é o que faz IA, malha e UI concordarem com o servidor.
      // O `prewarmAllAsync` da fábrica roda depois do boot (game-loop), então o cache de
      // geometria já é construído com estes valores — não com a cópia compilada.
      this.online.set(true);
    } catch {
      // Offline: mantém CONFIG local e segue o jogo (sem persistência).
      this.online.set(false);
    }
    if (streetCityRequested()) {
      this.specs = { ...CONFIG.VEHICLES, ...this.specs };
      for (const type of Object.keys(ORGANIC_LATERAL_G) as VehicleType[]) {
        this.specs[type] = { ...this.specs[type], ...ORGANIC_FACTORY_SPECS[type], maxLateralG: ORGANIC_LATERAL_G[type] };
      }
    }
    espelharSpecsNoConfig(this.specs);
  }

  /** Spec base de fábrica (sem upgrades). Substitui o acesso direto a CONFIG.VEHICLES. */
  public specDe(type: VehicleType): VehicleSpec {
    return this.specs[type] ?? (CONFIG.VEHICLES as Record<string, VehicleSpec>)[type];
  }

  public get cardexCatalog() {
    return this.catalogo?.cardex ?? null;
  }

  /** Peças mecânicas (motor, turbo, freio, suspensão, chassi). */
  public get partsCatalog() {
    return this.catalogo?.parts ?? null;
  }

  public get rules() {
    return this.catalogo?.rules ?? null;
  }
}

/**
 * Escreve as specs vindas do servidor na tabela compilada (`CONFIG.VEHICLES`).
 *
 * Com isto a tabela local deixa de ser uma SEGUNDA FONTE e passa a ser o espelho em memória
 * do catálogo — preservada apenas como fallback de boot quando a API não responde (offline).
 *
 * Um único ponto de escrita, e todos os leitores diretos de `CONFIG.VEHICLES` (construtor de
 * `Vehicle`, `buildBody`/`buildLamps` da fábrica, `escalation.ts`, menus) passam a ver a
 * mesma verdade. Tipos que o servidor mandar e o front não conhecer são ignorados com aviso:
 * aceitá-los faria `Object.keys(CONFIG.VEHICLES)` crescer e a fábrica tentar montar a malha de
 * um veículo que não existe aqui.
 */
export function espelharSpecsNoConfig(specs: Record<string, VehicleSpec>): void {
  const alvo = CONFIG.VEHICLES as unknown as Record<string, VehicleSpec>;
  for (const [tipo, spec] of Object.entries(specs)) {
    if (tipo in alvo) alvo[tipo] = spec;
    else console.warn(`[CatalogService] o catálogo trouxe o tipo "${tipo}" e o front não o conhece — ignorado`);
  }
}
