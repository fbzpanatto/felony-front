const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');

const GAME = process.argv[2] || 'http://localhost:4311/';
const PORT = Number(process.env.CDP_PORT || 9421);
const ANGLES = (process.env.ANGLE || 'vulkan,swiftshader').split(',');
const PROFILE = `/tmp/claude-1000/sp070-probe-${PORT}`;
const TOLL = process.env.TOLL === '1';
const LOGIN = process.env.LOGIN || '';
const API = process.env.API || 'http://localhost:5000';
const OUT_METERS = Number(process.env.OUT_METERS || (TOLL ? 1e9 : 5000));
const PAY_MPS = 4.5;
const SPEED = Number(process.env.SPEED || 30);
const PASSES = TOLL ? 0 : Number(process.env.PASSES || 2);
const TOLL_WATCH_S = Number(process.env.TOLL_WATCH_S || 90);
const PROFILE_ON = process.env.PROFILE === '1';
const PASS_TIMEOUT_MS = Number(process.env.PASS_TIMEOUT_MS || 420000);
const WATCH_S = Number(process.env.WATCH_S || 120);
const STUCK_S = 45;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJSON = path => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: PORT, path }, r => { let d = ''; r.on('data', c => (d += c)); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej));

const PAGE_HOOK = `(() => {
  const nh = window.__nh, gfx = nh.graphics, city = nh.city, p = nh.player, pl = city.place;
  const S = window.__sp = { rec: [], cur: null, pass: 0, mode: 'idle', path: null, idx: 0, sign: 1, maxLat: 0, done: false, hp0: p.hp,
    rails: 0, firstRails: [], firstWalls: [], walls: 0, dmg: 0, dmgEvents: 0, holds: 0, builds: [], sinceTp: 9999, cbStart: 0, last: 0, maxDy: 0, minMesh: Infinity, maxMesh: -Infinity, speedMax: 0 };
  const W = S.watch = { on: false, n: 0, ids: new Map(), e: new Set(), w: new Set(), near: new Set(), crossed: new Set(), prev: new Map(), still: new Map(), stuck: new Set(), worstStill: 0, last: 0, samples: 0, peak: 0 };
  const watchTick = now => {
    if (!W.on || now - W.last < 500) return;
    W.last = now;
    W.samples++;
    const road = pl.place;
    if (!road) return;
    const jx = pl.exitX, jz = -1605, cars = nh.traffic.list();
    W.peak = Math.max(W.peak, cars.length);
    for (const t of cars) {
      if (!W.ids.has(t)) W.ids.set(t, ++W.n);
      const id = W.ids.get(t), x = t.pos.x, z = t.pos.y;
      const e = road.frames.e.road.sample(x, z), w = road.frames.w.road.sample(x, z);
      if (e.offset <= e.radius) W.e.add(id);
      else if (w.offset <= w.radius) W.w.add(id);
      const prev = W.prev.get(id);
      W.prev.set(id, [x, z]);
      if (Math.hypot(x - jx, z - jz) > 40) { W.still.delete(id); continue; }
      W.near.add(id);
      if (prev && ((Math.abs(x - jx) < 25 && (prev[1] - jz) * (z - jz) < 0) || (Math.abs(z - jz) < 25 && (prev[0] - jx) * (x - jx) < 0))) W.crossed.add(id);
      if (Math.abs(t.speed) >= 0.3) { W.still.delete(id); continue; }
      const since = W.still.get(id) ?? now;
      W.still.set(id, since);
      const held = (now - since) / 1000;
      W.worstStill = Math.max(W.worstStill, held);
      if (held >= ${STUCK_S}) W.stuck.add(id);
    }
  };
  const TW = S.toll = { on: false, last: 0, ids: new Map(), queued: new Set(), maxQueued: 0, still: new Map(), stuck: new Set(), worst: 0, calls: [], samples: 0 };
  const tollTick = now => {
    if (!TW.on || now - TW.last < 500) return;
    TW.last = now;
    const road = pl.place;
    if (!road) return;
    const { plazas, station } = road.sites, plaza = plazas.find(c => c.c === 'e');
    TW.samples++;
    let queued = 0;
    for (const t of nh.traffic.list()) {
      if (!TW.ids.has(t)) TW.ids.set(t, TW.ids.size + 1);
      const id = TW.ids.get(t), dx = t.pos.x - plaza.x, dz = t.pos.y - plaza.z;
      const along = dx * plaza.tx + dz * plaza.tz, lateral = dx * plaza.tz - dz * plaza.tx;
      if (Math.abs(along) < 40 && Math.abs(lateral) < 20 && Math.abs(t.speed) < 1) { queued++; TW.queued.add(id); }
      const e = road.frames.e.road.sample(t.pos.x, t.pos.y);
      if (e.offset > e.radius + 40 || e.along < station.to - 70 || e.along > station.to + 30 || Math.abs(t.speed) >= 0.3) { TW.still.delete(id); continue; }
      const since = TW.still.get(id) ?? now;
      TW.still.set(id, since);
      TW.worst = Math.max(TW.worst, (now - since) / 1000);
      if ((now - since) / 1000 >= ${STUCK_S}) TW.stuck.add(id);
    }
    TW.maxQueued = Math.max(TW.maxQueued, queued);
    TW.heatMax = Math.max(TW.heatMax || 0, nh.heat);
  };
  const au = nh.streetAuthority;
  if (au && au.toll) {
    const call = au.toll.bind(au);
    au.toll = async (plaza, pass, intent) => { const r = await call(plaza, pass, intent); TW.calls.push({ plaza, intent, outcome: r && r.outcome, cashCents: r && r.cashCents }); return r; };
  }
  const fresh = () => ({ city: 0, place: 0, phase: '', built: 0, evicted: 0, buildMs: 0, dmg: 0, rail: 0, wall: 0 });
  S.cur = fresh();
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = cb => raf(t => { S.cbStart = performance.now(); cb(t); });
  const cu = city.update.bind(city);
  city.update = (x, z) => { const t0 = performance.now(); cu(x, z); S.cur.city += performance.now() - t0; };
  const pu = pl.update.bind(pl);
  pl.update = (x, z) => {
    const phase = pl.phase, before = pl.tiles.size, t0 = performance.now();
    const changed = pu(x, z);
    const ms = performance.now() - t0;
    S.cur.place += ms;
    S.cur.phase = phase;
    if (phase === 'pack' || phase === 'building') S.builds.push({ phase, ms });
    if (phase === 'ready' && changed) {
      if (pl.tiles.size > before) { S.cur.built++; S.cur.buildMs += ms; } else S.cur.evicted++;
    }
    return changed;
  };
  const wall = city.stream.pushOut.bind(city.stream);
  city.stream.pushOut = (pos, r) => {
    const bx = pos.x, bz = pos.y, hit = wall(pos, r);
    if (hit && Math.hypot(bx - p.pos.x, bz - p.pos.y) < 8) { S.walls++; S.cur.wall++; if (S.firstWalls.length < 4) S.firstWalls.push({ from: [bx, bz], to: [pos.x, pos.y], r, hit, mode: S.mode, pass: S.pass }); }
    return hit;
  };
  const hookRoad = () => {
    const road = pl.place;
    if (!road || road.__hooked) return;
    road.__hooked = true;
    const c = road.collide;
    road.collide = (pos, r, out) => {
      const bx = pos.x, bz = pos.y, hit = c(pos, r, out);
      if (hit) {
        S.rails++;
        S.cur.rail++;
        if (S.firstRails.length < 3) { const s = road.sample(bx, bz); S.firstRails.push({ from: [bx, bz], to: [pos.x, pos.y], out: [out.x, out.y], r, offset: s.offset, radius: s.radius, structure: s.structure, angle: p.angle, speed: p.speed }); }
      }
      return hit;
    };
  };
  const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const keys = nh.bindings.keys;
  const drive = () => {
    if (!S.path) return;
    const P = S.path, n = P.length / 2;
    let i = S.idx, best = Infinity;
    for (let k = S.idx; k < Math.min(n, S.idx + 80); k++) {
      const d = Math.hypot(P[2 * k] - p.pos.x, P[2 * k + 1] - p.pos.y);
      if (d < best) { best = d; i = k; } else if (d > best + 6) break;
    }
    S.idx = i;
    S.maxLat = Math.max(S.maxLat, best);
    const la = Math.min(n - 1, i + Math.ceil(Math.max(10, Math.abs(p.speed) * 0.8) / 1.25));
    const err = wrap(Math.atan2(P[2 * la] - p.pos.x, P[2 * la + 1] - p.pos.y) - p.angle);
    const left = err > 0.025, right = err < -0.025;
    keys.KeyA = S.sign > 0 ? left : right;
    keys.KeyD = S.sign > 0 ? right : left;
    const target = S.limit ? Math.min(${SPEED}, S.limit()) : ${SPEED};
    keys.KeyW = p.speed < target;
    keys.KeyS = p.speed > target + (target < 10 ? 0.5 : 4);
    if (i >= n - 3) { S.done = true; S.path = null; keys.KeyW = keys.KeyA = keys.KeyD = false; keys.KeyS = true; }
  };
  const fu = nh.fixedUpdate.bind(nh);
  nh.fixedUpdate = dt => { drive(); fu(dt); };
  const render = gfx.render.bind(gfx);
  gfx.render = dt => {
    const t0 = performance.now();
    render(dt);
    const t1 = performance.now();
    hookRoad();
    watchTick(t0);
    tollTick(t0);
    S.dmg += Math.max(0, S.hp0 - p.hp);
    if (p.hp < S.hp0) {
      S.dmgEvents++; S.cur.dmg = S.hp0 - p.hp;
      if (!S.dmgInfo) S.dmgInfo = [];
      if (S.dmgInfo.length < 6) {
        let near = null;
        for (const t of window.__nh.traffic.list()) { const d = Math.hypot(t.pos.x - p.pos.x, t.pos.y - p.pos.y); if (!near || d < near.d) near = { d: Math.round(d * 10) / 10, type: t.spec && t.spec.type, role: t.role }; }
        S.dmgInfo.push({ at: [p.pos.x, p.pos.y], speed: p.speed, trafficNearest: near, lastRail: S.lastRail || null });
      }
    }
    p.hp = S.hp0;
    p.alive = true;
    const holds = city.holdsAt(p.pos.x, p.pos.y);
    if (holds) S.holds++;
    const road = pl.place;
    let dy = null;
    if (road) {
      const s = road.sample(p.pos.x, p.pos.y);
      if (s.offset <= s.radius) {
        dy = p.roadY - s.height;
        S.maxDy = Math.max(S.maxDy, Math.abs(dy));
        const m = p.mesh.position.y - s.height;
        S.minMesh = Math.min(S.minMesh, m);
        S.maxMesh = Math.max(S.maxMesh, m);
      }
    }
    S.speedMax = Math.max(S.speedMax, p.speed);
    const gap = S.last ? t0 - S.last : 0;
    S.last = t0;
    const cur = S.cur;
    S.sinceTp++;
    S.rec.push({ pass: S.pass, mode: S.mode, tp: S.sinceTp, gap, work: t1 - S.cbStart, render: t1 - t0, ...cur, holds, x: p.pos.x, z: p.pos.y, v: p.speed });
    S.cur = fresh();
  };
  return 1;
})()`;

const PAGE_PATHS = `(() => {
  const nh = window.__nh, pl = nh.city.place, road = pl.place;
  const sections = road.pair.sections, nw = pl.west.sections.length, ne = sections.length - nw;
  const eSections = new Set(sections.slice(0, ne));
  const st = road.sites.station;
  const bump = m => Math.max(0, Math.min(1, (m - st.from) / 40, (st.to - m) / 40));
  const lane = s => {
    let off = (s.radius - 0.3) * (1 - 1 / s.layout.lanes);
    if (${TOLL ? 'true' : 'false'} && eSections.has(s)) off += (st.lateral - off) * bump(s.meters);
    return [s.p.x - s.tz * off, s.p.z + s.tx * off];
  };
  const dense = (a, b) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.25)); const o = []; for (let k = 0; k < n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); return o; };
  const flat = pts => Float64Array.from(pts.flat());
  const blockedE = new Uint8Array(ne), blockedW = new Uint8Array(nw);
  const wAt = j => sections[ne + j];
  const nearestW = s => {
    let best = Infinity, bj = 0;
    for (let j = 0; j < nw; j += 8) { const d = (wAt(j).p.x - s.p.x) ** 2 + (wAt(j).p.z - s.p.z) ** 2; if (d < best) { best = d; bj = j; } }
    for (let j = Math.max(0, bj - 8); j < Math.min(nw, bj + 9); j++) { const d = (wAt(j).p.x - s.p.x) ** 2 + (wAt(j).p.z - s.p.z) ** 2; if (d < best) { best = d; bj = j; } }
    return [bj, Math.sqrt(best)];
  };
  const overlaps = [];
  for (let i = 0; i < ne; i += 2) {
    const s = sections[i], [j, d] = nearestW(s);
    if (d >= s.radius + wAt(j).radius + 1.4) continue;
    blockedE[i] = 1;
    blockedW[j] = 1;
    overlaps.push([i, j]);
  }
  const DILATE = 30;
  const dilate = (flags, lo, hi) => { const out = new Uint8Array(flags.length); flags.forEach((v, i) => { if (v) for (let k = Math.max(0, i - DILATE); k <= Math.min(flags.length - 1, i + DILATE); k++) out[k] = 1; }); return out; };
  const dE = dilate(blockedE), dW = dilate(blockedW);
  for (let k = 1; k < overlaps.length; k++) {
    const [i0, j0] = overlaps[k - 1], [i1, j1] = overlaps[k];
    if (i1 - i0 > 12) continue;
    for (let j = Math.min(j0, j1); j <= Math.max(j0, j1); j++) dW[j] = 1;
  }
  const runs = (flags, from, to) => { const out = []; let start = -1; for (let i = from; i <= to; i++) { const free = i < to && !flags[i]; if (free && start < 0) start = i; if (!free && start >= 0) { if (i - start >= 40) out.push([start, i - 1]); start = -1; } } return out; };
  const leg = (idxs, side, head) => {
    const pts = idxs.map(i => lane(sections[side === 'e' ? i : ne + i]));
    const first = sections[side === 'e' ? idxs[0] : ne + idxs[0]];
    return { start: pts[0], angle: Math.atan2(first.tx, first.tz), pts, head };
  };
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => a + k);
  window.__spPlan = {
    ne, nw,
    overlapRuns: runs(dE.map(v => (v ? 0 : 1)), 0, ne).length,
    blockedE: dE.reduce((a, v) => a + v, 0), blockedW: dW.reduce((a, v) => a + v, 0),
    out(from) {
      const found = sections.findIndex((s, i) => i < ne && s.meters >= ${OUT_METERS});
      const limit = found < 0 ? ne : found;
      window.__spLegs = runs(dE, 0, limit).map(([a, b], k) => {
        const l = leg(range(a, b), 'e');
        if (k === 0 && a === 0) {
          const mouth = [pl.exitX + 2, -1606];
          l.pts = [...dense(from, mouth), ...dense(mouth, l.pts[0]), ...l.pts];
          l.start = from;
        }
        return { start: l.start, angle: l.angle, path: flat(l.pts) };
      });
      return window.__spLegs.map(l => [l.start[0], l.start[1], l.angle]);
    },
    back(pos) {
      let j0 = 0, best = Infinity;
      for (let j = 0; j < nw; j++) { const d = Math.hypot(wAt(j).p.x - pos.x, wAt(j).p.z - pos.z); if (d < best) { best = d; j0 = j; } }
      const list = runs(dW, j0, nw).filter(([a, b]) => b > j0);
      window.__spLegs = list.map(([a, b], k) => {
        const l = leg(range(Math.max(a, j0), b), 'w');
        if (k === list.length - 1) { const last = l.pts[l.pts.length - 1]; l.pts = [...l.pts, ...dense(last, [last[0], -1540])]; }
        return { start: l.start, angle: l.angle, path: flat(l.pts) };
      });
      return { gap: best, legs: window.__spLegs.map(l => [l.start[0], l.start[1], l.angle]) };
    },
  };
  return { ne, nw, overlapPoints: overlaps.length, blockedE: window.__spPlan.blockedE, blockedW: window.__spPlan.blockedW };
})()`;

const rssh = { errors: [] };

function topSelf(profile, count) {
  const nodes = new Map(profile.nodes.map(n => [n.id, n]));
  const self = new Map();
  profile.samples.forEach((id, i) => {
    const cf = nodes.get(id).callFrame;
    const key = `${cf.functionName || '(anon)'}@${cf.url.split('/').pop()}:${cf.lineNumber}`;
    self.set(key, (self.get(key) || 0) + (profile.timeDeltas[i] || 0) / 1000);
  });
  return [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, count).map(([k, v]) => `${k} ${f(v)}`);
}

function profileTable(profile, names) {
  const nodes = new Map(profile.nodes.map(n => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const totals = Object.fromEntries(names.map(n => [n, 0]));
  let all = 0;
  profile.samples.forEach((id, i) => {
    const dt = (profile.timeDeltas[i] || 0) / 1000;
    all += dt;
    const seen = new Set();
    for (let cur = id; cur !== undefined; cur = parent.get(cur)) {
      const fn = nodes.get(cur).callFrame.functionName.replace(/\d+$/, '');
      if (names.includes(fn) && !seen.has(fn)) { seen.add(fn); totals[fn] += dt; }
    }
  });
  return { totals, all };
}

const ROAD_BUILD_NAMES = ['buildCarriageway', 'realRoad', 'roadBends', 'assembleSp070', 'railSegments', 'railHash', 'mergeChunks', 'roadChunks', 'loadSp070', 'sample', 'terrainHeight', 'heightAt'];
const TILE_NAMES = ['roadTile', 'terrain', 'pavement', 'roadLandscape', 'kilometerSign', 'computeVertexNormals', 'surface', 'sample', 'terrainHeight', 'floor', 'bankSoilWeight', 'pilotTree', 'pilotShrub', 'disposeRoadTile'];

const pct = (arr, q) => arr.length ? arr.slice().sort((a, b) => a - b)[Math.min(arr.length - 1, Math.floor(arr.length * q))] : 0;
const f = v => (Math.round(v * 10) / 10).toFixed(1);

function summarize(all, label) {
  const lines = [];
  const rec = all.filter(r => r.tp > 90);
  const g = rec.filter(r => r.gap > 0);
  const over = t => g.filter(r => r.gap > t).length;
  const workOver = t => rec.filter(r => r.work > t).length;
  const simOf = r => r.work - r.render;
  lines.push(`${label}: frames=${rec.length} gap p50=${f(pct(g.map(r => r.gap), 0.5))} p95=${f(pct(g.map(r => r.gap), 0.95))} >33.5ms=${over(33.5)} >50ms=${over(50)} | work>33.5=${workOver(33.5)} >50=${workOver(50)} | sim(work-render) p95=${f(pct(rec.map(simOf), 0.95))} max=${f(Math.max(0, ...rec.map(simOf)))}`);
  const worst = rec.slice().sort((a, b) => b.gap - a.gap).slice(0, 10);
  lines.push(`${label} worst10: ` + worst.map(r => `${f(r.gap)}ms[work ${f(r.work)} render ${f(r.render)} city ${f(r.city)} place ${f(r.place)}${r.phase ? ' ' + r.phase : ''}${r.built ? ' tile+' + r.built : ''}${r.evicted ? ' evict' : ''} ${r.mode}@${Math.round(r.z)}]`).join(' '));
  const tiles = rec.filter(r => r.built);
  const tms = tiles.map(r => r.buildMs / r.built);
  lines.push(`${label} roadTile frames n=${tiles.length} ms mean=${f(tms.reduce((a, b) => a + b, 0) / Math.max(1, tms.length))} p95=${f(pct(tms, 0.95))} max=${f(Math.max(0, ...tms))}; place.update max=${f(Math.max(0, ...rec.map(r => r.place)))}; city.update p95=${f(pct(rec.map(r => r.city), 0.95))} max=${f(Math.max(0, ...rec.map(r => r.city)))}`);
  return lines;
}

async function boot(angle) {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  const flags = angle === 'vulkan' ? ['--use-angle=vulkan', '--ignore-gpu-blocklist'] : ['--enable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  const chrome = spawn('google-chrome', [...flags, '--headless=new', '--no-first-run', '--no-default-browser-check', '--window-size=960,540',
    '--force-device-scale-factor=1', `--user-data-dir=${PROFILE}`, `--remote-debugging-port=${PORT}`, 'about:blank'], { stdio: 'ignore', detached: true });
  const stop = () => { try { process.kill(-chrome.pid); } catch {} };
  let targets = null;
  for (let i = 0; i < 80 && !(targets && targets.length); i++) { try { targets = await getJSON('/json/list'); } catch {} await sleep(500); }
  const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  let id = 0;
  const pend = new Map();
  const send = (m, p) => new Promise(res => { const mid = ++id; pend.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p || {} })); });
  ws.onmessage = e => {
    const msg = JSON.parse(e.data);
    if (msg.id && pend.has(msg.id)) { pend.get(msg.id)(msg); pend.delete(msg.id); return; }
    if (msg.method === 'Runtime.exceptionThrown') rssh.errors.push(String(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text).slice(0, 200));
    else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') rssh.errors.push(msg.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 200));
    else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.args.some(a => /SP-070/.test(String(a.value ?? '')))) console.log('page:', msg.params.args.map(a => a.value ?? '').join(' ').slice(0, 200));
  };
  await new Promise(r => (ws.onopen = r));
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
    return r.result?.result?.value;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 960, height: 540, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: GAME });
  await sleep(5000);
  await ev(`localStorage.setItem('game_quality','low'); 1`);
  if (TOLL && LOGIN) {
    const at = LOGIN.indexOf(':');
    rssh.login = await ev(`fetch(${JSON.stringify(API + '/auth/login')}, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: ${JSON.stringify(LOGIN.slice(0, at))}, password: ${JSON.stringify(LOGIN.slice(at + 1))} }) }).then(r => r.status).catch(() => 0)`);
    await ev(`localStorage.setItem('felony_sess', '1'); 1`);
  }
  await send('Page.reload');
  let started = false;
  for (let k = 0; k < 150 && !started; k++) {
    if (await ev(`!!document.body?.innerText?.includes('WebGL indisponível')`)) { stop(); return null; }
    started = await ev(`(() => { const b = [...document.querySelectorAll('button')].find(b => /iniciar/i.test(b.textContent || '')); if (!b || b.disabled) return false; b.click(); return true; })()`);
    await sleep(1000);
  }
  for (let k = 0; k < 240; k++) { if (await ev(`!!(window.__nh && window.__nh.player && /playing/i.test(window.__nh.state))`)) break; await sleep(500); }
  if (!(await ev(`!!(window.__nh && window.__nh.player)`))) { stop(); return null; }
  return { ws, send, ev, stop };
}

(async () => {
  let session = null, used = '';
  for (const angle of ANGLES) { session = await boot(angle); used = angle; if (session) break; console.log(`ANGLE ${angle} failed, trying next`); }
  if (!session) throw new Error('game did not start with any ANGLE');
  const { ws, send, ev, stop } = session;
  const out = [`ANGLE=${used} SPEED=${SPEED} OUT_METERS=${OUT_METERS}`];
  try {
    await sleep(4000);
    await ev(`window.__nh.setHour(12); window.__nh.heat = 0; 1`);
    await ev(PAGE_HOOK);
    if (process.env.SHOT) {
      const [sx, sz, sa, file] = process.env.SHOT.split(',');
      await ev(`(() => { const n = window.__nh; n.player.pos.set(${sx}, ${sz}); n.player.angle = ${sa}; n.player.speed = 0; n.player.vel.set(0, 0); return 1; })()`);
      for (let k = 0; k < 120; k++) { if ((await ev(`window.__nh.city.place.phase`)) === 'ready') break; await sleep(500); }
      await sleep(15000);
      await ev(`document.querySelectorAll('vite-error-overlay').forEach(e => e.remove()); 1`);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.mkdirSync(require('path').dirname(file), { recursive: true });
      fs.writeFileSync(file, Buffer.from(shot.result.data, 'base64'));
      console.log('SHOT', file);
      stop();
      process.exit(0);
    }
    if (process.env.C_SCAN) {
      await ev(`(() => { const n = window.__nh; n.player.pos.set(${process.env.C_SCAN}, -1560); n.player.speed = 0; return 1; })()`);
      await sleep(8000);
      const scan = await ev(`(() => {
        const n = window.__nh, c = n.city, V = n.player.pos.constructor, r = n.player.radius, hits = [];
        const src = c.street && c.street.source;
        for (let z = -1616; z <= -1596; z += 1) for (let x = 24; x <= 58; x += 1) {
          const lot = src ? src.collideLotBoundary(new V(x, z), r, new V()) : null;
          const bld = c.collision.collideBuildings(new V(x, z), r, new V(), true);
          const wall = c.stream ? c.stream.pushOut(new V(x, z), r) : null;
          const sig = c.collideSignals(new V(x, z), r, new V());
          const rail = c.place.place ? c.place.place.collide(new V(x, z), r, new V()) : false;
          if (lot || bld || wall || sig || rail) hits.push([x, z, lot ? 'lot' : '', bld ? 'bld' : '', wall ? 'wall' : '', sig ? 'signal' : '', rail ? 'rail' : ''].join(':'));
        }
        return { r, n: hits.length, hits };
      })()`);
      console.log('C_SCAN', JSON.stringify(scan));
      stop();
      process.exit(0);
    }
    const keys = obj => ev(`(() => { const k = window.__nh.bindings.keys; for (const [n, v] of Object.entries(${JSON.stringify(obj)})) k[n] = v; return 1; })()`);
    const release = () => keys({ KeyW: false, KeyS: false, KeyA: false, KeyD: false, Space: false });
    const stopCar = async () => { await release(); await keys({ KeyS: true }); for (let k = 0; k < 60; k++) { if (Math.abs(await ev(`window.__nh.player.speed`)) < 0.3) break; await sleep(250); } await release(); };
    const place = (x, z, angle, speed) => ev(`(() => { const n = window.__nh, p = n.player; p.pos.set(${x}, ${z}); p.angle = ${angle}; p.speed = ${speed}; p.vel.set(Math.sin(${angle}) * ${speed}, Math.cos(${angle}) * ${speed}); n.driving.reset(); n.graphics.updateCamera(60, ${x}, ${z}, 0, 0, false, ${angle}, 0); window.__sp.sinceTp = 0; return 1; })()`);

    await place(0, 0, 0, 0);
    await keys({ KeyW: true });
    await sleep(2500);
    const a0 = await ev(`window.__nh.player.angle`);
    await keys({ KeyA: true });
    await sleep(500);
    const a1 = await ev(`window.__nh.player.angle`);
    await release();
    await ev(`window.__sp.sign = ${a1 - a0 >= 0 ? 1 : -1}; 1`);
    await stopCar();

    const exitX = Number(await ev(`window.__nh.city.place.exitX`));
    out.push(`exitX=${exitX}`);
    const prof = { cold: null, warm: null };
    let warmStop = null;

    for (let pass = 1; pass <= PASSES; pass++) {
      const label = pass === 1 ? 'cold' : 'warm';
      await ev(`window.__sp.pass = ${pass}; window.__sp.mode = 'park'; 1`);
      const startX = exitX;
      let profiling = null;
      if (PROFILE_ON && pass === 1) { await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 200 }); await send('Profiler.start'); profiling = 'build'; }
      await place(startX, -1500, Math.PI, 0);
      for (let k = 0; k < 240; k++) {
        const ready = await ev(`(() => { const c = window.__nh.city; return !c.holdsAt(${startX}, -1500) && c.stream.isActive(0, -4); })()`);
        if (ready) break;
        await sleep(500);
      }
      const spot = await ev(`(() => { const c = window.__nh.city; let best = null; for (let z = -1560; z <= -1480; z += 2) for (let x = ${startX} - 30; x <= ${startX} + 30; x += 1) { if (!c.isOnRoad(x, z)) continue; const d = Math.abs(x - ${startX}) + Math.abs(z + 1560) * 0.01; if (!best || d < best.d) best = { x, z, d }; } return best; })()`);
      out.push(`${label}: start spot ${JSON.stringify(spot)}`);
      const sx = spot ? spot.x : startX, sz = spot ? spot.z : -1500;
      await place(sx, sz, Math.PI, 0);
      for (let k = 0; k < 240; k++) {
        const ph = await ev(`window.__nh.city.place.phase`);
        if (ph === 'ready') break;
        await sleep(250);
      }
      await sleep(2500);
      if (profiling) { const r = await send('Profiler.stop'); prof.cold = r.result.profile; profiling = null; }
      if (pass === 1 && WATCH_S > 0) {
        await ev(`window.__sp.watch.on = true; 1`);
        await sleep(WATCH_S * 1000);
        await ev(`window.__sp.watch.on = false; 1`);
        const W = await ev(`(({ n, e, w, near, crossed, stuck, worstStill, samples, peak }) => ({ seen: n, e: e.size, w: w.size, near: near.size, crossed: crossed.size, stuck: stuck.size, worstStill, samples, peak }))(window.__sp.watch)`);
        out.push(`watch ${WATCH_S}s parked at the exit: traffic cars seen ${W.seen} (peak ${W.peak} alive), on e carriageway ${W.e}, on w carriageway ${W.w}; within 40 m of the exit junction ${W.near}, crossing it ${W.crossed}; stationary there >= ${STUCK_S}s: ${W.stuck} (worst ${f(W.worstStill)}s) over ${W.samples} samples`);
      }
      const info = await ev(PAGE_PATHS);
      if (pass === 1) out.push(`overlap guard: ${info.overlapPoints} sampled e sections overlap w rails; blocked (dilated) e=${info.blockedE} w=${info.blockedW} sections`);
      let tileProfile = false;
      const runLegs = async (mode, legs) => {
        let state = null;
        for (let k = 0; k < legs.length; k++) {
          if (!(mode === 'out' && k === 0)) await place(legs[k][0], legs[k][1], legs[k][2], 20);
          await ev(`(() => { const S = window.__sp; S.path = window.__spLegs[${k}].path; S.idx = 0; S.done = false; S.mode = '${mode}'; S.sinceTp = 0; return 1; })()`);
          const startedAt = Date.now();
          while (Date.now() - startedAt < PASS_TIMEOUT_MS) {
            await sleep(300);
            const st = await ev(`({ done: window.__sp.done, z: window.__nh.player.pos.y })`);
            if (PROFILE_ON && pass === 2 && mode === 'out' && !tileProfile && st.z < Number(process.env.PROFILE_Z || -2000)) {
              tileProfile = true;
              await send('Profiler.enable');
              await send('Profiler.setSamplingInterval', { interval: 200 });
              await send('Profiler.start');
              warmStop = new Promise(res => setTimeout(async () => { prof.warm = (await send('Profiler.stop')).result.profile; res(); }, 20000));
            }
            if (st.done) break;
          }
          state = await ev(`({ x: window.__nh.player.pos.x, z: window.__nh.player.pos.y, lat: window.__sp.maxLat, done: window.__sp.done, v: window.__nh.player.speed })`);
          out.push(`${label}: ${mode} leg ${k + 1}/${legs.length} ${state.done ? 'done' : 'TIMEOUT'} at (${f(state.x)}, ${f(state.z)}) v=${f(state.v)}`);
          if (!state.done) {
            out.push('timeout state: ' + JSON.stringify(await ev(`(() => { const n = window.__nh, p = n.player, S = window.__sp; return { state: n.state, hp: p.hp, alive: p.alive, onFoot: n.onFoot, keys: Object.fromEntries(Object.entries(n.bindings.keys).filter(([, v]) => v)), input: n.input, path: !!S.path, idx: S.idx, angle: p.angle, speed: p.speed, pos: [p.pos.x, p.pos.y], paused: n.clock.paused }; })()`)));
            await stopCar();
            break;
          }
        }
        return state;
      };
      await ev(`window.__sp.maxLat = 0; 1`);
      const outLegs = await ev(`window.__spPlan.out([${sx}, ${sz}])`);
      const outEnd = await runLegs('out', outLegs);
      if (process.env.LEGS === 'out') { await stopCar(); continue; }
      const back = await ev(`(() => { const p = window.__nh.player; return window.__spPlan.back({ x: p.pos.x, z: p.pos.y }); })()`);
      out.push(`${label}: back plan: ${back.legs.length} legs, w-to-e distance at switch ${f(back.gap)} m`);
      await runLegs('back', back.legs);
      await stopCar();
      out.push(`${label}: max distance from lane path ${f(await ev(`window.__sp.maxLat`))} m`);
      await ev(`window.__sp.mode = 'idle'; 1`);
    }


    if (TOLL) {
      out.push(`toll run: login status ${rssh.login ?? 'not attempted'}, LOGIN ${LOGIN ? 'set' : 'missing (guest: slow pass is free, fast pass only heats)'}`);
      await ev(`window.__nh.heat = 0; 1`);
      const exitAt = await ev(`window.__nh.city.place.exitX`);
      await place(exitAt, -1500, Math.PI, 0);
      for (let k = 0; k < 240; k++) {
        const ready = await ev(`(() => { const c = window.__nh.city; return !c.holdsAt(${exitAt}, -1500) && c.stream.isActive(0, -4); })()`);
        if (ready) break;
        await sleep(500);
      }
      const spot = await ev(`(() => { const c = window.__nh.city; let best = null; for (let z = -1560; z <= -1480; z += 2) for (let x = ${exitAt} - 30; x <= ${exitAt} + 30; x += 1) { if (!c.isOnRoad(x, z)) continue; const d = Math.abs(x - ${exitAt}) + Math.abs(z + 1560) * 0.01; if (!best || d < best.d) best = { x, z, d }; } return best; })()`);
      const sx = spot ? spot.x : exitAt, sz = spot ? spot.z : -1500;
      await place(sx, sz, Math.PI, 0);
      for (let k = 0; k < 240; k++) { if ((await ev(`window.__nh.city.place.phase`)) === 'ready') break; await sleep(250); }
      await sleep(2500);
      await ev(PAGE_PATHS);
      await ev(`(() => {
        const nh = window.__nh, road = nh.city.place.place, { plazas, station } = road.sites, plaza = plazas.find(c => c.c === 'e'), er = road.frames.e.road;
        window.__spLimits = {
          out: () => {
            const p = nh.player, dx = p.pos.x - plaza.x, dz = p.pos.y - plaza.z, d = Math.hypot(dx, dz), along = dx * plaza.tx + dz * plaza.tz;
            let v = Infinity;
            if (d < 400 && along < 8) v = Math.min(v, ${PAY_MPS} + Math.max(0, d - 12) * 0.3);
            const m = er.sample(p.pos.x, p.pos.y).along;
            if (m > station.from - 120 && m < station.to) v = Math.min(v, ${PAY_MPS} + Math.max(0, station.from - m) * 0.3);
            return v;
          },
          back: () => Infinity,
        };
        return 1;
      })()`);
      const plaza = await ev(`(() => { const r = window.__nh.city.place.place; const q = r.sites.plazas.find(c => c.c === 'e'); return { x: q.x, z: q.z, tx: q.tx, tz: q.tz, radius: q.radius, lanes: q.lanes }; })()`);
      await place(plaza.x - plaza.tz * (plaza.radius + 12) * -1, plaza.z + plaza.tx * (plaza.radius + 12) * -1, Math.atan2(plaza.tx, plaza.tz), 0);
      await ev(`window.__sp.toll.on = true; 1`);
      await sleep(TOLL_WATCH_S * 1000);
      const watched = await ev(`(({ ids, queued, maxQueued, stuck, worst, samples }) => ({ seen: ids.size, queued: queued.size, maxQueued, stuck: stuck.size, worst, samples }))(window.__sp.toll)`);
      out.push(`parked watch ${TOLL_WATCH_S}s beside the e plaza: cars seen ${watched.seen}, queued (|along|<40 m, v<1) distinct ${watched.queued}, max at once ${watched.maxQueued} over ${watched.samples} samples`);
      const cashAt = () => ev(`({ ui: window.__nh.gameState.cash(), wallet: window.__nh.wallet.cash, heat: window.__nh.heat })`);
      const walletApi = () => ev(`fetch(${JSON.stringify(API + '/wallet')}, { credentials: 'include', headers: { Authorization: 'Bearer ' + (window.__nh.auth.accessToken || '') } }).then(async r => ({ status: r.status, body: r.ok ? await r.json() : null })).catch(() => ({ status: 0, body: null }))`);
      const driveLegs = async (mode, legs) => {
        for (let k = 0; k < legs.length; k++) {
          await place(legs[k][0], legs[k][1], legs[k][2], mode === 'out' && k === 0 ? 0 : 20);
          await ev(`(() => { const S = window.__sp; S.pass = 1; S.limit = window.__spLimits.${mode}; S.path = window.__spLegs[${k}].path; S.idx = 0; S.done = false; S.mode = '${mode}'; S.sinceTp = 0; return 1; })()`);
          const startedAt = Date.now();
          while (Date.now() - startedAt < PASS_TIMEOUT_MS) {
            await sleep(300);
            if ((await ev(`window.__sp.done`))) break;
          }
          const state = await ev(`({ x: window.__nh.player.pos.x, z: window.__nh.player.pos.y, done: window.__sp.done, v: window.__nh.player.speed })`);
          out.push(`toll ${mode} leg ${k + 1}/${legs.length} ${state.done ? 'done' : 'TIMEOUT'} at (${f(state.x)}, ${f(state.z)}) v=${f(state.v)}`);
          if (!state.done) { await stopCar(); break; }
        }
      };
      await ev(`window.__sp.mode = 'park'; window.__nh.heat = 0; 1`);
      const before = await cashAt();
      const walletBefore = await walletApi();
      out.push(`cash before: ui ${before.ui}, wallet ${before.wallet}, API ${walletBefore.status}${walletBefore.body ? ' ' + JSON.stringify(walletBefore.body).slice(0, 120) : ''}`);
      const outLegs = await ev(`window.__spPlan.out([${sx}, ${sz}])`);
      await driveLegs('out', outLegs);
      await stopCar();
      const paid = await cashAt();
      const walletPaid = await walletApi();
      const tollCalls = await ev(`window.__sp.toll.calls`);
      out.push(`after the e plaza and the station: ui ${paid.ui}, wallet ${paid.wallet}, heat ${f(paid.heat)}, API ${walletPaid.status}${walletPaid.body ? ' ' + JSON.stringify(walletPaid.body).slice(0, 120) : ''}; toll calls ${JSON.stringify(tollCalls)}`);
      await ev(`window.__nh.heat = 0; window.__sp.toll.calls.length = 0; window.__sp.toll.heatMax = 0; 1`);
      const back = await ev(`(() => { const p = window.__nh.player; return window.__spPlan.back({ x: p.pos.x, z: p.pos.y }); })()`);
      out.push(`back plan: ${back.legs.length} legs, w-to-e distance at switch ${f(back.gap)} m`);
      await driveLegs('back', back.legs);
      await stopCar();
      const ran = await cashAt();
      const runInfo = await ev(`({ calls: window.__sp.toll.calls, heatMax: window.__sp.toll.heatMax })`);
      out.push(`after running the w plaza at SPEED ${SPEED}: ui ${ran.ui}, heat max ${f(runInfo.heatMax)}, heat now ${f(ran.heat)}; toll calls ${JSON.stringify(runInfo.calls)}`);
      const t = await ev(`(({ stuck, worst, ids }) => ({ stuck: stuck.size, worst, seen: ids.size }))(window.__sp.toll)`);
      out.push(`station merge: cars stationary >= ${STUCK_S}s within 70 m before to 30 m after the exit: ${t.stuck} (worst ${f(t.worst)}s) of ${t.seen} cars seen`);
      const all = await ev(`window.__sp.rec`);
      for (const mode of ['out', 'back']) {
        const r = all.filter(x => x.mode === mode);
        out.push(`toll ${mode}: frames=${r.length} holds=${r.filter(x => x.holds).length} rail=${r.reduce((a, x) => a + x.rail, 0)} wall=${r.reduce((a, x) => a + x.wall, 0)} hpHits=${r.filter(x => x.dmg > 0).length}`);
      }
      out.push(...summarize(all.filter(x => x.mode === 'out' || x.mode === 'back'), 'toll'));
      out.push(`console errors: ${rssh.errors.length ? rssh.errors.slice(0, 3).join(' | ') : 'none'}`);
      for (const l of out) console.log(l);
      try { ws.close(); } catch {}
      stop();
      process.exit(0);
    }

    if (warmStop) await warmStop;
    const all = await ev(`window.__sp.rec`);
    const S = await ev(`(({ dmgInfo, firstWalls, firstRails, holds, rails, walls, dmg, dmgEvents, maxDy, minMesh, maxMesh, speedMax, builds }) => ({ dmgInfo, firstWalls, firstRails, holds, rails, walls, dmg, dmgEvents, maxDy, minMesh, maxMesh, speedMax, builds }))(window.__sp)`);
    if (S.firstWalls.length) out.push('first wall hits: ' + JSON.stringify(S.firstWalls));
    if (S.firstRails.length) out.push('first rail contacts: ' + JSON.stringify(S.firstRails));
    out.push(`damage context: ${JSON.stringify(S.dmgInfo || [])}`);
    out.push(`city.holdsAt frames=${S.holds}, wall pushOut hits=${S.walls}, rail contacts=${S.rails}, hp damage events=${S.dmgEvents} (sum ${f(S.dmg)}), top speed ${f(S.speedMax)} m/s`);
    for (const pass of [1, 2].slice(0, PASSES)) for (const mode of ['out', 'back']) {
      const r = all.filter(x => x.pass === pass && x.mode === mode);
      out.push(`pass ${pass} ${mode}: frames=${r.length} holds=${r.filter(x => x.holds).length} rail=${r.reduce((a, x) => a + x.rail, 0)} wall=${r.reduce((a, x) => a + x.wall, 0)} hpHits=${r.filter(x => x.dmg > 0).length}${r.filter(x => x.dmg > 0).slice(0, 3).map(x => ` (${f(x.dmg)}@${f(x.x)},${f(x.z)} v${f(x.v)})`).join('')}`);
    }
    out.push(`|roadY - road height| max on asphalt=${(Math.round(S.maxDy * 1000) / 1000)} m; mesh y - road height range [${f(S.minMesh)}, ${f(S.maxMesh)}] m`);
    out.push(`realRoad build frames: ${S.builds.map(b => `${b.phase} ${f(b.ms)}ms`).join(', ') || 'none'}`);
    for (let pass = 1; pass <= PASSES; pass++) out.push(...summarize(all.filter(r => r.pass === pass), pass === 1 ? 'cold' : 'warm'));
    out.push(`stream counters: ${JSON.stringify(await ev(`window.__nh.city.streamCounters`))}`);
    if (prof.cold) {
      const { totals, all: total } = profileTable(prof.cold, ROAD_BUILD_NAMES);
      out.push(`cold profile (${f(total)} ms sampled) inclusive ms: ` + Object.entries(totals).filter(([, v]) => v > 0.5).map(([k, v]) => `${k} ${f(v)}`).join(', '));
    }
    if (prof.cold) out.push('cold top self: ' + topSelf(prof.cold, 14).join(' | '));
    if (prof.warm) out.push('warm top self: ' + topSelf(prof.warm, 14).join(' | '));
    if (prof.warm) {
      const { totals, all: total } = profileTable(prof.warm, TILE_NAMES);
      out.push(`warm roadTile profile (${f(total)} ms sampled) inclusive ms: ` + Object.entries(totals).filter(([, v]) => v > 0.5).map(([k, v]) => `${k} ${f(v)}`).join(', '));
    }
    out.push(`console errors: ${rssh.errors.length ? rssh.errors.slice(0, 3).join(' | ') : 'none'}`);
    fs.writeFileSync('/tmp/claude-1000/sp070-probe-records.json', JSON.stringify(all));
  } finally {
    for (const l of out) console.log(l);
    if (rssh.errors.length) console.log('page errors:', rssh.errors.slice(0, 3).join(' | '));
    try { ws.close(); } catch {}
    stop();
    await sleep(500);
  }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
