/**
 * GRADE MÉTRICA: uma baía de 3,2 m e um pavimento de 3,5 m, iguais para toda a cidade — é o
 * que faz janela de face diferente ter a mesma medida. O tamanho da janela em metros vem da
 * fração que o pintor usa (`winW` da baía, `winH` do pavimento), então baía e pavimento fixos
 * bastam para padronizar: só a ARTE muda entre famílias.
 */
export const BAY_M = 3.2;
export const FLOOR_M = 3.5;

/**
 * Orçamento de pixels por baía: 112 px / 3,2 m = 35 px/m em qualquer tile (era 20 px/m com 57
 * células, e 9 px/m antes da grade métrica). O tile de cada pintor mede `cols * BAY_PX` por
 * `rows * FLOOR_PX`, então um tile com mais colunas cobre mais fachada sem perder nitidez.
 * O valor está no teto do orçamento: 23 células nesta densidade somam ~52 MB nos 4 mapas, o
 * mesmo que as 57 células a 20 px/m gastavam. Subir mais só com menos células.
 */
export const BAY_PX = 112;
export const FLOOR_PX = Math.round((BAY_PX * FLOOR_M) / BAY_M);

/** Pixels por metro da arte do atlas (deriva de `BAY_PX`; nada aqui é pixel solto). */
export const PPM: number = BAY_PX / BAY_M;

/** Metros -> pixels da arte (detalhe de superfície na escala de um prédio de verdade). */
export function px(meters: number): number {
  return Math.max(1, meters * PPM);
}
