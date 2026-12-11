# Real browser legacy-admission regression

Run with a manually verified free local port 4200 for the site, 5000 for the API, and 9495 for Chrome DevTools. The MySQL fixture allocates a separate loopback port and temporary data directory. Its migration, seed and cleanup procedures come from the Stage 0 authenticated mission fixture. Only synthetic data and a fresh browser profile are used. The game must be a development build that exposes its debug handle, with the existing localhost API URL.

```sh
npm run verify -- --output-path=/tmp/felony-legacy-browser
python3 docs/organic-city/03-pinned-descriptor/legacy-browser/run.py ../felony-backend /tmp/felony-legacy-browser/browser
```

The observed run used the integrated WebGL2 bundle with SHA-256 9836a6dab9a2d1b3daedea310023c609568ad099a9612709e2757f4dfef1cf44 and backend source SHA-256 9675d67f4797b0f2992e35f488d079fd5be44b01137d22921f6d71d8beff8c4b. Real authentication and the public game entry point started a legacy run. The actual R key closed it and opened a second run. MySQL recorded the first as ended and the second as active, with generations 1 and 2, no seeded descriptor and the expected home at (8,7). The player state endpoint returned generation 2. The published runner uses the same assertions, with input paths made configurable after capture. [Output](observed.log)
