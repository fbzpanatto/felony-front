import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EMPTY, of, Subject } from 'rxjs';
import { AuthService, expiracaoMs } from '../auth.service';
import { AuthApiService } from '../api/auth-api.service';
import { AuthResponse } from '../api/api.types';

function jwtCom(exp: number): string {
  const payload = btoa(JSON.stringify({ sub: 'u', exp })).replace(/=+$/, '');
  return `h.${payload}.s`;
}

describe('AuthService refresh', () => {
  const usuario = { id: 'u', username: 'p', email: 'p@x.y' };
  let refresh$: Subject<AuthResponse>;
  let chamadas: number;
  let auth: AuthService;

  beforeEach(() => {
    chamadas = 0;
    refresh$ = new Subject<AuthResponse>();
    const api: Partial<AuthApiService> = {
      refresh: () => {
        chamadas++;
        return refresh$;
      },
      logout: () => EMPTY,
      register: () => of({ mensagem: 'Confirme seu e-mail.' }),
      verifyEmail: () => of(undefined),
      login: () => of({ token: 'login', usuario }),
    };
    TestBed.configureTestingModule({ providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: AuthApiService, useValue: api },
    ] });
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => auth.logout());

  it('keeps the player signed out after registering and confirming an email', () => {
    auth.register('player', 'p@x.y', 'password').subscribe();
    auth.confirmarEmail('p@x.y', 'password', 'code').subscribe();
    expect(auth.autenticado()).toBeFalse();
    expect(auth.accessToken).toBeNull();
  });

  it('shares one in-flight refresh between concurrent callers', async () => {
    const a = auth.tentarRefresh();
    const b = auth.tentarRefresh();
    const token = jwtCom(Math.floor(Date.now() / 1000) + 900);
    refresh$.next({ token, usuario });
    refresh$.complete();
    expect(await a).toBeTrue();
    expect(await b).toBeTrue();
    expect(chamadas).toBe(1);
    expect(auth.accessToken).toBe(token);
  });

  it('restores auth during bootstrap and preserves the generation on routine refresh', async () => {
    localStorage.setItem('felony_sess', '1');
    const antes = auth.sessaoAtual;
    const boot = auth.resolverSessaoNoBoot();
    refresh$.next({ token: 'restaurado', usuario });
    await boot;
    expect(auth.sessaoAtual).toBeGreaterThan(antes);
    const sessao = auth.sessaoAtual;

    const refresh = auth.tentarRefresh();
    refresh$.next({ token: 'renovado', usuario: { ...usuario } });
    expect(await refresh).toBeTrue();
    expect(auth.accessToken).toBe('renovado');
    expect(auth.sessaoAtual).toBe(sessao);
  });

  it('ignores stale refresh success after logout and a new login of the same account', async () => {
    auth.login('p@x.y', 'pw').subscribe();
    const antiga = auth.sessaoAtual;
    const velhaResposta$ = refresh$;
    const obsoleto = auth.tentarRefresh();
    auth.logout();
    auth.login('p@x.y', 'pw').subscribe();
    expect(auth.sessaoAtual).toBeGreaterThan(antiga);

    refresh$ = new Subject<AuthResponse>();
    const atual = auth.tentarRefresh();
    velhaResposta$.next({ token: 'velho', usuario });
    expect(await obsoleto).toBeFalse();
    expect(auth.accessToken).toBe('login');
    expect(auth.tentarRefresh()).toBe(atual);
    refresh$.next({ token: 'novo', usuario });
    expect(await atual).toBeTrue();
    expect(auth.accessToken).toBe('novo');
  });

  it('ignores stale refresh failure after another account signs in', async () => {
    const obsoleto = auth.tentarRefresh();
    auth.login('p@x.y', 'pw').subscribe();
    refresh$.error(new Error('refresh expired'));
    expect(await obsoleto).toBeFalse();
    expect(auth.usuario()).toEqual(usuario);
    expect(auth.accessToken).toBe('login');
  });

  it('reads exp from a base64url JWT payload', () => {
    expect(expiracaoMs(jwtCom(1_800_000_000))).toBe(1_800_000_000_000);
    expect(expiracaoMs('lixo')).toBeNull();
  });
});
