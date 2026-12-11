import { ApplicationConfig, provideExperimentalZonelessChangeDetection, APP_INITIALIZER, inject } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { authInterceptor } from './interceptors/auth.interceptor';
import { AuthService } from './services/auth.service';
import { CatalogService } from './services/catalog.service';
import { PlayerSyncService } from './services/player-sync.service';

/**
 * Boot: carrega os catálogos de regra de negócio da API, resolve a sessão
 * (refresh via cookie) e hidrata o progresso do jogador ANTES do jogo
 * renderizar. Falha na API = jogo offline com catálogo local de fallback
 * (ver CatalogService) — o bootstrap nunca é bloqueado por isso.
 */
function inicializarApp() {
  // inject() é chamado SINCRONAMENTE na factory (contexto de injeção);
  // a closure retornada só USA as instâncias — chamar inject() dentro dela
  // estouraria NG0203 em runtime.
  const auth = inject(AuthService);
  const catalog = inject(CatalogService);
  const sync = inject(PlayerSyncService);
  return async () => {
    await catalog.carregar();
    await auth.resolverSessaoNoBoot();
    if (auth.autenticado()) {
      await sync.hidratar();
    }
  };
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideExperimentalZonelessChangeDetection(),
    provideHttpClient(withInterceptors([authInterceptor])),
    {
      provide: APP_INITIALIZER,
      useFactory: inicializarApp,
      multi: true,
    },
  ]
};
