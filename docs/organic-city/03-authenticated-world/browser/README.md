# Authenticated WebGL2 admission with a lost response

Use a fresh development browser build. The fixture needs free loopback ports 4200, 5000 and 9495 for the site, API and Chrome DevTools. The database fixture uses a fresh dynamic local port. It copies backend sources, applies migrations and uses a synthetic account. No existing database is contacted.

```sh
npm run verify -- --output-path=/tmp/felony-auth-world-browser
FG_AUTH_DROP_FIRST=1 python3 docs/organic-city/03-authenticated-world/browser/run.py ../felony-backend /tmp/felony-auth-world-browser/browser
```

The replay signs in against the real Express API and enters the game through the public entry point. Chrome intercepts the first admitted response after the server sends HTTP 201. The next attempt must send the same UUID, generation, vehicle and recipe. The two R events in one task must produce one successor. Browser snapshots verify the server-issued seed and home, including rejection of the URL seed as an identity source, and the nine-chunk readiness threshold. MySQL readback compares both original descriptors against the browser values and verifies exactly two stored runs. A timed-out end response remains a separate scenario.

The exact recorded build used main.js SHA-256 164ecf5d31f8f86e43750829a235b20fd2772396254fcb0606c741c4a1a87f2d. Emitted sources in both authenticated and breakable slices matched their respective manifests. The [captured result](authenticated-seeded.json) and [backend output](observed.log) use only synthetic data. This replay verifies admission and readiness. It does not compare visual fidelity or frame timings.
