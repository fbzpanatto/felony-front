# game3d-v2

## Stack & Arquitetura
- Jogo 3D no browser usando Angular 18 e Three.js.
- Reatividade via RxJS.
- Testes: Jasmine/Karma.

## TypeScript organization
- Keep each feature and responsibility in its own focused file, service, or class. Keep integration points small.
- Limit each file to 500 lines. Split responsibilities into focused modules before reaching the limit. For existing oversized files, propose extraction before refactoring.

## Comandos
- Dev: `npm start`
- Build de produção: `npm run build`
- Build de verificação: `npm run verify`
- Testes: `npm test`
- Street payload and worker checks with the backend at `../felony-backend` — `npm run test:street-contract`
- Campos terrain, roads and building checks — `node tools/places/campos-town/check-world.cjs`
- Teste em ambiente local-prod: `npm run test:prod`
- Car bench renders: `npm run car:preview -- <type>`
- Vehicle production handoff validation: `node tools/vehicle-production/validate.cjs`

## Regras Críticas de Performance (Three.js)
Para qualquer alteração que toque em renderização, geometrias, animações ou `InstancedMesh`, siga estas regras:
- **Orçamento de Triângulos:** Máximo de 800 a 1.500 triângulos por instância de pedestre. Use `RoundedBoxGeometry` com `segments: 1 ou 2` (nunca >= 4). Use `ExtrudeGeometry` com `curveSegments: 4 a 6` e `bevelSegments: 1 a 2`.
- **Sombras:** NUNCA habilite `castShadow = true` em `InstancedMesh` de alta contagem (como os 105 pedestres). Mantenha apenas no jogador e veículos.
- **Normais:** NUNCA chame `merged.computeVertexNormals()` após a função `mergeGeos()`. Isso destrói o smooth shading e causa stutter.
- **Cache ("Build-Once, Reuse Forever"):** NUNCA recrie geometrias e materiais em resets (`traffic.reset()`). Use caches estáticos em módulo e não descarte as geometrias cacheadas no `dispose()`.
- **Animação:** NUNCA faça `Math.sin(elapsed * speed)`. Use um acumulador de fase por frame: `this.walkPhase += dt * cadence;`.
- **Atlas PBR:** A topologia e as coordenadas UV (`rect`s) devem ser 100% idênticas para todos os mapas (diffuse, glow, roughness). Nunca recalcule o bin-packing separadamente.

## Regras do projeto
- For any new or revised player-facing visual, read [ARTE](.agents/skills/arte/SKILL.md) first. Apply the game's Anime art direction alongside the relevant specialist skill. Link ARTE from future skills that create or review visuals.
- For an explicit "rodar deploy" request, follow [rodar-deploy](.agents/skills/rodar-deploy/SKILL.md) to commit, merge, push and publish both game repositories.
- Develop and playtest gameplay changes in Organic City. Confirm the active map in the running game before sharing a test build.
- To create or refactor a car, use the canonical [car-rig skill](.agents/skills/car-rig/SKILL.md).
- For vehicle production and session handoff, start at [Vehicle production](docs/vehicle-production/README.md).
- To create or refactor a building, house or architectural style, use the [building-rig skill](.claude/skills/building-rig/SKILL.md).
- For street layout, lane clearance, lots, parks and street furniture, use the [urbanismo skill](.agents/skills/urbanismo/SKILL.md).
- To map a real highway, serra or town (OSM axis, DEM relief, real km, per-tile pack), use the [lugar-real skill](.agents/skills/lugar-real/SKILL.md).
- Mantenha o que já funciona. Sugira melhorias de performance no chat, mas não refatore sem aprovação.
