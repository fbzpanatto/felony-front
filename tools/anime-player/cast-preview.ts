import * as T from 'three';
import { patrol } from '../../src/app/services/game/anime-player/cast';
import { installPlayerGlb } from '../../src/app/services/game/player-glb';
import { makePlayerPerson } from '../../src/app/services/game/player-model';
import { loadPassengers, PassengerBatch } from '../../src/app/services/places/campos-town/passenger-batch';
import { setCharacterStyle } from '../../src/app/services/graphics/anime-character';
import { animeCoat } from '../../src/app/services/graphics/anime-coat';

declare const SOURCES: Record<string,string>;
const title = document.querySelector('h1')!;

async function start() {
  T.DefaultLoadingManager.setURLModifier(url => SOURCES[url.replace(/^\//,'')] ?? url);
  const main = document.querySelector('main')!;
  const menu = document.querySelector('select')!;
  const footer=document.querySelector('nav')!;
  const buttons = document.querySelectorAll('button');
  const options = new URLSearchParams(location.search);
  const still=options.has('still');
  const renderer = new T.WebGLRenderer({ antialias:true, alpha:true, preserveDrawingBuffer:still });
  main.append(renderer.domElement);
  const scene = new T.Scene();
  const key = new T.DirectionalLight(0xfff4da,2.25);
  key.position.set(-2,4,4);
  scene.add(key,new T.HemisphereLight(0xf1f4ff,0xffdbdb,1.44));
  const actors = Array.from({length:patrol.length+1},()=>makePlayerPerson());
  const source = await loadPassengers();
  const batch = new PassengerBatch(source);
  const passengers = source.scene.children.filter(actor=>actor instanceof T.Mesh);
  const names = ['Protagonista',...patrol.map(p=>'Policial '+p.name),...passengers.map(p=>p.name)];
  names.forEach((name,i)=>menu.add(new Option(name,String(i))));
  const captions=document.createElement('div');
  captions.className='captions';
  main.append(captions);
  await Promise.all(actors.map((actor,i)=>installPlayerGlb(actor,i?'police-officer':'urban-man',i?i-1:0)));
  scene.add(...actors,batch.mesh);
  animeCoat.value=true;
  setCharacterStyle(scene,true);
  const camera = new T.OrthographicCamera(-1,1,1,-1,.01,25);
  function resize() {
    renderer.setPixelRatio(Math.min(2,devicePixelRatio,2800/main.clientWidth));
    renderer.setSize(main.clientWidth,main.clientHeight);
  }
  window.onresize=()=>{resize();labelPortraits();if(still) draw(0);};
  resize();

  let pose=options.get('pose') ?? 'idle', yaw=pose==='strike'?-1.2:.16, zoom=1;
  let elapsed=0, paused=false, close=options.has('face');
  let lineup:number[]=[];
  let civilians=false;
  function labelPortraits() {
    captions.replaceChildren();
    if(!close || lineup.length===1) return;
    const width=main.clientWidth,height=main.clientHeight;
    const grid=portraitLayout(width,height);
    lineup.forEach((id,i)=>{
      const caption=document.createElement('span');
      const column=portraitColumn(i,grid.columns);
      caption.textContent=names[id];
      caption.style.left=(grid.gutter+(column+.5)*grid.w-grid.gutter*.5)+'px';
      caption.style.top=(grid.top+(Math.floor(i/grid.columns)+1)*grid.h)+'px';
      captions.append(caption);
    });
  }
  function sync() {
    for(const b of buttons) {
      const id=b.dataset['action'];
      b.hidden=id==='strike' && (civilians||menu.value==='0') || id==='run' && civilians;
      b.setAttribute('aria-pressed',String(id===pose || id==='pause' && paused || id==='face' && close));
    }
    labelPortraits();
  }
  function arrange() {
    const offset=menu.value==='others'?6:0;
    lineup=menu.value==='police'?actors.map((_,i)=>i)
      :menu.value==='people'||menu.value==='others'?passengers.slice(offset,offset+6).map((_,i)=>actors.length+offset+i)
      :[Number(menu.value)];
    civilians=lineup[0]>=actors.length;
    if(civilians && pose==='run' || (civilians || menu.value==='0') && pose==='strike') pose='idle';
    title.textContent=menu.selectedOptions[0].text;
    document.body.style.background=civilians?'#cbd6e4':'#edeae0';
    actors.forEach((actor,i)=>actor.visible=lineup.includes(i));
    sync();
  }
  menu.value=options.get('actor')??'police';
  if(menu.selectedIndex<0) menu.selectedIndex=0;
  menu.onchange=arrange;
  arrange();
  for(const button of buttons) button.onclick=()=>{
    const id=button.dataset['action']!;
    if(id==='pause') paused=!paused;
    else if(id==='face') { close=!close;zoom=1; }
    else if(id==='reset') { close=false;zoom=1;yaw=.16; }
    else {
      pose=id;paused=false;elapsed=0;
      if(id==='strike') { close=false;zoom=1;yaw=-1.2; }
    }
    sync();
  };
  main.onpointerdown=e=>main.setPointerCapture(e.pointerId);
  main.onpointermove=e=>{if(main.hasPointerCapture(e.pointerId)) yaw+=e.movementX*.011;};
  main.onwheel=e=>{e.preventDefault();zoom=T.MathUtils.clamp(zoom*Math.exp(-e.deltaY*.001),.75,4);};
  const heads=actors.map(actor=>actor.getObjectByName('mixamorigHead')!);
  const center=new T.Vector3();
  function render(x:number,y:number,width:number,height:number,span:number) {
    camera.top=span/2;camera.bottom=-camera.top;
    camera.right=camera.top*width/height;camera.left=-camera.right;
    camera.position.set(center.x,center.y,5);
    camera.updateProjectionMatrix();
    renderer.setViewport(x,y,width,height);
    renderer.setScissor(x,y,width,height);
    renderer.render(scene,camera);
  }
  function portraitColumn(i:number,columns:number) {
    return i%columns+(i===lineup.length-1 && i%columns===0 ? (columns-1)*.5:0);
  }
  function portraitLayout(width:number,height:number) {
    const many=lineup.length>1;
    const columns=many?(width<height?2:civilians?3:lineup.length):1;
    const rows=Math.ceil(lineup.length/columns);
    const gutter=many?6:0;
    const top=many?title.getBoundingClientRect().bottom+12:0;
    const bottom=many?height-footer.offsetTop+12:0;
    const w=(width-2*gutter)/columns,h=(height-top-bottom)/rows;
    return {many,columns,rows,gutter,top,bottom,w,h};
  }
  function portraits(width:number,height:number) {
    const {many,columns,rows,gutter,bottom,w,h}=portraitLayout(width,height);
    renderer.setScissorTest(false);
    renderer.setClearColor(0,0);
    renderer.clear();
    renderer.setScissorTest(true);
    renderer.setClearColor(civilians?0xdde5ef:0xf8f6f0,many?1:0);
    lineup.forEach((id,i)=>{
      if(id<actors.length) {
        heads[id].getWorldPosition(center);
        center.y-=many?.054:.036;
      } else {
        center.set((i-(lineup.length-1)/2)*5,passengers[id-actors.length].scale.y-.185,0);
      }
      const span=Math.max(.61,.41*h/w)/Math.min(zoom,2);
      render(gutter+portraitColumn(i,columns)*w,bottom+(rows-1-Math.floor(i/columns))*h,w-gutter,h-gutter,span);
    });
    renderer.setClearColor(0,0);
    renderer.setScissorTest(false);
  }
  function draw(dt:number) {
    elapsed+=dt;
    const stride=close?5:pose==='idle'?.94:pose==='strike'?1.75:1.41;
    batch.begin(0,0,0);
    const strike=elapsed%1.55;
    lineup.forEach((index,i)=>{
      const x=(i-(lineup.length-1)/2)*stride;
      if(index>=actors.length) {
        batch.add(index-actors.length,x,0,0,yaw,elapsed,pose==='walk'?elapsed*1.45:0);
        return;
      }
      const actor=actors[index];
      actor.position.x=x;
      actor.rotation.y=yaw;
      const hit=index>0 && pose==='strike' && strike<.68?strike:undefined;
      actor.userData.updateModel!(dt,pose==='walk'?1.45:pose==='run'?5:0,0,hit);
    });
    batch.finish();
    const width=main.clientWidth,height=main.clientHeight;
    if(close) return portraits(width,height);
    const span=Math.max(2.54,lineup.length*stride*height/width)/zoom;
    const stature=lineup.length>1?1.86:civilians?passengers[lineup[0]-actors.length].scale.y:patrol[lineup[0]-1]?.height??1.8;
    center.set(0,stature*.5+Math.max(0,1-1/zoom)*.83,0);
    render(0,0,width,height,span);
  }
  let previous=performance.now();
  function frame(now:number) {
    draw(paused?0:Math.min(.05,(now-previous)/1000));
    previous=now;
    requestAnimationFrame(frame);
  }
  if (still) draw(Number(options.get('time')??.14));
  else requestAnimationFrame(frame);
}

start().catch(error=>{title.textContent='Falha ao abrir o elenco';console.error(error);});
