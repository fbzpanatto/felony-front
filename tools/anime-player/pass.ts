import { CanvasTexture, LinearFilter } from 'three';

export function mountainPass(): CanvasTexture {
  const canvas = document.createElement('canvas');
  const w = canvas.width = 2560, h = canvas.height = 1280;
  const ctx = canvas.getContext('2d', {willReadFrequently:true})!;
  let seed = 12;
  function random() {
    seed = Math.imul(seed,1664525)+1013904223 >>> 0;
    return seed / 4294967296;
  }
  function paint(color: string, path: string) {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  }
  function glow(x: number,y: number,r: number, tint: string) {
    const light = ctx.createRadialGradient(x,y,0,x,y,r);
    light.addColorStop(0,tint);
    light.addColorStop(1,tint.slice(0,7)+'00');
    ctx.fillStyle = light;
    ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  function band(y: number, bottom: number, ...colors: string[]) {
    const g = ctx.createLinearGradient(0,y,0,bottom);
    colors.forEach((color,i) => g.addColorStop(i/(colors.length-1),color));
    ctx.fillStyle = g;
    ctx.fillRect(0,y,w,bottom-y);
  }
  band(0,832,'#0e1837','#20365f','#435d91','#9baacc','#f0af87');
  glow(1420,605,690,'#9aa2eb66');
  for(let i=0;i<460;i++) {
    ctx.fillStyle = 'rgba(230,246,255,'+random()*.62+')';
    ctx.fillRect(random()*w,random()*506,1+random()*2,1);
  }
  for(let i=0;i<90;i++) {
    const x = random()*w, y = 80+random()*487;
    const span=100+random()*590;
    const height=6+random()*32;
    const line = new Path2D();
    line.moveTo(x,y);
    for(let j=0;j<=24;j++) {
      const t=j/24;
      line.lineTo(x+t*span,y-span*t*.08-Math.sin(t*Math.PI)*height*(.6+random()*.55));
    }
    ctx.fillStyle = i%3 ? '#1524443b' : '#c0ccef1e';
    ctx.fill(line);
  }
  function ridge(base: number, phase: number, color: string, forest: number) {
    ctx.fillStyle=color;
    ctx.beginPath();
    ctx.moveTo(0,850);
    for(let x=0; x<=w; x+=4) {
      const y=base+Math.sin(x*.0036+phase)*59+Math.cos(x*.011+phase)*17+
        Math.sin(x*.023)*5-Math.abs(x-w/2)*.14;
      ctx.lineTo(x,y+random()*7);
      if (forest && random()<.48) {
        const r=forest*(.2+.81*random());
        ctx.lineTo(x-5,y-r*.42);
        ctx.lineTo(x,y-r);
        ctx.lineTo(x+7,y-r*.3);
      }
    }
    ctx.lineTo(w,850);
    ctx.fill();
  }
  ridge(625,1.8,'#53618c',0);
  ridge(674,3.4,'#303e68',10);
  ridge(717,2.4,'#1d3052',32);
  for(let i=0;i<310;i++) {
    const x=random()*w, y=655+random()*118+42*Math.sin(x*.013);
    ctx.fillStyle=random()<.7?'#ffcf8f':'#7cafe9';
    ctx.fillRect(x,y,2+random()*5,2);
    if(i%4===0) glow(x,y,13,'#ff9d5480');
  }
  ridge(823,4.6,'#101e36',58);
  function pine(x: number,y: number, height: number, color: string) {
    ctx.fillStyle=color;
    ctx.fillRect(x-height*.012,y-height*.86,height*.023,height*.86);
    for(let j=0;j<28;j++){
      const a=(j/28)*.86;
      const span=height*(.014+a*.24)*(.64+.49*random())*(j%2?1:-1);
      const top=y-height*(1-a);
      ctx.beginPath();
      ctx.moveTo(x,top);
      for(let k=0;k<=13;k++) {
        const t=k/13;
        ctx.lineTo(x+t*span,top+height*(.13*t+.06*random()));
      }
      ctx.lineTo(x,top+height*.14);
      ctx.fill();
    }
  }
  for(let i=0;i<104;i++) {
    const x=random()*w;
    const ext=Math.min(1,Math.max(0,Math.abs(x-1320)-260)/450);
    pine(x,858,100+ext*(120+random()*524)+random()*66,'#0b192e');
  }
  for(const x of [83,310,531,773,1925,2063,2280,2490]) pine(x,890,500+random()*491,'#081121');
  band(839,h,'#141e37','#324566','#1c2b47','#11182d');
  for(let i=0;i<6500;i++) {
    ctx.fillStyle=i%2?'#06102322':'#afc3f20d';
    ctx.fillRect(random()*w,840+random()*439,random()*27,random()*2);
  }
  paint('#7688aa','M0 916L2560 891V897L0 926Z');
  paint('#f5b365','M0 1084L2560 935V950L0 1101Z M0 1110L2560 960V973L0 1126Z');
  for(let x=0;x<w;x+=154) {
    ctx.fillStyle='#131c33';
    ctx.fillRect(x,791,21,102);
    ctx.fillStyle='#7b92aa';
    ctx.fillRect(x,792,5,97);
  }
  band(789,842,'#96a9c8','#475976','#1b2a43','#64819f','#15253e');
  for(let x=0;x<w;x+=154) {
    ctx.fillStyle='#f3b764';
    ctx.fillRect(x,798,9,13);
    glow(x,804,24,'#ff80317d');
  }
  for(const x of [688,1840]) {
    const sign=x<w/2?1:-1;
    const y=x<w/2?310:392;
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(sign,1);
    paint('#0c182a','M-9 555L-5 21 23 -2H144V7H27L6 24 11 555Z');
    paint('#e8ac75','M6 24L11 555H8L3 24 25 4H141V6H26Z');
    paint('#fef3c0','M90 0H145L140 11H99Z');
    ctx.restore();
    glow(x+sign*118,y+4,155,'#ff935052');
    glow(x+sign*118,y+4,50,'#ffd295b0');
    glow(x+sign*118,y+4,22,'#fffbdfee');
    ctx.save();
    ctx.translate(x+sign*118,997);
    ctx.scale(1,.32);
    glow(0,0,277,'#ffac5633');
    ctx.restore();
  }
  const tex = new CanvasTexture(canvas);
  tex.magFilter = LinearFilter;
  return tex;
}
