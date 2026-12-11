/**
 * Pintura dos veículos: liveries civis, adesivos de ônibus, polícia (PMESP/PMERJ), BOPE e o decalque do tofu do AE86.
 *
 * CONTRATO
 * - Para que serve: produzir cada `CanvasTexture`/`MeshStandardMaterial` de pintura e
 *   devolvê-lo pronto para o `VehicleFactoryService` guardar nos campos públicos
 *   (`liveryMats`, `busLiveryMats`, `tofuDecalMat`,
 *   `bopeMat*`).
 * - O que NÃO faz: não conhece `Vehicle`, `Scene`, geometria, `geoCache` nem material de
 *   carroceria; não lê estado de jogo. O que chega é canvas e o que sai é material.
 * - Invariante: funções PURAS quanto ao serviço — só escrevem em `canvas` e devolvem
 *   `CanvasTexture`/`MeshStandardMaterial`; nenhuma depende de outra para o resultado.
 *   A ordem de criação não altera geometria (nada aqui emite peça em lote).
*/
export * from './liveries/types';
export { generateLiveryTextures, generateTofuTexture } from './liveries/civil';
export { busLiveryMaterial } from './liveries/bus';
export { semiLiveryMaterial, disposeSemiLiveryMaterials } from './liveries/semi';
export { generateBopeTextures } from './liveries/police';
