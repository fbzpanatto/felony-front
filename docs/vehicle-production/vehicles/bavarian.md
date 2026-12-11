# bavarian

## Current handoff

- Updated 2026-11-16 on `main`, uncommitted. Rebuild of production type `bavarian` on the compact89 technique. The legacy `loft` rig (`stylized-bavarian-car.ts`, `stylized/bavarian/`) stays live and untouched until stage 4.
- Reference version: 1980s two-door/four-light notchback E30 (user choice, 2026-11-16, Claude Code chat). No user photos yet; published specs used: length 4,325 mm, wheelbase 2,570 mm, 205/55 R15. Front/rear overhang split is an estimate (even).
- **Scope changed 2026-11-16:** user asked for a simple procedural demo model (bus/van style), not the full stage-gated rebuild. `bavarian` is now live on `stylized/e30/` (body, sedan cabin, `details.ts` boxes for lamps, grille, bumpers, mirrors). Legacy `stylized-bavarian-car.ts` is unused. Stages 2-4 are not planned unless the user asks.
- Known stage 2 items (not stage 1): nose and tail still read as flat plates; no lamps, grille, bumpers, shut lines.
- **Next authorized action.** Human review of the stage 1 renders (`flat`, `photo34`, `rear34`, `cabin`). Nothing else is authorized.
- Backend seed unchanged (no `CONFIG.VEHICLES` edit).

## Approval history

| Stage | Status | Human decision | Evidence |
| --- | --- | --- | --- |
| 1. Silhouette and proportions | Awaiting review | none yet | `tools/car-preview/out/e30-*.png` (ignored, not durable) |
| 2. Surface geometry and topology | Not started | | |
| 3. Components, details, and materials | Not started | | |
| 4. In-game validation and production integration | Not started | | |

## Validation

- `npx tsc --noEmit -p tsconfig.app.json` clean; e30 spec 3/3 passed; envelope 4.80 x 2.14 x 1.45 respected (roof lowered once after a 1.48 m failure).
- Not run: broad `stylized-*` suite, `npm run verify`, fleet comparison with the bus, blueprint IoU.
- Working tree also holds unrelated edits to `stylized/sedan/{body,ends}.ts` from another session; not touched here.
