/**
 * HUD: distâncias de casa, oficina e cofre, minimapa e relógio/fase do dia.
 *
 * CONTRATO
 * - Para que serve: transformar um SNAPSHOT explícito do estado em escrita de HUD — as
 *   distâncias de casa, oficina e cofre, o minimapa no canvas 2D e relógio/fase do dia.
 * - O que NÃO faz: não conhece o `GameLoopService`, o laço, o player, a cidade, o tráfego nem
 *   a polícia (só recebe os DADOS deles, por tipo estrutural); não decide a cadência do HUD
 *   (quem chama é o laço, a 20 Hz); não guarda estado próprio entre chamadas; não lê `this`.
 * - Invariante: ENTRA snapshot, SAI escrita — e só nos destinos DECLARADOS: o canvas 2D
 *   recebido e os signals passados via interface estreita (`*Sink`).
 *
 * Mapa (o método privado continua no serviço, agora delegando):
 *   updateHudDistances  → writeHudDistances
 *   updateMinimap       → drawMinimap
 *   updateClockHud      → writeClockHud
 */
import { CONFIG } from '../../models/constants';
import { clockText, daySegment, rushFactor, rushLabel } from '../../models/daytime';
import { nearestGridService } from '../../models/service-grid';

/** Sinal só-escrita: o mínimo que o HUD precisa de um `WritableSignal` (sem tocar em `this`). */
export interface NumberSink { set(v: number): void }
export interface StringSink { set(v: string): void }

/** Ponto no plano do mundo, como o HUD o lê. */
export interface WorldPointLike { x: number; z: number }

export interface MinimapCopLike { id: string; alive: boolean; isBlock: boolean; pos: { x: number; y: number } }

export interface HudDistancesSnapshot {
  elapsed: number;
  homeChunkX: number;
  homeChunkY: number;
  /** Holograma do chunk no mundo (onde o ícone da bússola aponta). */
  markerAt: (cx: number, cy: number, out: { x: number; z: number }) => void;
}

export interface HudDistancesSink {
  nearestWorkshopDist: NumberSink;
  nearestVaultDist: NumberSink;
  nearestHomeDist: NumberSink;
  nearestWorkshopBearing: NumberSink;
  nearestVaultBearing: NumberSink;
  nearestHomeBearing: NumberSink;
  nearestWorkshopMarkDist: NumberSink;
  nearestVaultMarkDist: NumberSink;
  nearestHomeMarkDist: NumberSink;
}

const ALVO = { x: 0, z: 0 };
const CELL = { cx: 0, cy: 0 };

/** Rumo de bússola (0 = N, 90 = L) do jogador até o alvo, recebendo `jogador − alvo`; +Z é sul. */
function rumoAte(dx: number, dz: number): number {
  return 180 - Math.atan2(-dx, -dz) * 180 / Math.PI;
}

export interface MinimapSnapshot {
  px: number;
  pz: number;
  angle: number;
  cops: readonly MinimapCopLike[];
  heli: { x: number; y: number } | null;
}

export interface ClockHudSnapshot { gameTime: number }

export interface ClockHudSink {
  clock: StringSink;
  daySegment: StringSink;
  rush: NumberSink;
  rushLabel: StringSink;
}



export function writeHudDistances(out: HudDistancesSink, s: HudDistancesSnapshot, px: number, py: number) {
    nearestGridService('repair', px, py, s.homeChunkX, s.homeChunkY, CONFIG.CHUNK, CELL);
    s.markerAt(CELL.cx, CELL.cy, ALVO);
    const dW = Math.hypot(px - ALVO.x, py - ALVO.z);
    out.nearestWorkshopDist.set(dW);
    out.nearestWorkshopMarkDist.set(dW);
    out.nearestWorkshopBearing.set(rumoAte(px - ALVO.x, py - ALVO.z));

    nearestGridService('safe', px, py, s.homeChunkX, s.homeChunkY, CONFIG.CHUNK, CELL);
    s.markerAt(CELL.cx, CELL.cy, ALVO);
    const dV = Math.hypot(px - ALVO.x, py - ALVO.z);
    out.nearestVaultDist.set(dV);
    out.nearestVaultMarkDist.set(dV);
    out.nearestVaultBearing.set(rumoAte(px - ALVO.x, py - ALVO.z));

    const homeX = s.homeChunkX * CONFIG.CHUNK;
    const homeY = s.homeChunkY * CONFIG.CHUNK;
    const dx = px - homeX, dz = py - homeY;
    out.nearestHomeDist.set(Math.sqrt(dx * dx + dz * dz));

    s.markerAt(s.homeChunkX, s.homeChunkY, ALVO);
    out.nearestHomeBearing.set(rumoAte(px - ALVO.x, py - ALVO.z));
    out.nearestHomeMarkDist.set(Math.hypot(px - ALVO.x, py - ALVO.z));
  }

/** Lado do canvas do minimapa em px e zoom em px por metro (menor = mostra mais quadras). */
export const MINIMAP_PX = 188;
export const MINIMAP_ZOOM = 0.36;

export function drawMinimapMarkers(g: CanvasRenderingContext2D, px: number, pz: number,
  cops: readonly MinimapCopLike[], hp: MinimapSnapshot['heli']): void {
    const half = MINIMAP_PX / 2, k = MINIMAP_ZOOM;
    g.lineWidth = 1.5;
    g.strokeStyle = '#ffffff';
    for (let i = 0; i < cops.length; i++) {
      const c = cops[i]!;
      if (!c.alive) continue;
      const cx = half + (c.pos.x - px) * k, cy = half + (c.pos.y - pz) * k;
      g.fillStyle = c.isBlock ? '#ed1534' : '#7a91b4';
      if (c.isBlock) {
        g.fillRect(cx - 3, cy - 3, 6, 6);
      } else {
        g.beginPath();
        g.arc(cx, cy, 3.5, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
    }

    if (hp) {
      const hx = half + (hp.x - px) * k, hy = half + (hp.y - pz) * k;
      g.fillStyle = '#ed1534';
      g.beginPath();
      g.moveTo(hx, hy - 7);
      g.lineTo(hx + 7, hy);
      g.lineTo(hx, hy + 7);
      g.lineTo(hx - 7, hy);
      g.closePath();
      g.fill();
      g.fillStyle = '#7a91b4';
      g.beginPath();
      g.arc(hx, hy, 2.5, 0, Math.PI * 2);
      g.fill();
    }

  }

export function writeClockHud(out: ClockHudSink, s: ClockHudSnapshot) {
    out.clock.set(clockText(s.gameTime));
    out.daySegment.set(daySegment(s.gameTime));
    const r = rushFactor(s.gameTime);
    out.rush.set(r);
    out.rushLabel.set(rushLabel(r));
  }

