# WebGL2 browser replay for development guest recipes

Use the development build pinned by [the source manifest](../source.sha256). The browser fixture uses the production game entry point and the actual `R` key. In the live game it reads the compiled chunk-preparation generator for eight fixed chunk coordinates. It compares emitted batch keys, transforms, position/index counts and road masks, including a negative coordinate. Use a clean profile so legacy developer flags do not alter generation.

Following the [A0 launch procedure](../../a0/README.md), serve the candidate `browser` directory on loopback port 4393 and start a fresh Chrome profile exposing DevTools on loopback port 9493. Then run from the game root:

```sh
node docs/organic-city/03a-seeded-guest/browser/replay.mjs /tmp/fg-03a-browser-reproduction
```

The fixture blocks API and external HTTPS requests. The account transition uses synthetic authenticated UI state. It checks teardown to the menu without logging in as a real user. The backend admission package separately covers actual authenticated requests and persistence. The screenshots wait for at least 24 resident chunks. Their camera, ambient traffic and simulated sky clock differ, so they provide visual context. This fixture supplies no controlled driving or performance comparison.

The initial attempt checked collision solids. On the sampled blocks it observed the same roadside props for both seeds. The corrected replay on the same bundle checked building geometry. The fixed seed produced the same recipes after a real restart with a separate run ID. The alternate seed changed six of eight geometric fingerprints while all eight arm masks stayed equal. Two random restarts and a page reload exercised fresh seed selection. The synthetic account transition returned to the menu. The flag-off launch reported legacy mode.

Independent review covered the exact [browser result](browser.json) and both [pilot](fixed-seed.jpg) and [legacy](legacy.jpg) screenshots. The reviewer also ran a color-neutral production storefront probe with fixed premises. The two seeds yielded three buildings with floor counts [1,4,3] and two with floor counts [4,1]. No performance comparison was made.
