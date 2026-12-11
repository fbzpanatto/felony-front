# WebGL2 replay with lost admission and settlement responses

From the game root:

```sh
npm run verify -- --output-path=/tmp/felony-settlement-browser
FG_AUTH_DROP_FIRST=1 FG_AUTH_DROP_END=1 python3 docs/organic-city/03-run-settlement-ui/browser/run.py ../felony-backend /tmp/felony-settlement-browser/browser
```

Use installed Node and MySQL dependencies on a host with Chrome and the Intel Vulkan driver. The fixture allocates ephemeral loopback ports for its Express, MySQL, browser site and DevTools listeners. The development bundle SHA-256 was f4bd627d6c24491ba6d96d687f02ca2d77d87da27dd385c7c5f132dbf780e705. All five emitted Angular sources in the integration manifest matched the bundle source map. Only the API URL literal was rewritten in a temporary copy because port 5000 was occupied. The source repositories and existing local services were left alone by the fixture. The disposable API allows the fixture origin explicitly for CORS.

A synthetic account signs in to the real API. Chrome drops the first committed admission and first committed settlement responses. Retry preserves the respective UUID and entire payload. The ordered response sequence was start 201, start 201, end 200, end 200, start 201, start 201, with admission generations 0, 0, 1, 2. The successor starts after settlement recovery. The test sends two R key events together. Garage recovery and a forced rebuild after moving the player keep the same descriptor, run ID, epoch and home. Four chunk recipes match in forward and reverse preparation order. Each new run mounts after the initial neighborhood is loaded. The forced-rebuild observation is taken after two checked chunks reappear. Reload followed by a fresh start uses another server seed. MySQL contains exactly three runs and the captured settlement receipt. The input contains no live account data. No timing or pixel parity comparison is asserted.

[Browser result](authenticated-seeded.json) · [Database and runner output](observed.log)
