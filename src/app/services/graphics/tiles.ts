/**
 * Pintores dos atlas de fachada/telhado/chão: as funções que escrevem pixels em um
 * `CanvasRenderingContext2D` de `(w, h)` conhecidos.
 *
 * CONTRATO
 * - Para que serve: desenhar um tile de atlas (fachada clara/escura/tijolo/escola/mall/
 *   bombeiros/hospital/MASP, telhado, calçada, grama, quadra, apron, campo, pista de
 *   skate) e os dois utilitários que todos usam (`noise`, `shade`).
 * - O que NÃO faz: não conhece `THREE`, não cria `CanvasTexture`, não decide o layout do
 *   atlas, não repete/tileia, não mexe em material. O `GraphicsService` continua dono de
 *   `tex`, de `makeCityAtlas` e de `buildAtlas`, que apenas CHAMA estes pintores.
 * - Invariante: cada função só depende de `(ctx, w, h, …)`; nenhuma guarda estado — a
 *   sujeira fica no `ctx`. A ordem de chamada não altera geometria da cidade.
 *
 * ONDE FICAM AS FAMÍLIAS NOVAS: os pintores de família (escritório, torre de vidro,
 * galpão, art déco, cortiço, sobrados, varandas, venezianas, loja de rua) e a TABELA
 * do atlas de fachada (`FACADE_ATLAS`, que só chama estes pintores) ficam em
 * `./facades.ts`. Este arquivo é só a fachada pública (re-exports): os pintores legados
 * ficam em `./legacy-facade-painters.ts`, as texturas de telhado/chão em
 * `./roof-ground-painters.ts` + `./roof-repeat-painters.ts` e os utilitários (`noise`, `shade`, `hasWindow`,
 * `windowColor`, `windowGlowColor`) em `./tile-utils.ts`.
 */
export * from './tile-utils';
export * from './legacy-facade-painters';
export * from './roof-ground-painters';
export * from './roof-repeat-painters';
