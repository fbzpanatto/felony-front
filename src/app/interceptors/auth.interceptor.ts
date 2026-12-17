import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { from, switchMap, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { AuthService } from '../services/auth.service';

/**
 * Interceptor funcional de autenticação:
 *
 *  1. Anexa `Authorization: Bearer <access>` nas chamadas à API do jogo.
 *  2. Em 401 (token expirado), tenta UM refresh via cookie e REFAZ a
 *     requisição original com o novo token. Falhou o refresh → sessão morta,
 *     o erro segue para quem chamou tratar.
 *
 * Rotas de /auth não tentam refresh. Perfil e logout recebem Bearer.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.apiUrl)) {
    return next(req);
  }

  const auth = inject(AuthService);
  const accountId = auth.usuario()?.id;
  const sessao = auth.sessaoAtual;
  const mudouSessao = () => accountId !== undefined
    && (auth.usuario()?.id !== accountId || auth.sessaoAtual !== sessao);
  const authBase = `${environment.apiUrl}/auth/`;
  const ehRotaDeAuth = req.url.startsWith(authBase);
  if (auth.testDrive?.() && !ehRotaDeAuth) return throwError(() => new Error('Modo teste sem progresso.'));
  const usaToken = !ehRotaDeAuth || req.url === `${authBase}me` || req.url === `${authBase}logout`;

  const comToken = auth.accessToken && usaToken
    ? req.clone({ setHeaders: { Authorization: `Bearer ${auth.accessToken}` } })
    : req;

  return next(comToken).pipe(
    catchError((erro: unknown) => {
      if (ehRotaDeAuth || !(erro instanceof HttpErrorResponse) || erro.status !== 401
        || mudouSessao()) {
        return throwError(() => erro);
      }
      // 401 fora de /auth: access token expirou. Refresh + retry UMA vez.
      return from(auth.tentarRefresh()).pipe(
        switchMap((ok) => {
          if (!ok || !auth.accessToken || mudouSessao()) return throwError(() => erro);
          return next(req.clone({ setHeaders: { Authorization: `Bearer ${auth.accessToken}` } }));
        }),
      );
    }),
  );
};
