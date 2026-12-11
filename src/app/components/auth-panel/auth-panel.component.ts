import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { Component, inject, signal, viewChild, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../services/auth.service';
import { PlayerSyncService } from '../../services/player-sync.service';
import { GameStateService } from '../../services/game-state.service';
import { GameLoopService } from '../../services/game-loop.service';
import { GoogleSignInComponent } from './google-sign-in.component';

type AuthMode = 'login' | 'registro' | 'confirmar' | 'recuperar' | 'redefinir';
const acaoPorModo: Record<AuthMode, string> = {
  login: 'ENTRAR',
  registro: 'REGISTRAR',
  confirmar: 'CONFIRMAR',
  recuperar: 'ENVIAR CÓDIGO',
  redefinir: 'REDEFINIR SENHA',
};

/**
 * Painel de conta no menu principal.
 *
 * Anônimo: formulário de login/registro (o jogo segue jogável offline, mas
 * sem persistência). Autenticado: username + logout. Após login/register,
 * dispara a hidratação do progresso (`PlayerSyncService.hidratar`).
 */
@Component({
  selector: 'app-auth-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, GoogleSignInComponent],
  templateUrl: './auth-panel.component.html',
  styleUrl: './auth-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AuthPanelComponent {
  public readonly auth = inject(AuthService);
  private readonly sync = inject(PlayerSyncService);
  private readonly gameState = inject(GameStateService);
  public readonly devTools = inject(GameLoopService).devTools;

  private readonly googleButton = viewChild(GoogleSignInComponent);
  public readonly acaoPorModo = acaoPorModo;
  public modo = signal<AuthMode>('login');
  public carregando = signal(false);
  public erro = signal('');
  public aviso = signal('');

  public username = '';
  public email = '';
  public password = '';
  public codigo = '';
  public confirmarSenha = '';

  public alternarModo(): void {
    this.mudarModo(this.modo() === 'login' ? 'registro' : 'login');
  }

  public recuperarSenha(): void {
    this.mudarModo('recuperar');
  }

  private mudarModo(modo: AuthMode): void {
    this.modo.set(modo);
    this.erro.set('');
    this.aviso.set('');
    this.password = this.codigo = this.confirmarSenha = '';
  }

  public async entrar(): Promise<void> {
    if (this.carregando()) return;
    this.erro.set('');

    const modo = this.modo();
    if (!this.email || (modo !== 'recuperar' && !this.password) || (modo === 'registro' && !this.username)
      || ((modo === 'confirmar' || modo === 'redefinir') && !this.codigo.trim())) {
      this.erro.set('Preencha todos os campos.');
      return;
    }

    if (modo === 'redefinir' && this.password !== this.confirmarSenha) {
      this.erro.set('As senhas precisam ser iguais.');
      return;
    }

    this.carregando.set(true);
    try {
      if (modo === 'recuperar') {
        const { mensagem } = await firstValueFrom(this.auth.solicitarRedefinicao(this.email));
        this.mudarModo('redefinir');
        this.aviso.set(mensagem);
        return;
      }
      if (modo === 'redefinir') {
        await firstValueFrom(this.auth.redefinirSenha(this.email, this.codigo.trim(), this.password));
        this.mudarModo('login');
        this.aviso.set('Senha redefinida. Entre com a nova senha.');
        return;
      }
      if (modo === 'registro') {
        const { mensagem } = await firstValueFrom(this.auth.register(this.username, this.email, this.password));
        this.modo.set('confirmar');
        this.aviso.set(mensagem);
        return;
      }
      if (modo === 'confirmar') {
        await firstValueFrom(this.auth.confirmarEmail(this.email, this.password, this.codigo.trim()));
        this.mudarModo('login');
        this.aviso.set('E-mail confirmado. Entre para jogar.');
        return;
      }
      await firstValueFrom(this.auth.login(this.email, this.password));
      await this.entrarNoJogo();
    } catch (e: unknown) {
      const erro = e instanceof HttpErrorResponse ? e.error : undefined;
      if (modo === 'login' && erro?.codigo === 'EMAIL_PENDENTE') {
        this.modo.set('confirmar');
        this.aviso.set(erro.erro);
        return;
      }
      this.erro.set(erro?.erro ?? 'Falha na autenticação. Verifique a API.');
    } finally {
      this.carregando.set(false);
    }
  }

  public async entrarComGoogle(credential: string): Promise<void> {
    if (this.carregando() || (this.modo() !== 'login' && this.modo() !== 'registro')) return;
    this.erro.set('');
    this.carregando.set(true);
    try {
      await firstValueFrom(this.auth.loginGoogle(credential));
      await this.entrarNoJogo();
    } catch (error: unknown) {
      const response = error instanceof HttpErrorResponse ? error.error : undefined;
      this.erro.set(response?.erro ?? 'Falha ao entrar com Google. Tente de novo.');
      if (response?.codigo === 'GOOGLE_NONCE') await this.googleButton()?.recarregar();
    } finally {
      this.carregando.set(false);
    }
  }

  private async entrarNoJogo(): Promise<void> {
    this.aviso.set('');
    await this.sync.hidratar();
    this.gameState.toast(`BEM-VINDO, ${this.auth.usuario()?.username?.toUpperCase()}!`, '#3dff9e');
  }

  public sair(): void {
    this.auth.logout();
    this.gameState.toast('SESSÃO ENCERRADA — MODO OFFLINE', '#ffd23f');
  }
}
