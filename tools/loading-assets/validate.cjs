// Requires ng serve on 4319. Pauses animation frames to inspect the real prewarm.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const output = process.env.LOADING_CAPTURE_DIR || '/tmp/felony-loading-validation';
const url = process.env.LOADING_URL || 'http://127.0.0.1:4319/';

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'felony-loading-check-'));
  const chrome = spawn(process.env.CHROME_BIN || 'google-chrome', ['--headless=new', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run', `--user-data-dir=${profile}`, '--remote-debugging-port=9341', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let targets;
    for (let i = 0; i < 100; i++) {
      try { targets = await (await fetch('http://127.0.0.1:9341/json/list')).json(); break; } catch { await wait(100); }
    }
    ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise(resolve => ws.onopen = resolve);
    let nextId = 0;
    const pending = new Map();
    const errors = [];
    ws.onmessage = event => {
      const message = JSON.parse(event.data);
      if (message.id) { pending.get(message.id)?.(message); pending.delete(message.id); }
      if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++nextId;
      const timeout = setTimeout(() => reject(new Error('CDP timeout: ' + method)), 90000);
      pending.set(id, message => { clearTimeout(timeout); message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result); });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const ev = async expression => {
      const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result?.value;
    };
    const until = async (expression, timeout = 180000) => {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) { if (await ev(expression)) return; await wait(150); }
      throw new Error('Timed out: ' + expression + '\n' + await ev('document.body.innerText'));
    };
    const shot = async name => {
      const data = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(output, name + '.png'), Buffer.from(data.data, 'base64'));
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.__loadingFrames = [];
      window.__loadingHold = true;
      window.__loadingViolations = [];
      window.__loadingSamples = [];
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = callback => raf(time => {
        const progress = Number(document.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow'));
        if (window.__loadingHold && progress >= 15 && !window.__nh?.gameState.loadingDone()) {
          window.__loadingFrames.push(() => callback(performance.now()));
        } else callback(time);
      });
      window.__releaseLoading = () => { window.__loadingHold = false; window.__loadingFrames.splice(0).forEach(fn => fn()); };
      document.addEventListener('DOMContentLoaded', () => {
        new MutationObserver(() => {
          const loading = document.querySelector('.loading-screen:not(.is-done)');
          if (!loading) return;
          if (document.querySelector('app-main-menu,app-hud')) window.__loadingViolations.push('menu/HUD inside loading');
          const value = document.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow');
          if (value === '100') window.__loadingViolations.push('100% before ready');
          if (loading.querySelector('img')) window.__loadingViolations.push('image inside loading');
          window.__loadingSamples.push({ stage: document.querySelector('.progress-caption')?.innerText, value });
        }).observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
      });
    ` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url });
    await until('window.__loadingFrames?.length > 0');
    const initialSelection = await ev('window.__nh.garage.activeVehicleId()');
    const layouts = [];
    for (const [width, height] of [[1440,900],[1920,1080],[2560,1080],[1366,768],[1280,720],[1280,960],[390,844],[844,390],[360,640]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await wait(200);
      const layout = await ev(`(() => {
        const root = document.documentElement;
        const screen = document.querySelector('.loading-screen');
        const rect = screen.getBoundingClientRect();
        const tip = screen.querySelector('.tip').getBoundingClientRect();
        return { width: innerWidth, height: innerHeight, scrollX: root.scrollWidth > innerWidth, scrollY: root.scrollHeight > innerHeight,
          internalScrollX: screen.scrollWidth > screen.clientWidth, internalScrollY: screen.scrollHeight > screen.clientHeight,
          screenWidth: rect.width, screenHeight: rect.height, tipBottom: tip.bottom,
          menu: !!document.querySelector('app-main-menu'), hud: !!document.querySelector('app-hud') };
      })()`);
      assert.equal(layout.scrollX || layout.scrollY || layout.internalScrollX || layout.internalScrollY, false, JSON.stringify(layout));
      assert.equal(layout.menu || layout.hud, false);
      assert.equal(layout.screenHeight, height);
      assert.ok(layout.tipBottom <= height, JSON.stringify(layout));
      layouts.push(layout);
      await shot(`loading-${width}x${height}`);
    }
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const reducedMotion = await ev('getComputedStyle(document.querySelector(".loading-screen")).transitionDuration');
    assert.equal(reducedMotion, '0s');
    await send('Emulation.setEmulatedMedia', { features: [] });
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await ev('window.__releaseLoading()');
    await until('window.__nh?.gameState.loadingDone() && !!document.querySelector("app-main-menu")');
    await wait(400);
    await shot('menu-ready');
    assert.deepEqual(await ev('window.__loadingViolations'), []);
    const bootSamples = await ev('window.__loadingSamples');
    assert.equal(await ev('window.__nh.garage.activeVehicleId()'), initialSelection);
    // Pausa apenas o render final para inspecionar a transição real disparada pelo botão.
    await ev(`(() => {
      const loop = window.__nh;
      const original = loop.revealReadyWorld.bind(loop);
      loop.revealReadyWorld = async function() {
        await new Promise(resolve => window.__finishGameplayLoading = resolve);
        return original();
      };
      document.querySelector('.start-game-btn').click();
    })()`);
    await until('!!window.__finishGameplayLoading');
    const transition = await ev(`({ menu: !!document.querySelector('app-main-menu'), hud: !!document.querySelector('app-hud'), done: window.__nh.gameState.loadingDone(), percent: document.querySelector('[role="progressbar"]').getAttribute('aria-valuenow') })`);
    assert.equal(transition.menu || transition.hud || transition.done, false);
    assert.equal(transition.percent, null);
    await shot('menu-to-gameplay-loading');
    await ev('window.__finishGameplayLoading()');
    await until('window.__nh.gameState.loadingDone() && !!document.querySelector("app-hud")');
    await wait(400);
    await shot('gameplay-ready');
    // Falha real no reset, injetada no teste, deve manter cobertura e botão de recuperação.
    await ev(`(() => {
      const loop = window.__nh;
      loop.resetGame = () => { throw new Error('Failure injected by loading validation'); };
      void loop.startGameOnFoot();
    })()`);
    await until('!!window.__nh.gameState.loadingError()');
    const failure = await ev(`({ alert: document.querySelector('.failure')?.innerText, menu: !!document.querySelector('app-main-menu'), hud: !!document.querySelector('app-hud'), done: window.__nh.gameState.loadingDone() })`);
    assert.equal(failure.menu || failure.hud || failure.done, false);
    assert.ok(failure.alert.includes('TENTAR NOVAMENTE'));
    await shot('loading-error');
    assert.deepEqual(await ev('window.__loadingViolations'), []);
    assert.deepEqual(errors, []);
    const report = { layouts, initialSelection, reducedMotion, transition, failure, bootSamples, errors };
    fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ output, resolutions: layouts.length, transition, errors }, null, 2));
  } finally { ws?.close(); chrome.kill(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
