// Presentation checks in a disposable browser profile. No saved game is modified.
// Start npm start -- --host 127.0.0.1 --port 4321 first.
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const out = process.env.HUD_CAPTURE_DIR || '/tmp/felony-hud-identity';
fs.mkdirSync(out, { recursive: true });
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const chrome = spawn('google-chrome', ['--headless=new', '--no-sandbox', '--disable-extensions', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${fs.mkdtempSync(`${out}/chrome-`)}`, '--remote-debugging-port=9351', 'about:blank'], { stdio: 'ignore' });
  let ws;
  const results = { checks: [], layouts: [], errors: [] };
  try {
    let targets;
    for (let i = 0; i < 60; i++) { try { targets = await (await fetch('http://127.0.0.1:9351/json/list')).json(); break; } catch { await wait(200); } }
    ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise(r => ws.onopen = r);
    let id = 0; const pending = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') results.errors.push(m.params.exceptionDetails); };
    const send = (method, params = {}) => new Promise((resolve, reject) => { const n = ++id; pending.set(n, m => m.error ? reject(Error(JSON.stringify(m.error))) : resolve(m.result)); ws.send(JSON.stringify({ id: n, method, params })); });
    const ev = async expression => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; };
    const set = async code => { await ev(code); await wait(100); };
    const check = async (name, expression) => { const passed = !!await ev(expression); results.checks.push({ name, passed }); if (!passed) throw Error(name); };
    const shot = async (name, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) }); fs.writeFileSync(`${out}/${name}.png`, Buffer.from(r.data, 'base64')); };
    const size = async (width, height) => { await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await wait(200); await ev('h.graphics.render(0)'); };
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: process.env.HUD_URL || 'http://127.0.0.1:4321/' });
    const until = async expression => {
      const end = Date.now() + 300000;
      while (Date.now() < end) { if (await ev(expression)) return; await wait(300); }
      throw Error('Timed out: '+expression+' / '+await ev('document.body.innerText'));
    };
    await until('!!window.__nh?.gameState.loadingDone() && !!document.querySelector("app-main-menu")');
    await ev('document.querySelector(".start-game-btn").click()');
    await until('window.__nh.gameState.loadingDone() && !!document.querySelector("app-hud")');
    await wait(2000);
    await ev('window.h=window.__nh;window.s=h.gameState;h.clock.paused=true;h.graphics.setAnimationLoop(null);s.toastOpacity.set(0);s.hintOpacity.set(0);h.hud.tickMinimap(1)');
    await check('minimap draws live canvas',`(()=>{const d=document.querySelector('#hud-map').getContext('2d').getImageData(0,0,188,188).data;const colors=new Set();for(let i=0;i<d.length;i+=4)colors.add(d[i]+','+d[i+1]+','+d[i+2]+','+d[i+3]);return colors.size>5})()`);
    await shot('live-1440x900');
    // A rotação visual não dispara desenho do canvas nem altera a cadência.
    await ev('window.actualMinimap=h.hud.updateMinimap.bind(h.hud);window.minimapDraws=0;h.hud.updateMinimap=function(){window.minimapDraws++;return window.actualMinimap()};h.hud.mapAccum=0');
    await ev('h.hud.tickMinimap(.02);h.hud.tickMinimap(.02)');
    await check('map still waits for 60ms',`window.minimapDraws===0`);
    await ev('h.hud.tickMinimap(.021)');
    await check('map draws after 60ms',`window.minimapDraws===1`);
    await set('s.navigationHeading.set(359)');
    const beforeNorth=await ev('ng.getComponent(document.querySelector("app-hud")).navigationRotation()');
    await set('s.navigationHeading.set(1)');
    await check('short arc across north',`Math.abs(ng.getComponent(document.querySelector('app-hud')).navigationRotation()-(${beforeNorth})-2)<.001`);
    await set('s.navigationHeading.set(359)');
    await check('short reverse arc across north',`Math.abs(ng.getComponent(document.querySelector('app-hud')).navigationRotation()-(${beforeNorth}))<.001`);
    await check('rotation does not redraw canvas',`window.minimapDraws===1`);
    await check('player marker is separate and stationary',`getComputedStyle(document.querySelector('.map-player')).transform==='none' && document.querySelectorAll('.map-player path').length===1`);
    await check('visual interpolation enabled',`getComputedStyle(document.querySelector('#hud-map')).transitionDuration==='0.06s' && getComputedStyle(document.querySelector('.compass-rose')).transitionDuration==='0.06s'`);
    // Forçar leitura do estilo inicial e observar um ponto intermediário da curva.
    await set('s.navigationHeading.set(90)');
    const interpolation=await ev(`(async()=>{getComputedStyle(document.querySelector('#hud-map')).transform;s.navigationHeading.set(150);await new Promise(r=>setTimeout(r,40));const m=new DOMMatrix(getComputedStyle(document.querySelector('#hud-map')).transform);const degrees=(Math.atan2(-m.b,m.a)*180/Math.PI+360)%360;return {degrees,draws:window.minimapDraws}})()`);
    results.interpolation=interpolation;
    await check('rotation is interpolated between samples',`${interpolation.degrees}>90.1 && ${interpolation.degrees}<149.9`);
    await check('interpolation adds no canvas redraw',`window.minimapDraws===1`);
    await wait(100);
    await check('cardinal labels remain upright',`(()=>{const rose=new DOMMatrix(getComputedStyle(document.querySelector('.compass-rose')).transform);return [...document.querySelectorAll('.compass-rose text')].every(e=>{const label=new DOMMatrix(getComputedStyle(e).transform),combined=rose.multiply(label);return Math.abs(combined.a-1)<.001&&Math.abs(combined.b)<.001})})()`);
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await check('respects reduced motion',`getComputedStyle(document.querySelector('#hud-map')).transitionDuration==='0s'`);
    await send('Emulation.setEmulatedMedia',{features:[]});
    await ev('h.hud.updateMinimap=window.actualMinimap');
    const originalNavigation=await ev('({angle:h.player.angle,onFoot:h.foot.onFoot,personAngle:h.foot.person.rotation.y})');
    for (const onFoot of [false,true]) {
      for (const [angle,point,bearing] of [[Math.PI,'N',0],[Math.PI/2,'L',90],[0,'S',180],[-Math.PI/2,'O',270],[Math.PI/4,'SE',135],[Math.PI*3/4,'NE',45],[Math.PI*2,'S',180],[-Math.PI*2,'S',180]]) {
        await set(`h.foot.onFoot=${onFoot};h.player.angle=${onFoot?1.23:angle};h.foot.person.rotation.y=${onFoot?angle:2.34};h.hud.tickMinimap(.2)`);
        await check('compass bearing '+onFoot+'/'+point+'/'+angle,`document.querySelector('.map-bearing').textContent.trim()==='${point} · ${String(bearing).padStart(3,'0')}°'`);
        await check('compass and map synchronized '+onFoot+'/'+bearing,`(()=>{const heading=s.navigationHeading();return (()=>{const expected=-heading*Math.PI/180;const map=new DOMMatrix(getComputedStyle(document.querySelector('#hud-map')).transform),rose=new DOMMatrix(getComputedStyle(document.querySelector('.compass-rose')).transform);return Math.abs(map.a-Math.cos(expected))<.02&&Math.abs(map.b-Math.sin(expected))<.02&&Math.abs(map.a-rose.a)<.02&&Math.abs(map.b-rose.b)<.02})() && document.querySelectorAll('.compass-rose text').length===8 && document.querySelectorAll('.compass-rose line').length===32})()`);
        if ([0,90,180,270].includes(bearing)) {
          await check('correct cardinal at top '+onFoot+'/'+bearing,`[...document.querySelectorAll('.compass-rose text.cardinal')].map(e=>({label:e.textContent,y:e.getBoundingClientRect().top})).sort((a,b)=>a.y-b.y)[0].label==='${point}'`);
          if(!onFoot)await shot('compass-'+point);
        }
      }
    }
    await set('h.foot.onFoot=false;h.player.angle=Math.PI-.001;h.hud.tickMinimap(.2);window.previousHeading=s.navigationHeading()');
    await set('h.player.angle=Math.PI+.001;h.hud.tickMinimap(.2)');
    await check('continuous north crossing',`Math.abs(s.navigationHeading()-window.previousHeading)<1`);
    await set(`h.foot.onFoot=${originalNavigation.onFoot};h.player.angle=${originalNavigation.angle};h.foot.person.rotation.y=${originalNavigation.personAngle};h.hud.tickMinimap(.2)`);
    for (const time of ['00:00','05:59','06:00','07:47','11:59','12:00','17:59','18:00','23:59']) {
      const [hh,mm]=time.split(':').map(Number);
      await set(`h.setHour(${hh+mm/60+.000001});h.hud.tick(.1,0,0)`);
      await check('clock '+time,`document.querySelector('#hud-clock').textContent==='${time}'`);
    }
    for (const heat of [0,.99,1,2,2.9,3,4,5]) {
      await set(`s.heat.set(${heat})`);
      await check('wanted '+heat,`document.querySelectorAll('#hud-heat .active').length===${Math.floor(heat)} && document.querySelectorAll('#hud-heat i').length===5`);
    }
    for (const [escape,capture,balance] of [[0,0,0],[37.5,0,-37.5],[100,0,-100],[0,37.5,37.5],[0,100,100],[65,40,-25],[40,65,25],[100,100,0],[-20,140,100],[140,-20,-100]]) {
      await set(`s.evasionProgress.set(${escape});s.busted.set(${capture})`);
      await check('pursuit '+escape+'/'+capture,`document.querySelector('#hud-pursuit').getAttribute('aria-valuenow')==='${balance}' && document.querySelector('.pursuit-marker').style.left==='${50+balance/2}%' && document.querySelector('.pursuit-fill').style.width==='${Math.abs(balance)/2}%'`);
      await check('pursuit marker remains in rail',`(()=>{const m=document.querySelector('.pursuit-marker').getBoundingClientRect(),r=document.querySelector('#hud-pursuit').getBoundingClientRect();return m.left>=r.left&&m.right<=r.right})()`);
    }
    for (const rush of [0,.25,.5,.8,1]) {
      await set(`s.rush.set(${rush})`);
      await check('traffic '+rush,`Math.abs([...document.querySelectorAll('.traffic-segments em')].reduce((n,e)=>n+parseFloat(getComputedStyle(e).width),0)/[...document.querySelectorAll('.traffic-segments i')].reduce((n,e)=>n+e.clientWidth,0)-${rush})<.08`);
    }
    for (const value of [-10,0,37.5,100,140]) {
      const expected=Math.max(0,Math.min(100,value));
      await set(`s.boost.set(${value});s.maxHp.set(100);s.hp.set(${value})`);
      await check('nitro and integrity clamp '+value,`document.querySelector('#hud-boostBar').style.width==='${expected}%' && document.querySelector('#hud-hpBar').style.width==='${expected}%' && document.querySelector('[aria-label="Nitro"]').getAttribute('aria-valuenow')==='${expected}'`);
    }
    await set("s.gear.set('PÉ');s.indicatedSpeed.set(undefined)");
    for (const units of ['metric','imperial']) {
      await set(`s.units.set('${units}')`);
      for (const speed of [0,10,40,83.333333,150]) {
        await set(`s.speed.set(${speed})`);
        await check('needle '+units+'/'+speed,`(()=>{const max=s.displayUnit().toLowerCase()==='mph'?200:300;const angle=(Math.max(0,Math.min(max,s.displaySpeed()))/max-.5)*234;return document.querySelector('.needle').getAttribute('transform')==='rotate('+angle+' 150 150)'&&document.querySelectorAll('.scale-label').length===11})()`);
      }
    }
    await set("s.units.set('metric');s.gear.set('D')");
    await set('s.boostExhausted.set(true);s.limiter.set(true);s.wrongWay.set(true);s.hp.set(10)');
    await check('all driving alerts visible',`document.querySelector('#hud-limiter').classList.contains('visible') && document.querySelector('#hud-wrong-way').classList.contains('visible') && document.querySelector('.health-alert').classList.contains('visible') && document.querySelector('.nitro').classList.contains('exhausted')`);
    await shot('critical-alerts');
    await set('s.boostExhausted.set(false);s.limiter.set(false);s.wrongWay.set(false);s.hp.set(83);s.boost.set(67);s.heat.set(2);s.evasionProgress.set(65);s.busted.set(40);s.rush.set(.75);s.clock.set("07:47");s.rushLabel.set("INTENSO");s.cash.set(12500);s.banked.set(45000);s.nearestHomeDist.set(36);s.nearestWorkshopDist.set(950);s.nearestVaultDist.set(1800);s.nearestAirportDist.set(2500);s.nearestBettingHouseDist.set(780);s.nearestNewHomeDist.set(1300)');
    for (const [w,height] of [[1440,900],[1920,1080],[1280,720],[800,600],[844,390],[390,844],[360,640]]) {
      await size(w,height);
      for (const third of [false,true]) {
        await set(`document.querySelector('#hud').classList.toggle('third-person',${third})`);
        await check('equal instrument width '+w+'/'+third,`Math.abs(document.querySelector('app-speedometer').getBoundingClientRect().width-document.querySelector('app-police-instruments').getBoundingClientRect().width)<1`);
        await check('identical minimap and speedometer dimensions '+w+'/'+third,`(()=>{const a=document.querySelector('#map-cluster').getBoundingClientRect(),b=document.querySelector('.instrument').getBoundingClientRect();return Math.abs(a.width-b.width)<1&&Math.abs(a.height-b.height)<1&&Math.abs(a.bottom-b.bottom)<1})()`);
        await check('unified palette '+w,`['.instrument','.console','#map-cluster','.cash-row'].every(q=>getComputedStyle(document.querySelector(q)).backgroundColor==='rgba(16, 21, 30, 0.95)')`);
        for (const [speed,gear] of [[0,'D'],[40,'N2O'],[83.333333,'DRIFT'],[7,'R'],[1,'PÉ']]) {
          await set(`s.speed.set(${speed});s.gear.set('${gear}')`);
          await check('speed and gear '+w+'/'+gear,`document.querySelector('#hud-speed').textContent==s.displaySpeed() && document.querySelector('#hud-gear').textContent===('${gear}'==='D' ? String(ng.getComponent(document.querySelector('app-speedometer')).engine.gear()) : '${gear}') && document.querySelector('.readout').scrollWidth<=document.querySelector('.readout').clientWidth+1`);
        }
        await check('speedometer text rows stay separate '+w+'/'+third,`(()=>{const g=document.querySelector('.gear-reading').getBoundingClientRect(),o=document.querySelector('.odometer').getBoundingClientRect(),a=document.querySelector('.aux-meters').getBoundingClientRect();return g.bottom<=o.top+1&&a.bottom<=o.top+1})()`);
        for (const wave of [1,27,1000]) {
          await set(`s.wave.set(${wave})`);
          await check('wave '+w+'/'+wave,`document.querySelector('#hud-wave').textContent==='${wave}' && document.querySelector('.console').scrollWidth<=document.querySelector('.console').clientWidth+1`);
        }
        const layout=await ev(`(()=>{const rect=q=>{const e=document.querySelector(q),r=e.getBoundingClientRect();return {name:q,x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height,scroll:e.scrollWidth>e.clientWidth+1}};const panels=['#left-col','app-police-instruments','#map-cluster','#driving-cluster'].map(rect);const overlaps=[];for(let a=0;a<panels.length;a++)for(let b=a+1;b<panels.length;b++){const x=panels[a],y=panels[b];if(x.x<y.right&&x.right>y.x&&x.y<y.bottom&&x.bottom>y.y)overlaps.push([x.name,y.name]);}return {width:innerWidth,height:innerHeight,third:${third},panels,overlaps}})()`);
        results.layouts.push(layout);
        await shot(`hud-${w}x${height}-${third?'third':'iso'}`);
        if(layout.overlaps.length||layout.panels.some(p=>p.x<0||p.y<0||p.right>w+1||p.bottom>height+1||p.scroll))throw Error('Layout '+JSON.stringify(layout));
        await check('map canvas preserved '+w,`document.querySelector('#hud-map').width===188 && document.querySelector('#hud-map').height===188 && !!document.querySelector('#hud-map').getContext('2d')`);
      }
    }
    await size(1440,900);
    await set('s.speed.set(32.77778);s.gear.set("D");s.wave.set(6);s.evasionProgress.set(0);s.busted.set(0);s.heat.set(0);s.unseen.set(3)');
    await check('unseen hidden without heat',`!document.querySelector('#hud-unseen')`);
    await set('s.heat.set(2);s.unseen.set(.9)');
    await check('unseen hidden below one second',`!document.querySelector('#hud-unseen')`);
    await set('s.unseen.set(3)');
    await check('unseen visible',`!!document.querySelector('#hud-unseen')`);
    await shot('hud-final-1440x900');
    await set('s.busActive.set(true);s.busPax.set(24);s.busCap.set(40);s.busInfo.set("Terminal Central — Aeroporto Internacional");s.cash.set(123456789.99);s.banked.set(987654321.99)');
    for (const [w,height] of [[1440,900],[844,390],[390,844],[360,640]]) {
      await size(w,height);
      await check('bus and balances '+w,`document.querySelector('#bus-panel').scrollWidth<=document.querySelector('#bus-panel').clientWidth+1 && document.querySelector('#left-col').scrollWidth<=document.querySelector('#left-col').clientWidth+1 && document.querySelector('#hud-paxBar').style.width==='60%'`);
      await check('column clear of minimap '+w,`document.querySelector('#left-col').getBoundingClientRect().bottom<document.querySelector('#map-cluster').getBoundingClientRect().top`);
      await shot(`bus-${w}x${height}`);
    }
    await check('passive instruments',`['app-police-instruments','app-speedometer','#map-cluster'].every(q=>[document.querySelector(q),...document.querySelector(q).querySelectorAll('*')].every(e=>getComputedStyle(e).pointerEvents==='none'&&getComputedStyle(e).animationName==='none'))`);
    await check('no runtime errors',`${results.errors.length}===0`);
    console.log(`PASS ${results.checks.length} checks; ${results.layouts.length} layouts. Captures: ${out}`);
  } finally { fs.writeFileSync(`${out}/results.json`,JSON.stringify(results,null,2)); ws?.close();chrome.kill(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
