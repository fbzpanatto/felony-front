import { integrity } from './game/integrity';
import { Injectable, signal, computed } from '@angular/core';
import { PoliceState } from '../models/types';
import { clamp } from '../models/utils';

type KeyboardThrottle = Readonly<{ linearity: number; saturation: number; selfAlign: boolean }>;
type ThrottlePercent = 'linearity' | 'saturation';

const THROTTLE_PREF_KEY = 'game_keyboard_throttle';
const DEFAULT_THROTTLE: KeyboardThrottle = { linearity: 0, saturation: 100, selfAlign: true };

function throttlePercent(setting: ThrottlePercent, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_THROTTLE[setting];
  return clamp(Math.round(value), setting === 'saturation' ? 10 : 0, 100);
}

function loadKeyboardThrottle(): KeyboardThrottle {
  try {
    const stored = JSON.parse(localStorage.getItem(THROTTLE_PREF_KEY) ?? 'null') as Partial<KeyboardThrottle> | null;
    return {
      linearity: throttlePercent('linearity', stored?.linearity),
      saturation: throttlePercent('saturation', stored?.saturation),
      selfAlign: stored?.selfAlign !== false,
    };
  } catch {
    return DEFAULT_THROTTLE;
  }
}

export type GpsTarget = 'oficina' | 'cofre' | 'casa' | 'destino';
export const GPS_ICONS: Record<GpsTarget, string> = {
  oficina: 'M14 4a6 6 0 0 0-7 8L3 17a2.8 2.8 0 0 0 4 4l5-5a6 6 0 0 0 8-7l-4 3-4-4 2-4Z',
  cofre: 'm8 2 2-1 2 1 2-1 2 1-2 5h-4ZM9 8h6c2 3 6 7 6 11 0 5-18 5-18 0 0-4 4-8 6-11Z',
  casa: 'm2 10 10-9 10 9-2 2-8-7-8 7Zm3 1 7-6 7 6v11h-5v-8h-4v8H5Z',
  destino: 'M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Zm0 10a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z',
};
export const GPS_LABELS: Record<GpsTarget, string> = { oficina: 'Oficina', cofre: 'Cofre', casa: 'Casa', destino: 'Destino' };
export const GPS_ARRIVE_M = 25;
/** `rumo`: compass bearing from the player (0 = N, 90 = E) when the list was built. */
export interface GpsPoint { key: string; kind: GpsTarget; x: number; z: number; dist: number; rumo: number; accessYaw?: number; minimumTurnRadius?: number }

@Injectable({
  providedIn: 'root'
})
export class GameStateService {
  public isGameStarted = signal(false);
  /** Fração real da etapa mensurável; null nas etapas sem contagem. */
  public loadingProgress = signal<number | null>(null);
  public loadingStage = signal('INICIANDO O MOTOR GRÁFICO');
  public loadingError = signal<string | null>(null);
  /** true quando o mundo está pronto; a tela de carregamento se dissolve a partir daqui. */
  public loadingDone = signal(false);

  public beginLoading(stage: string): void {
    this.loadingStage.set(stage);
    this.loadingProgress.set(null);
    this.loadingError.set(null);
    this.loadingDone.set(false);
  }

  public failLoading(error: unknown): void {
    console.error('[Loading] Falha ao preparar o jogo:', error);
    this.loadingProgress.set(null);
    this.loadingError.set('Não foi possível preparar o jogo. Recarregue para tentar novamente.');
    this.loadingDone.set(false);
  }
  public isPaused = signal(false);
  public isShopOpen = signal(false);
  /** Modal de Configurações aberto pela tela inicial. */
  public isSettingsOpen = signal(false);
  private readonly throttleSettings = signal(loadKeyboardThrottle());
  public readonly keyboardThrottle = this.throttleSettings.asReadonly();

  public setKeyboardThrottle(setting: ThrottlePercent, value: number): void {
    this.saveThrottle({ ...this.keyboardThrottle(), [setting]: throttlePercent(setting, value) });
  }

  public setSelfAlign(on: boolean): void {
    this.saveThrottle({ ...this.keyboardThrottle(), selfAlign: on });
  }

  private saveThrottle(settings: KeyboardThrottle): void {
    this.throttleSettings.set(settings);
    try {
      localStorage.setItem(THROTTLE_PREF_KEY, JSON.stringify(settings));
    } catch {}
  }

  public webglError = signal(false);


  public cash = signal(0);
  readonly pressedKeys = signal<readonly string[] | null>(null);
  public debugPos = signal<string | null>(null);
  public banked = signal(0);
  
  // Oficinas e Cofres
  public nearestWorkshopDist = signal(-1); // -1 means none nearby or not calculated
  public nearestVaultDist = signal(-1);
  public nearestHomeDist = signal(-1);
  public streetRespawn = signal<{ readonly cx: number; readonly cy: number } | null>(null);
  public nearestWorkshopBearing = signal(0);
  public nearestVaultBearing = signal(0);
  public nearestHomeBearing = signal(0);
  public nearestWorkshopMarkDist = signal(0);
  public nearestVaultMarkDist = signal(0);
  public nearestHomeMarkDist = signal(0);
  public isMapOpen = signal(false);
  public gpsTarget = signal<GpsPoint | null>(null);
  setStreetGpsTarget(target: (Pick<GpsPoint, 'x' | 'z' | 'accessYaw' | 'minimumTurnRadius'> & Partial<Pick<GpsPoint, 'kind'>>) | null): void {
    if (!target) {
      this.gpsTarget.set(null);
      return;
    }
    const { x, z, accessYaw, kind = 'destino' } = target;
    if (!Number.isFinite(x) || !Number.isFinite(z) || (accessYaw !== undefined && !Number.isFinite(accessYaw))) return;
    const dx = x - this.playerX(), dz = z - this.playerZ();
    this.gpsTarget.set({ key: `street:${x}:${z}`, kind, x, z, accessYaw, minimumTurnRadius: target.minimumTurnRadius, dist: Math.hypot(dx, dz), rumo: 180 - Math.atan2(dx, dz) * 180 / Math.PI });
  }
  /** Destinations offered by the M map, refreshed at HUD rate while it is open. */
  public mapServices = signal<GpsPoint[]>([]);
  public forceRebuild = signal(0);
  public playerCx = signal(0);
  public playerCy = signal(0);
  public playerX = signal(0);
  public playerZ = signal(0);
  /** Graus horários a partir do norte; contínuos para acompanhar voltas completas. */
  public navigationHeading = signal(0);
  /** Bearing of the screen's up direction; the minimap and compass rose turn with it so they match the view. */
  public mapHeading = signal(0);
  /** Street under the actor on the minimap, by name or OSM way id. */
  public readonly streetName = signal<string | null>(null);
  public homeChunkX = signal(0);
  public homeChunkY = signal(0);
  
  public speed = signal(0);
  private indicatedSpeed = signal<number | undefined>(undefined);
  public units = signal<'metric' | 'imperial'>('metric');
  public distance = signal(0);
  public gear = signal('D');
  public overLimit = signal(false);
  public limiter = signal(false);
  public driftCash = signal(0);
  public gains = signal<readonly { id: number, label: string, text: string, color: string }[]>([]);
  private gainTtl = new Map<number, number>();
  private gainSeq = 0;
  public driftRatio = signal(0);
  public driftState = signal<'off' | 'on' | 'spin'>('off');
  public driftDeg = signal(0);
  
  public wave = signal(1);
  public waveProgress = signal(0);

  
  public heat = signal(0);
  public wrongWay = signal(false);

  public unseen = signal(0);
  public inHideout = signal(false);
  public evasionProgress = signal(0);
  public searchLeft = signal(-1);
  
  // Progressão do jogador
  public hasWorkshop = signal(false);
  
  /** Estado dominante do esquadrão (FSM da polícia); null sem viaturas em ação. */
  public copState = signal<PoliceState | null>(null);
  private static readonly COP_STATE_TEXT: Readonly<Record<PoliceState, string>> = {
    patrol: 'PATRULHA', chase: 'PERSEGUIÇÃO', search: 'BUSCA', 'box-in': 'CERCO',
    pit: 'PIT', reverse: 'MANOBRA', crashed: '',
  };
  public copStateText = computed(() => {
    const s = this.copState();
    return s ? GameStateService.COP_STATE_TEXT[s] : '';
  });

  
  public boost = signal(100);
  public boostExhausted = signal(false);
  public hp = signal(100);
  public maxHp = signal(100);
  public busted = signal(0);

  public fireTimer = signal(-1);
  
  public toastText = signal('');
  public toastColor = signal('#2ff3ff');
  public toastOpacity = signal(0);

  public provokeSeq = signal(0);
  public provokeAmount = signal(0);

  public flashOpacity = signal(0);
  public flashColor = signal('#ff2b2b');

  public hintText = signal('');
  public hintOpacity = signal(0);

  // Relógio e trânsito
  public clock = signal('07:30');
  public daySegment = signal('MANHÃ');
  public rush = signal(0);
  public rushLabel = signal('LIVRE');

  public rushPercentage = computed(() => this.rush() * 100);
  public isRushHour = computed(() => this.rush() >= 0.6);

  /**
   * Tempo de vida das mensagens. Sem isto o toast ficava aceso para sempre — era por
   * isso que uma mensagem da partida anterior continuava na tela depois do reinício.
   */
  private static readonly TOAST_TTL = 2.8;
  private static readonly FLASH_TTL = 0.5;
  private toastT = 0;
  private flashT = 0;

  public fps = signal(60);
  readonly thirdPersonMarker = signal(false);
  readonly gMeter = signal(localStorage.getItem('game_g_meter') !== '0');
  readonly gX = signal(0);
  readonly gY = signal(0);

  public setGMeter(on: boolean): void {
    this.gMeter.set(on);
    try { localStorage.setItem('game_g_meter', on ? '1' : '0'); } catch {}
  }
  public quality = signal('HIGH');
  
  public isGameOver = signal(false);
  public gameOverReason = signal('');
  
  // Minimap bindings
  public minimapRef: HTMLCanvasElement | null = null;


  // Formatação em cache para aniquilar GC Spikes / Memory Leak
  private readonly moneyFormatter = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // Computed

  public totalMoney = computed(() => this.cash() + this.banked());
  public formattedCash = computed(() => '$' + this.moneyFormatter.format(this.cash()));
  public formattedBanked = computed(() => '$' + this.moneyFormatter.format(this.banked()));

  
  public speedForDisplay(speed: number): number { return Math.round(speed * (this.units() === 'imperial' ? 2.236936 : 3.6)); }
  public displaySpeed = computed(() => this.speedForDisplay(this.indicatedSpeed() ?? this.speed()));
  public displayUnit = computed(() => this.units() === 'imperial' ? 'mph' : 'km/h');
  
  private readonly health = integrity(this.hp, this.maxHp);
  public hpPercentage = this.health.hpPercentage;
  public isHpCritical = this.health.isHpCritical;
  public hpColor = this.health.hpColor;


  public formatDistance(meters: number): string {
    if (this.units() === 'imperial') {
      const mi = meters * 0.000621371;
      return mi < 0.1 ? Math.round(meters * 3.28084) + ' ft' : mi.toFixed(2) + ' mi';
    }
    const km = meters * 0.001;
    return km < 1 ? Math.round(meters) + ' m' : km.toFixed(2) + ' km';
  }

  showToast(text: string, color: string = '#2ff3ff') {
    this.toastText.set(text);
    this.toastColor.set(color);
    this.toastOpacity.set(1);
    this.toastT = GameStateService.TOAST_TTL;
  }

  private static readonly GAIN_COLORS = { drift: '#ffd23f', wrong: '#b02bff', speed: '#3dff9e', fail: '#ff2b2b' } as const;

  pushGain(label: string, text: string, kind: keyof typeof GameStateService.GAIN_COLORS, ttl = 2.4) {
    this.pushMessage(text, GameStateService.GAIN_COLORS[kind], ttl, label);
  }

  /** Mensagens do jogo no painel ao lado do velocímetro; repetir o texto do topo só renova o tempo. */
  pushMessage(text: string, color: string, ttl = 2.4, label = '') {
    const top = this.gains()[0];
    if (top && top.text === text && top.label === label) {
      this.gainTtl.set(top.id, Math.max(ttl, 1.8));
      return;
    }
    const id = this.gainSeq++;
    this.gainTtl.set(id, Math.max(ttl, 1.8));
    this.gains.update(list => [{ id, label, text, color }, ...list].slice(0, 5));
    for (const id of this.gainTtl.keys()) if (!this.gains().some(g => g.id === id)) this.gainTtl.delete(id);
  }

  provoked(amount: number) {
    this.provokeAmount.set(amount);
    this.provokeSeq.update(n => n + 1);
  }

  flash(color: string = '#ff2b2b') {
    this.flashColor.set(color);
    this.flashOpacity.set(1);
    this.flashT = GameStateService.FLASH_TTL;
  }

  /**
   * Envelhece as mensagens. O apagamento é UM set de opacidade para 0 — o CSS já tem
   * transition, então não há sinal mudando a cada quadro (e nem detecção de mudança
   * desnecessária no modo zoneless).
   */
  tickMessages(dt: number) {
    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0) { this.toastT = 0; this.toastOpacity.set(0); }
    }
    if (this.gainTtl.size > 0) {
      let expired = false;
      for (const [id, t] of this.gainTtl) {
        if (t - dt > 0) { this.gainTtl.set(id, t - dt); continue; }
        this.gainTtl.delete(id);
        expired = true;
      }
      if (expired) this.gains.update(list => list.filter(g => this.gainTtl.has(g.id)));
    }
    if (this.flashT > 0) {
      this.flashT -= dt;
      if (this.flashT <= 0) { this.flashT = 0; this.flashOpacity.set(0); }
    }
  }

  /** Zera tudo que é mensagem. Chamado em todo reinício/troca de tela. */
  clearMessages() {
    this.toastT = 0;
    this.flashT = 0;
    this.toastText.set('');
    this.toastOpacity.set(0);
    this.flashOpacity.set(0);
    this.hintText.set('');
    this.hintOpacity.set(0);
    this.gainTtl.clear();
    this.gains.set([]);
    this.driftCash.set(0);
  }

  toast(text: string, color: string = '#2ff3ff') {
    this.showToast(text, color);
  }



  update(state: Partial<{
    cash: number, banked: number, wave: number, waveProgress: number,
    speed: number, indicatedSpeed: number, gear: string, heat: number,
    copState: PoliceState | null, boost: number, boostExhausted: boolean,
    hp: number, maxHp: number, busted: number, limiter: boolean,
    overLimit: boolean, fireTimer: number, playerCx: number,
    playerCy: number, playerX: number, playerZ: number,

    // --- NOVOS CAMPOS AQUI ---
    unseen: number,
    inHideout: boolean,
    evasionProgress: number,
    searchLeft: number,
    driftRatio: number,
    driftState: 'off' | 'on' | 'spin',
    driftDeg: number,
    gX: number,
    gY: number
  }>) {
    if (state.cash !== undefined) this.cash.set(state.cash);
    if (state.banked !== undefined) this.banked.set(state.banked);
    if (state.wave !== undefined) this.wave.set(state.wave);
    if (state.waveProgress !== undefined) this.waveProgress.set(state.waveProgress);
    if (state.speed !== undefined) {
      this.speed.set(state.speed);
      this.indicatedSpeed.set(state.indicatedSpeed);
    }
    if (state.gear !== undefined) this.gear.set(state.gear);
    if (state.heat !== undefined) this.heat.set(state.heat);
    if (state.copState !== undefined) this.copState.set(state.copState);
    if (state.boost !== undefined) this.boost.set(state.boost);
    if (state.boostExhausted !== undefined) this.boostExhausted.set(state.boostExhausted);
    if (state.hp !== undefined) this.hp.set(state.hp);
    if (state.maxHp !== undefined) this.maxHp.set(state.maxHp);
    if (state.busted !== undefined) this.busted.set(state.busted);
    if (state.limiter !== undefined) this.limiter.set(state.limiter);
    if (state.overLimit !== undefined) this.overLimit.set(state.overLimit);
    if (state.fireTimer !== undefined) this.fireTimer.set(state.fireTimer);
    if (state.playerCx !== undefined) this.playerCx.set(state.playerCx);
    if (state.playerCy !== undefined) this.playerCy.set(state.playerCy);
    if (state.playerX !== undefined) this.playerX.set(state.playerX);
    if (state.playerZ !== undefined) this.playerZ.set(state.playerZ);

    // --- APLICAÇÃO DOS NOVOS CAMPOS ---
    if (state.unseen !== undefined) this.unseen.set(state.unseen);
    if (state.inHideout !== undefined) this.inHideout.set(state.inHideout);
    if (state.evasionProgress !== undefined) this.evasionProgress.set(state.evasionProgress);
    if (state.searchLeft !== undefined) this.searchLeft.set(state.searchLeft);
    if (state.driftRatio !== undefined) this.driftRatio.set(state.driftRatio);
    if (state.driftState !== undefined) this.driftState.set(state.driftState);
    if (state.driftDeg !== undefined) this.driftDeg.set(state.driftDeg);
    if (state.gX !== undefined) this.gX.set(Math.round(state.gX * 50) / 50);
    if (state.gY !== undefined) this.gY.set(Math.round(state.gY * 50) / 50);
  }
}
