import { CanvasTexture, MeshStandardMaterial, SRGBColorSpace, type WebGLProgramParametersWithUniforms } from 'three';
import { tiles, grid } from './mesh';
import { animatedEyes } from './eyelids';
import { civilians } from './cast';

type Pen = CanvasRenderingContext2D;
const styles = [
  ['#cf804c','#261e28','#a93f38','#364661','#ffc45e'],
  ['#f4ae79','#872f21','#216480','#353149','#f6b146'],
  ['#945135','#241823','#f1af47','#293341','#733747'],
  ['#85442e','#251820','#e06548','#483053','#ffe691'],
  ['#f0af76','#753b23','#387c78','#3d4556','#fee7b3'],
  ['#efaa75','#201827','#73508b','#30314b','#ffdcac'],
  ['#ad5d3b','#221d23','#434574','#856448','#f1ae58'],
  ['#bc6c44','#261d2a','#205853','#383544','#ffba56'],
  ['#df955e','#6f655f','#d9d6be','#345471','#992f36'],
  ['#bc754c','#827068','#a53557','#312f48','#f2c48b'],
  ['#b0663d','#39242a','#35618b','#383a51','#77dfcc'],
  ['#f0b686','#bd7934','#e3a433','#2d4760','#824338'],
  ['#c47749','#302428','#344e6e','#273246','#f1c35b'],
  ['#905034','#201620','#344e6e','#273246','#f1c35b'],
  ['#773e2d','#211821','#344e6e','#273246','#f1c35b'],
  ['#eda371','#7c321e','#344e6e','#273246','#f1c35b'],
];
const ink='#171523', shadow='#3a182752', light='#ffe8ab42';
function fill(p: Pen, color: string, path: string) {
  p.fillStyle=color;
  p.fill(new Path2D(path));
}
function line(p: Pen, color: string, size: number, path: string) {
  p.strokeStyle=color;
  p.lineWidth=size;
  p.stroke(new Path2D(path));
}
function oval(p: Pen,color: string,x: number,y: number,w: number,h: number) {
  p.fillStyle=color;
  p.beginPath();p.ellipse(x,y,w,h,0,0,2*Math.PI);p.fill();
}
function box(p: Pen,color: string,x=0,y=0,w=1024,h=1024) {
  p.fillStyle=color;p.fillRect(x,y,w,h);
}

type Features = [spacing:number,width:number,height:number,tilt:number,iris:string,brow:number,smile:number];
const features:Features[]=[
  [233, .99,.94, .05,'#824222',1,24],
  [237,1.05,1.12,.12,'#34635e',.65,30],
  [214,.92,.68,-.09,'#663222',1.22,-20],
  [247,1.04,1.02,.03,'#a35824',.83,46],
  [229,.91,1.01,.01,'#626543',.82,10],
  [226,1.08,1.18,-.04,'#94452f',.72,16],
  [255,.95,.8,-.06,'#613323',1.4,6],
  [240,1.04,.73,.09,'#744324',.91,-7],
  [218,.87,.69,-.02,'#456167',1.12,-11],
  [244,.97,.91,-.10,'#864829',.84,31],
  [230,1.07,1.05,-.09,'#67441f',.91,49],
  [242,1.04,1.02,.06,'#47648e',.67,7],
  [227,.93,.76,.11,'#67452b',1.37,-21],
  [239,1.02,.91,.11,'#915122',.89,-4],
  [246,.95,.84,.07,'#683624',1.16,-14],
  [234,1.04,1.07,.01,'#37635f',.73,14],
];

function face(p: Pen, id: number) {
  const [skin,hair]=styles[id];
  const cop=id>=civilians.length, woman=id%2===1;
  const [spacing,width,height,tilt,iris,brow,smile]=features[id];
  const beard=id===2 || id===14;
  box(p,skin);
  fill(p,shadow,'M0 0H1024V490L946 333 895 390 821 307 666 349 491 293 418 328 221 271 121 338 31 465 0 543Z');
  if(id===2 || id===8 || id===6) {
    fill(p,hair,'M0 0H1024V554L971 471 922 318 817 239Q728 198 648 212L475 249 343 217Q202 181 103 320L54 475 0 549Z');
    line(p,shadow,20,'M80 347L182 270 M865 256L958 391');
  } else fill(p,hair,'M0 0H1024V537L975 415 946 447 901 259 741 223 784 266 611 216 470 298 516 233 334 256 174 237 83 316 49 451 0 553Z');
  if(id===1 || id===4 || id===11) {
    fill(p,hair,'M0 0H1024L966 418 829 246 739 225Q601 317 356 363L413 289Q246 295 129 409L144 335 0 551Z');
    line(p,'#ffce8647',15,'M741 164Q639 249 487 290 M369 230L218 291');
  }
  if(id===5) fill(p,hair,'M0 0H1024V348L928 389 962 328 620 362 590 288 558 361 223 351 123 325 80 406 0 419Z');
  if(id===9 || id===8 || id===12) fill(p,'#fff8d463','M0 346L129 273 69 367 51 470 0 517Z M926 347L1012 297 1024 547 974 442Z');
  if(beard) fill(p,hair+'d8',id===2?
    'M0 492L123 710 259 821 422 853 475 838 627 857 796 807 963 615 1024 490V1024H0Z':
    'M0 516L153 755 331 849 410 873 475 832 591 835 656 872 790 798 936 685 1024 508V1024H0Z');
  if(id===2||id===14) {
    for(let k=0;k<9;k++) line(p,hair,9,'M'+(302+49*k)+' '+(826+Math.min(k,8-k)*12)+'l15 -28');
    if(id===14) fill(p,hair,'M85 663L232 785 381 830 432 803 490 821 576 807 672 841 893 700 802 848 708 910 498 946 279 887Z');
  }
  if(id===8||id===12) line(p,shadow,6,'M263 301Q474 278 705 304 M372 265L600 268');
  if(cop) fill(p,'#35213244','M0 0H1024V431L640 376 423 397 0 438Z');
  for(const s of [-1,1]) {
    p.save();p.translate(512,498);p.scale(s,1);
    if(woman) oval(p,'#df60402e',289,94,108,24);
    if(id===1 || id===10 || id===15) {
      for (const [x,y] of [[123,106],[187,114],[222,87],[283,102],[241,123],[87,119],[160,86]]) {
        oval(p,'#84452798',x,y+4*s,7,6);
      }
    }
    if(id===8||id===9||id===12) line(p,shadow,7,'M102 215L161 245 173 289 M357 58L318 78 274 81 M376 14L424 23');
    p.translate(spacing,0);p.rotate(-tilt);p.scale(width,height);
    const round=id===3||id===5||id===10||id===15;
    const narrow=id===2||id===6||id===7||id===12||id===14;
    const eye=round?'M-139 7Q-65 -106 122 -30Q158 82 -65 53Z'
      :narrow?'M-138 0L-77 -37Q19 -54 148 -25L103 27 31 46 -91 31Z'
      :woman?'M-139 8Q-52 -97 137 -23L113 21Q45 84 -86 44Z':'M-132 4Q-37 -100 141 -17L121 18Q59 79 -86 43Z';
    fill(p,'#fff4de',eye);
    p.save();
    p.clip(new Path2D(eye));
    const radius=round?84:narrow?63:woman?76:68;
    oval(p,ink,-15,0,radius,79);oval(p,iris,-15,6,radius-10,62);
    oval(p,'#ffe59454',-16,40,radius*.74,26);oval(p,'#211a21',-14,-6,33,50);
    oval(p,'#fffbdf',-43,-17,19,14);oval(p,'#fff4d9',6,20,8,6);
    p.restore();
    fill(p,ink,narrow?
      'M-150 6L-84 -51Q32 -70 156 -31L115 3 118 -16Q8 -41 -73 -27Z':woman?
      'M-151 17Q-55 -120 110 -45L169 -57 143 -36 196 -44 151 -12 120 26 117 -12Q-35 -86 -151 17':
      'M-148 18Q-59 -97 118 -40L176 -15 138 -17 119 23 121 -11Q-35 -81 -148 18');
    line(p,ink,5,'M-97 38Q0 59 77 38 M-124 -25Q-37 -87 71 -59');
    p.restore();
    p.save();p.translate(512,498);p.scale(s,1);p.translate(spacing,-115);
    p.rotate(-tilt);p.scale(1,brow);
    fill(p,id===8 || id===9?'#443234':hair,id===3||id===9||id===15?
      'M-169 31Q-46 -58 83 -13L161 41Q12 -22 -166 55Z':id===2||id===4||id===10?
      'M-134 12Q18 -19 157 24L143 42Q0 16 -146 52Z':cop || id===6?
      'M-169 34L-154 -1 69 -34 166 4 65 -6Z':'M-164 35Q43 -66 153 13Q52 -12 -153 59Z');
    p.restore();
  }
  if(id===4 || id===8 || id===9 || id===5) {
    const frames=id===9?'#692c42':id===5?'#6f4328':ink;
    for(const s of [-1,1]) {
      p.save();p.translate(512,498);p.scale(s,1);p.translate(spacing,0);
      line(p,frames,15,id===4||id===5?
        'M-158 -16Q-127 -118 121 -69Q188 -54 133 44Q35 124 -115 67Q-162 52 -158 -16 M-154 -12L-234 -22 M143 -42L263 -73':
        'M-154 -54Q-10 -88 163 -54L135 52Q22 90 -120 56Z M-146 -23L-245 -27 M163 -50L278 -64');
      p.restore();
    }
  }
  fill(p,shadow,woman?'M503 608L472 660 531 667Z':'M498 584L469 664 550 676 532 649Z');
  line(p,'#52261e',woman?5:7,woman?'M483 649L494 628 M480 679L505 685':'M497 592L481 652 M459 683L493 691 M540 691L562 684');
  if(id===2 || id===8 || id===12) fill(p,hair,id===12?
    'M268 797L341 737 468 721 505 736 549 722 696 742 762 799 581 761 511 763 398 759Z':
    'M261 793L343 741 493 733 379 763Z M760 788L685 740 527 734 647 761Z');
  if(id===11 || id===13) oval(p,ink,753,646,10,8);
  const lip=[182,146,162,190,133,128,184,152,170,173,163,143,178,169,171,156][id];
  if(woman) fill(p,'#a5273b88',`M360 776Q463 746 509 763Q568 747 662 776Q514 ${840+smile} 360 776`);
  line(p,'#391c21',10,`M${512-lip} 776Q513 ${776+smile} ${512+lip} ${id===0?755:774}`);
  line(p,shadow,10,`M462 ${817+smile*.4}l91 -3`);
  if(id===3 || id===10) {
    fill(p,'#4c2021','M333 755Q491 789 689 738Q536 925 333 755Z');
    fill(p,'#fff5df','M362 769Q528 793 659 752Q569 811 399 787Z');
  }
  if(id===12)line(p,'#73342e',8,'M232 435L271 307 M613 889L664 865');
  if(id===0) {
    for(let i=0;i<8;i++) line(p,'#482823',4,'M'+(350+i*46)+' '+(751+Math.abs(i-3)*3)+'l15 -13');
    line(p,hair,7,'M446 977L442 959 M488 989L486 961 M524 989L527 970 M558 979L567 963');
  }
}

function shield(p: Pen,x: number,y: number,size: number) {
  p.save();p.translate(x,y);p.scale(size,size);
  fill(p,ink,'M-54 -47L0 -63 54 -47 45 25 0 67 -45 25Z');
  fill(p,'#f3bf54','M-47 -42L0 -54 47 -42 38 22 0 57 -38 22Z');
  fill(p,'#31466d','M-37 -34H37V19L0 41 -37 19Z');
  fill(p,'#ffe1a1','M0 -31L8 -10 32 -10 13 4 18 26 0 12 -18 26 -13 4 -32 -10 -8 -10Z');
  p.restore();
}

function gloss(p: Pen,id:number) {
  const warm=id===1 || id===4 || id===11 || id===15;
  const flick=warm?'#ffe68e54':'#e6c4ad32';
  const sweep=id%3===0?1:-1;
  for(let i=-1;i<12;i++) {
    p.save();
    p.translate(i*95,294+48*Math.cos(i*1.7));
    p.scale(sweep,1);
    fill(p,'#130e224a','M0 590L66 162 11 702Z M53 -280L34 -10 21 -72Z');
    fill(p,flick,'M-15 83L73 9 62 117 106 75 56 183 45 113 25 201 31 99Z');
    line(p,'#1a0e2057',6,'M83 -131Q18 31 7 334');
    p.restore();
  }
}

function torso(p: Pen,id: number) {
  const [, ,shirt,,trim]=styles[id];
  box(p,shirt);
  fill(p,shadow,'M0 0L148 135 112 279 43 193 144 576 85 520 106 820 201 763 0 984Z M512 0L401 72 483 360 370 646 451 575 419 781 356 816 512 871Z M573 204L871 693 668 547 606 769 613 504Z M512 929L753 824 910 865 1024 713V1024H512Z');
  fill(p,light,'M134 104L244 158 399 115 351 178 425 233 184 203Z M142 848L287 734 202 821 324 810Z M548 152L976 194 785 300Z');
  line(p,ink+'aa',6,'M0 960H1024 M0 180L137 280 M386 253L510 176 M0 850L163 735 M466 900L342 877');
  if(id<civilians.length) {
    line(p,ink,25,'M153 0Q256 128 365 0 M673 0Q774 62 863 0');
    line(p,trim,13,'M149 8Q256 143 368 8');
    if(id===1) {
      fill(p,'#f6d9ba','M151 0H364L298 597 320 984H185L204 616Z');
      fill(p,'#152639','M92 28L161 0 208 426 112 268 137 193Z M409 32L343 0 297 420 405 260 381 187Z');
      line(p,trim,10,'M154 0L206 429 185 982 M352 0L296 430 319 984 M55 688L139 538 M368 536L441 685');
      box(p,'#182837',0,875,177,118);box(p,'#182837',325,875,699,118);
      line(p,trim,15,'M0 915H177 M324 915H1024');
    } else if(id===7) {
      fill(p,trim,'M0 149L254 333 512 149 512 228 255 391 0 226Z');
      line(p,trim,14,'M0 259L254 427 512 261');
      fill(p,'#162e31','M0 220L94 624 49 887 0 945Z M512 220L419 624 462 887 512 945Z');
    } else if(id===3) {
      oval(p,trim,257,341,85,106);
      fill(p,shirt,'M171 366L238 297 279 332 309 313 347 369Z M159 384H358V398H159Z');
      line(p,trim,9,'M0 922H1024 M0 946H1024');
    } else if(id===11) {
      fill(p,'#932f30','M45 51L163 0H370L454 53 305 207 231 245Z M272 202L368 260 335 532 278 466Z');
      fill(p,'#d35338','M34 36L220 130 456 57 298 198 200 157Z M270 206L354 274 306 289Z');
      line(p,trim,9,'M73 765L218 623 388 636 435 768 M108 737L101 880H399L398 756');
      line(p,'#ffe287',9,'M0 944H1024 M0 908H1024');
    } else if(id===5) {
      fill(p,'#f9e6ce','M81 0H447L352 257H158Z');
      fill(p,'#502e59','M90 0H140L190 312H140Z M366 0H418L381 312H326Z M151 229H372L394 548 137 564Z');
      line(p,trim,6,'M182 330H335V462L263 510 182 462Z M174 273H348 M0 876H1024');
      oval(p,trim,170,257,12,16);oval(p,trim,343,257,12,16);
    } else if(id===9) {
      fill(p,'#f2c48b','M148 0H367L310 385 270 926 228 926 206 382Z');
      fill(p,'#751d41','M61 52L168 0 236 442 170 356 188 268Z M448 52L342 0 274 442 341 356 322 268Z');
      for(let j=0;j<4;j++)oval(p,trim,292,543+j*99,9,12);
      line(p,trim,7,'M0 891H1024 M0 939H1024 M57 648L155 596 M350 596L435 647');
    } else if(id===2) {
      box(p,trim,0,288,1024,90);box(p,trim,0,397,1024,18);
      box(p,ink,315,237,71,103);box(p,shirt,319,242,63,92);
    } else if(id===8) {
      line(p,'#635d58',7,'M256 78V998 M140 0L173 180 257 78 337 180 369 0 M320 309H430V490L372 527 320 490Z');
      for(let j=0;j<5;j++)oval(p,'#5a4141',268,217+j*128,7,9);
      fill(p,trim,'M217 28L256 74 301 28 278 172 233 172Z M236 174H276L297 628 257 735 218 629Z');
      line(p,'#f5c097',9,'M226 480L282 415 M226 506L282 441');
    } else if(id===0) {
      fill(p,ink,'M185 0L251 265 321 0Z');
      line(p,trim,7,'M151 0L238 226 241 993 M360 0L268 222 267 989');
      line(p,ink,7,'M68 833L181 676 207 695V863H66 M446 837L338 676 307 695V863H447');
    } else if(id===6) {
      line(p,'#1f2136',27,'M256 0V969 M0 885H1024 M0 974H1024');
      line(p,trim,16,'M0 927H1024 M77 753L142 613 M367 613L429 753');
      for(let j=0;j<6;j++) oval(p,trim,256,163+j*121,9,10);
      fill(p,trim,'M297 244H409V294H348V381H391V344H363V318H424V418H297Z');
    } else if(id===4) {
      fill(p,'#20444a','M33 0H113L206 262 143 392 52 264Z M481 0H400L303 262 369 391 473 268Z');
      fill(p,trim,'M135 0L253 216 375 0 332 205 279 265 232 265 171 202Z');
      line(p,'#132731',13,'M256 265V986 M55 334H175V504H55Z M347 334H458V504H347Z');
      line(p,trim,6,'M55 354L115 400 175 354 M346 354L409 400 458 354');
      box(p,'#c7ad74',244,260,24,64);
    } else {
      fill(p,trim,'M178 449L252 233 355 455 269 404 288 484Z');
      fill(p,shirt,'M225 391L255 292 293 394 255 360Z');
    }
    return;
  }
  fill(p,ink,'M142 0L257 229 372 0Z');
  line(p,'#91a6b9',7,'M121 11L154 182 202 143 256 213 317 139 361 185 387 0 M256 212V882');
  for(const x of [73,304]) {
    box(p,'#21334b',x,336,131,222);
    line(p,ink,8,'M'+x+' 338h131v195l-65 33 -66 -33Z');
    line(p,'#536f87',8,'M'+x+' 348h131 M'+x+' 403l66 23 65 -23');
    oval(p,trim,x+65,392,6,10);
  }
  shield(p,369,240,.94);
  box(p,ink,79,234,119,59);box(p,'#fff1cb',92,253,91,13);
  for(let j=0;j<4;j++) oval(p,'#9cafbc',255,325+j*126,6,9);
  if(id===12 || id===15) {
    line(p,'#1d2537',19,'M157 123L68 89 M356 123L448 89');
    line(p,trim,9,'M140 92L127 135 M123 84L110 127 M372 92L385 135 M389 84L402 127');
  }
  box(p,'#182437',589,193,366,184);
  p.fillStyle='#f6e8bf';p.textAlign='center';p.font='bold 94px sans-serif';p.fillText('POLÍCIA',768,318,255);
}

function tile(p: Pen,name: typeof tiles[number],id: number) {
  const [skin,hair,shirt,pants,trim]=styles[id], police=id>=civilians.length;
  switch(name) {
    case 'face':return face(p,id);
    case 'coat':return torso(p,id);
    case 'sleeve':
      box(p,id===5||id===6?'#f4dfbd':shirt);box(p,police?ink:trim,0,860,1024,86);
      if(id===1 || id===6)line(p,id===6?shirt:trim,34,'M71 0L192 1024 M134 0L256 1024');
      fill(p,shadow,'M0 0H242L143 485 334 751 0 938Z M761 8L901 586 577 811 834 702 1024 869V0Z');
      if(police) {p.save();p.translate(510,453);p.scale(1.8,2.7);shield(p,0,0,1);p.restore();}
      break;
    case 'lapel':
      box(p,'#171a25');box(p,'#b1a989',205,230,98,536);
      for (const x of [48,146,355,452,622,817]) box(p,'#303443',x,57,38,926);
      break;
    case 'hair':
      box(p,police?'#283f5d':hair);
      if(!police) gloss(p,id);
      if(police){box(p,'#161e30',0,677,1024,347);box(p,trim,0,809,1024,46);p.save();p.translate(256,633);p.scale(1.2,3.7);shield(p,0,0,1);p.restore();}
      break;
    case 'collar':case 'shirt':box(p,ink);box(p,'#394053',380,0,81,1024);break;
    case 'nape':
      box(p,hair);
      gloss(p,id);
      fill(p,skin,'M0 517L89 708 400 852 769 840 927 698 1024 527V1024H0Z');
      break;
    case 'denim':
      box(p,pants);
      fill(p,shadow,'M0 121L110 430 324 489 190 540 413 642 107 588 68 902 242 864 174 997H0Z M512 461L346 547 512 591Z M512 632L707 705 856 682 672 772 512 709Z M445 32L381 201 466 268 414 470 512 389 512 120Z');
      fill(p,'#e8f1ff23','M96 416L235 468 181 437 373 395 294 463Z M152 540L334 546 288 580Z M212 870L483 730 356 877Z');
      line(p,ink,7,'M503 0L523 1024 M638 107H895V216L763 247 638 214Z M0 925H1024');
      line(p,'#cddbe34f',6,'M482 53L494 907 M320 18Q361 129 499 165 M7 108L91 72 M0 946H1024');
      if(police||id===2||id===6) {
        box(p,'#1b233b80',418,242,217,138);
        line(p,ink,8,'M413 250H635V392H413Z M413 261L502 302 635 261');
      }
      if(id===7||id===10)line(p,trim,26,'M475 0L501 922');
      break;
    case 'sneaker':
      box(p,police?ink:[1,5,7,11].includes(id)?'#eee0c8':id===8?'#54352c':'#252436');
      box(p,police?'#383c49':id===8?'#261e27':'#e7d9c0',0,812,1024,212);
      fill(p,police?'#272b39':id===8?'#694632':shirt,'M0 392L198 713 0 747Z M394 646L691 388 574 660 435 736Z');
      line(p,ink,12,'M0 782H1024 M390 161L326 592 167 580 110 172');
      for(let j=0;j<4;j++)box(p,police?'#767f8e':trim,146,211+j*98,212,27);
      break;
    case 'plain': {
      box(p,skin);
      const end=id===6||id===1||id===5?942:id===4||id===9?669:0;
      if(end) {
        box(p,id===5||id===6?'#f4dfbd':shirt,0,0,1024,end);
        box(p,id===1?ink:shirt,0,end-109,1024,109);
        box(p,trim,0,end-84,1024,24);
        line(p,shadow,17,'M0 407L321 546 107 528 M509 389L845 503 626 498');
      }
      if(id===3||id===7||id===14)box(p,id===3?trim:ink,0,838,1024,94);
      fill(p,shadow,'M0 0H182L119 550 290 457 101 1000H0Z M854 0L918 413 1024 356V0Z');
      break;
    }
    default:
      box(p,skin);
      if(name==='ear')line(p,shadow,56,'M143 700Q71 34 511 211Q891 418 464 753');
      if(name==='ear' && (id===3||id===7||id===9||id===11))box(p,'#fbce73',0,733,1024,143);
      if(name==='neck')fill(p,'#4b141e72','M0 0H1024V449L520 420 260 740 0 428Z');
      if(name==='finger'||name==='palm')fill(p,shadow,'M0 0L351 0 180 558 235 453 132 897 0 1019Z M849 0L950 720 1024 555V0Z');
  }
}

const columns=4, rows=Math.ceil(civilians.length/columns);
export function passengerUV(shader: WebGLProgramParametersWithUniforms): void {
  shader.vertexShader=shader.vertexShader.replace('#include <morphinstance_vertex>',`
    #include <morphinstance_vertex>
    #ifdef USE_INSTANCING_MORPH
      float rowId = 0.;
      for(int k=0;k<${civilians.length-1};k++) rowId += float(k+1)*morphTargetInfluences[k];
      rowId = floor(rowId+.5);
      vec2 cells = vec2(${columns}.,${rows}.);
      vMapUv = (vMapUv+vec2(mod(rowId,cells.x),floor(rowId/cells.x)))/cells;
    #endif
  `);
}

const materials = new Map<number,MeshStandardMaterial>();
export function castMaterial(officer=-1): MeshStandardMaterial {
  const cached=materials.get(officer);
  if(cached) return cached;
  const batch=officer<0, size=batch?640:1024;
  const canvas=document.createElement('canvas');
  canvas.width=size*(batch?columns:1);canvas.height=size*(batch?rows:1);
  const p=canvas.getContext('2d')!;
  const unit=size/grid;
  for(let n=0;n<(batch?civilians.length:1);n++) {
    tiles.forEach((name,i)=>{
      p.save();
      p.translate(n%columns*size+i%grid*unit,Math.floor(n/columns)*size+Math.floor(i/grid)*unit);
      p.beginPath();p.rect(0,0,unit,unit);p.clip();p.scale(unit/1024,unit/1024);
      tile(p,name,batch?n:civilians.length+officer);
      p.restore();
    });
  }
  const map=new CanvasTexture(canvas);
  map.flipY=false;map.colorSpace=SRGBColorSpace;map.anisotropy=4;
  const material=new MeshStandardMaterial({map,roughness:.92});
  material.onBeforeCompile=batch?passengerUV:animatedEyes;
  materials.set(officer,material);
  return material;
}
