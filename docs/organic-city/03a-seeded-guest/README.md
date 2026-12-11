# 03A development guest recipes

Start a development build with a fresh browser profile and open `?organicPilot=1`. Play as a guest. A new game or full restart rolls a 128-bit seed and an independent 128-bit run ID in memory. Append `&worldSeed=00112233445566778899aabbccddeeff` to reproduce the same procedural recipe with a fresh run ID. Inspect `window.__nh.city.guestRun` in the development build. Return to the menu or sign in to leave the guest world. Reload without the opt-in to use the legacy path. Guest parts in the opt-in session stay in memory. The authenticated start path and default build use the existing city.

The FNV-1a input is the byte `01`, 16 seed bytes, then signed little-endian int32 X and Z. The 32-bit result is only a recipe RNG seed. Each non-civic lot mixes that result with its existing stable lot ordinal. Surrounding streets, fixed civic landmarks, service sites and regional zoning still derive from the legacy inputs. Building styles, frontage units and their detailed geometry can vary. The dev spawn still uses the existing viaduct origin convention. No topology or regional diversity gate is claimed.

The descriptor identifies the UTF-8 literals below by SHA-256. V1 requires the default generation flags and keeps the normal MASP selection. Pilot chunks select the existing procedural storefront and terrace alternatives. Imported decorative cornices, roof AC units and the optional plaza island are omitted. The legacy demo can still preload existing city kit assets, and the legacy path continues to use them. Visually compare reference 03 with the pilot for style and relative scale. References 01 and 02 baseline the intersection and navigation display. References 10–12 constrain future roads and packaging, beyond these seeded recipes.

```text
procedural-v1:legacy-grid,city-kit-disabled,seeded-standard-buildings
legacy-80m-v1:massing=1,relief=1,houses=1,squares=1,shophouse=1,masp2=1,greenery=1,solids=1,light=1,heartDebug=off,maspDebug=off
```

The selected run identity changes at the same boundary as the city's active, queued and pooled chunks. Full reset abandons the synchronous inter-frame generator and clears its queue. Forced eviction within the active run retains its destroyed-prop overlay. The overlay uses the existing ground-space quantized X/Z keys for this compatibility slice. Stable entity and grade IDs, backend-owned world identity, organic routes and a persistent override budget are separate gates.

From the game root use `sha256sum -c docs/organic-city/03a-seeded-guest/source.sha256` for the author inputs and `npm run verify -- --output-path=/tmp/fg-organic-03a-author-build` for the author bundle. The development build completed with main.js digest `4d5bb7e4d90ee9b3e17c958f9186e0eb7aeed9b630017609d34b2c8a1195aa7c`. The two legacy trace and navigation fixtures in the audit contract passed. Chrome Headless passed all 45 guest-world, chunk-lifecycle and shophouse specs with the focused config below. The complete Karma configuration is currently blocked by TS2459 in the concurrent `semi.spec.ts` / `semi.ts` livery work. Independent visual and browser verification is a separate handoff.

```sh
focused=$(mktemp --suffix=.json)
node - "$focused" <<'JS'
const fs = require('node:fs');
const path = require('node:path');
fs.writeFileSync(process.argv[2], JSON.stringify({
  extends: path.resolve('tsconfig.spec.json'),
  compilerOptions: { typeRoots: [path.resolve('node_modules/@types')] },
  include: [
    path.resolve('src/app/models/guest-world.spec.ts'),
    path.resolve('src/app/services/city/chunk-lifecycle.spec.ts'),
    path.resolve('src/app/services/city/shophouse.spec.ts'),
  ],
}));
JS
npm test -- --watch=false --progress=false --browsers=ChromeHeadless \
  --reporters=dots --ts-config="$focused" \
  --include=src/app/models/guest-world.spec.ts \
  --include=src/app/services/city/chunk-lifecycle.spec.ts \
  --include=src/app/services/city/shophouse.spec.ts
```

