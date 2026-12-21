import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { relaxedStance } from '../../src/app/services/game/anime-player/stance';
import { runner } from '../../src/app/services/game/anime-player/runner';
import { acting } from '../../src/app/services/game/anime-player/acting';
import { inkMaterial, Studio, night } from './studio';

declare const RIG: string;
async function main() {
  const asset = await new GLTFLoader().parseAsync(RIG,'');
  const scene = new T.Scene();
  const rig = asset.scene;
  const material = await inkMaterial();
  const casual = runner(rig,material,false);
  const jacket = runner(rig,material,true);
  jacket.visible = false;
  const costs = [casual,jacket].map(mesh => mesh.geometry.index!.count/3);
  document.body.dataset['triangles'] = costs.join(',');
  if (Math.max(...costs) > 6400) throw Error('Triangle budget exceeded: '+costs);
  const actor = new T.Group();
  actor.add(rig);
  scene.add(actor);
  relaxedStance(rig);
  rig.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(casual,true);
  const heightM = 1.8;
  actor.scale.setScalar(heightM/(bounds.max.y-bounds.min.y));
  actor.position.y = -bounds.min.y*actor.scale.y;
  actor.updateMatrixWorld(true);
  const heights = [casual,jacket].map(mesh => {
    const box = new T.Box3().setFromObject(mesh,true);
    return (box.max.y-box.min.y).toFixed(3);
  });
  document.body.dataset['height'] = heights.join(',');
  const mixer = new T.AnimationMixer(rig);
  const motion = acting(rig,[casual,jacket]);
  const actions = asset.animations.map(clip => mixer.clipAction(clip).play().setEffectiveWeight(0));
  const studio = new Studio();
  const host = document.querySelector('main')!;
  const options = new URLSearchParams(location.search);
  const still = options.has('still');
  night.value = !options.has('day');
  function outfit(coat: boolean) {
    jacket.visible = coat;
    casual.visible = !coat;
  }
  outfit(!options.has('shirt'));
  let angle = Number(options.get('angle') ?? .37);
  let elevation = .08;
  let pose = 'idle', zoom = 1, spinning = false, paused = false;
  let focus = 'body';
  const center = new T.Vector3();
  const hand = rig.getObjectByName('mixamorigRightHandMiddle1')!;
  const face = rig.getObjectByName('mixamorigHead')!;
  function resize() {
    const ratio = Math.min(2,1800/host.clientHeight,2900/host.clientWidth);
    studio.resize(Math.round(host.clientWidth*ratio),Math.round(host.clientHeight*ratio));
  }
  function draw() {
    const height = Math.max(still ? 1.25 : 1.39,(pose==='run'?1.0:.72)*host.clientHeight/host.clientWidth)/zoom;
    center.set(0,(.5+.51*(1-1/zoom))*heightM,0);
    if (focus==='hand') hand.getWorldPosition(center);
    if (focus==='face') {
      face.getWorldPosition(center);
      center.y += .025;
    }
    studio.draw(scene,angle,elevation,height*heightM,center);
  }
  function updateButtons() {
    document.body.classList.toggle('night',night.value);
    const active: Record<string,boolean> = {
      night:night.value, jacket:jacket.visible, spin:spinning, pause:paused, [pose]:true, [focus]:true,
    };
    for(const item of document.querySelectorAll('button')) {
      const id = item.dataset['id'];
      item.setAttribute('aria-pressed', String(!!id && !!active[id]));
    }
  }
  function play(name: string) {
    motion.reset();
    pose = name;
    for (const action of actions) {
      action.reset().play().setEffectiveWeight(action.getClip().name===name?1:0);
      action.setEffectiveTimeScale(name==='run'?1.32:1);
    }
    paused = false;
    mixer.update(0);
    updateButtons();
  }
  for(const item of document.querySelectorAll('button')) item.onclick = () => {
    const id = item.dataset['id']!;
    if (id==='night') night.value=!night.value;
    else if (id==='jacket') outfit(!jacket.visible);
    else if (id==='spin') spinning=!spinning;
    else if (id==='pause') paused=!paused;
    else if (id==='reset' || id==='face' || id==='hand') {
      focus = id==='reset'||focus===id ? 'body' : id;
      angle = focus==='hand' ? -1.28 : .37;
      elevation=.08;
      zoom = focus==='hand' ? 7.8 : focus==='face' ? 4.4 : 1;
      spinning=false;
    }
    else play(id);
    updateButtons();
  };
  host.onpointerdown = e => { host.setPointerCapture(e.pointerId); spinning=false; updateButtons(); };
  host.onpointermove = e => {
    if(!host.hasPointerCapture(e.pointerId)) return;
    angle -= e.movementX*.011;
    elevation = T.MathUtils.clamp(elevation+e.movementY*.008,-1,2);
  };
  host.onwheel = e => {
    e.preventDefault();
    zoom = T.MathUtils.clamp(zoom*Math.exp(-e.deltaY*.001),.8,focus==='hand'?8:4.5);
  };
  window.onresize = resize;
  resize();
  play(options.get('pose') ?? 'idle');
  zoom = Number(options.get('zoom') ?? 1);
  mixer.update(Number(options.get('time') ?? 0));
  draw();
  document.body.dataset['ready']='true';
  if(still) {
    Object.assign(window,{frame:(a: number, name: string, t: number, z: number, coat = true, target = 'body', dark = true) => {
      night.value=dark;
      focus=target;
      outfit(coat);
      angle=a; zoom=z; play(name); mixer.setTime(t);
      motion.advance(t,pose==='idle'?0:1,pose==='run'?1:0);
      draw();
      return host.querySelector('canvas')!.toDataURL();
    }});
    return;
  }
  let previous = performance.now();
  function step(now: number) {
    const dt = Math.min(.05,(now-previous)/1000);
    previous=now;
    if(spinning) angle+=dt*.72;
    if(!paused) {
      motion.reset();
      mixer.update(dt);
      motion.advance(dt,pose==='idle'?0:1,pose==='run'?1:0);
    }
    draw();
    requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

main().catch((e: unknown) => { document.body.innerText=String(e); console.error(e); });
