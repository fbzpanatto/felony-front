import { WorkshopComponent } from '../workshop/workshop.component';
import {
  ChangeDetectionStrategy, Component, computed, inject, input, signal,
} from '@angular/core';
import { GameStateService } from '../../services/game-state.service';
import { GarageService } from '../../services/garage.service';
import { PartsService } from '../../services/parts.service';
import {
  GRUPO_DO_EIXO, SETUP_ADVANCED_UI, SETUP_AXES_UI, SETUP_PRESETS, desbloqueiosDoAvancado,
  type AdvancedField, type CarSetup, type SetupAdvancedGroupUi, type SetupAdvancedFieldUi,
  type SetupAxis, type SetupAxisUi, type SetupPreset,
} from '../../models/car-setup';
import { computeTrueStats, indiceDeBuild, linhasDyno, type DynoRow } from '../../services/garage/dyno';

@Component({
  selector: 'app-parts-bench',
  standalone: true,
  imports: [WorkshopComponent],
  templateUrl: './parts-bench.component.html',
  styleUrl: './parts-bench.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PartsBenchComponent {
  public readonly parts = inject(PartsService);
  public readonly garage = inject(GarageService);
  public readonly gameState = inject(GameStateService);

  public readonly carId = input.required<string | null>();
  public readonly only = input.required<'parts' | 'setup' | 'dyno'>();

  public readonly build = computed(() => this.parts.buildRating(this.carId()));
  // ── Acerto (TUNNING P0.6): seletores de 3 posições + presets de um clique ────
  public readonly positions = [-2, 0, 2] as const;
  public readonly presetHints: Record<string, string> = {
    drift: 'Saída rápida e traseira solta',
    equilibrado: 'Resposta de fábrica',
    grip: 'Mais aderência no asfalto',
  };

  public positionIndex(value: number): number {
    return Math.sign(value) + 1;
  }

  public readonly axes = SETUP_AXES_UI;
  public readonly presets = SETUP_PRESETS;

  // ── Ajuste AVANÇADO (Fase 2, TUNNING §5.4.3): drawer com os campos que ────
  // as peças instaladas liberam; slider simples mostra CUSTOM quando o fino ─
  // do grupo dele está mexido, com "voltar ao centro". ──────────────────────
  public readonly advGroups = SETUP_ADVANCED_UI;
  public readonly avancadoAberto = signal(false);

  /** O acerto atual do carro (centro de fábrica quando nunca mexeu). */
  public readonly setup = computed<CarSetup>(() => this.garage.setupDo(this.carId()));

  /**
   * Campos avançados liberados pelas PEÇAS do carro (TUNNING §5.4.4: "só
   * aparece o que a peça permite"). Reativo: trocou a peça, o drawer abre/
   * fecha campos na hora — e o efeito some do spec pela mesma regra.
   */
  public readonly desbloqueios = computed(() => desbloqueiosDoAvancado(this.garage.tiersDePecas(this.carId())));

  /** Preset cujos três eixos batem exatamente com o acerto atual (ou nenhum). */
  public readonly presetAtivo = computed<string | null>(() => {
    const s = this.setup();
    if (s.advanced) return null; // com ajuste fino, nenhum preset puro bate
    for (const p of this.presets) {
      if (p.setup.marcha === s.marcha && p.setup.curva === s.curva && p.setup.suspensao === s.suspensao) {
        return p.id;
      }
    }
    return null;
  });

  /**
   * DYNO (TUNNING P1.2): o que o dinheiro comprou. ANTES = base × PF (sem
   * peças nem acerto); DEPOIS = o spec efetivo completo. Os números são
   * SIMULADOS com o mesmo passo do `Vehicle.step` (ver `garage/dyno.ts`) —
   * inclusive o nitro (0–100 e final N2O), senão o painel mente o que o
   * carro faz na pista. Índice de build = Σ tiers × 25.
   */
  public readonly dynoLinhas = computed<DynoRow[]>(() => {
    const id = this.carId();
    if (!id) return [];
    const antes = this.garage.specSemPecas(id);
    const depois = this.garage.getModifiedVehicleSpec(id);
    if (!antes || !depois) return [];
    return linhasDyno(computeTrueStats(antes), computeTrueStats(depois, antes.driftGrip), 0, indiceDeBuild(this.build().power));
  });

  readonly dynoHighlights = computed(() => {
    const highlights = ['FINAL', '0–100', 'CURVA'];
    return highlights.flatMap(label => this.dynoLinhas().filter(line => line.label === label));
  });

  readonly dynoDetails = computed(() => this.dynoLinhas().filter(line => !this.dynoHighlights().includes(line)));

  // ── Acerto: presets de um clique e paradas clicáveis (clique E teclado) ───

  public aplicarPreset(preset: SetupPreset): void {
    const id = this.carId();
    if (!id) {
      this.gameState.toast('SEM CARRO NA GARAGEM — ESCOLHA UM VEÍCULO', '#ffd23f');
      return;
    }
    // Preset é a intenção MACRO pura: zera também o ajuste fino (Fase 2).
    this.garage.salvarSetup(id, { ...preset.setup });
  }

  /**
   * Move um eixo DIRETO para a parada clicada (-2..2). O MACRO reescreve o
   * fino (decisão §8): mexer no slider zera os campos avançados do grupo
   * dele — o acerto nunca carrega duas intenções contraditórias no mesmo eixo.
   */
  public pararEm(eixo: SetupAxis, valor: number): void {
    const id = this.carId();
    if (!id) return;
    const setup: CarSetup = { ...this.setup(), [eixo]: valor };
    const advanced = { ...setup.advanced };
    for (const campo of GRUPO_DO_EIXO[eixo]) delete advanced[campo];
    setup.advanced = advanced;
    this.garage.salvarSetup(id, setup);
  }

  // ── Ajuste AVANÇADO (Fase 2): passos por campo, CUSTOM e resets ──────────

  /** Valor atual do campo (diffLock tem neutro 50; os demais, 0). */
  public valorDoCampo(campo: AdvancedField): number {
    const v = this.setup().advanced?.[campo];
    return campo === 'diffLock' ? v ?? 50 : v ?? 0;
  }

  /** Índice -2..2 do campo na régua de 5 paradas (diffLock: (v−50)/25). */
  public indiceDoCampo(campo: AdvancedField): number {
    const v = this.valorDoCampo(campo);
    return campo === 'diffLock' ? (v - 50) / 25 : v;
  }

  /** Move um campo avançado para a parada clicada (-2..2). */
  public pararAvancadoEm(campo: AdvancedField, indice: number): void {
    const id = this.carId();
    if (!id) return;
    const valor = campo === 'diffLock' ? 50 + indice * 25 : indice;
    const setup = this.setup();
    this.garage.salvarSetup(id, { ...setup, advanced: { ...setup.advanced, [campo]: valor } });
  }

  /** Setas do teclado andam uma parada por vez, como nos sliders simples. */
  public onAdvKey(event: KeyboardEvent, campo: AdvancedField): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const atual = this.indiceDoCampo(campo);
    this.pararAvancadoEm(campo, this.positions[Math.min(2, Math.max(0, this.positionIndex(atual) + delta))]);
  }

  /** O grupo inteiro está no neutro? (controla o "voltar ao preset"). */
  public grupoZerado(grupo: SetupAdvancedGroupUi): boolean {
    const advanced = this.setup().advanced;
    return !grupo.fields.some((f) => advanced?.[f.key] !== undefined);
  }

  /** "Voltar ao preset" do grupo (TUNNING §5.4.3): zera só os campos dele. */
  public resetGrupo(grupo: SetupAdvancedGroupUi): void {
    const id = this.carId();
    if (!id) return;
    const setup = this.setup();
    const advanced = { ...setup.advanced };
    for (const f of grupo.fields) delete advanced[f.key];
    this.garage.salvarSetup(id, { ...setup, advanced });
  }

  /**
   * CUSTOM do eixo simples (TUNNING §5.4.3): algum campo avançado do grupo
   * dele está fora do neutro — o slider mostra o ponto CUSTOM com "voltar
   * ao centro".
   */
  public eixoCustom(eixo: SetupAxis): boolean {
    const advanced = this.setup().advanced;
    return !!advanced && GRUPO_DO_EIXO[eixo].some((campo) => advanced[campo] !== undefined);
  }

  /** "Voltar ao centro" do CUSTOM: zera o grupo avançado do eixo. */
  public resetEixoCustom(eixo: SetupAxis): void {
    const id = this.carId();
    if (!id) return;
    const setup = this.setup();
    const advanced = { ...setup.advanced };
    for (const campo of GRUPO_DO_EIXO[eixo]) delete advanced[campo];
    this.garage.salvarSetup(id, { ...setup, advanced });
  }

  /** A frase de consequência da parada ATUAL do campo avançado. */
  public dicaDoCampo(campo: SetupAdvancedFieldUi): string {
    return campo.dicas[this.positionIndex(this.indiceDoCampo(campo.key))];
  }

  /** Setas do teclado andam uma parada por vez — o slider nunca exige arrasto. */
  public onAxisKey(event: KeyboardEvent, eixo: SetupAxis): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const atual = this.setup()[eixo];
    this.pararEm(eixo, this.positions[Math.min(2, Math.max(0, this.positionIndex(atual) + delta))]);
  }

  /** A frase de consequência da parada atual do eixo. */
  public dicaDoEixo(eixo: SetupAxisUi): string {
    return eixo.dicas[this.positionIndex(this.setup()[eixo.key])];
  }
}
