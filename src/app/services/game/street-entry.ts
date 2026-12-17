import { HttpErrorResponse } from '@angular/common/http';
import { TimeoutError } from 'rxjs';

export function streetFailure(error: unknown): string {
  if (error instanceof TimeoutError) return 'TIMEOUT';
  if (!(error instanceof HttpErrorResponse)) return 'UNKNOWN';
  return typeof error.error?.codigo === 'string' ? error.error.codigo : 'HTTP_' + error.status;
}

export function streetClockCorrection(error: unknown, receivedAt: number, clockStart: number): number {
  if (!(error instanceof HttpErrorResponse) || error.error?.codigo !== 'RUA_ATRASO') return clockStart;
  const elapsed: unknown = error.error.streetElapsedMs;
  if (typeof elapsed !== 'number' || !Number.isSafeInteger(elapsed) || elapsed < 0) return clockStart;
  // A delayed response must never move the next sample behind one already sent.
  return Math.min(clockStart, receivedAt - elapsed);
}

export function temporaryEntryFailure(code: string): boolean {
  return ['TIMEOUT', 'HTTP_0', 'HTTP_502', 'HTTP_503', 'HTTP_504', 'RUA_ATRASO',
    'RUA_CARRO_EM_CONFIRMACAO', 'RUA_CARRO_AUSENTE', 'RUA_CARRO_DESLOCAMENTO',
    'RUA_CARRO_DESNIVEL'].includes(code);
}

export function entryMessage(code: string): string {
  switch (code) {
    case 'RUA_MAPA_INCOMPATIVEL': return 'Mapa desatualizado. Recarregue o jogo.';
    case 'RUA_CARRO_JA_ROUBADO': return 'Você já roubou este veículo nesta partida.';
    case 'RUA_CARRO_OUTRO_NIVEL':
    case 'RUA_CARRO_ALTURA': return 'Fique no mesmo nível do veículo.';
    case 'RUA_ESTACIONADO_LONGE':
    case 'RUA_CARRO_LONGE': return 'Aproxime-se do veículo.';
    case 'RUA_RUN_INATIVA':
    case 'RUA_SEM_SESSAO': return 'Partida inativa. Inicie outra partida.';
    case 'RUA_CARRO_EM_CONFIRMACAO': return 'Veículo em confirmação. Tente entrar de novo.';
    case 'RUA_CARRO_DESLOCAMENTO':
    case 'RUA_CARRO_DESNIVEL':
    case 'RUA_CARRO_AUSENTE': return 'Trânsito fora de sincronia. Tente entrar de novo.';
    case 'RUA_CARRO_ROTA':
    case 'RUA_CARRO_FORA_DA_VIA':
    case 'RUA_CARRO_SEM_ID':
    case 'RUA_CARRO_ORIGEM':
    case 'RUA_CARRO_FAIXA': return 'Veículo indisponível. Escolha outro carro.';
    case 'TIMEOUT':
    case 'HTTP_0':
    case 'RUA_ATRASO': return 'Conexão instável. Tente entrar novamente.';
    default: return 'Não foi possível confirmar a entrada no veículo. Tente de novo.';
  }
}
