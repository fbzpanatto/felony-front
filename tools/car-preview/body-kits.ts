import type { KitCar } from '../../src/app/models/body-kit';
import { VEHICLE_SPECS } from '../../src/app/models/street-config';
import * as T from 'three';
import { BODY_KITS, BodyKitPreview } from '../../src/app/services/vehicles/stylized/body-kits/preview';
import { repaintRig } from '../../src/app/services/vehicles/stylized/kaido/glb';
import type { StylizedRig } from '../../src/app/services/vehicles/stylized/types';

const viewsByAngle = {
  kits: [[3.94,1.96,4.45],[-3.94,1.96,-4.45]],
  'kits-side': [[5.55,1.22,0]],
  'kits-track': [[2.42,.34,5.15],[-2.42,.34,-5.15]],
} as const;

export function kitSheet(type: KitCar, renderer: T.WebGLRenderer, scene: T.Scene, rig: StylizedRig, color: number, view: keyof typeof viewsByAngle): HTMLCanvasElement {
  const preview = new BodyKitPreview(type, rig.root, rig.refs.wheels, rig.refs.frontWheelPivots);
  const views = viewsByAngle[view];
  const w = 960, h = 510;
  const sheet = document.createElement('canvas');
  sheet.width = w * views.length;
  sheet.height = h * BODY_KITS.length;
  const ctx = sheet.getContext('2d')!;
  const camera = new T.PerspectiveCamera(31,w/h,.1,100);
  const sun = scene.children.find(o => o instanceof T.DirectionalLight);
  if (sun instanceof T.DirectionalLight) {
    renderer.shadowMap.enabled = true;
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024,1024);
    Object.assign(sun.shadow.camera, {left:-4,right:4,top:4,bottom:-4});
    sun.shadow.normalBias = .018;
    sun.shadow.bias = -.0003;
    sun.shadow.camera.updateProjectionMatrix();
  }
  scene.background = new T.Color(0x283242);
  scene.fog = new T.Fog(0x283242,7,17);
  for (const plane of scene.children) {
    if (plane instanceof T.Mesh && plane.geometry instanceof T.PlaneGeometry) {
      plane.receiveShadow = true;
      plane.material.color.setHex(0x3b4251);
    }
  }
  const contact = new T.Mesh(new T.PlaneGeometry(2.9,5.1), new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 v; void main(){vec2 p=abs(v*2.-1.);gl_FragColor=vec4(.01,.02,.04,.84*(1.-smoothstep(.08,1.,length(p*p))));}',
  }));
  contact.rotation.x = -Math.PI/2;
  contact.position.y = .006;
  scene.add(contact);
  renderer.setSize(w,h);
  repaintRig(rig.root,color);
  BODY_KITS.forEach((kit,row) => {
    preview.show(kit,color);
    rig.root.traverseVisible(node => { if (node instanceof T.Mesh) node.castShadow = true; });
    views.forEach(([x,y,z],i) => {
      camera.position.set(x,y,z).multiplyScalar(VEHICLE_SPECS[type].len/4.08);
      camera.lookAt(0,view === 'kits' ? .61 : .76,0);
      renderer.render(scene,camera);
      ctx.drawImage(renderer.domElement,w*i,h*row);
    });
    ctx.fillStyle = '#111823';
    ctx.fillRect(0,row*h,sheet.width,5);
    ctx.fillRect(0,row*h,227,52);
    ctx.fillStyle = row ? '#c3ff43' : '#86edff';
    ctx.font = 'italic bold 25px sans-serif';
    ctx.fillText('0'+row+'   '+kit.toUpperCase(),18,row*h+36);
  });
  preview.show('Original',color);
  return sheet;
}
