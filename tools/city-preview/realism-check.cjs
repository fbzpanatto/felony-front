const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const label = process.argv[2];
const mode = '1';
const out = path.resolve(__dirname, process.env.EVIDENCE_DIR || '../../tmp/phase03');
fs.mkdirSync(out, { recursive: true });
const assert = require('node:assert/strict');
assert.ok(label && /^[a-z0-9-]+$/.test(label), 'Provide an evidence label');
const errors = [];
const warnings = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const chrome = spawn(process.env.CHROME_BIN || 'google-chrome', ['--use-angle=vulkan', '--ignore-gpu-blocklist', '--headless=new', '--no-first-run', '--no-default-browser-check',
  '--window-size=1280,720', `--user-data-dir=${path.join(out, `chrome-${label}-${mode}`)}`,
  '--remote-debugging-port=9377', 'about:blank'], { env: {...process.env, __NV_PRIME_RENDER_OFFLOAD: '1', __VK_LAYER_NV_optimus: 'NVIDIA_only'}, stdio: ['ignore', fs.openSync(path.join(out, `chrome-${label}-${mode}.log`), 'w'), 'ignore'] });
let ws;
(async () => {
  let targets;
  for (let i = 0; i < 40; i++) {
    try { targets = await (await fetch('http://127.0.0.1:9377/json/list')).json(); if (targets.length) break; } catch {}
    await sleep(250);
  }
  if (!targets?.length) throw Error('Chrome CDP unavailable');
  ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  const pending = new Map(); let id = 0;
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') errors.push(message.params.args.map(a => a.value || a.description).join(' '));
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'warning') warnings.push(message.params.args.map(a => a.value || a.description).join(' '));
    if (message.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(message.params.exceptionDetails));
    if (message.id && pending.has(message.id)) {
      const { resolve, reject, timeout } = pending.get(message.id);
      clearTimeout(timeout); pending.delete(message.id);
      if (message.error) reject(Error(JSON.stringify(message.error))); else resolve(message.result);
    }
  };
  await new Promise(resolve => ws.onopen = resolve);
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const request = ++id;
    const timeout = setTimeout(() => { pending.delete(request); reject(Error(`CDP timed out: ${method}`)); }, 45000);
    pending.set(request, { resolve, reject, timeout });
    ws.send(JSON.stringify({ id: request, method, params }));
  });
  const ev = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.clear(); localStorage.setItem('shophouse', '1'); localStorage.setItem('quality', 'high'); let phaseSeed = 12345; Math.random = () => ((phaseSeed = (Math.imul(phaseSeed, 1664525) + 1013904223) >>> 0) / 4294967296);` });
  await send('Page.navigate', { url: process.env.CITY_URL || 'http://127.0.0.1:4303/?perf&hour=14' });
  let ready = false;
  for (let i = 0; i < 120; i++) {
    if (await ev('!!(window.__nh && window.__nh.gameState.loadingDone())')) { ready = true; break; }
    await sleep(500);
  }
  if (!ready) throw Error('Game loading did not finish');
  console.log('Game loaded', { label, mode });
  await ev(`Array.from(document.querySelectorAll('button')).find(b => /jogar|iniciar/i.test(b.textContent))?.click()`);
  for (let i = 0; i < 120; i++) {
    if (await ev('window.__nh.state === "PLAYING" && window.__nh.running && window.__nh.gameState.loadingDone()')) break;
    await sleep(500);
  }
  if (!await ev('window.__nh.state === "PLAYING" && window.__nh.running && window.__nh.gameState.loadingDone()')) throw Error('Game did not enter PLAYING');
  await ev('window.__nh.city.kitSettled()');

  await ev(`(() => { const n=window.__nh; n.stop(); n.setQualityLevel('high'); n.player.x=0; n.player.z=1120; n.city.reset(); window.perf.on(); window.perf.reset(); const s=n.city.streaming, prepare=s.prepararChunk, assemble=s.mesh.montarChunk; window.__phase03Timings={prepare:[],assemble:[]}; s.prepararChunk=function(...args){const t=performance.now();const result=prepare.apply(this,args);window.__phase03Timings.prepare.push(performance.now()-t);return result;};s.mesh.montarChunk=function(...args){const t=performance.now();const result=assemble.apply(this,args);window.__phase03Timings.assemble.push(performance.now()-t);return result;};window.__phase03Restore=()=>{s.prepararChunk=prepare;s.mesh.montarChunk=assemble;}; })()`);
  for (let i=0;i<12;i++) await ev(`for(let j=0;j<20 && window.__nh.city.chunks.size<49;j++) window.__nh.city.update(0,1120);`);
  await ev(`(() => { const n=window.__nh, g=n.graphics; n.setHour(14); n.sky.update(0); g.camFocus.set(0,0,1120); g.updateCamera(10,0,1120,0,0,false); g.render(0); })()`);
  assert.equal(await ev('!!document.querySelector("vite-error-overlay")'), false, 'Development compilation failed');
  const data=await ev(`(() => {const n=window.__nh,g=n.graphics;return {storage:{...localStorage},chunks:[...n.city.chunks.keys()].sort(),perf:JSON.parse(window.perf.dump()),camera:g.activeCamera.toJSON()};})()`);
  data.surfaceCounts=await ev(`(() => {const counts={};for(const c of window.__nh.city.chunks.values())for(const b of c.ownedBatches){const a=b._colorsTexture?.image.data;if(a)for(let i=0;i<b.instanceCount;i++){const k=Math.round(a[i*4+3]*16);counts[k]=(counts[k]||0)+1;}}return counts;})()`);
  data.fixture={world:'Unmodified coordinate-hash generation',randomSeed:12345,position:[0,1120],viewport:[1280,720],dpr:1,quality:'high',dayHour:14,nightHour:22,staticScene:true};
  data.roofs=await ev(`(() => { const n=window.__nh,g=n.graphics,m=g.activeCamera.matrixWorld.clone(),v=g.activeCamera.position.clone();return [...n.city.chunks].flatMap(([key,c])=>c.ownedBatches.flatMap(b=>{const a=b._colorsTexture?.image.data;if(!a)return [];const out=[];for(let i=0;i<b.instanceCount;i++)if(Math.abs(a[i*4+3]*16-${mode === '1' ? 28 : 23})<0.2){b.getMatrixAt(i,m);v.setFromMatrixPosition(m);b.localToWorld(v);out.push({key,id:i,x:v.x,y:v.y,z:v.z});}return out;})); })()`);
  assert.equal(await ev('window.__nh.running'),false,'Gameplay restarted during the fixture');
  assert.equal(data.chunks.length,49,'Streaming fixture did not settle');
  data.chunkTimings=await ev('window.__phase03Restore();window.__phase03Timings');
  data.pilotInstances=await ev(`[...window.__nh.city.chunks.values()].reduce((sum,c)=>sum+c.ownedBatches.reduce((n,b)=>{const a=b._colorsTexture?.image.data; if(!a)return n;for(let i=0;i<b.instanceCount;i++)if(a[i*4+3]*16>23.5&&a[i*4+3]*16<31.5)n++;return n;},0),0)`);
  assert.ok(data.pilotInstances>0,'Default Haussmann surfaces missing');
  await ev(`window.__phase03Fingerprint=() => [...window.__nh.city.chunks].sort(([a],[b])=>a.localeCompare(b)).map(([key,c])=>{let shape=2166136261,color=2166136261;const feed=array=>{for(const byte of new Uint8Array(array.buffer,array.byteOffset,array.byteLength))shape=Math.imul(shape^byte,16777619)>>>0;};for(const b of c.ownedBatches){for(const name of Object.keys(b.geometry.attributes).sort())feed(b.geometry.attributes[name].array);if(b.geometry.index)feed(b.geometry.index.array);feed(b._matricesTexture.image.data);const a=b._colorsTexture?.image.data;if(a){feed(new Float32Array(Array.from(a).filter((_,i)=>i%4!==3)));for(const byte of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))color=Math.imul(color^byte,16777619)>>>0;}}return {key,shape,color,lots:JSON.stringify(c.group.userData.lotes)};});`);
  data.fingerprint=await ev('window.__phase03Fingerprint()');
  const views=[['iso',14],['close',14],['night',22]];
  data.views={};
  for (const [name,hour] of views) {
    await ev(`(() => {const n=window.__nh,g=n.graphics; n.setHour(${hour});n.sky.update(0);g.activeCamera=g.camIso;g.post.setCamera(g.activeCamera);g.camFocus.set(0,0,1120);g.userZoomMult=g.userZoomTarget=1;g.updateCamera(10,0,1120,0,0,false);
      if('${name}'==='close'){g.camIso.left=-20*1280/720;g.camIso.right=20*1280/720;g.camIso.top=20;g.camIso.bottom=-20;g.camIso.updateProjectionMatrix();g.camIso.position.set(35,70,1195);g.camIso.lookAt(-28,8,1135);}
      g.batchCull.releaseView();g.render(0);g.render(0); })()`);
    data.views[name]=await ev(`window.__nh.graphics.activeCamera.toJSON()`);
    const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,`${label}-${name}.png`),Buffer.from(shot.data,'base64'));
  }
  await ev(`(() => {const n=window.__nh,g=n.graphics;n.setHour(14);n.sky.update(0);g.activeCamera=g.camIso;g.post.setCamera(g.activeCamera);g.camFocus.set(0,0,1120);g.updateCamera(10,0,1120,0,0,false);g.batchCull.releaseView();g.render(0);})();`);
  data.frames=[];
  for(let run=0;run<3;run++) data.frames.push(await ev(`(async () => {const g=window.__nh.graphics,samples=[],cadence=[];let last=0;for(let i=0;i<180;i++){const stamp=await new Promise(requestAnimationFrame);const t=performance.now();g.render(0);g.renderer.getContext().finish();if(i>=60){samples.push(performance.now()-t);cadence.push(stamp-last);}last=stamp;}samples.sort((a,b)=>a-b);cadence.sort((a,b)=>a-b);return {mean:samples.reduce((a,b)=>a+b,0)/samples.length,p50:samples[60],p95:samples[114],fps:1000/(cadence.reduce((a,b)=>a+b,0)/cadence.length),cadenceP95:cadence[114],samples:samples.length,kind:'Static HIGH scene, CPU submission plus GPU finish; FPS is rAF cadence, not active gameplay'};})()`));
  assert.equal(await ev('window.__nh.running'),false,'Gameplay advanced during the benchmark');
  await ev('window.perf.on();window.__nh.graphics.render(0)');
  data.render=await ev('({...window.__nh.graphics.renderer.info.render})');
  data.gpu=await ev(`(() => {const gl=window.__nh.graphics.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');return {renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),timerQuery:!!gl.getExtension('EXT_disjoint_timer_query_webgl2')};})()`);
  data.memory=await ev('({...window.__nh.graphics.renderer.info.memory})');
  data.lifecycle=await ev(`(() => {const n=window.__nh,g=n.graphics,s=n.city.streaming,events=new Map(),shared=new Set([...Object.values(g.geo),...Object.values(g.mat),...Object.values(g.tex)]);let sharedDisposals=0;for(const m of Object.values(g.mat))for(const key of ['map','normalMap','roughnessMap','emissiveMap'])if(m[key])shared.add(m[key]);for(const r of shared)r.addEventListener('dispose',()=>sharedDisposals++);for(const c of n.city.chunks.values())for(const b of c.ownedBatches)for(const r of [b.geometry,b._matricesTexture,b._colorsTexture,b._indirectTexture])if(r&&!events.has(r)){events.set(r,0);r.addEventListener('dispose',()=>events.set(r,events.get(r)+1));}n.city.update(1600,1120);const queued=s.disposeQueue.length;n.city.reset();n.city.reset();g.render(0);return {queued,resourceEvents:[...events.values()],sharedDisposals,afterReset:{active:s.chunks.size,pool:s.poolDeChunks.size,queued:s.disposeQueue.length,memory:{...g.renderer.info.memory}}};})()`);
  assert.ok(data.lifecycle.queued>0,'Eviction fixture did not queue chunks');
  assert.ok(data.lifecycle.resourceEvents.every(n=>n===1),'Batch resource skipped or disposed twice');
  assert.equal(data.lifecycle.sharedDisposals,0,'Shared resource disposed');
  for(let i=0;i<12;i++)await ev('for(let j=0;j<20&&window.__nh.city.chunks.size<49;j++)window.__nh.city.update(0,1120);');
  data.rebuilt=await ev('window.__phase03Fingerprint()');
  assert.deepEqual(data.rebuilt,data.fingerprint,'Chunk reconstruction changed');
  if (process.env.PROFILE === '1') {
    data.gpuFrames=await ev(`(async () => {const g=window.__nh.graphics,gl=g.renderer.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');if(!ext)return {available:false};for(let warm=0;warm<60;warm++){await new Promise(requestAnimationFrame);g.render(0);}const samples=[];let disjoint=0;for(let i=0;i<60;i++){const query=gl.createQuery();gl.beginQuery(ext.TIME_ELAPSED_EXT,query);g.render(0);gl.endQuery(ext.TIME_ELAPSED_EXT);for(let wait=0;wait<120&&!gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE);wait++)await new Promise(requestAnimationFrame);if(gl.getParameter(ext.GPU_DISJOINT_EXT))disjoint++;else if(gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE))samples.push(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6);gl.deleteQuery(query);}samples.sort((a,b)=>a-b);return {samples:samples.length,disjoint,mean:samples.reduce((a,b)=>a+b,0)/samples.length,p95:samples[Math.floor(samples.length*.95)],kind:'All render passes GPU, not isolated shader'};})()`);
    data.activeStart=await ev('({x:window.__nh.player.x,z:window.__nh.player.z,camera:window.__nh.graphics.activeCamera.toJSON()})');
    await ev(`window.perf.on();window.perf.reset();window.__nh.clock.resync();window.__nh.running=true;window.__nh.graphics.setAnimationLoop(t=>window.__nh.loop(t));`);
    await sleep(8000);
    data.active=await ev(`window.__nh.stop();window.perf.report();JSON.parse(window.perf.dump())`);
    data.activeEnd=await ev('({x:window.__nh.player.x,z:window.__nh.player.z,camera:window.__nh.graphics.activeCamera.toJSON()})');
    data.streaming=await ev(`(async () => {const n=window.__nh,g=n.graphics,s=n.city.streaming,prepare=s.prepararChunk,assemble=s.mesh.montarChunk,timings={prepare:[],assemble:[],frames:[],route:[]};s.prepararChunk=function(...args){const t=performance.now(),r=prepare.apply(this,args);timings.prepare.push(performance.now()-t);return r};s.mesh.montarChunk=function(...args){const t=performance.now(),r=assemble.apply(this,args);timings.assemble.push(performance.now()-t);return r};try{for(let i=0;i<60;i++){await new Promise(requestAnimationFrame);const z=1120+i*8,t=performance.now();n.city.update(0,z);g.camFocus.set(0,0,z);g.updateCamera(10,0,z,0,0,false);g.render(0);g.renderer.getContext().finish();timings.frames.push(performance.now()-t);timings.route.push([0,z]);}}finally{s.prepararChunk=prepare;s.mesh.montarChunk=assemble;}return {...timings,kind:'Repeatable streaming route, simulation paused; not driving replay',active:s.chunks.size,pool:s.poolDeChunks.size,queued:s.disposeQueue.length,memory:{...g.renderer.info.memory}};})()`);
  }
  data.warnings=warnings;
  data.errors=errors;
  assert.ok(!errors.some(e=>/shader|VALIDATE_STATUS|WebGLProgram|TypeError|RangeError/.test(e)),errors.join('\n'));
  fs.writeFileSync(path.join(out,`${label}.json`),JSON.stringify(data,null,2));
  console.log(JSON.stringify({label,chunks:data.chunks.length,roofs:data.roofs.length,frameMeans:data.frames.map(f=>f.mean), pilotInstances:data.pilotInstances,render:data.render,memory:data.memory}));
  await send('Browser.close'); ws.close();
})().catch(error=>{ console.error(error.message); if(ws)ws.close();chrome.kill('SIGTERM');process.exitCode=1; });
