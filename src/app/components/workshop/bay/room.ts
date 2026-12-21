import * as T from 'three';
import { concrete, surface } from './finishes';
import { wallFixtures } from './fixtures';
import { BayProps } from './props';

export function workshopRoom(scene: T.Scene, props: BayProps) {
  scene.background = new T.Color(0x101822);
  scene.fog = new T.Fog(0x101822, 12, 22);
  scene.add(new T.HemisphereLight(0xe8efff, 0x8799bc, 1.25));
  const key = new T.DirectionalLight(0xfff2e1, 2.15);
  key.position.set(4, 7, 4);
  const rim = new T.DirectionalLight(0x91cbff, 2.45);
  rim.position.set(-5, 3, -2);
  const spot = new T.PointLight(0x87f4ff, 3, 3, 2);
  scene.add(key, rim, spot);

  const room = new T.Group();
  scene.add(room);
  const block = props.block.bind(props);
  const floor = surface(scene,'concrete',16,16,concrete,96);
  floor.rotation.x = -Math.PI/2;
  const walls = [0,1,2].map(index => {
    const wall = new T.Group();
    scene.add(wall);
    wall.rotation.y = index*Math.PI/2;
    wallFixtures(wall,props,index);
    return wall;
  });

  const lift = new T.Group();
  scene.add(lift);
  block(lift, 0x161d29, 0, -0.1, 0, 2.48, 0.19, 5.3);
  const pistons: T.Mesh[] = [];
  for (const side of [-1, 1]) {
    block(lift, 0xab152e, side*1.24, -0.1, 0, 0.09, 0.18, 5.31);
    block(lift, 0xfaffef, side*1.29, -0.08, 0, 0.016, 0.028, 4.7, true);
    block(lift, 0x394350, side*0.85, 0, 0, 0.65, 0.01, 5.25);
    block(room, 0x10151d, side*0.81, 0.09, 0, 0.49, 0.18, 4.4);
    pistons.push(props.drum(room, 0x788ca4, side*0.81, 0, 0, 0.19, 1));
  }
  for (const side of [-1,1]) {
    for (let j=0;j<6;j++) {
      block(lift,0x242e3b,side*.85,.006,j*.85-2.13,.61,.012,.79);
      for (let k=0;k<7;k++) block(lift,0x536171,side*.85,.014,j*.85-2.43+k*.1,.52,.004,.018);
      block(lift,0x97aabe,side*1.29,-.134,j*.85-2.12,.026,.043,.052);
    }
    for (let j=0;j<8;j++) block(lift,0xefaf39,j*.31-1.08,-.1,side*2.66,.116,.142,.018).rotation.z = -.45;
  }
  for (const group of [...walls,lift]) props.batch(group);
  const shadow = new T.Mesh(new T.PlaneGeometry(4.8, 8), new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 v; void main(){vec2 p=abs(v-.5)*2.;gl_FragColor=vec4(.01,.015,.03,.88*(1.-smoothstep(.42,1.,length(p*p))));}',
  }));
  shadow.rotation.x = -Math.PI/2;
  shadow.position.y = 0.02;
  scene.add(shadow);
  function position(yaw: number, height: number): void {
    walls[0].visible = Math.cos(yaw) > 0;
    walls[1].rotation.y = Math.sin(yaw) < 0 ? -Math.PI / 2 : Math.PI / 2;
    walls[2].visible = Math.cos(yaw) < 0;
    lift.position.y = height;
    for (const piston of pistons) {
      piston.scale.y = height - 0.12;
      piston.position.y = piston.scale.y / 2;
    }
  }

  return { position, spot, dispose() {
    shadow.geometry.dispose();
    shadow.material.dispose();
  }};
}
