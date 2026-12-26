import { MOUSE_DEFAULT } from './game/mouse-steering';
import { Injectable, inject, signal, computed } from '@angular/core';
import { Observable, tap, firstValueFrom } from 'rxjs';
import { AuthApiService } from './api/auth-api.service';
import { ApiUser, AuthResponse } from './api/api.types';
import { ControlsService } from './game/controls.service';

/**
 * Estado da sessão do jogador.
 *
 *  - ACCESS token: só em MEMÓRIA (nunca localStorage — XSS não o alcança).
 *  - REFRESH token: cookie httpOnly no domínio da API (invisível ao JS).
 *  - Marcador NÃO sensível `felony_sess` no localStorage: só diz "vale tentar
 *    /auth/refresh no boot" (evita uma chamada 401 desnecessária a cada
 *    visita anônima).
 *  - Refresh proativo: agendado `REFRESH_ANTECEDENCIA_MS` antes do `exp` do
 *    access token; o 401 no interceptor fica como rede de segurança.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(AuthApiService);
  private readonly controls = inject(ControlsService);

  private static readonly SESSION_MARKER = 'felony_sess';
  private static readonly REFRESH_ANTECEDENCIA_MS = 60_000;

  /** Access token em memória (lido pelo interceptor). */
  public accessToken: string | null = null;

  public readonly usuario = signal<ApiUser | null>(null);
  readonly isTester = signal(false);
  readonly testDrive = signal<import('./game/test-drive').TestDrive | null>(null);
  public readonly autenticado = computed(() => this.usuario() !== null && !this.testDrive());

  private geracaoSessao = 0;
  private refreshEmAndamento: Promise<boolean> | null = null;
  private timerRefresh: ReturnType<typeof setTimeout> | null = null;

  get sessaoAtual(): number { return this.geracaoSessao; }

  public login(email: string, password: string): Observable<AuthResponse> {
    return this.api.login(email, password).pipe(tap((r) => this.aplicarSessao(r)));
  }

  public register(username: string, email: string, password: string): Observable<{ mensagem: string }> {
    return this.api.register(username, email, password);
  }

  public confirmarEmail(email: string, password: string, codigo: string): Observable<void> {
    return this.api.verifyEmail(email, password, codigo);
  }

  public loginGoogle(credential: string): Observable<AuthResponse> {
    return this.api.loginGoogle(credential).pipe(tap((r) => this.aplicarSessao(r)));
  }

  public solicitarRedefinicao(email: string): Observable<{ mensagem: string }> {
    return this.api.solicitarRedefinicao(email);
  }

  public redefinirSenha(email: string, code: string, password: string): Observable<void> {
    return this.api.redefinirSenha(email, code, password);
  }

  /**
   * Boot: se há marcador de sessão, tenta o refresh (cookie viaja sozinho).
   * Falha silenciosa = usuário anônimo, jogo segue jogável offline.
   */
  public async resolverSessaoNoBoot(): Promise<void> {
    if (!localStorage.getItem(AuthService.SESSION_MARKER)) return;
    await this.tentarRefresh();
  }

  /**
   * Refresh compartilhado: chamadas simultâneas (timer + vários 401) esperam
   * o MESMO request — o backend rotaciona o refresh token, então um segundo
   * refresh com o cookie antigo seria rejeitado e derrubaria a sessão.
   */
  public tentarRefresh(): Promise<boolean> {
    if (this.refreshEmAndamento) return this.refreshEmAndamento;
    const refresh = this.executarRefresh(this.geracaoSessao).finally(() => {
      if (this.refreshEmAndamento === refresh) this.refreshEmAndamento = null;
    });
    this.refreshEmAndamento = refresh;
    return refresh;
  }

  public logout(): void {
    this.api.logout().subscribe({ error: () => undefined });
    this.limparSessao();
  }

  private async executarRefresh(sessao: number): Promise<boolean> {
    try {
      const r = await firstValueFrom(this.api.refresh());
      if (sessao !== this.geracaoSessao) return false;
      this.aplicarSessao(r, true);
      return true;
    } catch {
      if (sessao === this.geracaoSessao) this.limparSessao();
      return false;
    }
  }

  private aplicarSessao(r: AuthResponse, renovacao = false): void {
    if (!renovacao || this.usuario()?.id !== r.usuario.id) this.avancarSessao();
    this.accessToken = r.token;
    this.usuario.set(r.usuario);
    localStorage.setItem(AuthService.SESSION_MARKER, '1');
    this.agendarRefresh(r.token);
  }

  private limparSessao(): void {
    this.avancarSessao();
    this.cancelarTimer();
    this.accessToken = null;
    this.usuario.set(null);
    localStorage.removeItem(AuthService.SESSION_MARKER);
  }

  private avancarSessao(): void {
    this.isTester.set(false);
    this.controls.camera.load();
    this.controls.mouse.set(MOUSE_DEFAULT);
    this.controls.mouseSave.set('session');
    this.geracaoSessao++;
    this.refreshEmAndamento = null;
  }

  private agendarRefresh(token: string): void {
    this.cancelarTimer();
    const exp = expiracaoMs(token);
    if (exp === null) return;
    const espera = Math.max(0, exp - Date.now() - AuthService.REFRESH_ANTECEDENCIA_MS);
    this.timerRefresh = setTimeout(() => void this.tentarRefresh(), espera);
  }

  private cancelarTimer(): void {
    if (this.timerRefresh === null) return;
    clearTimeout(this.timerRefresh);
    this.timerRefresh = null;
  }
}

/** `exp` do JWT em ms (sem validar assinatura — só agenda o refresh). */
export function expiracaoMs(token: string): number | null {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { exp } = JSON.parse(atob(payload)) as { exp?: unknown };
    return typeof exp === 'number' ? exp * 1000 : null;
  } catch {
    return null;
  }
}
