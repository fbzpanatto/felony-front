import { isDevMode, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { CONFIG } from '../../models/constants';
import { clamp } from '../../models/utils';
import { GameStateService } from '../game-state.service';

/**
 * CALIBRAGEM AO VIVO DA RAIVA DO TRÂNSITO — "dev tools" do `ng serve`.
 *
 * CONTRATO
 *
 *   - **O que É:** o atalho de teclado (`-`, `=`, `0`) que ajusta `CONFIG.TRAFFIC_ROAD_RAGE`
 *     com o jogo rodando, a rampa enquanto a tecla está segurada, o toast de aviso e a memória
 *     em `localStorage` (descartada quando o valor do `constants.ts` muda).
 *   - **O que NÃO é:** não conhece o laço, o jogador nem o trânsito — só escreve no `CONFIG` e
 *     avisa pelo `GameStateService`. Não decide a trava de produção sozinho: a trava dupla
 *     (`environment.production`/`isDevMode()`) é avaliada aqui, mas o `devTools` que o laço
 *     consulta para chamar `tickRoadRage` continua no serviço (os harness de `tools/perf` o leem
 *     em `window.__nh.devTools`).
 *   - **Invariante:** `rageFileValue` é o valor do `constants.ts` no instante em que o serviço
 *     é construído (esta classe nasce como campo dele, antes do construtor rodar
 *     `restoreRoadRage`). O `GameLoopService` mantém uma ponte `setRoadRage` com a mesma
 *     assinatura porque o harness `traffic-staged-box-block` a chama por `window.__nh`.
 */
export class RoadRage {
  constructor(
    private readonly document: Document,
    private readonly gameState: GameStateService,
  ) {}

  /**
   * Atalho para ajustar `CONFIG.TRAFFIC_ROAD_RAGE` dirigindo — SÓ existe em `ng serve`.
   *
   * A trava é dupla e é avaliada UMA vez, na montagem dos listeners:
   *   * `environment.production` — o build de produção (e o `npm run test:prod`, que roda
   *     a configuração `local-prod`) troca o arquivo de environment por um com
   *     `production: true`;
   *   * `isDevMode()` — falso em build otimizado.
   * Em qualquer um dos dois casos, esta função sai na primeira linha e **nada** é
   * registrado: o trânsito roda exatamente com o valor do `constants.ts`, sem atalho,
   * sem localStorage, sem toast.
   *
   * Teclas (segure para rampear, ~0,6× por segundo; toque para passos de 0,1):
   *   `-` (Minus)  = menos raiva (trânsito mais paciente)
   *   `=` (Equal)  = mais raiva (trânsito mais impaciente)
   *   `0` (Digit0) = volta ao valor escrito no `constants.ts` (a fonte de verdade)
   */
  setupRoadRageKeys(): void {
    if (environment.production || !isDevMode()) return;
    this.restoreRoadRage();
    const view = this.document.defaultView;
    if (!view) return;
    view.addEventListener('keydown', (e) => {
      if (e.code !== 'Minus' && e.code !== 'Equal' && e.code !== 'Digit0') return;
      if (e.code === 'Digit0') {
        this.rageDir = 0;
        this.setRoadRage(this.rageFileValue, true, 'VALOR DO constants.ts');
        return;
      }
      const dir = e.code === 'Equal' ? 1 : -1;
      this.rageDir = dir;
      // Toque dá um passo discreto na hora (funciona até com o jogo pausado);
      // segurar continua rampeando pelo `tickRoadRage`.
      if (!e.repeat) this.setRoadRage(CONFIG.TRAFFIC_ROAD_RAGE + dir * 0.1, true);
    });
    view.addEventListener('keyup', (e) => {
      if (e.code === 'Minus' || e.code === 'Equal') this.rageDir = 0;
    });
    // Perder o foco no meio de um toque não pode deixar a rampa ligada.
    view.addEventListener('blur', () => { this.rageDir = 0; });
  }

  /** Rampa enquanto a tecla está segurada (chamada pelo `loop`, com dt). */
  tickRoadRage(dt: number): void {
    if (!this.rageDir) { this.rageToastT = 0; return; }
    this.rageToastT += dt;
    const notify = this.rageToastT >= 0.25;   // 4 toasts por segundo no máximo
    if (notify) this.rageToastT = 0;
    this.setRoadRage(CONFIG.TRAFFIC_ROAD_RAGE + this.rageDir * dt * 0.6, notify);
  }

  /** Aplica o valor (limitado a [0.1, 5]) e memoriza para o próximo `ng serve`. */
  setRoadRage(value: number, notify: boolean, note = ''): void {
    const next = clamp(value, 0.1, 5);
    if (next === CONFIG.TRAFFIC_ROAD_RAGE) return;
    CONFIG.TRAFFIC_ROAD_RAGE = next;
    this.level.set(next);
    try {
      // Memoriza junto com o valor do ARQUIVO: se você editar o `constants.ts`, a
      // memória é descartada no próximo boot (o arquivo é a fonte de verdade). Sem
      // isso, "editei para 5.0" era encoberto por um 1.28 memorizado de uma sessão
      // antiga — e o teste no `ng serve` media outra coisa.
      this.document.defaultView?.localStorage?.setItem('traffic.roadRage',
        JSON.stringify({ v: next, file: this.rageFileValue.toFixed(2) }));
    } catch { /* localStorage bloqueado: só perde a memória, não o ajuste */ }
    if (notify) {
      const tag = note || (next === 1 ? 'CALIBRADO' : (next > 1 ? 'MAIS IMPACIENTE' : 'MAIS PACIENTE'));
      this.gameState.toast(`TRÂNSITO: RAIVA ${next.toFixed(2)}× — ${tag} (tempos em ${Math.round(100 / next)}%)`, next > 1 ? '#ff8a3d' : '#6ee7d1');
    }
  }

  /**
   * Devolve o valor memorizado pelo atalho (só roda em `ng serve`).
   * Se o `TRAFFIC_ROAD_RAGE` do arquivo mudou desde a gravação, a memória é jogada fora:
   * quem editou o `constants.ts` quer ver o valor NOVO, não o ajuste da sessão passada.
   */
  private restoreRoadRage(): void {
    try {
      const raw = this.document.defaultView?.localStorage?.getItem('traffic.roadRage');
      if (!raw) return;
      let v = NaN;
      let file = '';
      try {
        const parsed = JSON.parse(raw) as { v?: unknown; file?: unknown };
        v = Number(parsed && parsed.v);
        file = parsed && parsed.file != null ? String(parsed.file) : '';
      } catch {
        v = Number(raw);   // formato antigo (só o número)
      }
      if (!isFinite(v) || v <= 0) return;
      if (file && file !== this.rageFileValue.toFixed(2)) {
        this.document.defaultView?.localStorage?.removeItem('traffic.roadRage');
        return;
      }
      const next = clamp(v, 0.1, 5);
      if (next === CONFIG.TRAFFIC_ROAD_RAGE) return;
      CONFIG.TRAFFIC_ROAD_RAGE = next;
      this.level.set(next);
      this.gameState.toast(`TRÂNSITO: RAIVA ${next.toFixed(2)}× (memorizada; tecla 0 volta a ${this.rageFileValue.toFixed(2)})`, '#ffd23f');
    } catch { /* sem localStorage, segue com o valor do constants.ts */ }
  }

  private rageDir = 0;        // -1 diminui, +1 aumenta (enquanto a tecla está segurada)
  private rageToastT = 0;     // acumulador para não metralhar toast
  /** `TRAFFIC_ROAD_RAGE` como veio do `constants.ts` (o `0` volta para cá). */
  private readonly rageFileValue = CONFIG.TRAFFIC_ROAD_RAGE;
  readonly level = signal(CONFIG.TRAFFIC_ROAD_RAGE);
}
