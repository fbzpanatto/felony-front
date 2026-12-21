import * as T from 'three';

let screen: T.Mesh | undefined;

export function television(): T.Mesh {
  if (screen) return screen.clone();
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 208;
  const c = canvas.getContext('2d')!;
  const sky = c.createLinearGradient(0,0,0,145);
  sky.addColorStop(0,'#512d60');
  sky.addColorStop(.55,'#d45658');
  sky.addColorStop(1,'#ffb768');
  c.fillStyle = sky;
  c.fillRect(0,0,384,208);
  c.fillStyle = '#ffe6a5';
  c.beginPath();
  c.arc(246,97,59,0,Math.PI*2);
  c.fill();
  for (let i=0;i<6;i++) {
    c.fillStyle = '#fc8557';
    c.fillRect(184,73+i*11,124,2+i);
  }
  const ink = '#25213f';
  for (let layer=0;layer<2;layer++) {
    for (let i=0;i<26;i++) {
      const x = i*15;
      const h = 12+Math.abs(208-x)*.35+(i*43+layer*37)%45-layer*22;
      c.fillStyle = layer ? ink : '#885069';
      c.fillRect(x,139-h,16,h+3);
      c.fillStyle = '#ffac5c';
      for (let y=0;y<h-4;y+=9) if ((y+i)%3) c.fillRect(x+3,143-h+y,5,3);
    }
  }
  c.fillStyle = ink;
  c.fillRect(0,139,384,69);
  for (const x of [-160,-56,54,146]) {
    c.strokeStyle = '#d16d71';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(202,139);
    c.lineTo(202+x,208);
    c.stroke();
  }
  c.fillStyle = '#c23b31';
  c.beginPath();
  c.moveTo(126,182);
  c.lineTo(139,154);
  c.lineTo(161,131);
  c.lineTo(211,131);
  c.lineTo(232,154);
  c.lineTo(241,182);
  c.fill();
  c.fillStyle = ink;
  c.fillRect(139,154,93,15);
  c.fillRect(160,135,52,14);
  for (const x of [141,203]) {
    c.fillStyle = '#ffcd78';
    c.fillRect(x,157,26,8);
    c.fillStyle = '#110f21';
    c.fillRect(x,179,23,12);
  }
  for (let i=0;i<208;i+=4) {
    c.fillStyle = '#10082a26';
    c.fillRect(0,i,384,1);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  screen = new T.Mesh(new T.PlaneGeometry(1.45,.78),new T.MeshBasicMaterial({ map,toneMapped:false }));
  screen.position.set(0,1.18,.063);
  return screen.clone();
}
