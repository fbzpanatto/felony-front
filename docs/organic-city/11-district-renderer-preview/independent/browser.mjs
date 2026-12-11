import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { open, readFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { basename, extname, join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';

const root = '/home/fbzpanatto/Documents/Repositorios/game3d_v2/public';
const bundleName = resolve(process.argv[2]);
const capture = process.argv[3];
const scratch = await mkdtemp(join(tmpdir(), 'fg-mount-independent-browser-'));
const width = 1024, height = 640;
const messages = [], requests = [];
const sha = data => createHash('sha256').update(data).digest('hex');
const mimes = { '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.json': 'application/json', '.js': 'text/javascript', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
let browser, socket;
const bundle = await readFile(bundleName);
const server = createServer(async (req,res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  requests.push(url.pathname);
  if (url.pathname === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><html><head><meta charset="utf-8"><style>html,body,canvas{margin:0;display:block;overflow:hidden}</style></head><body><canvas></canvas><script type="module" src="/fixture.js"></script></body></html>');
  if (url.pathname === '/fixture.js') return res.writeHead(200, { 'content-type': 'text/javascript' }).end(bundle);
  if (url.pathname === '/favicon.ico') return res.writeHead(204).end();
  const local = resolve(root, '.' + decodeURIComponent(url.pathname));
  if (!local.startsWith(root + sep)) return res.writeHead(404).end();
  try {
    const fd = await open(local);
    if (!(await fd.stat()).isFile()) { await fd.close(); return res.writeHead(404).end(); }
    res.writeHead(200, { 'content-type': mimes[extname(local)] || 'application/octet-stream' });
    fd.createReadStream().pipe(res);
  } catch { res.writeHead(404).end(); }
});
try {
  await new Promise((done,reject) => { server.once('error',reject); server.listen(0,'127.0.0.1',done); });
  const address = `http://127.0.0.1:${server.address().port}`;
  const flags = process.env.FG_NATIVE_GPU === '1' ? ['--use-angle=vulkan'] : ['--use-angle=swiftshader','--enable-unsafe-swiftshader'];
  browser = spawn('/usr/bin/google-chrome', ['--headless=new','--enable-gpu',...flags,'--ignore-gpu-blocklist','--no-first-run','--no-default-browser-check','--disable-background-networking',`--window-size=${width},${height}`,`--user-data-dir=${scratch}`,'--remote-debugging-port=0','about:blank'], { stdio:['ignore','ignore','pipe'] });
  let errorTail=''; browser.stderr.on('data', data => { errorTail=(errorTail+data).slice(-3000); });
  let page;
  for (let i=0; i<100 && !page; i++) {
    try {
      const [port] = (await readFile(join(scratch,'DevToolsActivePort'),'utf8')).split('\n');
      const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(res=>res.json());
      page = tabs.find(tab=>tab.type==='page');
    } catch { await wait(100); }
  }
  assert(page,errorTail);
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((done,reject) => { socket.onopen=done; socket.onerror=reject; });
  const pending=new Map(); let serial=0;
  socket.onmessage=({data})=>{
    const event=JSON.parse(data);
    if (event.method==='Runtime.exceptionThrown') messages.push({ type:'exception', text:event.params.exceptionDetails.exception?.description ?? event.params.exceptionDetails.text });
    if (event.method==='Runtime.consoleAPICalled' && ['warning','error','assert'].includes(event.params.type)) messages.push({ type:event.params.type, text:event.params.args.map(arg=>arg.description??arg.value).join(' ') });
    if (event.method==='Network.requestWillBeSent' && /^https?:/.test(event.params.request.url) && !event.params.request.url.startsWith(address + '/')) messages.push({type:'external', text:event.params.request.url});
    const task=pending.get(event.id); if (!task) return;
    pending.delete(event.id); if (event.error) task.reject(event.error); else task.done(event.result);
  };
  const call=(method,params={})=>new Promise((done,reject)=>{
    const id=++serial; pending.set(id,{done,reject}); socket.send(JSON.stringify({id,method,params}));
  });
  const evaluate=async(expression)=>{
    const response=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    if (response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
    return response.result.value;
  };
  await call('Page.enable'); await call('Runtime.enable'); await call('Network.enable');
  await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  await call('Page.navigate',{url:address+(process.env.FG_MOUNT_SIGNED === '1'?'/?signed':'')});
  for (let i=0;i<150 && !await evaluate('Boolean(window.independentResult)');i++) { if (messages.some(m=>m.type==='exception')) throw Error(JSON.stringify(messages)); await wait(100); }
  assert(await evaluate('Boolean(window.independentResult)'), 'missing fixture completion');
  const result = await evaluate('window.independentResult');
  if (!result) throw Error('fixture produced no evidence');
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const device = await evaluate(`(() => { const gl=document.querySelector('canvas').getContext('webgl2'); const debug=gl.getExtension('WEBGL_debug_renderer_info'); return {version:gl.getParameter(gl.VERSION),renderer:debug&&gl.getParameter(debug.UNMASKED_RENDERER_WEBGL), userAgent:navigator.userAgent}; })()`);
  const png = Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64');
  if (capture) await writeFile(capture,png);
  const record={ fixture:basename(bundleName), sourceSha256:sha(bundle), resultSha256:sha(JSON.stringify(result)), pngSha256:sha(png), device, result: result.chunks ? result.chunks.map(({key,batches,...rest})=>({key,batches:batches.length,signature:sha(JSON.stringify(batches)),...rest})) : result, messages, requests:[...new Set(requests)].sort() };
  console.log(JSON.stringify(record,null,2));
  assert.equal(messages.filter(m=>['exception','external','assert','error'].includes(m.type)).length,0,JSON.stringify(messages));
} finally {
  socket?.close();
  if (browser && browser.exitCode===null) {
    browser.kill();
    await Promise.race([new Promise(done=>browser.once('exit',done)),wait(2500)]);
  }
  server.close();
  await rm(scratch,{recursive:true,force:true,maxRetries:3,retryDelay:100});
}
